"""The managed MCP process has a separate OAuth store per Connect host."""
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time


class Mcp:
    def __init__(self, root, provider):
        self.root = root
        self.provider = provider
        self.mcp = None
        self.error = None

    def running(self):
        return self.mcp is not None and self.mcp.poll() is None

    def mcp_command(self, public_origin, *args):
        cli = (self.provider() or {}).get("command")
        if cli is None:
            raise ValueError("Enable the MCP server plugin first.")
        python = self.root / "mcp/venv/bin/python"
        state_dir = self.root / "mcp/connect" / public_origin.removeprefix("https://")
        return [str(python) if python.is_file() else sys.executable, str(cli), *args,
                "--state-dir", str(state_dir)]

    def owner_code(self, public_origin):
        try:
            result = subprocess.run(self.mcp_command(public_origin, "auth", "code"), capture_output=True,
                                    text=True, stdin=subprocess.DEVNULL, timeout=20)
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise ValueError("Could not create an owner code: " + str(exc)) from exc
        code = result.stdout.strip()
        if result.returncode or not re.fullmatch(r"[A-Za-z0-9_-]+", code):
            raise ValueError((result.stderr.strip() or "Could not create an owner code.")[-1800:])
        return code

    def start(self, public_origin):
        """Run the listener, keeping why it could not start for the settings page."""
        if self.running():
            return
        try:
            self._launch(public_origin)
        except (ValueError, OSError) as exc:
            self.error = str(exc)
            raise
        self.error = None

    def _launch(self, public_origin):
        address = ("127.0.0.1", 4174)
        # Close the dead child's stdin before replacing its process handle.
        if self.mcp is not None:
            self.stop()
        with socket.socket() as probe:
            # Match the HTTP listener so closing connections from the previous
            # process don't look like a live server occupying the port.
            if os.name == "posix":
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(address)
        with tempfile.TemporaryFile() as errors:
            self.mcp = subprocess.Popen(
                self.mcp_command(public_origin, "http",
                                 "--public-url", public_origin, "--orc-port", "4173",
                                 "--port", str(address[1]), "--managed",
                                 "--bridge-token-file", str(self.root / "mcp/bridge-token")),
                stdin=subprocess.PIPE, stdout=errors, stderr=errors)
            for _ in range(50):
                if self.mcp.poll() is not None:
                    break
                connection = http.client.HTTPConnection("127.0.0.1", address[1], timeout=0.2)
                try:
                    connection.request("GET", "/.well-known/oauth-authorization-server",
                                       headers={"Host": public_origin.removeprefix("https://")})
                    response = connection.getresponse()
                    data = json.loads(response.read(65536))
                    if response.status == 200 and data.get("issuer") == public_origin + "/":
                        time.sleep(0.1)
                        if self.mcp.poll() is None:
                            return
                except (OSError, ValueError, http.client.HTTPException):
                    pass
                finally:
                    connection.close()
                time.sleep(0.1)
            self.stop()
            errors.seek(0)
            detail = errors.read().decode("utf-8", "replace")[-1800:]
            hint = (self.provider() or {}).get("setupHint") or ""
            prefix = "MCP server backend could not start." + (" " + hint if hint else "")
            raise ValueError(prefix + " " + detail)

    def stop(self):
        process, self.mcp = self.mcp, None
        if process:
            try:
                if process.stdin:
                    process.stdin.close()
            except OSError:
                pass
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.terminate()
                try:
                    process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
