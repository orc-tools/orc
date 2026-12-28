"""The user's current Linear sprint, whichever team they are in.

Nobody sets their team up. Each person's key belongs to them, and Linear knows
which teams they are in and what is on their plate, so the team is the one
whose running sprint holds most of their open issues. They can pick another.
"""
from __future__ import annotations

from collections import Counter
import re

from . import campaign_store, linear_client

TEAMS_QUERY = """query ProjectSprintTeams {
  viewer {
    id
    teams(first: 50) { nodes { id key name activeCycle { id } } }
    assignedIssues(first: 100, filter: {state: {type: {nin: ["completed", "canceled", "duplicate"]}}}) {
      nodes { team { id } cycle { id } }
    }
  }
}"""

SPRINT_QUERY = """query ProjectSprint($team: String!) {
  team(id: $team) {
    states(first: 50) { nodes { id name type position } }
    activeCycle {
      number
      name
      startsAt
      endsAt
      issues(first: 150) {
        nodes {
          identifier
          title
          url
          priority
          estimate
          sortOrder
          state { id name type }
          assignee { id name }
          project { name }
          inverseRelations(first: 5) { nodes { type issue { identifier state { type } } } }
        }
      }
    }
  }
}"""

ORDER = ("triage", "backlog", "unstarted", "started", "completed")
CLOSED = ("completed", "canceled", "duplicate")
# Columns a sprint always shows. The others show once they hold an issue.
ALWAYS = ("unstarted", "started", "completed")
# A started state that waits on someone else is not something to pick up.
WAITING = re.compile(r"\b(?:review|qa|test|testing|verify|staging|deploy|merge|release|ship|blocked|hold)\b", re.I)
PRIORITIES = {1: "urgent", 2: "high priority"}
NEXT_MAX = 5


def _nodes(value) -> list[dict]:
    rows = value.get("nodes") if isinstance(value, dict) else None
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def choose_team(viewer, wanted="") -> dict | None:
    """The team whose sprint to show: the one they picked, else the one whose
    running sprint, then whose backlog, holds most of their open issues."""
    teams = _nodes(viewer.get("teams"))
    picked = next((team for team in teams if wanted and team["key"].lower() == wanted.lower()), None)
    if picked or not teams:
        return picked
    cycles = {(team.get("activeCycle") or {}).get("id") for team in teams} - {None}
    mine, sprint = Counter(), Counter()
    for issue in _nodes(viewer.get("assignedIssues")):
        team = (issue.get("team") or {}).get("id")
        mine[team] += 1
        sprint[team] += (issue.get("cycle") or {}).get("id") in cycles
    # max() keeps the first of equals, which is Linear's own order.
    return max(teams, key=lambda team: (bool(team.get("activeCycle")), sprint[team["id"]], mine[team["id"]]))


def _issue(node, viewer) -> dict:
    state, assignee = node.get("state") or {}, node.get("assignee") or {}
    blockers = [(row.get("issue") or {}) for row in _nodes(node.get("inverseRelations")) if row.get("type") == "blocks"]
    return {
        "id": str(node.get("identifier") or ""), "title": str(node.get("title") or ""), "url": str(node.get("url") or ""),
        "priority": int(node.get("priority") or 0), "estimate": node.get("estimate"),
        "assignee": str(assignee.get("name") or ""), "mine": bool(assignee) and assignee.get("id") == viewer,
        "project": str((node.get("project") or {}).get("name") or ""),
        "state": str(state.get("name") or ""), "type": str(state.get("type") or ""), "stateId": state.get("id"),
        "blockedBy": [str(row.get("identifier") or "") for row in blockers
                      if (row.get("state") or {}).get("type") not in CLOSED],
        "order": node.get("sortOrder") or 0,
    }


def up_next(issues) -> list[dict]:
    """What to pick up, best first: what they already started, then theirs,
    then what nobody has, by priority. A blocked issue waits, and so does one
    that is with a reviewer."""
    ranked = []
    for issue in issues:
        started = issue["type"] == "started"
        if (issue["type"] in CLOSED or issue["blockedBy"] or not (issue["mine"] or not issue["assignee"])
                or (started and (not issue["mine"] or WAITING.search(issue["state"])))):
            continue
        group = 0 if started else 1 if issue["mine"] else 2
        why = ("You started this", "Yours", "Nobody has it yet")[group]
        urgency = PRIORITIES.get(issue["priority"])
        # Linear counts 1 as urgent and 0 as no priority.
        ranked.append(((group, issue["priority"] or 5, issue["order"]), {**issue, "why": "%s, %s" % (why, urgency) if urgency else why}))
    return [issue for _key, issue in sorted(ranked, key=lambda row: row[0])][:NEXT_MAX]


def shape(viewer, team, found) -> dict:
    """The sprint as the page shows it."""
    cycle = found.get("activeCycle") if isinstance(found, dict) else None
    result = {"team": {"key": team["key"], "name": team["name"]},
              "teams": [{"key": row["key"], "name": row["name"]} for row in _nodes(viewer.get("teams"))]}
    if not isinstance(cycle, dict):
        return {**result, "name": "", "startsAt": None, "endsAt": None, "done": 0, "total": 0, "columns": [], "next": []}
    issues = [_issue(node, viewer.get("id")) for node in _nodes(cycle.get("issues"))]
    issues = [issue for issue in issues if issue["type"] in ORDER]
    states = sorted((state for state in _nodes(found.get("states")) if state.get("type") in ORDER),
                    key=lambda state: (ORDER.index(state["type"]), state.get("position") or 0))
    columns = [{"name": state["name"], "type": state["type"], "issues": [
        issue for issue in sorted(issues, key=lambda issue: (not issue["mine"], issue["priority"] or 5, issue["order"]))
        if issue["stateId"] == state["id"]]} for state in states]
    next_up = up_next(issues)
    hide = lambda issue: {key: value for key, value in issue.items() if key not in ("stateId", "order", "type")}
    return {**result, "name": str(cycle.get("name") or "") or "Sprint %d" % int(cycle.get("number") or 0),
            "startsAt": cycle.get("startsAt"), "endsAt": cycle.get("endsAt"),
            "done": sum(issue["type"] == "completed" for issue in issues), "total": len(issues),
            "columns": [{**column, "issues": [hide(issue) for issue in column["issues"]]}
                        for column in columns if column["issues"] or column["type"] in ALWAYS],
            "next": [hide(issue) for issue in next_up]}


def read(token, wanted="", *, timeout=12) -> dict:
    """The sprint of the team they picked, or of the one Linear says is theirs."""
    viewer = linear_client._graphql(token, TEAMS_QUERY, timeout=timeout).get("viewer") or {}
    team = choose_team(viewer, wanted)
    if team is None:
        raise campaign_store.CampaignError(404, "Linear lists no team for you%s." % (" called " + wanted if wanted else ""), "no_team")
    found = linear_client._graphql(token, SPRINT_QUERY, {"team": team["id"]}, timeout=timeout).get("team") or {}
    return shape(viewer, team, found)
