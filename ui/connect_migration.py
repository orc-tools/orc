"""Retire only saved, exact Orc routes on upgrade. Never reset other services."""
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import cloud_worker

CHANNELS = {
    "phone": {"port": 8443, "backend": 4175},
    "mcp": {"port": 443, "backend": 4174},
    "share": {"port": 10000, "backend": 4190},
}


class AccessError(ValueError):
    pass


class ReadinessError(AccessError):
    """The daemon or local listener may still be starting."""


def executable():
    candidates = [shutil.which("tailscale"), "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
                  "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale"]
    for path in candidates:
        if path and os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    raise AccessError("Cannot verify old routes here. No saved settings changed.")


def command(*args):
    try:
        result = subprocess.run([executable(), *args], capture_output=True, text=True,
                                stdin=subprocess.DEVNULL, timeout=12)
    except subprocess.TimeoutExpired as exc:
        output = exc.stdout or exc.stderr or b""
        if isinstance(output, bytes):
            output = output.decode("utf-8", "replace")
        raise ReadinessError("Tailscale needs attention. " + output[-1800:] +
                             " Open Tailscale, complete any HTTPS approval, then retry.") from exc
    except OSError as exc:
        raise ReadinessError("Could not run Tailscale: " + str(exc)) from exc
    if result.returncode:
        raise ReadinessError((result.stderr or result.stdout or "Tailscale command failed.").strip()[-2000:])
    return result.stdout


def command_json(*args):
    try:
        value = json.loads(command(*args))
    except json.JSONDecodeError as exc:
        raise AccessError("Tailscale returned invalid status. Update Tailscale and retry.") from exc
    if value is None and args == ("serve", "status", "--json"):
        return {}
    if not isinstance(value, dict):
        raise AccessError("Tailscale returned invalid status.")
    return value


def route_state(config, host, spec):
    if not isinstance(config, dict):
        raise AccessError("Unrecognised Tailscale routing configuration; no routes were changed.")
    port = str(spec["port"])
    key = host + ":" + port
    target = "http://127.0.0.1:%d" % spec["backend"]
    tcp, web, funnel = (config.get(name) or {} for name in ("TCP", "Web", "AllowFunnel"))
    foreground = config.get("Foreground") or {}
    if not all(isinstance(value, dict) for value in (tcp, web, funnel, foreground)):
        raise AccessError("Unrecognised Tailscale routing configuration; no routes were changed.")
    if any(route_state(child, host, spec) != "absent" for child in foreground.values()):
        return "conflict"
    port_web = {name: value for name, value in web.items() if name.endswith(":" + port)}
    port_funnel = {name: value for name, value in funnel.items() if name.endswith(":" + port) and value}
    if port not in tcp and not port_web and not port_funnel:
        return "absent"
    if tcp.get(port) == {"HTTPS": True} and port_web == {key: {"Handlers": {"/": {"Proxy": target}}}}:
        if not port_funnel:
            return "private"
        if port_funnel == {key: True}:
            return "public"
    return "conflict"


def remove_route(host, spec, route):
    port = "--https=%d" % spec["port"]
    if route == "public":
        command("funnel", port, "off")
        route = route_state(command_json("serve", "status", "--json"), host, spec)
    if route == "private":
        command("serve", port, "off")
        route = route_state(command_json("serve", "status", "--json"), host, spec)
    return route


def retire(root):
    """Keep failed or conflicting entries for the next startup."""
    for name in ("tailscale", "tailscale-forwards"):
        path = Path(root) / (name + ".json")
        if not path.is_file():
            continue
        saved = json.loads(path.read_text())
        if not isinstance(saved, dict):
            raise AccessError("Unrecognized legacy settings.")
        forwards = name.endswith("forwards")
        routes = saved.get("routes", {}) if forwards else saved
        if not isinstance(routes, dict):
            raise AccessError("Unrecognized legacy routes.")
        for key, entry in list(routes.items()):
            if not isinstance(entry, dict):
                continue
            host = entry.get("host")
            if not isinstance(host, str) or not re.fullmatch(r"[a-z0-9][a-z0-9.-]*\.ts\.net", host):
                continue
            if forwards:
                if (not key.isdigit() or not 1 <= int(key) <= 65535 or type(entry.get("backend")) is not int
                        or entry["backend"] < 1024 or entry["backend"] in range(4173, 4191)):
                    continue
                spec = {"port": int(key), "backend": entry["backend"]}
                expected = "private"
            elif key in CHANNELS and entry.get("owned") is True:
                spec = CHANNELS[key]
                expected = "public" if entry.get("public", key == "share") else "private"
            else:
                continue
            state = route_state(command_json("serve", "status", "--json"), host, spec)
            if state == expected:
                state = remove_route(host, spec, state)
            if state == "absent":
                routes.pop(key)
                cloud_worker.write_json(path, saved)
