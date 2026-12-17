import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from bridge_credential import BridgeError, local_token, private_directory


SCOPES = ("orc:read", "orc:write", "orc:deliver", "orc:admin")
MAX_RESPONSE_BYTES = 16 * 1024 * 1024


# Seconds to wait for operations that run a model turn before answering.
SLOW_OPERATIONS = {}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


class OrcBridge:
    def __init__(self, port=4173, token_path=None):
        if type(port) is not int or not 1 <= port <= 65535:
            raise BridgeError("Orc port must be an integer from 1 to 65535")
        self.base_url = "http://127.0.0.1:%d/api/mcp/operations" % port
        self.token_path = Path(token_path or Path.home() / ".orc/mcp/bridge-token")
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def _request(self, method, payload=None, timeout=60):
        token = local_token(self.token_path)
        body = json.dumps(payload, allow_nan=False).encode() if payload is not None else None
        request = Request(self.base_url, data=body, method=method, headers={
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json", "Accept": "application/json",
            "X-Orc-Client": "mcp",
        })
        try:
            with self.opener.open(request, timeout=timeout) as response:
                raw = response.read(MAX_RESPONSE_BYTES + 1)
                if len(raw) > MAX_RESPONSE_BYTES:
                    raise BridgeError("Orc operation response exceeds the MCP size limit")
                result = json.loads(raw)
                if not isinstance(result, dict):
                    raise BridgeError("Orc returned an invalid operation response")
                return self._redact(result, token)
        except HTTPError as exc:
            status = exc.code
            exc.close()
            raise BridgeError("Orc operation bridge returned HTTP %d" % status) from None
        except (URLError, TimeoutError, OSError):
            raise BridgeError("Cannot reach the Orc operation bridge; start or update Orc and check --orc-port") from None
        except (UnicodeError, json.JSONDecodeError):
            raise BridgeError("Orc returned an invalid operation response; update Orc to a version with MCP support") from None

    @staticmethod
    def _redact(value, token):
        if isinstance(value, str):
            return value.replace(token, "[redacted]")
        if isinstance(value, list):
            return [OrcBridge._redact(item, token) for item in value]
        if isinstance(value, dict):
            return {OrcBridge._redact(key, token): OrcBridge._redact(item, token) for key, item in value.items()}
        return value

    def catalog(self):
        result = self._request("GET")
        operations = result.get("operations")
        if not isinstance(operations, list):
            raise BridgeError("Orc operation catalog is unavailable; update Orc")
        return operations

    def call(self, name, arguments, scopes=SCOPES):
        return self._request("POST", {"operation": name, "arguments": arguments, "scopes": list(scopes)},
                             timeout=SLOW_OPERATIONS.get(name, 60))
