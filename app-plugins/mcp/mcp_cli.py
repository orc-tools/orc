import argparse
from importlib.metadata import PackageNotFoundError, version
import json
from ipaddress import ip_address
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading
import time
import venv

from mcp_bridge import BridgeError, OrcBridge, SCOPES, local_token, private_directory


SDK_VERSION = "2.3.0"


def arguments(argv=None):
    parser = argparse.ArgumentParser(description="Connect MCP clients to the local Orc application.")
    parser.add_argument("command", nargs="?", choices=("stdio", "http", "setup", "auth", "token"), default="stdio")
    parser.add_argument("action", nargs="?", choices=("code", "revoke", "create", "list"))
    parser.add_argument("label", nargs="?", help="Token only: the token to revoke")
    parser.add_argument("--name", help="Token create only: a label for the token")
    parser.add_argument("--scopes", help="Token create only: comma-separated scopes, such as orc:read,orc:write")
    parser.add_argument("--expires", default="90d",
                        help="Token create only: lifetime such as 90d or 12h, or never (default 90d)")
    parser.add_argument("--orc-port", type=int, default=4173)
    parser.add_argument("--port", type=int, default=4174, help="HTTP listener port")
    parser.add_argument("--host", default="127.0.0.1", help="HTTP bind IP address (default: 127.0.0.1)")
    parser.add_argument("--ssl-certfile", help="HTTP TLS certificate chain in PEM format")
    parser.add_argument("--ssl-keyfile", help="HTTP TLS private key in PEM format")
    parser.add_argument("--public-url", help="HTTPS proxy origin, or local/LAN HTTP origin")
    parser.add_argument("--lan", action="store_true",
                        help="Allow plain HTTP on a local network address (private IPv4/IPv6)")
    parser.add_argument("--managed", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--state-dir", type=Path,
                        help="OAuth state directory; token commands default to the active network MCP endpoint")
    parser.add_argument("--bridge-token-file", type=Path, default=Path.home() / ".orc/mcp/bridge-token",
                        help="Private app bridge credential; independent of the OAuth state directory")
    parser.add_argument("--scope", action="append", choices=SCOPES, help="Local stdio scopes; default is all four")
    parser.add_argument("--clients", choices=("auto", "codex", "claude", "both", "none"),
                        help="Setup only: register Orc with selected clients; auto detects installed CLIs")
    args = parser.parse_args(argv)
    if not 1 <= args.orc_port <= 65535 or not 1 <= args.port <= 65535:
        parser.error("ports must be between 1 and 65535")
    if args.command == "token":
        if args.action not in ("create", "list", "revoke"):
            parser.error("use token create, token list or token revoke <label>")
        if args.action == "create" and not (args.name and args.scopes):
            parser.error("token create needs --name and --scopes")
        if (args.action == "revoke") != bool(args.label):
            parser.error("token revoke takes one label; create and list take none")
        if args.action == "create":
            match = re.fullmatch(r"(\d+)([dh])|never", args.expires)
            if not match:
                parser.error("--expires takes a number of days or hours, such as 90d or 12h, or never")
            args.expires_seconds = None if args.expires == "never" else int(match[1]) * (86400 if match[2] == "d" else 3600)
    elif args.label or args.name or args.scopes:
        parser.error("labels, --name and --scopes are only for token commands")
    elif (args.command == "auth") != bool(args.action):
        parser.error("use auth code or auth revoke; other commands take no action")
    elif args.command == "auth" and args.action not in ("code", "revoke"):
        parser.error("use auth code or auth revoke")
    if args.state_dir is None:
        args.state_dir = default_state_dir(args.command)
    if args.scope and args.command != "stdio":
        parser.error("--scope is only for stdio; HTTP scopes are granted during OAuth consent")
    if args.clients is not None and args.command != "setup":
        parser.error("--clients is only for setup")
    if args.managed and args.command != "http":
        parser.error("--managed is only for an Orc-owned HTTP process")
    if args.lan and args.command != "http":
        parser.error("--lan is only for http")
    if args.host != "127.0.0.1" or args.ssl_certfile or args.ssl_keyfile:
        if args.command != "http":
            parser.error("--host and TLS options are only for http")
    try:
        addr = ip_address(args.host)
        loopback = addr.is_loopback
        mapped = addr.ipv4_mapped if addr.version == 6 and addr.ipv4_mapped else addr
        lan_ip = not mapped.is_multicast and not mapped.is_unspecified and (
            mapped.is_private or mapped.is_loopback or mapped.is_link_local)
    except ValueError:
        parser.error("--host must be an IPv4 or IPv6 address")
    if bool(args.ssl_certfile) != bool(args.ssl_keyfile):
        parser.error("--ssl-certfile and --ssl-keyfile must be supplied together")
    if args.lan and (args.ssl_certfile or not lan_ip):
        parser.error("--lan requires plain HTTP on a private or loopback IP address")
    if not args.lan and not loopback and not args.ssl_certfile:
        parser.error("network listeners require --ssl-certfile and --ssl-keyfile, or pass --lan for local network access")
    if args.ssl_certfile and not (args.public_url or "").startswith("https://"):
        parser.error("TLS listeners require an HTTPS --public-url matching the certificate")
    if args.managed:
        if args.lan and (not lan_ip or args.ssl_certfile):
            parser.error("managed LAN HTTP listeners must use plain HTTP on a private or loopback IP")
        if not args.lan and (not loopback or args.ssl_certfile):
            parser.error("managed HTTP listeners must use plain HTTP on loopback behind Orc Connect")
    return args


def default_state_dir(command):
    root = Path.home() / ".orc/mcp"
    if command == "token":
        try:
            network = json.loads((root / "network.json").read_text())
        except (OSError, ValueError, TypeError):
            network = {}
        if isinstance(network, dict) and network.get("mode") == "lan" and network.get("enabled"):
            return root / "lan"
        try:
            host = json.loads((Path.home() / ".orc/connect/local.json").read_text())["registration"]["host"]
        except (OSError, ValueError, KeyError, TypeError):
            host = None
        if isinstance(host, str) and re.fullmatch(r"[a-f0-9]{32}", host):
            return root / "connect" / ("mcp-" + host + ".orc.tools")
    return root


def token_command(args, state_dir):
    from mcp_auth import create_static_token, list_static_tokens, revoke_static_token
    database = state_dir.resolve() / "oauth.sqlite3"
    if args.action == "create":
        expires = None if args.expires_seconds is None else int(time.time()) + args.expires_seconds
        scopes = [scope.strip() for scope in args.scopes.split(",") if scope.strip()]
        directory = private_directory(Path.home() / ".orc/mcp/tokens")
        target = directory / (args.name + ".token")
        if target.exists():
            raise ValueError(f"{target} already exists; remove it before creating a token with this name")
        token = create_static_token(database, args.name, scopes, expires)
        descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w") as stream:
            stream.write(token + "\n")
        print(f"Token saved to {target}")
        print("Send it as Authorization: Bearer <token> to this machine's /mcp endpoint.")
    elif args.action == "list":
        stamp = lambda value: time.strftime("%Y-%m-%d %H:%M", time.localtime(value)) if value else "-"
        rows = list_static_tokens(database)
        if not rows:
            print("No static tokens.")
        for row in rows:
            state = "revoked" if row["revoked"] else ("expired" if row["expires"] and row["expires"] <= time.time() else "active")
            print(f"{row['name']}\t{','.join(row['scopes'])}\tcreated {stamp(row['created'])}\t"
                  f"expires {stamp(row['expires']) if row['expires'] else 'never'}\tlast used {stamp(row['last_used'])}\t{state}")
    else:
        if not revoke_static_token(database, args.label):
            raise ValueError(f"No active token named {args.label}")
        token_file = Path.home() / ".orc/mcp/tokens" / (args.label + ".token")
        token_file.unlink(missing_ok=True)
        print(f"Token {args.label} revoked.")
    return 0


def owner_code_command(args):
    if args.managed:
        return None
    state_dir = args.state_dir.expanduser().absolute()
    if state_dir == Path.home() / ".orc/mcp":
        return "orc-mcp auth code"
    if state_dir.is_relative_to(Path.home()):
        state_dir = "~/" + str(state_dir.relative_to(Path.home()))
    return f"orc-mcp auth code --state-dir {state_dir}"


def ensure_sdk(state_dir):
    try:
        if version("mcp") == SDK_VERSION:
            return
    except PackageNotFoundError:
        pass
    for environment in (state_dir / "venv", Path.home() / ".orc/mcp/venv"):
        python = environment / "bin/python"
        if python.is_file():
            if Path(sys.prefix).resolve() != environment.resolve():
                os.execv(str(python), [str(python), sys.argv[0], *sys.argv[1:]])
            break
    raise BridgeError("MCP dependencies are unavailable. Run orc-mcp setup first.")


def stale_registration(described):
    """Whether a client's saved Orc server runs an ``orc-mcp`` that is gone,
    such as core's ``bin/orc-mcp`` from before the MCP server plugin."""
    commands = re.findall(r"(?<![\w/.~-])(/\S*/orc-mcp)(?![\w.-])", described)
    return bool(commands) and not any(os.path.exists(command) for command in commands)


def setup_clients(args):
    choice = args.clients
    if choice is None:
        if sys.stdin.isatty():
            while choice not in ("codex", "claude", "both", "none"):
                try:
                    choice = input("Install Orc MCP for codex, claude, both, or none [none]: ").strip().lower() or "none"
                except EOFError:
                    choice = "none"
        else:
            choice = "none"
            print("To register a client, run orc-mcp setup --clients codex, claude, or both.")
    clients = ("codex", "claude") if choice in ("auto", "both") else (() if choice == "none" else (choice,))
    server = [os.path.abspath(sys.argv[0]), "stdio", "--state-dir", str(args.state_dir.expanduser().absolute()),
              "--orc-port", str(args.orc_port), "--bridge-token-file", str(args.bridge_token_file.expanduser().absolute())]
    failed = False
    for client in clients:
        executable = shutil.which(client)
        if not executable:
            print(f"{client}: CLI not found; install it and run orc-mcp setup --clients {client}.")
            failed = failed or choice != "auto"
            continue
        existing = subprocess.run([executable, "mcp", "get", "orc"], capture_output=True, text=True)
        if existing.returncode == 0:
            if not stale_registration(existing.stdout):
                print(f"{client}: kept existing Orc MCP registration.")
                continue
            remove = [executable, "mcp", "remove", "orc", *(["--scope", "user"] if client == "claude" else [])]
            if subprocess.run(remove, capture_output=True, text=True).returncode:
                print(f"{client}: could not replace the Orc MCP registration for a missing orc-mcp; "
                      f"remove it with {client} mcp remove orc and retry.", file=sys.stderr)
                failed = True
                continue
            print(f"{client}: replacing an Orc MCP registration whose orc-mcp no longer exists.")
        command = [executable, "mcp", "add"]
        if client == "claude":
            command += ["--scope", "user", "--transport", "stdio"]
        result = subprocess.run([*command, "orc", "--", *server])
        if result.returncode:
            print(f"{client}: registration failed; retry orc-mcp setup --clients {client}.", file=sys.stderr)
            failed = True
        else:
            print(f"{client}: Orc MCP installed. Restart the client's MCP connection.")
    return 1 if failed else 0


def main(argv=None):
    args = arguments(argv)
    try:
        state_dir = private_directory(args.state_dir)
        if args.command == "setup":
            venv.EnvBuilder(with_pip=True).create(state_dir / "venv")
            requirements = Path(__file__).resolve().parent / "requirements.txt"
            # Every reinstall lists each satisfied requirement, so pip's output
            # only reaches the installer when it explains a failure.
            result = subprocess.run([str(state_dir / "venv/bin/python"), "-m", "pip", "install",
                                     "--disable-pip-version-check", "-r", str(requirements)],
                                    capture_output=True, text=True)
            if result.returncode:
                sys.stderr.write(result.stdout + result.stderr)
                return result.returncode
            print("MCP dependencies installed. Use orc-mcp for stdio or orc-mcp http for OAuth HTTP.")
            return setup_clients(args)
        ensure_sdk(state_dir)
        if args.managed:
            def stop_with_owner():
                # Raw reads avoid holding stdin's buffered lock during interpreter shutdown.
                while os.read(sys.stdin.fileno(), 1024):
                    pass
                os._exit(0)
            threading.Thread(target=stop_with_owner, daemon=True).start()
        if args.command == "token":
            return token_command(args, state_dir)
        if args.command == "auth":
            from mcp_auth import create_pairing_code, revoke_all
            if args.action == "code":
                print(create_pairing_code(state_dir / "oauth.sqlite3"))
            else:
                revoke_all(state_dir / "oauth.sqlite3")
                print("MCP OAuth grants revoked.")
            return 0
        local_token(args.bridge_token_file, create=True)
        bridge = OrcBridge(args.orc_port, args.bridge_token_file)
        if args.command == "stdio":
            import anyio
            from mcp_runtime import run_stdio
            anyio.run(run_stdio, bridge, args.scope or list(SCOPES))
        else:
            import uvicorn
            from mcp_auth import OrcOAuthProvider
            from mcp_runtime import create_http_app, public_origin
            origin_host = "[%s]" % args.host if ":" in args.host else args.host
            origin = public_origin(args.public_url or "http://%s:%d" % (origin_host, args.port), allow_lan=args.lan)
            provider = OrcOAuthProvider(state_dir / "oauth.sqlite3", origin, origin + "/mcp",
                                        owner_code_command=owner_code_command(args), allow_lan=args.lan)
            app = create_http_app(bridge, provider, origin, allow_lan=args.lan)
            uvicorn.run(app, host=args.host, port=args.port, proxy_headers=False, access_log=False,
                        ssl_certfile=args.ssl_certfile, ssl_keyfile=args.ssl_keyfile)
        return 0
    except (BridgeError, ValueError, OSError) as exc:
        print("orc-mcp: " + str(exc), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0
