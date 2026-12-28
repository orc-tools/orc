"""Linear for automations, with the key saved in Orc's Secrets: what happens to
its issues, the lists a block picks from, and what a press changes there."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
import re

import linear_api

from . import notices
from .engine import match, parse, require
from .posts import Refused, Unanswered
from .sources import SetUp

# The most pages of 50 that a look and a block that collects go back, and the most of 250 for a list to pick from.
LOOK, COLLECT, LISTS = 3, 20, 4
# Linear can take a moment to show a change, so each look starts a little before the last one ended.
OVERLAP = timedelta(minutes=2)
# What happens to an issue this soon after it was made is part of making it.
MAKING = timedelta(minutes=1)
# How far Linear's time for a move that Orc made can be from Orc's own.
NEAR = timedelta(minutes=2)
# The most of an issue's or a comment's words that is kept, and of the line that names it.
WORDS, TITLE = 4000, 160
ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.I)
# The order Linear shows statuses in. The one it leaves out is for a duplicate, which has to point at another issue.
STAGES = "triage backlog unstarted started completed canceled".split()

PAGE = "pageInfo { hasNextPage endCursor }"
UPDATED = """query Updated($filter: IssueFilter!, $after: String) {
  issues(first: 50, after: $after, filter: $filter, orderBy: updatedAt) {
    %s nodes { identifier title url state { name } assignee { name } } } }""" % PAGE
CURRENT = """query Current($filter: IssueFilter!, $after: String) {
  issues(first: 50, after: $after, filter: $filter, orderBy: createdAt) {
    %s nodes { identifier title description url createdAt state { name } assignee { name } creator { name } } } }""" % PAGE
ISSUE = "id identifier title description url createdAt state { name } assignee { name isMe }"
CHANGED = """query Changed($filter: IssueFilter!, $after: String) {
  issues(first: 50, after: $after, filter: $filter, orderBy: updatedAt) {
    %s nodes { %s creator { name } botActor { name } externalUserCreator { name }
      history(first: 10, orderBy: updatedAt) { nodes { id updatedAt actor { name } botActor { name }
        fromState { name } toState { id name } toAssignee { isMe } } } } } }""" % (PAGE, ISSUE)
COMMENTED = """query Commented($filter: CommentFilter!, $after: String) {
  comments(first: 50, after: $after, filter: $filter, orderBy: createdAt) {
    %s nodes { id body url createdAt user { name } botActor { name } externalUser { name } issue { %s } } } }""" % (PAGE, ISSUE)
TEAMS = "query Teams($after: String) { teams(first: 250, after: $after) { %s nodes { key name retiredAt } } }" % PAGE
STATUSES = """query Statuses($after: String) {
  workflowStates(first: 250, after: $after) { %s nodes { name type position team { key } } } }""" % PAGE
PROJECTS = """query Projects($after: String) {
  projects(first: 250, after: $after, orderBy: updatedAt, filter: {completedAt: {null: true}, canceledAt: {null: true}}) {
    %s nodes { id name } } }""" % PAGE
PEOPLE = """query People($after: String) {
  users(first: 250, after: $after, filter: {active: {eq: true}, app: {eq: false}}) { %s nodes { id name displayName } } }""" % PAGE
TEAM = """query Team($named: String!) {
  teams(first: 5, filter: {or: [{key: {eqIgnoreCase: $named}}, {name: {eqIgnoreCase: $named}}]}) { nodes { id key name } } }"""
STATUS = """query Status($named: String!, $team: ID!) {
  workflowStates(first: 5, filter: {name: {eqIgnoreCase: $named}, team: {id: {eq: $team}}}) { nodes { id name } } }"""
PERSON = """query Person($named: String!) {
  users(first: 5, filter: {active: {eq: true}, or: [{name: {eqIgnoreCase: $named}}, {displayName: {eqIgnoreCase: $named}}]}) {
    nodes { id } } }"""
PROJECT = "query Project($named: String!) { projects(first: 5, filter: {name: {eqIgnoreCase: $named}}) { nodes { id } } }"
ME = "query Me { viewer { id } }"
STANDS = "query Stands($id: String!) { issue(id: $id) { id identifier url state { id } team { id name } } }"
MOVE = "mutation Move($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }"
# How to make each thing, and how to ask for one by the ID it was made under.
MAKE = {
    "create": "mutation Create($input: IssueCreateInput!) { made: issueCreate(input: $input) { success row: issue { identifier url } } }",
    "comment": """mutation Comment($input: CommentCreateInput!) {
  made: commentCreate(input: $input) { success row: comment { url issue { identifier } } } }""",
    "update": """mutation Update($input: ProjectUpdateCreateInput!) {
  made: projectUpdateCreate(input: $input) { success row: projectUpdate { url } } }""",
}
MADE = {
    "create": "query Created($id: String!) { row: issue(id: $id) { identifier url } }",
    "comment": "query CommentMade($id: String!) { row: comment(id: $id) { url issue { identifier } } }",
    "update": "query UpdateMade($id: String!) { row: projectUpdate(id: $id) { url } }",
}


def who(*people):
    """The name of whoever did something. Linear's own rules move issues too, and have none."""
    return next((person["name"] for person in people if person and person["name"]), "Linear")


def happening(issue, key, at, changed, by, **said):
    """One thing that happened to an issue, as what starts a run."""
    return {"title": f'{issue["identifier"]}: {issue["title"]}'[:TITLE], "issue": issue["identifier"], "name": issue["title"],
            "changed": changed, "from": by, "status": issue["state"]["name"], "assignee": (issue["assignee"] or {}).get("name") or "",
            "at": at.isoformat(timespec="seconds"), "url": issue["url"], "key": key, **said,
            "text": (said.get("text", issue["description"]) or "")[:WORDS]}


class Linear:
    # What a press makes had its ID before it was sent, so asking for it twice still makes it once.
    repeats = True

    def __init__(self, context, store):
        self.context, self.store = context, store
        self.key = SetUp(self.secret)
        # The teams that automations name, looked up once: Orc reads some of them every five minutes.
        self.teams = {}

    def secret(self):
        return self.context.get("read_secret", lambda name: None)(linear_api.SECRET)

    def missing(self):
        """`key` while none is saved. An instance that may not use the network has no use for one."""
        return "key" if self.context.get("allow_network") and not self.key() else ""

    def call(self, query, variables, timeout=25):
        if not self.context.get("allow_network"):
            raise Refused("Linear is unavailable on this instance.")
        return linear_api.ask(self.secret(), query, variables, timeout=timeout)

    def ask(self, query, **variables):
        """What a question finds. One that goes wrong changed nothing, so it can be asked again."""
        try:
            return self.call(query, variables)
        except linear_api.LinearError as error:
            raise Refused(str(error)) from None

    def pages(self, query, most, **variables):
        """The rows of the one list a query reads, page after page, and whether there were more than `most` pages."""
        rows, after = [], None
        for _ in range(most):
            [page] = self.ask(query, after=after, **variables).values()
            rows += page["nodes"]
            if not page["pageInfo"]["hasNextPage"]:
                return rows, False
            after = page["pageInfo"]["endCursor"]
        return rows, True

    def choices(self):
        """What a block and the trigger pick from, each by what is saved: a team by its key, a status by its name, the rest by ID."""
        teams, states, projects, people = (self.pages(query, LISTS)[0] for query in (TEAMS, STATUSES, PROJECTS, PEOPLE))
        statuses, shared = {}, Counter(person["name"] for person in people)
        for state in sorted((state for state in states if state["type"] in STAGES), key=lambda state: (STAGES.index(state["type"]), state["position"])):
            statuses.setdefault(state["team"]["key"], []).append(state["name"])
        names = {person["id"]: person["name"] + (f' ({person["displayName"]})' if shared[person["name"]] > 1 else "") for person in people}

        def by_name(rows):
            return dict(sorted(rows.items(), key=lambda row: row[1].casefold()))
        return {"teams": by_name({team["key"]: team["name"] for team in teams if not team["retiredAt"]}), "statuses": statuses,
                "projects": {project["id"]: project["name"] for project in projects}, "people": by_name(names)}

    def one(self, what, query, named, **variables):
        """The one row that goes by a name. The page saves a key or an ID, so a name is what somebody told Claude."""
        [found] = self.ask(query, named=named, **variables).values()
        rows = [row for row in found["nodes"] if row.get("key", "").casefold() == named.casefold()] or found["nodes"]
        if len(rows) != 1:
            raise Refused(f"Linear has {'more than one' if rows else 'no'} {what} called {named}. Choose another in the automation.")
        return rows[0]

    def team(self, named):
        if named not in self.teams:
            self.teams[named] = self.one("team", TEAM, named)
        return self.teams[named]

    def status(self, team, named):
        return self.one(f'status in {team["name"]}', STATUS, named, team=team["id"])

    def person(self, named):
        if ID.fullmatch(named):
            return named
        return (self.ask(ME)["viewer"] if named.casefold() == "me" else self.one("person", PERSON, named))["id"]

    def project(self, named):
        return named if ID.fullmatch(named) else self.one("project", PROJECT, named)["id"]

    def collect(self, step, place):
        """The issues that changed since a block last read them, or in the last seven days."""
        if step.get("stage") or step.get("label"):
            return self.current(step)
        until = datetime.now(timezone.utc)
        since = place or (until - timedelta(days=7)).isoformat()
        rows, more = self.pages(UPDATED, COLLECT, filter={
            step["scope"]: {"key" if step["scope"] == "team" else "name": {"eq": step["value"]}},
            "updatedAt": {"gt": since, "lte": until.isoformat()}})
        require(not more, "Over 1,000 updates. Choose a narrower Linear project.")
        return {"result": f'{notices.count(len(rows), "Linear issue")} updated' if rows else "No new Linear updates",
                "output": notices.listed((row["identifier"], row["state"]["name"], (row["assignee"] or {}).get("name") or "Unassigned",
                                          row["title"], row["url"]) for row in rows), "cursor": until.isoformat()}

    def current(self, step):
        """The issues that are at one stage or carry one label now, however long they have been there."""
        rows, more = self.pages(CURRENT, COLLECT, filter={
            step["scope"]: {"key" if step["scope"] == "team" else "name": {"eq": step["value"]}},
            # Without a stage, what is finished is left out.
            "state": {"type": {"eq": step["stage"]} if step.get("stage") else {"nin": ["completed", "canceled"]}},
            **({"labels": {"name": {"eqIgnoreCase": step["label"]}}} if step.get("label") else {})})
        require(not more, "Over 1,000 issues. Choose a narrower Linear project or label.")
        items = [{"id": "linear:" + row["identifier"], "source": "linear", "title": f'{row["identifier"]}: {row["title"]}'[:TITLE],
                  "from": (row["creator"] or {}).get("name") or "Linear", "at": row["createdAt"], "url": row["url"],
                  "text": (row["description"] or "")[:WORDS], "open": not row["assignee"],
                  "state": f'{row["assignee"]["name"]} has it' if row["assignee"] else "Nobody has taken it"} for row in rows]
        name = step.get("valueName") or step["value"]
        return {"result": f'{notices.count(len(rows), "Linear issue")} waiting' if rows else "No Linear issues waiting", "items": items,
                "output": notices.listed((item["title"], item["state"], item["url"]) for item in items),
                "source": {"id": "linear", "name": f"{name} {step['stage']}" if step.get("stage") else f"{name}: {step['label']}", "url": ""}}

    def happened(self, trigger, since=None, most=LOOK):
        """What a trigger waits for that happened after `since`, oldest first,
        without what Orc did there itself. With no `since`, the newest of it."""
        wanted, own = set(trigger["events"]), self.store.get("linear:sent", [])
        team, found = {"team": {"id": {"eq": self.team(trigger["team"])["id"]}}}, []

        def after(field):
            return {field: {"gt": since.isoformat()}} if since else {}
        if wanted - {"comment"}:
            for issue in self.pages(CHANGED, most, filter={**team, **after("updatedAt")})[0]:
                found += self.changes(issue, wanted, since, own)
        if "comment" in wanted:
            found += [happening(said["issue"], said["id"], parse(said["createdAt"]), "New comment",
                                who(said["user"], said["botActor"], said["externalUser"]), text=said["body"], url=said["url"])
                      for said in self.pages(COMMENTED, most, filter={"issue": team, **after("createdAt")})[0]
                      if said["issue"] and said["id"] not in own]
        return sorted(found, key=lambda event: parse(event["at"]))

    @staticmethod
    def changes(issue, wanted, since, own):
        """That an issue was made, and each row of its history that is wanted.
        Linear can add to a row after it was made, so what it says is part of its key."""
        made = parse(issue["createdAt"])
        if (not since or made > since) and issue["id"] not in own:
            by = who(issue["creator"], issue["botActor"], issue["externalUserCreator"])
            if "created" in wanted:
                yield happening(issue, issue["id"], made, "Created", by)
            elif "assigned" in wanted and (issue["assignee"] or {}).get("isMe"):
                yield happening(issue, issue["id"] + ":me", made, "Assigned to me", by)
        for row in issue["history"]["nodes"]:
            at, by, to = parse(row["updatedAt"]), who(row["actor"], row["botActor"]), row["toState"]
            if since and at <= since or at < made + MAKING:
                continue
            if "status" in wanted and to and row["fromState"]:
                move = f'{issue["id"]}:{to["id"]}:'
                if not any(mine.startswith(move) and abs(at - parse(mine[len(move):])) < NEAR for mine in own):
                    yield happening(issue, f'{row["id"]}:{to["id"]}', at, f'Moved from {row["fromState"]["name"]} to {to["name"]}', by, status=to["name"])
            if "assigned" in wanted and (row["toAssignee"] or {}).get("isMe"):
                yield happening(issue, row["id"] + ":me", at, "Assigned to me", by)

    def arrived(self, rule, place):
        """What happened since Orc last looked, or since the automation was saved or turned on."""
        now, since = datetime.now(timezone.utc), parse(rule["since"])
        return self.happened(rule["trigger"], max(since, parse(place) - OVERLAP) if place else since), now.isoformat()

    def newest(self, rule):
        """The newest thing that would start a rule, or None when none of the last few dozen would."""
        return next((event for event in reversed(self.happened(rule["trigger"], most=1)) if match(rule, event)[0]), None)

    @staticmethod
    def left(rule, count):
        return f'{notices.count(count, "more change")} in {rule["trigger"]["teamName"] or rule["trigger"]["team"]}'

    def words(self, post):
        """The words of a change as Linear takes them. An issue's title is the first line of its own."""
        if post["does"] == "status":
            return {}
        words = notices.markdown(post["parts"])
        require(words, "Give the issue a title." if post["does"] == "create" else "Write something to post.")
        if post["does"] != "create":
            return {"body": words}
        title, details = notices.titled(words)
        return {"title": title, "description": details}

    def send(self, post, words):
        return self.move(post) if post["does"] == "status" else self.make(post, words)

    def target(self, post):
        """What a change is about, by the IDs Linear asks for."""
        if post["does"] == "comment":
            return {"issueId": post["at"]}
        if post["does"] == "update":
            return {"projectId": self.project(post["project"]), "health": post["health"]}
        team = self.team(post["team"])
        return {"teamId": team["id"], **({"stateId": self.status(team, post["status"])["id"]} if post["status"] else {}),
                **({"assigneeId": self.person(post["assignee"])} if post["assignee"] else {})}

    def make(self, post, words):
        """Make an issue, a comment or a project update under the ID its post was given when it began to wait."""
        try:
            if post["id"] in self.store.get("linear:sent", []) and (row := linear_api.row_of(self.call, MADE[post["does"]], post["id"])):
                # Only the answer to an earlier press was lost, so this has the words that press sent.
                went = self.went(row)
                return {**went, "said": notices.answered(post, went.get("issue")) + " at an earlier press, with the words it had then"}
            made = {"id": post["id"], **words, **self.target(post)}
            # Noted before it goes, so no look takes it for somebody else's.
            self.store.places({"linear:sent": [post["id"]]})
            row = linear_api.make(self.call, MAKE[post["does"]], MADE[post["does"]], made)
        except linear_api.LinearError as error:
            raise (Unanswered("Linear didn’t answer. Try again when it’s back: this can’t go out twice.")
                   if error.code == "linear_network" else Refused(str(error))) from None
        return self.went(row)

    @staticmethod
    def went(row):
        """Where a press put something, and the number of the issue it is about."""
        number = row.get("identifier") or (row.get("issue") or {}).get("identifier")
        return {"url": row["url"], **({"issue": number} if number else {})}

    def move(self, post):
        """Give an issue another status. It says so when the issue has it already, as after a press whose answer was lost."""
        issue = self.ask(STANDS, id=post["at"])["issue"]
        status, went = self.status(issue["team"], post["status"]), {"url": issue["url"], "issue": issue["identifier"]}
        if issue["state"]["id"] == status["id"]:
            return {**went, "said": f'{issue["identifier"]} was already {status["name"]}'}
        self.store.places({"linear:sent": [f'{issue["id"]}:{status["id"]}:{datetime.now(timezone.utc).isoformat()}']})
        try:
            if self.call(MOVE, {"id": issue["id"], "input": {"stateId": status["id"]}})["issueUpdate"]["success"]:
                return went
        except linear_api.LinearError as error:
            raise (Unanswered("Linear didn’t answer. Try again when it’s back.") if error.code == "linear_network" else Refused(str(error))) from None
        raise Refused("Linear did not accept this.")
