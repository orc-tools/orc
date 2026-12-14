"""Fixed Datadog sites and read-only queries. MCP text is evidence, never a count."""
from __future__ import annotations

import http.client
import json
import re
import time
from datetime import datetime, timezone
from urllib.parse import urlencode

import mcp_client

SITES = ("datadoghq.com", "datadoghq.eu", "us3.datadoghq.com", "us5.datadoghq.com",
         "ap1.datadoghq.com", "ap2.datadoghq.com", "uk1.datadoghq.com")
WEEK = 7 * 86400
OPERATIONS = ("rack.request", "rails.request", "rails.action_controller", "sidekiq.job")
TAG = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}")
READS = {
    "issues": "search_datadog_error_tracking_issues",
    "monitors": "search_datadog_events",
    "spans": "search_datadog_spans",
    "logs": "search_datadog_logs",
}
MAX_BYTES = 24 * 1024 * 1024


class Unavailable(Exception):
    """A safe message for the dashboard, without response bodies or credentials."""


def iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat().replace("+00:00", "Z")


def tags(values):
    return {k: v for s in values if isinstance(s, str) for k, sep, v in [s.partition(":")] if sep}


def tool_args(schema, query, start, end):
    # Only send fields the negotiated server supports. Never drop the service filter.
    fields = schema.get("properties", {})
    key = next((k for k in ("query", "search_query", "filter_query") if k in fields), None)
    if not key:
        raise Unavailable("Datadog MCP did not offer a scoped search.")
    args = {key: query}
    for names, stamp in [(("from", "from_time", "start_time", "from_ts"), start),
                         (("to", "to_time", "end_time", "to_ts"), end)]:
        for name in names:
            if name in fields:
                field = fields[name]
                numeric = field.get("type") in ("integer", "number")
                scale = 1000 if "millisecond" in field.get("description", "").lower() else 1
                args[name] = int(stamp * scale) if numeric else iso(stamp)
                break
    if "limit" in fields:
        args["limit"] = 10
    if set(schema.get("required", [])) - set(args):
        raise Unavailable("Datadog MCP requires different search fields.")
    return args


def evidence(result):
    """Keep the text for the local, on-demand inspector only."""
    if not isinstance(result, dict) or result.get("isError"):
        raise Unavailable("Datadog declined the MCP search. Check token scopes.")
    data = result.get("structuredContent")
    lines = [item["text"] for item in result.get("content", [])
             if isinstance(item, dict) and isinstance(item.get("text"), str)]
    text = json.dumps(data, indent=2) if data is not None else "\n".join(lines)
    if not text:
        raise Unavailable("Datadog returned no readable evidence.")
    return text[:6000] + ("\n…" if len(text) > 6000 else "")


class Datadog:
    def __init__(self, config, token, active, now=None):
        self.config = config
        self.active = active
        self.now = int(time.time() if now is None else now)
        site = config["site"]
        if site not in SITES:
            raise Unavailable("Choose a supported Datadog site.")
        self.headers = {"Authorization": "Bearer " + token}
        self.mcp = mcp_client.Connection("https://mcp.%s/v1/mcp?toolsets=core,error-tracking" % site,
                                         self.headers, timeout=12)
        self.schemas = None

    @property
    def scope(self):
        return "service:%s env:%s" % (self.config["service"], self.config["env"])

    def close(self):
        self.mcp.close()

    def _check(self):
        if not self.active():
            raise Unavailable("The watch stopped.")

    def search(self, kind, query, since):
        self._check()
        name = READS[kind]
        try:
            if self.schemas is None:
                self.schemas = {}
                tools = self.mcp.list_all("tools/list", "tools")["items"]
                self.schemas = {t["name"]: t.get("inputSchema", {}) for t in tools if t.get("name") in READS.values()}
            if name not in self.schemas:
                raise Unavailable("Check MCP access to " + name + ".")
            schema = self.schemas[name]
            args = tool_args(schema, query, since, self.now)
            self._check()
            answer = self.mcp.request("tools/call", {"name": name, "arguments": args},
                                      headers=mcp_client.param_headers(schema, args))
            return evidence(answer["result"])
        except (mcp_client.TransportError, mcp_client.McpError, ValueError, TypeError, KeyError):
            raise Unavailable("Datadog MCP could not search %s. Check the connection and token scopes." % kind) from None

    def request(self, path, body=None):
        self._check()
        conn = http.client.HTTPSConnection("api." + self.config["site"], timeout=15)
        try:
            conn.request("GET" if body is None else "POST", path, json.dumps(body) if body else None,
                         {**self.headers, "Content-Type": "application/json", "Accept": "application/json"})
            response = conn.getresponse()
            if response.status in (401, 403):
                raise Unavailable("Datadog denied access. Check the site, token expiry and read scopes.")
            if response.status == 429:
                raise Unavailable("Datadog rate limit reached. Orc will try again on the next check.")
            if response.status != 200:
                raise Unavailable("Datadog returned HTTP %d. Check the service and operation." % response.status)
            data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise Unavailable("Too many results. Narrow the watch to a resource.")
            value = json.loads(data)
            if not isinstance(value, dict):
                raise ValueError()
            return value
        except (OSError, http.client.HTTPException, ValueError):
            raise Unavailable("Datadog did not return a usable response. Check your connection.") from None
        finally:
            conn.close()

    def discover(self):
        """Only read tag groups with traffic. The local project list never leaves Orc."""
        for operation in OPERATIONS:
            groups = self.counters(operation, "hits", "*", "service,env,version", 86400)
            for item in groups:
                labels = tags(item.get("tag_set") or item.get("scope", "").split(","))
                service, env = labels.get("service", ""), labels.get("env", "")
                if not TAG.fullmatch(service) or not TAG.fullmatch(env):
                    continue
                if any(value and value > 0 for _, value in item["pointlist"]):
                    yield service, env, operation, labels.get("version", "")

    def metrics(self, suffix, *, releases=False):
        # APM counters include requests without retained traces. Search results are samples.
        c = self.config
        scope = "service:%s,env:%s" % (c["service"], c["env"])
        if c.get("resource") and not releases:
            scope += ",resource_name:" + c["resource"]
        group = "version" if releases else "version,resource_name"
        return self.counters(c["operation"], suffix, scope, group, 3600)

    def counters(self, operation, suffix, scope, group, rollup):
        query = ("sum:trace.%s.%s{%s} by {%s}.rollup(sum,%d).as_count()"
                 % (operation, suffix, scope, group, rollup))
        data = self.request("/api/v1/query?" + urlencode({"from": self.now - WEEK, "to": self.now, "query": query}))
        if data.get("status") != "ok" or not isinstance(data.get("series"), list) or data.get("error"):
            raise Unavailable("Datadog could not read the APM %s counter." % suffix)
        return data["series"]

    def samples(self):
        query = self.scope + " operation_name:" + self.config["operation"] + " status:error"
        if self.config.get("resource"):
            query += ' resource_name:"%s"' % self.config["resource"]
        data = self.request("/api/v2/spans/events/search", {"data": {"type": "search_request", "attributes": {
            "filter": {"query": query, "from": iso(self.now - WEEK), "to": iso(self.now)},
            "page": {"limit": 200}, "sort": "-timestamp"}}})
        if (not isinstance(data.get("data"), list) or data.get("meta", {}).get("status") == "timeout"
                or data.get("meta", {}).get("warnings")):
            raise Unavailable("Datadog did not return complete span data.")
        return [item["attributes"] for item in data["data"]]

    def searches(self, queries, since):
        answers = {}
        for kind, query in queries.items():
            try:
                answers[kind] = {"text": self.search(kind, query, since)}
            except Unavailable as exc:
                answers[kind] = {"error": str(exc)}
        return answers

    def context(self):
        return self.searches({"monitors": "sources:alert tags:service:%s tags:env:%s" %
                              (self.config["service"], self.config["env"]), "issues": self.scope},
                             self.now - WEEK)

    def inspect(self, row):
        """Fetch fresh read-only context when someone opens a particular investigation."""
        sample = row.get("sample", {})
        trace = sample.get("trace")
        query = self.scope
        if trace and re.fullmatch("[a-fA-F0-9]{1,32}", trace):
            query += " trace_id:" + trace
        else:
            query += " status:error operation_name:" + self.config["operation"]
            if re.fullmatch(r"[\w:./# -]+", row["resource"]):
                query += ' resource_name:"%s"' % row["resource"]
        queries = {"spans": query}
        if trace:
            queries["logs"] = self.scope + " trace_id:" + trace
        return self.searches(queries, self.now - WEEK)
