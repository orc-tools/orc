import json
from collections import OrderedDict, deque
from ipaddress import ip_address
import time
from urllib.parse import urlsplit

import anyio
from jsonschema import Draft202012Validator, ValidationError
from mcp.server import Server
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import ProviderTokenVerifier
from mcp.server.auth.routes import create_protected_resource_routes
from mcp.server.auth.settings import AuthSettings, ClientRegistrationOptions, RevocationOptions
from mcp.server.stdio import stdio_server
from mcp.server.transport_security import TransportSecuritySettings
from mcp.shared.exceptions import MCPError
from mcp.types import CallToolResult, ListToolsResult, TextContent, Tool
from pydantic import AnyHttpUrl
from starlette.middleware import Middleware
from starlette.responses import JSONResponse

from mcp_bridge import BridgeError, SCOPES
from mcp_auth import OAuthResourceMiddleware, create_oauth_routes


def create_server(bridge, *, scopes=None, http=False, operations=None, rate_limit=120):
    catalog = {item["name"]: item for item in (bridge.catalog() if operations is None else operations)}
    validators = {name: Draft202012Validator(spec["inputSchema"]) for name, spec in catalog.items()}
    local_scopes = tuple(SCOPES if scopes is None else scopes)
    limiter = CallRateLimit(rate_limit)
    capacity = anyio.CapacityLimiter(8)

    def caller_scopes():
        if not http:
            return local_scopes
        token = get_access_token()
        return tuple(token.scopes) if token else ()

    def permitted(spec):
        return set(spec["requiredScopes"]).issubset(caller_scopes())

    async def list_tools(context, params):
        if params is not None and params.cursor is not None:
            raise MCPError(-32602, "Orc returns its entire tool catalog; pagination cursors are unsupported")
        return ListToolsResult(tools=[Tool.model_validate({
            key: value for key, value in spec.items()
            if key in ("name", "description", "inputSchema", "outputSchema", "annotations")
        }) for spec in catalog.values() if permitted(spec)], ttl_ms=0, cache_scope="private")

    async def call_tool(context, params):
        spec = catalog.get(params.name)
        if spec is None:
            raise MCPError(-32602, "Unknown Orc operation")
        if not permitted(spec):
            return tool_error("This operation requires " + ", ".join(spec["requiredScopes"]))
        token = get_access_token() if http else None
        if not limiter.allow(token.client_id if token else "local"):
            return tool_error("Orc MCP call rate exceeded; retry after one minute and re-read state before repeating mutations")
        try:
            validators[params.name].validate(params.arguments or {})
            async with capacity:
                result = await anyio.to_thread.run_sync(
                    bridge.call, params.name, params.arguments or {}, caller_scopes(), abandon_on_cancel=True)
        except ValidationError as exc:
            return tool_error("Invalid operation arguments: " + exc.message)
        except BridgeError as exc:
            return tool_error(str(exc))
        return CallToolResult(
            content=[TextContent(type="text", text=json.dumps(result, ensure_ascii=False))],
            structured_content=result, is_error=result.get("status", 500) >= 400,
        )

    return Server(
        "Orc", version="1", instructions="Use the named Orc operations. Delivery requires explicit user intent and current run authority. Re-read run state before retrying a mutation after a timeout.",
        on_list_tools=list_tools, on_call_tool=call_tool,
        get_tool_input_schema=lambda name: catalog.get(name, {}).get("inputSchema"),
    )


def tool_error(message):
    return CallToolResult(content=[TextContent(type="text", text=message)], is_error=True)


class CallRateLimit:
    def __init__(self, limit):
        self.limit = limit
        self.clients = OrderedDict()

    def allow(self, client_id):
        now = time.monotonic()
        calls = self.clients.setdefault(client_id, deque())
        self.clients.move_to_end(client_id)
        while calls and calls[0] <= now - 60:
            calls.popleft()
        if len(self.clients) > 2048:
            self.clients.popitem(last=False)
        if len(calls) >= self.limit:
            return False
        calls.append(now)
        return True


def _lan_ip(value):
    try:
        addr = ip_address(str(value).strip("[]"))
    except ValueError:
        return None
    if addr.version == 6 and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    if addr.is_multicast or addr.is_unspecified:
        return None
    return addr if (addr.is_private or addr.is_loopback or addr.is_link_local) else None


def is_lan_host(hostname):
    if not isinstance(hostname, str) or not hostname:
        return False
    return _lan_ip(hostname) is not None or hostname.rstrip(".").lower().endswith(".local")


def public_origin(value, *, allow_lan=False):
    parsed = urlsplit(value)
    host = parsed.hostname
    http_ok = host in ("localhost", "127.0.0.1", "::1") or (allow_lan and is_lan_host(host))
    if (parsed.scheme not in ("http", "https") or not host or parsed.username
            or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("", "/")
            or (parsed.scheme == "http" and not http_ok)):
        raise ValueError("MCP public URL must be an HTTPS origin, or HTTP on loopback or local network")
    try:
        parsed.port
    except ValueError:
        raise ValueError("MCP public URL has an invalid port") from None
    return value.rstrip("/")


class PeerSubnetBoundary:
    """Rejects non-LAN peer addresses when running in LAN-only HTTP mode."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            client = scope.get("client")
            peer = client[0] if isinstance(client, (tuple, list)) and client else ""
            if _lan_ip(peer) is None:
                await JSONResponse({"error": "LAN access allows local network peers only"}, status_code=403)(scope, receive, send)
                return
        await self.app(scope, receive, send)


class RequestLog:
    """Paths, statuses and OAuth error codes only; never query strings, bodies or credentials."""
    LIMIT = 512 * 1024

    def __init__(self, app, *, path, static_token_name=None):
        self.app = app
        self.path = path
        self.static_token_name = static_token_name

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        seen = {"status": 0, "error": ""}

        async def record(message):
            if message["type"] == "http.response.start":
                seen["status"] = message["status"]
            elif message["type"] == "http.response.body" and seen["status"] >= 400 and not seen["error"]:
                try:
                    seen["error"] = str(json.loads(message.get("body") or b"{}").get("error", ""))[:60]
                except (ValueError, AttributeError):
                    pass
            await send(message)

        try:
            await self.app(scope, receive, record)
        finally:
            headers = {key.decode("latin-1").lower(): value.decode("latin-1") for key, value in scope["headers"]}
            authorization = headers.get("authorization", "")
            name = None
            if self.static_token_name and authorization[:7].lower() == "bearer ":
                try:
                    name = self.static_token_name(authorization[7:].strip())
                except Exception:
                    name = None
            line = "\t".join([time.strftime("%Y-%m-%dT%H:%M:%S"), scope["method"], scope["path"][:120],
                              str(seen["status"]), seen["error"], headers.get("origin", "-")[:80],
                              headers.get("user-agent", "-")[:80]] + (["auth=static:" + name] if name else []))
            try:
                if self.path.exists() and self.path.stat().st_size > self.LIMIT:
                    self.path.replace(self.path.with_suffix(".log.1"))
                with self.path.open("a") as stream:
                    stream.write(line.replace("\n", " ") + "\n")
            except OSError:
                pass


class OriginBoundary:
    # Browser-based OAuth clients call these from their own origin; each is CORS-enabled and needs no cookie.
    CROSS_ORIGIN_PATHS = ("/token", "/revoke", "/register")

    def __init__(self, app, *, origin):
        self.app = app
        self.origin = origin
        self.host = urlsplit(origin).netloc

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = {key.lower(): value for key, value in scope["headers"]}
            host = headers.get(b"host", b"").decode("latin-1")
            origin = headers.get(b"origin", b"").decode("latin-1")
            cross_origin = scope["path"] in self.CROSS_ORIGIN_PATHS or scope["path"].startswith("/.well-known/")
            if host != self.host or (b"origin" in headers and origin != self.origin and not cross_origin):
                await JSONResponse({"error": "Untrusted MCP host or origin"}, status_code=403)(scope, receive, send)
                return
            scope = dict(scope, scheme=urlsplit(self.origin).scheme)
        await self.app(scope, receive, send)


class OperationScopes:
    def __init__(self, app, *, operations, origin):
        self.app = app
        self.operations = {item["name"]: item for item in operations}
        self.metadata = origin + "/.well-known/oauth-protected-resource/mcp"

    async def __call__(self, scope, receive, send):
        token = get_access_token()
        if scope["type"] != "http" or scope["path"] != "/mcp" or scope["method"] != "POST" or token is None:
            await self.app(scope, receive, send)
            return
        chunks, size = [], 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            size += len(message.get("body", b""))
            if size > 16 * 1024 * 1024:
                await JSONResponse({"error": "Request is too large"}, status_code=413)(scope, receive, send)
                return
            chunks.append(message)
            if not message.get("more_body", False):
                break
        try:
            request = json.loads(b"".join(chunk.get("body", b"") for chunk in chunks))
        except (ValueError, UnicodeError):
            request = None
        if isinstance(request, dict) and request.get("method") == "tools/call":
            params = request.get("params")
            name = params.get("name") if isinstance(params, dict) else None
            operation = self.operations.get(name, {}) if isinstance(name, str) else {}
            needed = list(operation.get("requiredScopes", []))
            arguments = params.get("arguments") if isinstance(params, dict) else None
            if isinstance(arguments, dict):
                for rule in operation.get("conditionalScopes", []):
                    if arguments.get(rule["argument"]) == rule["equals"]:
                        needed.extend(scope for scope in rule["scopes"] if scope not in needed)
            if not set(needed).issubset(token.scopes):
                challenge = 'Bearer error="insufficient_scope", scope="%s", resource_metadata="%s"' % (
                    " ".join(needed), self.metadata)
                await JSONResponse({"error": "insufficient_scope"}, status_code=403,
                                   headers={"WWW-Authenticate": challenge})(scope, receive, send)
                return
        pending = iter(chunks)

        async def replay():
            try:
                return next(pending)
            except StopIteration:
                return await receive()

        await self.app(scope, replay, send)


def create_http_app(bridge, provider, origin, *, allow_lan=False):
    origin = public_origin(origin, allow_lan=allow_lan)
    issuer = AnyHttpUrl(origin)
    operations = bridge.catalog()
    server = create_server(bridge, http=True, operations=operations)
    app = server.streamable_http_app(
        json_response=True, stateless_http=True,
        max_request_body_size=16 * 1024 * 1024,
        auth=AuthSettings(
            issuer_url=issuer, resource_server_url=AnyHttpUrl(origin + "/mcp"),
            required_scopes=[], validate_token_resource=True,
        ),
        token_verifier=ProviderTokenVerifier(provider),
        custom_starlette_routes=create_oauth_routes(
            provider, issuer,
            client_registration_options=ClientRegistrationOptions(
                enabled=True, valid_scopes=list(SCOPES), default_scopes=["orc:read"]),
            revocation_options=RevocationOptions(enabled=True),
        ) + provider.routes(),
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=[urlsplit(origin).netloc], allowed_origins=[origin],
        ),
    )
    app.user_middleware.append(Middleware(OperationScopes, operations=operations, origin=origin))
    metadata_path = "/.well-known/oauth-protected-resource/mcp"
    app.routes[:] = [route for route in app.routes if getattr(route, "path", None) != metadata_path]
    app.routes.extend(create_protected_resource_routes(
        resource_url=AnyHttpUrl(origin + "/mcp"), authorization_servers=[issuer],
        scopes_supported=list(SCOPES), resource_name="Orc",
    ))
    app.add_middleware(OAuthResourceMiddleware, resource_url=origin + "/mcp")
    app.add_middleware(OriginBoundary, origin=origin)
    state_path = getattr(provider, "state_path", None)
    if state_path is not None:
        app.add_middleware(RequestLog, path=state_path.parent / "requests.log",
                           static_token_name=getattr(provider, "static_token_name", None))
    if allow_lan:
        app.add_middleware(PeerSubnetBoundary)
    return app


async def run_stdio(bridge, scopes):
    server = create_server(bridge, scopes=scopes)
    async with stdio_server() as (reader, writer):
        await server.run(reader, writer, server.create_initialization_options())
