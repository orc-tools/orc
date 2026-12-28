"""The servers of the MCP client for the rest of Orc: one list, one sign-in,
and one way to call a tool.

Slack's, Linear's and Figma's own servers are left to their Orc integrations.
Orc reads and writes there itself and asks before it writes, which their tools
would get around. A run's step can still wait for a sign-in to one (sign_ins).
"""
from __future__ import annotations

import functools
import hashlib
import urllib.parse

import keychain_secrets
import mcp_oauth

from .servers import UNAVAILABLE, StoreError, address

ORCS_OWN = ("slack.com", "linear.app", "figma.com")
# Where Figma's desktop app serves the same tools.
FIGMA_APP = {"127.0.0.1:3845", "localhost:3845", "[::1]:3845"}
# The connections made here belong to no place on the screen.
TAB = "plugins"


class ToolError(ValueError):
    """Why a server gave nothing to go on with, worded for the person.
    ``unanswered`` says that a tool may have run all the same, and
    ``signed_out`` that the server wants a new sign-in first."""

    def __init__(self, message: str, *, unanswered: bool = False, signed_out: bool = False):
        super().__init__(message)
        self.unanswered, self.signed_out = unanswered, signed_out


def left_out(url: str) -> bool:
    parts = urllib.parse.urlsplit(url)
    host = (parts.hostname or "").rstrip(".")
    return parts.netloc.lower() in FIGMA_APP or any(host == own or host.endswith("." + own) for own in ORCS_OWN)


class Tools:
    def __init__(self, service):
        self.service = service

    def _places(self, every: bool = False) -> dict[str, dict]:
        """Each server the MCP client lists by an ID that stays the same when
        an agent renames it, with where the page has it, Global before a
        project, and every name it has there. The ID says nothing of the
        address, which can hold a key. ``every`` keeps the ones left out."""
        found: dict = {}
        for project in self.service.projects.shown():
            for target in self.service.targets(project):
                if target["transport"] == "http" and (every or not left_out(target["url"])):
                    server_id = hashlib.sha256(address(target["url"]).encode()).hexdigest()[:10]
                    found.setdefault(server_id, {"project": project, "target": target, "names": []})["names"].append(target["name"])
        return found

    def servers(self) -> list[dict]:
        """The servers to pick from, by name. Two with one name also say where they are."""
        rows = [{"id": server_id, "name": place["target"]["name"], "host": urllib.parse.urlsplit(place["target"]["url"]).netloc.lower()}
                for server_id, place in self._places().items()]
        names = [row["name"].casefold() for row in rows]
        return sorted(({**row, "name": "%s (%s)" % (row["name"], row["host"])} if names.count(row["name"].casefold()) > 1 else row
                       for row in rows), key=lambda row: row["name"].casefold())

    def signed_in(self, server_id: str) -> bool:
        """Whether Orc has something to show the server when it asks who this is: its own sign-in, or a header."""
        place = self._places().get(server_id)
        return place is not None and (self._sends_header(place) or self._tokens(place) is not None)

    def _sends_header(self, place: dict) -> bool:
        entry = place["target"]["entry"]
        return bool(place["target"]["values"] or entry and self.service.store.header_values(entry["id"]))

    def _tokens(self, place: dict) -> dict | None:
        entry = place["target"]["entry"]
        return self.service.store.tokens(entry["id"], entry) if entry else None

    def sign_ins(self) -> list[dict]:
        """Every server on the screen, for a run's step that waits until Orc is signed in to one (ui/sign_ins.py)."""
        return [{"connection": place["target"]["url"], "name": place["names"][0], "names": place["names"],
                 "pages": ("MCP client", "Plugins, MCP client"), "needs_page": left_out(place["target"]["url"]),
                 "signed_in": functools.partial(self._works, place)}
                for place in self._places(every=True).values()]

    def _works(self, place: dict) -> bool:
        """Whether Orc's sign-in to a server works now. Tokens that ran out are renewed first, and then the server has
        to answer: it may have dropped them since, and anyone can have typed a header."""
        ready = self._sends_header(place) if self._tokens(place) is None \
            else not mcp_oauth.expired(self.service.store.fresh_tokens(place["target"]["entry"]["id"]))
        try:
            return ready and bool(self._ask(place, {"action": "list", "what": "tools"}))
        except ToolError:
            return False

    def ask(self, server_id: str, data: dict) -> dict:
        place = self._places().get(server_id)
        if place is None:
            raise ToolError("That server is no longer in MCP client.")
        return self._ask(place, data)

    def _ask(self, place: dict, data: dict) -> dict:
        name = place["target"]["name"]
        if not self.service.context.get("allow_network", False):
            raise ToolError("The MCP client is unavailable in this preview.")
        try:
            target = self.service.callable_target(place["project"], place["target"]["id"])
            status, body = self.service.request(place["project"], target, data, TAB)
        except (StoreError, mcp_oauth.OAuthError) as error:
            raise ToolError("%s could not be reached: %s" % (name, error)) from None
        except (keychain_secrets.SecretError, OSError):
            raise ToolError(UNAVAILABLE) from None
        if body.get("signIn"):
            raise ToolError("Sign in to %s in MCP client." % name, signed_out=True)
        if status != 200:
            raise ToolError("%s could not be reached: %s" % (name, body["error"]), unanswered=body.get("unanswered") is True)
        if not body["ok"]:
            raise ToolError("%s said: %s" % (name, body["error"]["message"].strip() or "error %d" % body["error"]["code"]))
        return body

    def offers(self, server_id: str) -> list[dict]:
        """The tools the server lists, asked now: what one says of itself can change."""
        return [tool for tool in self.ask(server_id, {"action": "list", "what": "tools"})["items"]
                if isinstance(tool, dict) and isinstance(tool.get("name"), str)]

    def call(self, server_id: str, tool: str, arguments: dict) -> dict:
        """What a tool answered, as MCP has it."""
        result = self.ask(server_id, {"action": "call", "tool": tool, "arguments": arguments})["result"]
        return result if isinstance(result, dict) else {}
