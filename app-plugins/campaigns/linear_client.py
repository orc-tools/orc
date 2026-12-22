"""Linear GraphQL & Notion export helpers for Orc Campaigns."""
from __future__ import annotations

import http.client
import json
import re

from .campaign_store import CampaignError

# What Orc reads of one Linear project. `targetDate` is the day Linear plans
# to finish it and `completedAt` the moment it was finished.
PROJECT_FIELDS = """
      id
      name
      description
      url
      state
      progress
      targetDate
      completedAt
      canceledAt
      teams(first: 4) { nodes { name key } }
      issues(first: 50) {
        nodes {
          id
          identifier
          title
          url
          priority
          updatedAt
          state { name type }
          assignee { name }
        }
      }
"""

PROJECTS_QUERY = """query CampaignProjects($first: Int!) {
  projects(first: $first, orderBy: updatedAt) {
    nodes {%s}
  }
}""" % PROJECT_FIELDS

PROJECT_BY_ID_QUERY = """query CampaignProject($id: String!) {
  project(id: $id) {%s}
}""" % PROJECT_FIELDS

# `id` takes an issue's identifier, such as ZER-414, as well as its UUID.
ISSUE_PROJECT_QUERY = """query CampaignIssueProject($id: String!) {
  issue(id: $id) {
    project {%s}
  }
}""" % PROJECT_FIELDS

PROJECT_UPDATE_MUTATION = """mutation CampaignProjectUpdate($input: ProjectUpdateCreateInput!) {
  projectUpdateCreate(input: $input) {
    success
    projectUpdate {
      id
      url
      body
      health
    }
  }
}"""


def _graphql(token: str, query: str, variables: dict | None = None, *, timeout: int = 25) -> dict:
    if not token:
        raise CampaignError(400, "Save LINEAR_API_KEY in Orc's Secrets to connect Linear.", "linear_key_missing")
    client = http.client.HTTPSConnection("api.linear.app", timeout=timeout)
    try:
        body = json.dumps({"query": query, "variables": variables or {}})
        client.request("POST", "/graphql", body, {"Authorization": token, "Content-Type": "application/json"})
        response = client.getresponse()
        raw = response.read()
        if response.status != 200:
            raise CampaignError(502, f"Linear returned HTTP {response.status}. Check LINEAR_API_KEY and network access.", "linear_http")
        payload = json.loads(raw.decode("utf-8", "replace"))
        if payload.get("errors"):
            msg = payload["errors"][0].get("message") or "Linear query failed."
            raise CampaignError(502, msg, "linear_graphql")
        return payload.get("data") or {}
    except CampaignError:
        raise
    except (OSError, ValueError, http.client.HTTPException) as exc:
        raise CampaignError(502, f"Could not reach Linear: {exc}", "linear_network") from exc
    finally:
        client.close()


def _normalize_project(node: dict) -> dict:
    teams = ((node.get("teams") or {}).get("nodes") or [])
    team_name = teams[0].get("name", "") if teams else ""
    team_key = teams[0].get("key", "") if teams else ""
    issues_raw = ((node.get("issues") or {}).get("nodes") or [])
    issues = []
    done = 0
    for item in issues_raw:
        st = item.get("state") or {}
        st_type = str(st.get("type") or "")
        st_name = str(st.get("name") or "")
        if st_type.lower() == "completed" or st_name.lower() in ("done", "completed", "canceled", "cancelled"):
            done += 1
        issues.append({
            "id": str(item.get("id") or ""),
            "identifier": str(item.get("identifier") or ""),
            "title": str(item.get("title") or ""),
            "url": str(item.get("url") or ""),
            "priority": item.get("priority"),
            "updatedAt": str(item.get("updatedAt") or ""),
            "state": st_name,
            "stateType": st_type,
            "assignee": ((item.get("assignee") or {}).get("name") or ""),
        })
    return {
        "projectId": str(node.get("id") or ""),
        "projectName": str(node.get("name") or ""),
        "description": str(node.get("description") or ""),
        "url": str(node.get("url") or ""),
        "state": str(node.get("state") or ""),
        "targetDate": str(node.get("targetDate") or ""),
        "completedAt": str(node.get("completedAt") or node.get("canceledAt") or ""),
        "teamName": team_name,
        "key": team_key,
        "issuesTotal": len(issues),
        "issuesDone": done,
        "issues": issues,
    }


def list_projects(token: str, query: str = "") -> list[dict]:
    data = _graphql(token, PROJECTS_QUERY, {"first": 40})
    nodes = ((data.get("projects") or {}).get("nodes") or [])
    projects = [_normalize_project(node) for node in nodes]
    q = str(query or "").strip().lower()
    if q:
        projects = [
            p for p in projects
            if q in p["projectName"].lower() or q in p["teamName"].lower() or q in p["key"].lower()
        ]
    return projects


def fetch_project(token: str, project_id: str, *, timeout: int = 25) -> dict:
    if not project_id:
        raise CampaignError(400, "Linear project ID is required.", "invalid")
    data = _graphql(token, PROJECT_BY_ID_QUERY, {"id": project_id}, timeout=timeout)
    node = data.get("project")
    if not isinstance(node, dict):
        raise CampaignError(404, "Linear project not found.", "linear_not_found")
    return _normalize_project(node)


def project_for_issue(token: str, identifier: str, *, timeout: int = 25) -> dict | None:
    """The Linear project issue `identifier` belongs to, or None when the
    issue has no project or Linear does not know it."""
    try:
        data = _graphql(token, ISSUE_PROJECT_QUERY, {"id": identifier}, timeout=timeout)
    except CampaignError as error:
        if error.code == "linear_graphql":
            return None
        raise
    node = (data.get("issue") or {}).get("project")
    return _normalize_project(node) if isinstance(node, dict) else None


def post_project_update(token: str, project_id: str, body: str, health: str = "onTrack") -> dict:
    if not project_id:
        raise CampaignError(400, "This campaign has no linked Linear project.", "no_linear_project")
    if not isinstance(body, str) or not body.strip():
        raise CampaignError(400, "Update body cannot be empty.", "invalid")
    if health not in ("onTrack", "atRisk", "offTrack"):
        health = "onTrack"
    data = _graphql(
        token,
        PROJECT_UPDATE_MUTATION,
        {"input": {"projectId": project_id, "body": body.strip(), "health": health}},
    )
    res = data.get("projectUpdateCreate") or {}
    if not res.get("success"):
        raise CampaignError(502, "Linear did not accept the project update.", "linear_mutation_failed")
    return res.get("projectUpdate") or {}


def export_notion_markdown(detail: dict) -> str:
    campaign = detail.get("campaign") or {}
    linear = campaign.get("linear") or {}
    counts = campaign.get("runCounts") or {}
    decisions = detail.get("decisions") or []
    diagrams = detail.get("diagrams") or []
    runs = detail.get("runs") or []
    context_text = (detail.get("context") or "").strip()

    lines = [f"# {campaign.get('name') or 'Campaign'}", ""]
    meta_bits = []
    if linear.get("projectName"):
        team = f" ({linear['teamName']})" if linear.get("teamName") else ""
        meta_bits.append(f"Linear: {linear['projectName']}{team} — {linear.get('issuesDone', 0)}/{linear.get('issuesTotal', 0)} issues done")
    if campaign.get("repos"):
        meta_bits.append("Repos: " + ", ".join(campaign.get("repoLabels", {}).get(r, r) for r in campaign["repos"]))
    meta_bits.append(
        f"Orc runs: {counts.get('merged', 0)} merged, {counts.get('running', 0)} running, {counts.get('ship', 0)} at Ship"
    )
    lines.extend([f"- {bit}" for bit in meta_bits])
    lines.append("")

    if context_text:
        lines.extend(["## Living Context", "", context_text, ""])

    if decisions:
        lines.extend(["## Scope & Decisions", ""])
        for d in decisions:
            badge = d.get("kind", "decided").upper()
            tail = " — ".join(p for p in (d.get("date"), d.get("ref"), d.get("rationale")) if p)
            lines.append(f"- **[{badge}]** {d.get('title')}" + (f" ({tail})" if tail else ""))
        lines.append("")

    for diag in diagrams:
        lines.extend([f"## Diagram: {diag.get('name')}", ""])
        if diag.get("kind") == "mermaid":
            lines.extend(["```mermaid", diag.get("content", "").strip(), "```", ""])
        else:
            lines.extend(["```html", diag.get("content", "").strip(), "```", ""])

    if runs:
        lines.extend(["## Linked Orc Runs", ""])
        for run in runs:
            pr = f" — PR: {run['prUrl']}" if run.get("prUrl") else ""
            lines.append(f"- **{run.get('title') or run['id']}** (`{run.get('stateLabel')}`){pr}")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def create_notion_page(token: str, parent_page_id: str, title: str, markdown_body: str, *, timeout: int = 25) -> dict:
    if not token:
        raise CampaignError(400, "Save NOTION_API_KEY in Orc's Secrets or copy the Notion Markdown draft.", "notion_key_missing")
    clean_parent = re.sub(r"[^a-zA-Z0-9-]", "", str(parent_page_id or "").strip())
    if not clean_parent:
        raise CampaignError(400, "Enter a target Notion parent page ID.", "notion_parent_missing")

    blocks = []
    for chunk in str(markdown_body or "").split("\n\n"):
        text = chunk.strip()
        if not text:
            continue
        if text.startswith("```mermaid"):
            code = re.sub(r"^```mermaid\s*|\s*```$", "", text).strip()[:1900]
            blocks.append({
                "object": "block",
                "type": "code",
                "code": {"rich_text": [{"type": "text", "text": {"content": code}}], "language": "mermaid"},
            })
        elif text.startswith("## "):
            blocks.append({
                "object": "block",
                "type": "heading_2",
                "heading_2": {"rich_text": [{"type": "text", "text": {"content": text[3:].strip()[:1900]}}]},
            })
        elif text.startswith("# "):
            blocks.append({
                "object": "block",
                "type": "heading_1",
                "heading_1": {"rich_text": [{"type": "text", "text": {"content": text[2:].strip()[:1900]}}]},
            })
        else:
            blocks.append({
                "object": "block",
                "type": "paragraph",
                "paragraph": {"rich_text": [{"type": "text", "text": {"content": text[:1900]}}]},
            })
        if len(blocks) >= 80:
            break

    payload = {
        "parent": {"page_id": clean_parent},
        "properties": {"title": {"title": [{"type": "text", "text": {"content": str(title or "Campaign Doc")[:200]}}]}},
        "children": blocks,
    }
    client = http.client.HTTPSConnection("api.notion.com", timeout=timeout)
    try:
        client.request(
            "POST",
            "/v1/pages",
            json.dumps(payload),
            {
                "Authorization": f"Bearer {token}",
                "Notion-Version": "2022-06-28",
                "Content-Type": "application/json",
            },
        )
        response = client.getresponse()
        raw = response.read()
        data = json.loads(raw.decode("utf-8", "replace"))
        if response.status >= 400:
            raise CampaignError(502, data.get("message") or f"Notion returned HTTP {response.status}.", "notion_http")
        return {"id": data.get("id", ""), "url": data.get("url", "")}
    except CampaignError:
        raise
    except (OSError, ValueError, http.client.HTTPException) as exc:
        raise CampaignError(502, f"Could not reach Notion: {exc}", "notion_network") from exc
    finally:
        client.close()
