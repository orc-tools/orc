"""Consume the enabled local Rails provider. Only account identities cross the UI boundary."""
import hashlib
import http.client
import json
from pathlib import Path
import re
import socket
import ssl
from urllib.parse import urlencode, urlsplit

from . import store


class Unavailable(ValueError):
    pass


def key(email):
    return hashlib.sha256(email.lower().encode()).hexdigest()


def eligible(context, meta, app):
    tree = meta.get("worktree") or {}
    return bool(not context.get("is_preview", lambda: False)()
                and tree.get("adapter") == "devd" and tree.get("devdRepo") == "rails"
                and (tree.get("devd") or {}).get("id")
                and meta.get("mainRepoPath") and app.get("state") == "running"
                and app.get("url") == tree.get("url")
                and re.fullmatch(r"https://[a-z0-9][a-z0-9-]*\.localhost(?::\d{1,5})?/?", app.get("url") or "")
                and context.get("plugin_command", lambda _: None)("orc-devd"))


def request(conn, path, body=None):
    try:
        conn.request("POST" if body else "GET", path, json.dumps(body) if body else None,
                     {"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status == 200:
            data = json.loads(response.read(2**20))
            if isinstance(data, dict):
                return data
    except (OSError, ValueError, http.client.HTTPException):
        pass
    finally:
        conn.close()
    raise Unavailable("Quick login is unavailable. Check the local app and try again.")


def has_team(item):
    return bool(re.fullmatch(r"[a-zA-Z0-9-]{1,63}", item.get("subdomain") or ""))


class Accounts:
    def __init__(self, context, config, run_id, meta, app):
        if not eligible(context, meta, app):
            raise Unavailable("Start this branch's Rails app and enable Quick login.")
        import devd_launch
        tree = meta["worktree"]
        self.url = app["url"].rstrip("/")
        status = request(http.client.HTTPConnection("127.0.0.1", devd_launch.control_port(), timeout=3), "/status")
        if not any(w.get("id") == tree["devd"]["id"] and w.get("repo") == "rails"
                   and w.get("runId") == run_id and w.get("url") == self.url
                   and w.get("running") and w.get("path") and tree.get("path")
                   and Path(w["path"]).resolve() == Path(tree["path"]).resolve()
                   for w in status.get("worktrees", [])):
            raise Unavailable("Quick login could not confirm this branch's running app.")
        self.ca = devd_launch.devd_home() / "ca" / "root.crt"
        project = str(Path(meta["mainRepoPath"]).resolve())
        self.file = store.plugin_dir(config) / "favourites" / (hashlib.sha256(project.encode()).hexdigest() + ".json")

    def call(self, path, body=None):
        host = urlsplit(self.url)
        try:
            tls = ssl.create_default_context(cafile=str(self.ca))
            conn = http.client.HTTPSConnection(host.hostname, host.port, context=tls, timeout=5)
            # Keep TLS hostname verification, but never rely on wildcard localhost DNS.
            conn._create_connection = lambda addr, *args: socket.create_connection(
                ("127.0.0.1", addr[1]), *args)
            return request(conn, "/__orc/quick-login/" + path, body)
        except OSError:
            raise Unavailable("Check the local Rails certificate and try again.") from None

    def lookup(self, query):
        return self.call("accounts?" + urlencode({"q": query})).get("results", [])

    def resolve(self, email):
        if not isinstance(email, str) or not 0 < len(email) <= 100:
            raise Unavailable("Choose a local account.")
        for item in self.lookup(email):
            if item["email"].lower() == email.lower():
                return item
        raise Unavailable("This account is unavailable on this branch.")

    def session(self, account):
        sub = account.get("subdomain")
        if not has_team(account):
            raise Unavailable("Choose an account with a team.")
        data = self.call("session", {"email": account["email"]})
        if any(data.get("account", {}).get(k) != account[k] for k in ("id", "email", "subdomain")):
            raise Unavailable("The account changed. Choose it again.")
        return self.url.replace("https://", f"https://{sub.lower()}."), data["location"]

    def favourites(self):
        return store.read_json(self.file, {})

    def save(self, email, label):
        if label is not None and (not isinstance(label, str) or len(label) > 60):
            raise Unavailable("Use a label of up to 60 characters.")
        if not isinstance(email, str):
            raise Unavailable("Choose a local account.")
        account = self.resolve(email) if label is not None else None
        with store._LOCK:
            fav = self.favourites()
            if account:
                fav[email.lower()] = label.strip()
            else:
                fav.pop(email.lower(), None)
            store.write_json_atomic(self.file, fav)
        return {"ok": True}

    def list(self, query):
        if not isinstance(query, str) or len(query) > 100:
            raise Unavailable("Search with up to 100 characters.")
        query = query.strip()
        data = self.call("accounts")
        recent = data.get("recent", [])
        default = data.get("default")
        candidates = self.lookup(query) if query else ([default] if default else [])
        known = {a["email"].lower(): a for a in recent + candidates}
        fav = self.favourites()
        for email, label in fav.items():
            if email not in known and (not query or query.lower() in label.lower()):
                try:
                    known[email] = self.resolve(email)
                except Unavailable:
                    continue
        rows = []
        seen = set()
        for email in [*fav, *(a["email"].lower() for a in recent + candidates)]:
            if email in seen or email not in known:
                continue
            seen.add(email)
            item = known[email]
            row = {k: item.get(k) for k in ("name", "email", "team", "admin")}
            row.update(label=fav.get(email), available=has_team(item),
                       recent=item in recent)
            if not query or any(query.lower() in (row[k] or "").lower() for k in ("label", "email", "team", "name")):
                rows.append(row)
        return {"accounts": rows}
