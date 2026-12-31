"""The PR manager page: the viewer's open pull requests and the review
requests waiting on someone, read from GitHub (`gh api graphql`) and from the
team's Slack review channels. Reads change nothing. Every write follows a
click in Orc: merging a PR, asking GitHub for your own review, reacting to a
PR's Slack post, asking for a review in Slack, and nudging in that post's
thread.

Slack is read through Slack's MCP server with the Slack plugin's sign-in,
which core hands the Manager as a `slack` callable: Orc calls the tools
itself and no model runs, so a read costs a few HTTP requests and happens
every SLACK_STALE_SECONDS, page open or not. With that plugin off or signed
out, nothing here reads Slack, and the page acts as if Slack were off."""
from __future__ import annotations

import collections
import concurrent.futures
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone

import integrations
import linear_review
import pr_comments

import pr_next
import run_pull_request
import run_tasks
import sidebar_settled
import slack_post
import slack_read
import slack_search
from slack_read import permalink
import zerohands_review
from run_pull_request import (
    ASSET_HEADERS as ASSET_HEADERS,
    LINEAR_LINK_RE,
    LINEAR_REF_RE,
    PR_LINK_RE,
    RUN_STAMP,
    PrManagerError,
    iso,
    key_for_url,
    pr_key,
    pr_runs,
    review_branch,
    review_where,
    configured_linear_workspace,
    run_review_posts as run_review_posts,
    run_started,
    run_ticket as run_ticket,
    runs_linear_workspace as runs_linear_workspace,
    runs_ready_to_open,
    safe_web_url,
)
from .review_runs import ReviewQueue, last_reviews, review_runs_by_pr

GITHUB_STALE_SECONDS = 60
# The assistant watches all day, page open or not, on the same hourly GraphQL
# budget as the user's own gh.
WATCH_STALE_SECONDS = 300
# How old a read an automation goes on.
AUTOMATION_STALE_SECONDS = 45
# How old a channel's read may get, page open or not, once Orc is signed in.
SLACK_STALE_SECONDS = 180
# Where the Slack plugin stands, as options()' slackStatus: off, on but
# signed out, or signed in and able to read.
SLACK_OFF, SLACK_SIGNED_OUT, SLACK_READY = "off", "signed-out", "ready"
DETAIL_CACHE_SECONDS = 30
REPOS_CACHE_SECONDS = 120
# How often the PRs behind review cards still waiting on you are checked, all
# together in one GitHub request, page open or not.
REVIEW_CHECK_SECONDS = 60
GITHUB_TIMEOUT = 45
SEARCH_PAGES = 3
LINKED_BATCH = 40
GITHUB_WORKERS = 4
# The pull requests one description links to that Review in Orc offers to
# start beside it, and that the board links rows by.
BODY_LINKS_MAX = 8
LINKED_SHOWN_MAX = 5
SLACK_WORKERS = 2
SLACK_READ_CALLS = 4
READ_CHANNEL = "mcp__slack__" + slack_read.READ_CHANNEL
GET_REACTIONS = "mcp__slack__slack_get_reactions"
# The channel read only counts each reaction, so who left one is a call per
# post. Names stay with a post until its reactions change, and one refresh
# asks about at most this many posts.
REACTOR_LOOKUPS = 10
# Slack's profile tool sends no picture, but its user search does, so each
# reactor's picture is a search for their name, kept with the post once
# found. One refresh searches for at most this many people.
SEARCH_USERS = "mcp__slack__slack_search_users"
PICTURE_LOOKUPS = 6
SEARCH_CHANNELS = "mcp__slack__slack_search_channels"
# Slack documents the tool as "Add reactions" without its identifier, so the
# reaction finds it in the server's tool list.
REACTION_TOOL_RE = re.compile(r"mcp__slack__\w*add\w*reaction\w*")
# Slack's server has no tool for taking a reaction off yet. When it gets one,
# the done reaction replaces your picked-up one instead of joining it.
UNREACT_TOOL_RE = re.compile(r"mcp__slack__\w*remove\w*reaction\w*")
SLACK_CHANNEL_ID_RE = re.compile(r"[CG][A-Z0-9]+")
# Slack channel names: lowercase letters, digits, hyphens, underscores, periods.
SLACK_CHANNEL_NAME_RE = re.compile(r"[a-z0-9][a-z0-9._-]{0,79}")
SLACK_TS_RE = re.compile(r"\d+(?:\.\d+)?")
# What the Slack plugin's Reactions section offers for "picked up" and "done"
# on a review post, each with the emoji Slack shows for it. The first of each
# is the default.
REACTION_CHOICES = {
    "pickedUpReaction": (("eyes", "👀"), ("raised_hand", "✋"), ("hourglass_flowing_sand", "⏳"),
                         ("mag", "🔍"), ("thinking_face", "🤔")),
    "doneReaction": (("white_check_mark", "✅"), ("heavy_check_mark", "✔️"), ("ballot_box_with_check", "☑️"),
                     ("tada", "🎉"), ("+1", "👍")),
}
SLACK_NOT_CONNECTED = "Orc is not signed in to Slack. Sign in from Settings, Slack."
SLACK_CANNOT_POST = slack_post.CANNOT_POST
# The Slack scope posting needs; slack_link.POST_SCOPE says the same.
POST_SCOPE = "chat:write"
# Where Ask for review keeps the channel last posted to, in prManager settings.
ASK_CHANNEL = "slackAskChannel"
# Orc's names for Slack's tools carry the prefix Claude Code gives a server it
# calls "slack"; server_tool strips it.
CLAUDE_TOOL_PREFIX = "mcp__slack__"
# Slack names the emoji in add_reaction's arguments with one of these.
EMOJI_ARGUMENTS = ("emoji_name", "emoji", "name", "reaction")
# What a nudge says until you write your own: your workspace's bump emoji when
# it has one. Whether it does is asked once a day (find_bump_emoji).
SEARCH_EMOJIS = "mcp__slack__slack_search_emojis"
BUMP_EMOJI = ":mr-bump:"
NUDGE_TEXT = "Could someone take a look?"
NUDGE_MAX = 300
# The buttons a pop-up asks for review with: each has its words, the channel it
# posts to, and its message, where ASK_PR stands for the pull request's link.
ASKS_MAX = 4
ASK_LABEL_MAX = 40
ASK_MESSAGE_MAX = 300
ASK_PR = "{pr}"
EMOJI_CHECK_SECONDS = 24 * 60 * 60
# A review post this many days old with no picked-up reaction is stale.
STALE_DAYS = 4
DEFAULTS = {
    "useSlack": True,
    "slackChannel": "eng-review-requests",
    "slackChannelId": None,
    "lookbackDays": 14,
    "slackMcpUrl": slack_search.DEFAULT_MCP_URL,
    # Older setting: every reaction that counts as picked up, a check mark
    # among them counting as done. The two below join it.
    "pickedUpReactions": ["eyes", "white_check_mark", "heavy_check_mark", "ballot_box_with_check"],
    "pickedUpReaction": "eyes",
    "doneReaction": "white_check_mark",
    # Off: Orc adds the done reaction only when you click Add in Slack.
    "autoDoneOnApprove": False,
    "linearWorkspace": None,
    "slackWorkspaceUrl": None,
    # What a nudge posts in a review post's thread; None picks it (nudge_text).
    "slackNudge": None,
    # Your own request review buttons; none leaves them to ask_buttons.
    "slackAsks": [],
    # Where Ask for review last posted, or None.
    ASK_CHANNEL: None,
    "githubOrgs": [],
    "repoScope": None,
}
VISIBLE_LISTS = ("now", "waiting", "reviewed", "own", "stale", "team-reviews")
BOARD_COLUMNS = ("repo", "author", "size", "ticket", "checks")
# A saved board: the defaults above by id, and lists of your own with a
# `list-` id. pr-filters.js and board-lists.js hold the same shapes.
CUSTOM_LIST_ID = re.compile(r"list-[a-z0-9]{1,32}")
BOARD_LISTS_MAX = 40
LIST_NAME_MAX = 80
LIST_DESCRIPTION_MAX = 240
LIST_FILTER_TEXT_MAX = 200
STATUS_FILTERS = ("checks", "changes", "conflict", "approved", "draft")
UPDATED_FILTERS = ("any", "day", "week", "quiet")
ADVANCED_FILTERS = ("words", "without", "repo", "author", "reviewer", "ref", "from", "to")
# How a list of your own groups and orders its rows, and the marks its tab can
# wear: board-lists.js's GROUP_OPTIONS, SORT_OPTIONS and LIST_ICONS.
LIST_GROUPS = ("team", "pickup")
LIST_SORTS = ("newest", "oldest")
LIST_ICONS = ("bolt", "team", "tree", "eye", "star")
# Who is in which team, typed in the Slack step: a name for each team and the
# GitHub logins in it. A typed name wins over the team Orc reads from Slack.
TEAMS_MAX = 20
TEAM_MEMBERS_MAX = 100
TEAM_NAME_MAX = 40
FILTER_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
# First match wins, so a PR that is approved but has new feedback or a
# conflict lands in Needs your action; the page shows Ready to merge first.
DEFAULT_SECTIONS = [
    {"id": "needs-action", "title": "Needs your action", "filters": [
        [{"field": "review_status", "operator": "equals", "value": "changes_requested"}],
        [{"field": "feedback", "operator": "is", "value": "new"}],
        [{"field": "check_status", "operator": "is", "value": "failure"}],
        [{"field": "mergeable", "operator": "is", "value": "conflicting"}]]},
    {"id": "ready", "title": "Ready to merge", "filters": [
        [{"field": "review_status", "operator": "equals", "value": "approved"},
         {"field": "pr_status", "operator": "is", "value": "open"}]]},
    {"id": "in-review", "title": "In review", "filters": [
        [{"field": "pr_status", "operator": "is", "value": "open"}]]},
    {"id": "drafts", "title": "Drafts", "filters": [
        [{"field": "pr_status", "operator": "is", "value": "draft"}]]},
]

GITHUB_LOGIN = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})"
GITHUB_LOGIN_RE = re.compile(r"^%s$" % GITHUB_LOGIN)
GITHUB_REPO_RE = re.compile(r"^(%s)/([A-Za-z0-9._-]{1,100})$" % GITHUB_LOGIN)
PR_URL_RE = re.compile(r"https://github\.com/(%s)/([A-Za-z0-9._-]{1,100})/pull/([1-9]\d{0,9})" % GITHUB_LOGIN)
REACTIONS_RE = re.compile(r"^Reactions:\s*(.*)$", re.M)
REACTION_RE = re.compile(r"([\w+:'-]+) \((\d+)\)")
# get_reactions reads ":eyes: \u00d7 2 \u2014 Juan (U01), Kim (U02)".
REACTORS_LINE_RE = re.compile(r"^:([\w+'-]+):\s*\u00d7\s*\d+\s*\u2014\s*(.+)$", re.M)
REACTOR_RE = re.compile(r"\s*([^,]+?)\s*\(([UW][A-Z0-9]+)\)")
# One person in a user search result: their ID and, further on in the same
# result, their picture.
USER_PICTURE_RE = re.compile(r"User ID:\s*([UW][A-Z0-9]+)(?:(?!User ID:).)*?Profile Pic:\s*\[[^\]]*\]\((https://[^)\s]+)\)",
                             re.S)
USER_RESULT_RE = re.compile(r"^#{2,}[ \t]*Result\b.*$", re.M)
USER_FIELD_RE = re.compile(r"^([A-Z][A-Za-z ]*):[ \t]*(.*)$", re.M)
SLACK_USER_ID_RE = re.compile(r"[UW][A-Z0-9]+")
# What Ask for review's @ list searches Slack for: a name's start, no spaces.
PEOPLE_TERM_RE = re.compile(r"[^\W_][\w.'-]{1,39}")
PEOPLE_MAX = 6
PEOPLE_CACHE_SECONDS = 120
TAG_RE = re.compile(r"^\s*(?:\*(?P<starred>[A-Za-z][\w &'-]{0,29}?)(?:\*:|:\*)|(?P<plain>[A-Za-z][\w&'-]{0,29}):)(?=\s|$)")
# A bump reminder, in any of its emoji (:mr-bump:, :mr-bump-2:).
BUMP_RE = re.compile(r":mr-bump[\w-]*:")
# A post that only says a PR is being merged, as ":fyi: merging <link>".
FYI_RE = re.compile(r"^\s*:fyi:", re.I)
CHANNEL_RE = re.compile(r"Channel:\s*#?([\w.-]+)\s*\(([CG][A-Z0-9]+)\)")
TITLE_REF_RE = re.compile(r"^\s*\[?([A-Za-z]{2,10}-\d{1,6})\]?(?=\s*[|:\-\]\s])")
GITHUB_REMOTE_RE = re.compile(
    r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?")
HOOK_GIT_ENV = ("GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE",
                "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES")
STATE_RANK = {"waiting": 0, "picked-up": 1, "approved": 2}

PR_METADATA = """
  number title url state isDraft createdAt updatedAt headRefName headRefOid baseRefName
  repository { nameWithOwner owner { avatarUrl(size: 64) } }
  author { login avatarUrl(size: 64) __typename }
  additions deletions mergeable reviewDecision body
  labels(first: 100) { nodes { name color } }
  reviewRequests(first: 20) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { slug } } } }
"""
PR_FIELDS = PR_METADATA + """
  comments { totalCount }
  reviews(last: 100) { nodes { databaseId author { login __typename } state submittedAt } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
"""
REPLY_FIELDS = """
  recentComments: comments(last: 30) { nodes { author { login } createdAt } }
"""
# Feedback on your own PRs since the last push: review threads and comments,
# with each author's type so Zerohands and other bot reviewers are known. A
# reply in an older thread still shows as a COMMENTED review in `reviews`.
LABEL_EVENTS = """
  labelEvents: timelineItems(last: 100, itemTypes: [LABELED_EVENT]) { nodes {
    ... on LabeledEvent { createdAt label { name } } } }
"""
FEEDBACK_FIELDS = LABEL_EVENTS + """
  recentComments: comments(last: 30) { totalCount nodes { databaseId author { login __typename } createdAt } }
  reviewThreads(last: 20) { totalCount nodes { isResolved comments(last: 10) { totalCount nodes {
    databaseId state author { login __typename } createdAt } } } }
"""
REREQUEST_FIELDS = """
  reRequests: timelineItems(last: 20, itemTypes: [REVIEW_REQUESTED_EVENT]) { nodes {
    ... on ReviewRequestedEvent { createdAt requestedReviewer { __typename ... on User { login } } } } }
"""
SEARCH_TEMPLATE = """query($q: String!, $after: String) {
  viewer { login }
  search(query: $q, type: ISSUE, first: %(first)d, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { %(fields)s } }
  }
}"""
SEARCH_QUERY = SEARCH_TEMPLATE % {"first": 100, "fields": PR_FIELDS}
# GitHub charges a search for every nested node it could return, so the
# review threads under each PR set the cost: 50 PRs a page with their last 20
# threads costs 14 points, against 27 at 100 a page.
MINE_QUERY = SEARCH_TEMPLATE % {"first": 50, "fields": PR_FIELDS + FEEDBACK_FIELDS}
REVIEWED_QUERY = SEARCH_TEMPLATE % {"first": 100, "fields": PR_FIELDS + REPLY_FIELDS + REREQUEST_FIELDS}
# Each search's full fields, which a changed PR is read with by number.
SEARCH_FIELDS = {"mine": PR_FIELDS + FEEDBACK_FIELDS, "requested": PR_FIELDS,
                 "reviewed": PR_FIELDS + REPLY_FIELDS + REREQUEST_FIELDS}
# A refresh first lists each search's PRs with only what says whether one
# changed. Search can list a PR for a while after it merges, so its state
# comes along. GitHub moves updatedAt on a comment, review, push or edit, but not
# when CI finishes or the base moves, so CI and mergeable come along. This
# costs about a point a page, against 14 to 27 for the full search.
INDEX_FIELDS = """url state updatedAt headRefOid mergeable author { login __typename }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }"""
INDEX_QUERY = SEARCH_TEMPLATE % {"first": 100, "fields": INDEX_FIELDS}
# Every this many refreshes reads every search in full, in case GitHub
# changed something without moving updatedAt.
FULL_REFRESH_EVERY = 10
# How old a saved read may be for a run's PR panel and merge check to
# trust it in place of asking GitHub themselves (Manager.light_rows).
LIGHT_ROWS_MAX_AGE = 120
TIMELINE_TYPES = ("ISSUE_COMMENT, PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT, MERGED_EVENT, CLOSED_EVENT, "
                  "REOPENED_EVENT, READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT, REVIEW_REQUESTED_EVENT, "
                  "HEAD_REF_FORCE_PUSHED_EVENT")
ACTOR = "{ login avatarUrl(size: 80) __typename }"
TIMELINE_NODE = """__typename
          ... on IssueComment { id author %(a)s createdAt url bodyHTML isMinimized minimizedReason }
          ... on PullRequestReview { id author %(a)s state submittedAt createdAt url bodyHTML }
          ... on PullRequestCommit { id url commit { oid abbreviatedOid messageHeadline committedDate
            author { name user { login } } } }
          ... on MergedEvent { id actor %(a)s createdAt mergeRefName commit { abbreviatedOid } }
          ... on ClosedEvent { id actor %(a)s createdAt }
          ... on ReopenedEvent { id actor %(a)s createdAt }
          ... on ReadyForReviewEvent { id actor %(a)s createdAt }
          ... on ConvertToDraftEvent { id actor %(a)s createdAt }
          ... on ReviewRequestedEvent { id actor %(a)s createdAt
            requestedReviewer { __typename ... on User { login } ... on Team { slug } ... on Bot { login } } }
          ... on HeadRefForcePushedEvent { id actor %(a)s createdAt
            beforeCommit { abbreviatedOid } afterCommit { abbreviatedOid } }""" % {"a": ACTOR}
CONVERSATION_FIELDS = """
      timelineHead: timelineItems(first: 50, itemTypes: [%(types)s]) {
        totalCount nodes { %(node)s }
      }
      timelineTail: timelineItems(last: 50, itemTypes: [%(types)s]) { nodes { %(node)s } }
      reviewThreads(first: 100) { nodes { id isResolved isOutdated path line originalLine
        resolvedBy { login }
        comments(first: 50) { nodes { id author %(a)s createdAt url bodyHTML diffHunk isMinimized
          minimizedReason pullRequestReview { id } } } } }
""" % {"types": TIMELINE_TYPES, "node": TIMELINE_NODE, "a": ACTOR}
DETAIL_QUERY = """query($owner: String!, $name: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    viewerDefaultMergeMethod mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed
    pullRequest(number: $number) {
      %s
      id bodyHTML changedFiles
      commitCount: commits { totalCount }
      checkRollup: commits(last: 1) { nodes { commit { statusCheckRollup { state
        contexts(first: 100) { nodes { __typename
          ... on CheckRun { name conclusion status detailsUrl checkSuite { workflowRun { workflow { name } } } }
          ... on StatusContext { context state targetUrl } } } } } } }
      %s
    }
  }
}""" % (PR_FIELDS, CONVERSATION_FIELDS)
MERGE_MUTATION = """mutation($id: ID!, $method: PullRequestMergeMethod!, $head: GitObjectID!) {
  mergePullRequest(input: {pullRequestId: $id, mergeMethod: $method, expectedHeadOid: $head}) {
    pullRequest { state }
  }
}"""
REPOS_QUERY = """query {
  viewer {
    login
    organizations(first: 100) {
      nodes { login }
    }
    repositories(first: 100, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER], isArchived: false, orderBy: {field: PUSHED_AT, direction: DESC}) {
      nodes { nameWithOwner isArchived }
    }
    repositoriesContributedTo(first: 100, contributionTypes: [COMMIT, PULL_REQUEST, PULL_REQUEST_REVIEW], includeUserRepositories: true, orderBy: {field: PUSHED_AT, direction: DESC}) {
      nodes { nameWithOwner isArchived }
    }
  }
}"""
REPO_SEARCH_QUERY = """query($q: String!) {
  search(query: $q, type: REPOSITORY, first: 30) {
    nodes { ... on Repository { nameWithOwner isArchived } }
  }
}"""
VIEWER_ID_QUERY = "query { viewer { id login } }"
REQUEST_REVIEW_MUTATION = """mutation($id: ID!, $user: ID!) {
  requestReviews(input: {pullRequestId: $id, userIds: [$user], union: true}) {
    pullRequest { id }
  }
}"""
REVIEW_LABEL_QUERY = """query($owner: String!, $name: String!, $number: Int!, $label: String!) {
  repository(owner: $owner, name: $name) {
    label(name: $label) { id name }
    pullRequest(number: $number) {
      id url state isDraft viewerDidAuthor headRefOid
      labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
    }
  }
}"""
ADD_REVIEW_LABEL = """mutation($id: ID!, $label: ID!) {
  addLabelsToLabelable(input: {labelableId: $id, labelIds: [$label]}) { labelable { ... on PullRequest { id } } }
}"""
# How long a merge waits, look by look, for GitHub to say whether a pull
# request it just pointed at another branch can merge there.
MERGEABLE_WAITS = (0, 1, 1, 2, 2, 4)
# Each merge method and the repository setting that allows it.
MERGE_METHODS = {"MERGE": "mergeCommitAllowed", "SQUASH": "squashMergeAllowed", "REBASE": "rebaseMergeAllowed"}


class SourceError(Exception):
    pass


class SlackNotConnected(SourceError):
    def __init__(self, message=SLACK_NOT_CONNECTED):
        super().__init__(message)


def repo_search_terms(needle):
    """GitHub's repository search for what someone typed. `owner/name` looks
    for `name` among that owner's repositories, since search reads the
    slash as part of the name; `owner/` lists the owner's repositories."""
    owner, slash, name = needle.strip().partition("/")
    if slash and GITHUB_LOGIN_RE.fullmatch(owner):
        name = name.strip()
        return "user:%s%s archived:false" % (owner, " %s in:name" % name if name else "")
    return "%s archived:false in:name" % needle.strip()


def validate_repo_scope(value):
    """Canonical repoScope dict (`mode`: `'all'` | `'selected'`), or raises PrManagerError(400)."""
    if not isinstance(value, dict):
        raise PrManagerError(400, "Expected a repository scope object.")
    mode = value.get("mode")
    if mode == "all":
        return {"mode": "all", "orgs": [], "repos": []}
    if mode != "selected":
        raise PrManagerError(400, "Choose All repositories or selected organizations and repositories.")
    raw_orgs = value.get("orgs", [])
    raw_repos = value.get("repos", [])
    if not isinstance(raw_orgs, list) or not isinstance(raw_repos, list):
        raise PrManagerError(400, "orgs and repos must be lists.")
    orgs, seen_orgs = [], set()
    for item in raw_orgs:
        if not isinstance(item, str) or not GITHUB_LOGIN_RE.fullmatch(item.strip()):
            raise PrManagerError(400, "Invalid GitHub organization or owner: %r." % item)
        clean = item.strip()
        if clean.lower() not in seen_orgs:
            seen_orgs.add(clean.lower())
            orgs.append(clean)
    repos, seen_repos = [], set()
    for item in raw_repos:
        if not isinstance(item, str) or not GITHUB_REPO_RE.fullmatch(item.strip()):
            raise PrManagerError(400, "Invalid GitHub repository: %r." % item)
        clean = item.strip()
        owner = clean.split("/", 1)[0].lower()
        if owner in seen_orgs or clean.lower() in seen_repos:
            continue
        seen_repos.add(clean.lower())
        repos.append(clean)
    if not orgs and not repos:
        raise PrManagerError(400, "Select at least one organization or repository, or choose All repositories.")
    return {"mode": "selected", "orgs": orgs, "repos": repos}


def normalize_repo_scope(value):
    try:
        return validate_repo_scope(value)
    except PrManagerError:
        return None


def in_scope(repo_or_key, scope):
    if scope is None or scope.get("mode") == "all":
        return True
    target = (repo_or_key or "").split("#", 1)[0]
    owner = target.split("/", 1)[0].lower()
    if owner in {org.lower() for org in scope.get("orgs") or ()}:
        return True
    return target.lower() in {repo.lower() for repo in scope.get("repos") or ()}


def _effective_scope(opts):
    """Saved repoScope overrides legacy githubOrgs; unset scope falls back for direct unit helpers."""
    scope = opts.get("repoScope")
    if scope is not None:
        return scope
    orgs = opts.get("githubOrgs") or []
    return {"mode": "selected", "orgs": list(orgs), "repos": []} if orgs else {"mode": "all", "orgs": [], "repos": []}


def normalize_slack_channel(value):
    channel = value.strip().lstrip("#").lower() if isinstance(value, str) else ""
    return channel if SLACK_CHANNEL_NAME_RE.fullmatch(channel) else None


def validate_choices(value, field, allowed=None, required=False):
    if not isinstance(value, list) or (required and not value):
        raise PrManagerError(400, "%s must be %slist." % (field, "a non-empty " if required else "a "))
    choices = []
    for item in value:
        if allowed is None:
            item = normalize_slack_channel(item)
            if item is None:
                raise PrManagerError(400, "%s must contain Slack channel names, such as review-requests." % field)
        elif item not in allowed:
            raise PrManagerError(400, "Unknown %s option: %r." % (field, item))
        choices.append(item)
    return list(dict.fromkeys(choices))


def _tidy(value, field, limit):
    if not isinstance(value, str):
        raise PrManagerError(400, "%s must be text." % field)
    return " ".join(value.split())[:limit]


def normalize_list_filters(value):
    """A list's filters, keeping only what is set. The page fills in the rest."""
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise PrManagerError(400, "A list's filters must be an object.")

    def strings(key):
        items = value.get(key) or []
        if not isinstance(items, list) or len(items) > 50:
            raise PrManagerError(400, "A list's %s filter must be a list." % key)
        return list(dict.fromkeys(_tidy(item, "A list's %s filter" % key, LIST_FILTER_TEXT_MAX)
                                  for item in items if item))

    filters = {
        "repo": strings("repo"),
        "author": [login.lower() for login in strings("author")],
        "status": [item for item in strings("status") if item in STATUS_FILTERS],
        "tag": strings("tag"),
        "channel": list(dict.fromkeys(channel for channel in map(normalize_slack_channel, strings("channel"))
                                      if channel)),
    }
    if value.get("updated") in UPDATED_FILTERS[1:]:
        filters["updated"] = value["updated"]
    raw = value.get("advanced") or {}
    if not isinstance(raw, dict):
        raise PrManagerError(400, "A list's advanced filters must be an object.")
    advanced = {}
    for key in ADVANCED_FILTERS:
        text = _tidy(raw.get(key) or "", "A list's %s filter" % key, LIST_FILTER_TEXT_MAX)
        if key in ("from", "to") and not FILTER_DATE.fullmatch(text):
            text = ""
        if text:
            advanced[key] = text
    if advanced:
        filters["advanced"] = advanced
    return {key: item for key, item in filters.items() if item}


def validate_board_lists(value):
    """The board's lists in order. A default left out is deleted."""
    if not isinstance(value, list) or len(value) > BOARD_LISTS_MAX:
        raise PrManagerError(400, "boardLists must be a list of at most %d lists." % BOARD_LISTS_MAX)
    lists, seen = [], set()
    for item in value:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str):
            raise PrManagerError(400, "Each list needs an id.")
        list_id = item["id"]
        custom = list_id not in VISIBLE_LISTS
        if custom and not CUSTOM_LIST_ID.fullmatch(list_id):
            raise PrManagerError(400, "Unknown list: %r." % list_id)
        if list_id in seen:
            raise PrManagerError(400, "The list %r appears twice." % list_id)
        seen.add(list_id)
        entry = {"id": list_id}
        name = _tidy(item.get("name") or "", "A list's name", LIST_NAME_MAX)
        if custom and not name:
            raise PrManagerError(400, "Give each of your lists a name.")
        if name:
            entry["name"] = name
        if item.get("description") is not None:
            entry["description"] = _tidy(item["description"], "A list's description", LIST_DESCRIPTION_MAX)
        filters = normalize_list_filters(item.get("filters"))
        if filters:
            entry["filters"] = filters
        if custom:
            for key, allowed in (("group", LIST_GROUPS), ("sort", LIST_SORTS), ("icon", LIST_ICONS)):
                value = item.get(key)
                if value in allowed:
                    entry[key] = value
                elif value not in (None, "", "funnel"):
                    raise PrManagerError(400, "Unknown list %s: %r." % (key, value))
            if item.get("drafts") not in (None, True, False):
                raise PrManagerError(400, "A list's drafts must be true or false.")
            if item.get("drafts") is True:
                entry["drafts"] = True
        lists.append(entry)
    return lists


def read_board_lists(value):
    """A saved board, skipping any entry this Orc cannot read (a hand edit, or
    a default from a newer Orc) rather than dropping the board. Saving stays
    strict."""
    if not isinstance(value, list):
        return None
    lists, seen = [], set()
    for item in value[:BOARD_LISTS_MAX]:
        try:
            entry = validate_board_lists([item])[0]
        except PrManagerError:
            continue
        if entry["id"] not in seen:
            seen.add(entry["id"])
            lists.append(entry)
    return lists


# Set by every save of the board, so Your reviews joins a board saved before
# it existed, and one you deleted stays gone.
REVIEWS_OFFERED = "yourReviewsOffered"

# Set by every save of the columns. All five were once the default, and saved
# with everything else, so all five without it means nobody chose them.
COLUMNS_PICKED = "columnsPicked"


def offer_your_reviews(lists):
    """Add Your reviews to a saved board without it, after To action."""
    ids = [entry["id"] for entry in lists]
    if "reviewed" not in ids and len(lists) < BOARD_LISTS_MAX:
        lists.insert(ids.index("now") + 1 if "now" in ids else 0, {"id": "reviewed"})


ARCHIVED_MAX = 200


def _instant(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) and value else None
    except ValueError:
        return None


def still_archived(row, archived):
    """Whether the board keeps ``row`` off its lists, as archive.js's
    archivedEntry decides: archived, with nothing newer than what you saw
    on it then, on GitHub or in Slack."""
    entry = (archived or {}).get("%s#%s" % (str(row.get("repo") or "").lower(), row.get("number")))
    if not entry:
        return False
    slack = row.get("slack") if isinstance(row.get("slack"), dict) else {}
    times = [found for found in map(_instant, (row.get("updatedAt"), slack.get("lastPostedAt"), slack.get("postedAt"))) if found]
    seen = _instant(entry.get("seen")) or _instant(entry.get("at"))
    return not times or seen is None or max(times) <= seen
ARCHIVE_TIME = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z", re.ASCII)


def read_archived(value):
    """Archived pull requests by key: when you archived each (`at`), the
    newest activity you saw on it then (`seen`) and the list you archived it
    from. An entry a hand edit broke is skipped."""
    if not isinstance(value, dict):
        return {}
    archived = {}
    for key, entry in value.items():
        # Keys are lowercase, as pr_key makes them and the page looks them up.
        if not isinstance(key, str) or not re.fullmatch(r"[^\s#]+/[^\s#]+#\d+", key, re.ASCII) or not isinstance(entry, dict):
            continue
        key = key.lower()
        at, seen, source = entry.get("at"), entry.get("seen"), entry.get("from")
        if not (isinstance(at, str) and ARCHIVE_TIME.fullmatch(at)):
            continue
        archived[key] = {"at": at, "seen": seen if isinstance(seen, str) and ARCHIVE_TIME.fullmatch(seen) else at,
                         "from": source if isinstance(source, str) and (source in VISIBLE_LISTS or CUSTOM_LIST_ID.fullmatch(source)) else ""}
    newest = sorted(archived, key=lambda key: archived[key]["at"], reverse=True)[:ARCHIVED_MAX]
    return {key: archived[key] for key in newest}


def validate_teams(value):
    """Teams in their order, each with a name and the GitHub logins in it.
    A login sits in one team: the first that names it."""
    if not isinstance(value, list) or len(value) > TEAMS_MAX:
        raise PrManagerError(400, "teams must be a list of at most %d teams." % TEAMS_MAX)
    teams, names, placed = [], set(), set()
    for item in value:
        if not isinstance(item, dict):
            raise PrManagerError(400, "Each team needs a name and members.")
        name = _tidy(item.get("name") or "", "A team's name", TEAM_NAME_MAX)
        if not name:
            raise PrManagerError(400, "Give each team a name.")
        if name.lower() in names:
            raise PrManagerError(400, "The team %s appears twice." % name)
        names.add(name.lower())
        members = item.get("members") or []
        if not isinstance(members, list) or len(members) > TEAM_MEMBERS_MAX:
            raise PrManagerError(400, "%s can have at most %d members." % (name, TEAM_MEMBERS_MAX))
        logins = []
        for login in members:
            login = login.strip().lstrip("@") if isinstance(login, str) else ""
            if not GITHUB_LOGIN_RE.fullmatch(login):
                raise PrManagerError(400, "%r in %s is not a GitHub name." % (login, name))
            if login.lower() not in placed:
                placed.add(login.lower())
                logins.append(login)
        teams.append({"name": name, "members": logins})
    return teams


def validate_channel_teams(value, channels=None):
    """The team each channel tags its unlabelled pull request links with, by
    channel name. A channel left out, or sent with no team, tags nothing."""
    if not isinstance(value, dict) or len(value) > 50:
        raise PrManagerError(400, "slackChannelTeams must map channel names to team names.")
    teams = {}
    for channel, team in value.items():
        name = normalize_slack_channel(channel)
        if name is None:
            raise PrManagerError(400, "%r is not a Slack channel name." % channel)
        team = _tidy(team or "", "A channel's team", TEAM_NAME_MAX)
        if team and (channels is None or name in channels):
            teams[name] = normalize_tag(team)
    return teams


def validate_untagged_channels(value, channels=None):
    """The channels whose pull request links with no `Team:` label still
    count, untagged. A channel left out drops them."""
    if not isinstance(value, list) or len(value) > 50:
        raise PrManagerError(400, "slackUntaggedChannels must be a list of channel names.")
    names = []
    for item in value:
        name = normalize_slack_channel(item)
        if name is None:
            raise PrManagerError(400, "%r is not a Slack channel name." % item)
        if channels is None or name in channels:
            names.append(name)
    return list(dict.fromkeys(names))


def read_untagged_channels(value, channels):
    """Saved untagged channels, or none when a hand edit broke them; saving stays strict."""
    try:
        return validate_untagged_channels(value, channels) if value is not None else []
    except PrManagerError:
        return []


def read_channel_teams(value, channels):
    """Saved channel teams, or none when a hand edit broke them; saving stays strict."""
    try:
        return validate_channel_teams(value, channels) if value is not None else {}
    except PrManagerError:
        return {}


def read_teams(value):
    """Saved teams, or none when a hand edit broke them; saving stays strict."""
    try:
        return validate_teams(value) if value is not None else []
    except PrManagerError:
        return []


def validate_asks(value):
    """The request review buttons, in order. A message that leaves out the
    pull request's link gets it at the end."""
    if not isinstance(value, list) or len(value) > ASKS_MAX:
        raise PrManagerError(400, "Keep to %d request review buttons." % ASKS_MAX)
    asks, labels = [], set()
    for item in value:
        if not isinstance(item, dict):
            raise PrManagerError(400, "Each request review button needs a name and a channel.")
        label = _tidy(item.get("label") or "", "A button's name", ASK_LABEL_MAX)
        if not label:
            raise PrManagerError(400, "Give each request review button a name.")
        if label.casefold() in labels:
            raise PrManagerError(400, "Two request review buttons are called %s." % label)
        labels.add(label.casefold())
        channel = normalize_slack_channel(item.get("channel"))
        if channel is None:
            raise PrManagerError(400, "%s needs a Slack channel, such as review-requests." % label)
        message = item.get("message") or ""
        if isinstance(message, str):
            message = message.strip() if ASK_PR in message else ("%s %s" % (message.strip(), ASK_PR)).strip()
        # Measured as saved, or the next read would refuse what this one took.
        if not isinstance(message, str) or len(message) > ASK_MESSAGE_MAX:
            raise PrManagerError(400, "Keep the message of %s under %d characters, its {pr} included."
                                 % (label, ASK_MESSAGE_MAX + 1))
        asks.append({"label": label, "channel": channel, "message": message})
    return asks


def read_asks(value):
    """Saved request review buttons, or none when a hand edit broke them; saving stays strict."""
    try:
        return validate_asks(value) if value is not None else []
    except PrManagerError:
        return []


BOARD_CHOICES = {
    "visibleLists": (VISIBLE_LISTS, True),
    "columns": (BOARD_COLUMNS, False),
    "slackChannels": (None, False),
}


def settings(config):
    raw = config.get("prManager") if isinstance(config, dict) else None
    raw = raw if isinstance(raw, dict) else {}
    result = dict(DEFAULTS)
    for key in ("slackChannel", "slackChannelId", "slackMcpUrl", "slackWorkspaceUrl"):
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            result[key] = value.strip()
    result["linearWorkspace"] = configured_linear_workspace(config)
    result["slackChannel"] = result["slackChannel"].lstrip("#")
    for field, (allowed, required) in BOARD_CHOICES.items():
        try:
            result[field] = validate_choices(raw[field], field, allowed, required)
        except (KeyError, PrManagerError):
            result[field] = list(allowed) if allowed is not None else [result["slackChannel"]]
    if len(result["columns"]) == len(BOARD_COLUMNS) and raw.get(COLUMNS_PICKED) is not True:
        result["columns"] = []
    result["boardLists"] = read_board_lists(raw.get("boardLists"))
    if result["boardLists"] is not None and raw.get(REVIEWS_OFFERED) is not True:
        offer_your_reviews(result["boardLists"])
    result["archived"] = read_archived(raw.get("archived"))
    if result["boardLists"] is not None:
        result["visibleLists"] = [entry["id"] for entry in result["boardLists"] if entry["id"] in VISIBLE_LISTS]
    if result["slackChannels"] and result["slackChannels"][0] != result["slackChannel"]:
        result["slackChannel"] = result["slackChannels"][0]
        result["slackChannelId"] = None
    if type(raw.get("useSlack")) is bool:
        result["useSlack"] = raw["useSlack"]
    days = raw.get("lookbackDays")
    if type(days) is int and 1 <= days <= 90:
        result["lookbackDays"] = days
    reactions = raw.get("pickedUpReactions")
    if isinstance(reactions, list) and reactions and all(isinstance(r, str) and r for r in reactions):
        result["pickedUpReactions"] = [r.strip(":") for r in reactions]
    for field, choices in REACTION_CHOICES.items():
        if raw.get(field) in {name for name, _emoji in choices}:
            result[field] = raw[field]
    if type(raw.get("autoDoneOnApprove")) is bool:
        result["autoDoneOnApprove"] = raw["autoDoneOnApprove"]
    nudge = raw.get("slackNudge")
    if isinstance(nudge, str) and 0 < len(nudge.strip()) <= NUDGE_MAX:
        result["slackNudge"] = nudge.strip()
    result[ASK_CHANNEL] = normalize_slack_channel(raw.get(ASK_CHANNEL))
    result["slackAsks"] = read_asks(raw.get("slackAsks"))
    orgs = raw.get("githubOrgs")
    if isinstance(orgs, list) and all(isinstance(o, str) and re.fullmatch(GITHUB_LOGIN, o) for o in orgs):
        result["githubOrgs"] = orgs
    result["repoScope"] = normalize_repo_scope(raw.get("repoScope"))
    result["sections"] = raw.get("sections")
    result["teams"] = read_teams(raw.get("teams"))
    result["slackChannelTeams"] = read_channel_teams(raw.get("slackChannelTeams"), result["slackChannels"])
    result["slackUntaggedChannels"] = read_untagged_channels(raw.get("slackUntaggedChannels"), result["slackChannels"])
    return result


def clean_env():
    env = {k: v for k, v in os.environ.items() if k not in HOOK_GIT_ENV}
    env.update(GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0", NO_COLOR="1")
    return env


def normalize_tag(tag):
    tag = tag.strip()
    return "All" if tag.lower() == "all" else tag


def _message_blocks(text):
    """(header, body) for each message in Slack's read_channel text, with
    bump reminders and join notices dropped."""
    for header, block in slack_read.blocks(text):
        if not BUMP_RE.search(block) and "has joined the channel" not in block:
            yield header, block


def links_pull_requests(text):
    """Whether a read_channel result has a message that links a pull request.
    When no message header is recognised, any pull request link counts, so a
    changed header format is noticed too."""
    text = text.replace("\\/", "/")
    if not slack_read.HEADER.search(text):
        return bool(PR_LINK_RE.search(text))
    return any(PR_LINK_RE.search(block) for _header, block in _message_blocks(text))


def unread_warning(texts, posts, channel):
    """The error to show when Slack returned messages linking pull requests
    but none was read as a tagged review request, which is how a change to
    Slack's message format shows up."""
    if posts or not any(links_pull_requests(text) for text in texts):
        return None
    return ("Messages in #%s link pull requests, but Orc could read none of them as a review request. "
            "Slack may have changed its message format; Orc reads posts tagged like *Payments:* <link>." % channel)


def parse_messages(text, default_tag=None, untagged=False):
    """Posts that link at least one tagged pull request, in Slack's
    read_channel text format. A link with no `Team:` label before it takes
    `default_tag`, the channel's team, when there is one; with none, it counts
    with no tag when `untagged` is set and is dropped otherwise. Bump
    reminders, join notices and ":fyi: merging" posts are dropped."""
    posts = []
    for header, block in _message_blocks(text):
        body = [line for line in block.splitlines()
                if line.strip() and not line.startswith(slack_read.NOTES)]
        if body and FYI_RE.match(body[0]):
            continue
        ts_match = slack_read.STAMP.search(block)
        ts = ts_match[1] if ts_match else None
        epoch = float(ts) if ts else slack_read.slack_time(header["when"])
        links, seen, current_tag = [], set(), default_tag
        for line in block.splitlines():
            if line.startswith(slack_read.NOTES):
                continue
            tag_match = TAG_RE.match(line)
            if tag_match:
                current_tag = normalize_tag(tag_match["starred"] or tag_match["plain"])
            for link in PR_LINK_RE.finditer(line):
                key = pr_key(link[1] + "/" + link[2], link[3])
                if (current_tag or untagged) and key not in seen:
                    seen.add(key)
                    links.append({"url": "https://github.com/%s/%s/pull/%d" % (link[1], link[2], int(link[3])),
                                  "key": key, "tag": current_tag})
        if not links or epoch is None:
            continue
        reactions = []
        reaction_line = REACTIONS_RE.search(block)
        if reaction_line:
            reactions = [{"name": name.strip(":"), "count": int(count)}
                         for name, count in REACTION_RE.findall(reaction_line[1])]
        name, user_id = header["name"].strip(), header["id"]
        posts.append({"ts": ts, "epoch": epoch, "postedBy": name, "userId": user_id,
                      "bot": slack_read.by_app(user_id, name),
                      "links": links, "reactions": reactions})
    return posts


def new_found(channel_id=None):
    return {"channelId": channel_id, "messages": [], "domains": [], "readCalls": 0, "toolErrors": []}


def take_read(found, text, target, channel_name):
    """Add one read_channel result to `found`, unless it is another channel's."""
    payload = slack_search.unpack(text)
    messages = payload.get("messages") if isinstance(payload, dict) else text
    header = CHANNEL_RE.match(messages.lstrip()) if isinstance(messages, str) else None
    reported_id = header[2] if header else target
    if (header and ((target and target != reported_id) or
                    (channel_name and header[1].lower() != channel_name.lower())) or
            (found["channelId"] and found["channelId"] != reported_id)):
        return
    found["channelId"] = reported_id
    found["readCalls"] += 1
    if isinstance(messages, str):
        found["domains"] += slack_search.WORKSPACE.findall(messages.replace("\\/", "/"))
        found["messages"].append(messages)


def server_tool(tool):
    """Slack's own name for a tool Claude Code calls `tool`."""
    return tool[len(CLAUDE_TOOL_PREFIX):] if tool.startswith(CLAUDE_TOOL_PREFIX) else tool


def _direct(link, call):
    """Run one Slack step, as the errors the readers already handle."""
    try:
        return call()
    except link.NotSignedIn as error:
        raise SlackNotConnected(str(error)) from None
    except link.SlackError as error:
        raise SourceError(str(error)) from None


def direct_channel_id(link, opts, tools):
    """The ID of #slackChannel, from Slack's channel search."""
    if server_tool(SEARCH_CHANNELS) not in tools:
        raise SourceError("Slack's server has no channel search, so set the channel ID in Pull requests settings.")
    return _direct(link, lambda: slack_search.find_channel(link, opts["slackMcpUrl"], opts["slackChannel"], tools)[0])


def read_direct(link, opts, channel_id, now):
    """read_channel's pages of the channel, called by Orc itself with its own
    sign-in."""
    url = opts["slackMcpUrl"]
    tools = link.tools(url)
    found = new_found(channel_id)
    read = server_tool(READ_CHANNEL)
    if read not in tools:
        raise SourceError("Slack's server has no %s tool for Orc to read the channel with." % read)
    target = channel_id or direct_channel_id(link, opts, tools)
    for texts, failed in slack_read.pages(link, url, target, lookback_start(opts, now), SLACK_READ_CALLS):
        for text in texts:
            if failed:
                found["toolErrors"].append(text)
            else:
                take_read(found, text, target, opts["slackChannel"])
    return found


def lookback_start(opts, now):
    return int(now - opts["lookbackDays"] * 86400)


def fetch_slack(opts, link, channel_id=None, now=None, previous=None, open_keys=()):
    """One channel's posts, read with the Slack plugin's sign-in."""
    now = time.time() if now is None else now
    channel_id = opts.get("slackChannelId") or channel_id
    found = _direct(link, lambda: read_direct(link, opts, channel_id, now))
    if not found["readCalls"]:
        if found["toolErrors"]:
            said = found["toolErrors"][0].strip()[:200]
            raise SourceError("Slack refused to read #%s%s" % (opts["slackChannel"], ": %s" % said if said else "."))
        raise SourceError("Slack sent nothing back for #%s." % opts["slackChannel"])
    posts = []
    seen = set()
    team = (opts.get("slackChannelTeams") or {}).get(opts["slackChannel"])
    untagged = opts["slackChannel"] in (opts.get("slackUntaggedChannels") or ())
    oldest = lookback_start(opts, now)
    links_open = lambda post: any(link["key"] in open_keys for link in post["links"])  # noqa: E731
    for text in found["messages"]:
        for post in parse_messages(text, team, untagged):
            if (post["epoch"] >= oldest or links_open(post)) and (post["ts"], post["postedBy"]) not in seen:
                seen.add((post["ts"], post["postedBy"]))
                posts.append(post)
    kept = keep_open_posts(posts, previous, oldest, links_open, seen)
    posts.sort(key=lambda post: post["epoch"])
    refresh_kept_reactions(kept, opts, found["channelId"] or channel_id, link)
    name_reactors(posts, previous, opts, found["channelId"], link, open_keys)
    picture_reactors(posts, previous, opts, link)
    return {"posts": posts, "warning": unread_warning(found["messages"], posts, opts["slackChannel"]),
            "channel": opts["slackChannel"], "channelId": found["channelId"] or channel_id,
            "domain": found["domains"][0] if found["domains"] else None}


def keep_open_posts(posts, previous, oldest, links_open, seen):
    """A post older than the lookback window stays while a pull request it
    links is open, so the longest wait never drops off the board. The last
    read's copy of it is added to `posts`, and returned."""
    kept = []
    for post in previous or []:
        if (isinstance(post, dict) and isinstance(post.get("epoch"), (int, float)) and post["epoch"] < oldest
                and isinstance(post.get("links"), list) and links_open(post)
                and (post.get("ts"), post.get("postedBy")) not in seen):
            seen.add((post.get("ts"), post.get("postedBy")))
            post = dict(post, reactions=list(post.get("reactions") or []))
            posts.append(post)
            kept.append(post)
    return kept


def refresh_kept_reactions(kept, opts, channel_id, link):
    """The reactions on old posts kept for their open pull requests, which no
    channel page read this time: looked up by timestamp, open PRs' newest
    first, at most REACTOR_LOOKUPS of them. A post Slack would not look up
    keeps the reactions it had."""
    batch = sorted((post for post in kept if post.get("ts")), key=lambda post: -post["epoch"])[:REACTOR_LOOKUPS]
    if not batch or not SLACK_CHANNEL_ID_RE.fullmatch(channel_id or ""):
        return
    try:
        found = fetch_reactors(opts, channel_id, [post["ts"] for post in batch], link)
    except SourceError:
        return
    for post in batch:
        people = found.get(post["ts"])
        if people is None:
            continue
        post["reactions"] = [{"name": name, "count": len(pairs)} for name, pairs in people.items() if pairs]
        post["reactedBy"] = {name: [who for who, _id in pairs] for name, pairs in people.items()}
        post["reactedById"] = {name: [user_id for _who, user_id in pairs] for name, pairs in people.items()}


def parse_reactions(text):
    """Who left each reaction, by emoji name, as (name, Slack user ID) pairs,
    from one get_reactions result."""
    try:
        payload = json.loads(text)
    except ValueError:
        payload = None
    if isinstance(payload, dict) and isinstance(payload.get("result"), str):
        text = payload["result"]
    return {name: REACTOR_RE.findall(people) for name, people in REACTORS_LINE_RE.findall(text)}


def fetch_reactors(opts, channel_id, stamps, link):
    """Who reacted to each message in `stamps`, keyed by its timestamp. A
    message Slack refused is left out."""
    return _direct(link, lambda: reactors_direct(link, opts, channel_id, stamps))


def reactors_direct(link, opts, channel_id, stamps):
    found = {}
    for ts in stamps:
        texts, failed = link.call(opts["slackMcpUrl"], server_tool(GET_REACTIONS),
                                  {"channel_id": channel_id, "message_ts": ts})
        if not failed:
            found[ts] = parse_reactions(" ".join(texts))
    return found


def name_reactors(posts, previous, opts, channel_id, link, open_keys=()):
    """Set each post's reactedBy and reactedById: the last read's people
    while its reactions are unchanged, else a lookup for the posts showing a
    picked-up reaction, open PRs' newest first. A lookup that fails leaves
    the people unknown."""
    signature = lambda post: json.dumps(post.get("reactions"), sort_keys=True)  # noqa: E731
    known = {(post.get("ts"), signature(post)): (post["reactedBy"], post["reactedById"]) for post in previous or []
             if isinstance(post, dict) and isinstance(post.get("reactedBy"), dict)
             and isinstance(post.get("reactedById"), dict)}
    picked_up = set(reaction_names(opts))
    wanted = []
    for post in posts:
        # An old post kept for its open PR already says who reacted.
        if isinstance(post.get("reactedBy"), dict):
            continue
        people = known.get((post["ts"], signature(post)))
        if people is not None:
            post["reactedBy"], post["reactedById"] = people
        elif post["ts"] and not post["bot"] and any(r["name"] in picked_up for r in post["reactions"]):
            wanted.append(post)
    if not wanted or not SLACK_CHANNEL_ID_RE.fullmatch(channel_id or ""):
        return
    wanted.sort(key=lambda post: (not any(link["key"] in open_keys for link in post["links"]), -post["epoch"]))
    batch = wanted[:REACTOR_LOOKUPS]
    try:
        found = fetch_reactors(opts, channel_id, [post["ts"] for post in batch], link)
    except SourceError:
        return
    for post in batch:
        if post["ts"] in found:
            people = found[post["ts"]]
            post["reactedBy"] = {name: [who for who, _id in pairs] for name, pairs in people.items()}
            post["reactedById"] = {name: [user_id for _who, user_id in pairs] for name, pairs in people.items()}


def parse_user_pictures(text):
    """Each person's Slack picture, by user ID, from one user search result."""
    return dict(USER_PICTURE_RE.findall(_user_results(text)))


def _user_results(text):
    """The text of one Slack user search answer, out of its JSON envelope."""
    try:
        payload = json.loads(text)
    except ValueError:
        payload = None
    if isinstance(payload, dict) and isinstance(payload.get("results"), str):
        return payload["results"]
    return text


def parse_people(text):
    """Each person in one Slack user search answer, in Slack's order, as
    {id, name, title, picture}. Slack writes one `### Result` block a person,
    a `Field: value` line each."""
    people = []
    for block in USER_RESULT_RE.split(_user_results(text))[1:]:
        fields = {name: value.strip() for name, value in USER_FIELD_RE.findall(block)}
        user_id = fields.get("User ID", "")
        if not SLACK_USER_ID_RE.fullmatch(user_id):
            continue
        picture = re.match(r"\[[^\]]*\]\((https://[^)\s]+)\)", fields.get("Profile Pic", ""))
        people.append({"id": user_id, "name": fields.get("Name") or user_id, "title": fields.get("Title", ""),
                       "picture": picture.group(1) if picture else None})
    return people


def search_people(link, opts, term):
    """Up to PEOPLE_MAX Slack people whose name starts with `term`, from
    Slack's user search."""
    texts, failed = link.call(opts["slackMcpUrl"], server_tool(SEARCH_USERS),
                              {"keywords": [term], "natural_language_query": "", "limit": PEOPLE_MAX})
    if failed:
        raise SourceError("Slack refused the search: %s" % (" ".join(texts).strip()[:200] or "no reason given"))
    return parse_people(" ".join(texts))[:PEOPLE_MAX]


def search_picture(link, opts, name, user_id):
    """The picture of the Slack user `user_id`, found by searching for their
    name: every word of it, then its first word alone. None when neither
    search finds them, and False when Slack refused the search."""
    words = [word for word in re.split(r"\s+", name or "") if word]
    found_any = False
    for keywords in (words, words[:1]) if len(words) > 1 else (words,):
        if not keywords:
            continue
        texts, failed = link.call(opts["slackMcpUrl"], server_tool(SEARCH_USERS),
                                  {"keywords": keywords, "natural_language_query": "", "limit": 20})
        if failed:
            continue
        found_any = True
        pictures = parse_user_pictures(" ".join(texts))
        if user_id in pictures:
            return pictures[user_id]
    return None if found_any else False


def picture_reactors(posts, previous, opts, link):
    """Set each post's reactedPictures: the Slack picture of each person who
    reacted, by user ID, or None for someone Slack's search did not find.
    The last read's pictures are kept; anyone new is searched for, up to
    PICTURE_LOOKUPS people. A search that fails leaves that person out, to
    try again on the next read."""
    known = {}
    for post in previous or []:
        if isinstance(post, dict) and isinstance(post.get("reactedPictures"), dict):
            known.update(post["reactedPictures"])
    wanted = {}
    for post in posts:
        names, ids = post.get("reactedBy") or {}, post.get("reactedById") or {}
        for emoji_name, people in ids.items():
            for who, user_id in zip(names.get(emoji_name) or [], people):
                if user_id not in known:
                    wanted.setdefault(user_id, who)
    try:
        for user_id, who in list(wanted.items())[:PICTURE_LOOKUPS]:
            picture = _direct(link, lambda: search_picture(link, opts, who, user_id))
            if picture is not False:
                known[user_id] = picture
    except (SourceError, SlackNotConnected):
        pass
    for post in posts:
        ids = {user_id for people in (post.get("reactedById") or {}).values() for user_id in people}
        pictures = {user_id: known[user_id] for user_id in ids if user_id in known}
        if pictures:
            post["reactedPictures"] = pictures


def add_slack_reaction(opts, channel_id, ts, link, reaction):
    """Put the viewer's `reaction` on one Slack message. True when this call
    added it, False when the viewer's reaction was already there."""
    return _slack_reaction(opts, channel_id, ts, link, reaction, remove=False)


def remove_slack_reaction(opts, channel_id, ts, link, reaction):
    """Take the viewer's `reaction` off one Slack message. True when this
    call took it off, False when it was not there, and None when Slack's
    server has no tool for taking a reaction off."""
    return _slack_reaction(opts, channel_id, ts, link, reaction, remove=True)


def _slack_reaction(opts, channel_id, ts, link, reaction, remove):
    if not (SLACK_CHANNEL_ID_RE.fullmatch(channel_id or "") and SLACK_TS_RE.fullmatch(ts or "")):
        raise SourceError("Orc does not know which Slack message to react to. Refresh and try again.")
    return _direct(link, lambda: react_direct(link, opts, channel_id, ts, reaction, remove))


def can_post(link, opts):
    """Whether the Slack sign-in was given posting, for Ask for review. A
    Slack link from before posting was added has no `granted` and is asked."""
    granted = getattr(link, "granted", None)
    try:
        return granted is None or granted(opts["slackMcpUrl"], POST_SCOPE)
    except (OSError, ValueError):
        return False


def post_direct(link, opts, name, channel_id, text, thread_ts=None):
    """(ts, permalink, channel ID) of `text` posted to #`name`, found by
    channel search when Pull requests has not read it yet, or posted in the
    thread of its message `thread_ts`."""
    tools = link.tools(opts["slackMcpUrl"])
    channel_id = channel_id or direct_channel_id(link, {**opts, "slackChannel": name}, tools)
    return *slack_post.send(link, opts["slackMcpUrl"], name, channel_id, text, thread_ts, tools), channel_id


def find_bump_emoji(link, opts, known, now):
    """{"found", "at"}: whether the workspace has a :mr-bump: emoji. The
    answer is kept a day, and through a search Slack refuses."""
    if known and now - known["at"] < EMOJI_CHECK_SECONDS:
        return known
    found = bool(known and known["found"])
    try:
        tool = link.tools(opts["slackMcpUrl"]).get(server_tool(SEARCH_EMOJIS))
        if tool is not None:
            texts, failed = link.call(opts["slackMcpUrl"], tool["name"], {"query": BUMP_EMOJI.strip(":")})
            found = found if failed else any(BUMP_EMOJI in text for text in texts)
    except (link.NotSignedIn, link.SlackError):
        pass
    return {"found": found, "at": now}


def nudge_text(state, opts):
    """What a nudge posts: your own words, else the bump emoji your workspace
    is known to have, else a plain question."""
    return opts["slackNudge"] or (BUMP_EMOJI if (state.get("bumpEmoji") or {}).get("found") else NUDGE_TEXT)


def react_direct(link, opts, channel_id, ts, reaction, remove=False):
    tools = link.tools(opts["slackMcpUrl"])
    pattern = UNREACT_TOOL_RE if remove else REACTION_TOOL_RE
    tool = next((tool for name, tool in tools.items() if pattern.fullmatch(CLAUDE_TOOL_PREFIX + name)), None)
    if tool is None:
        if remove:
            return None
        raise SourceError("Slack's server has no tool for adding a reaction. Add it in Slack instead.")
    names = slack_search.properties(tool)
    emoji = next((name for name in EMOJI_ARGUMENTS if name in names), EMOJI_ARGUMENTS[0])
    texts, failed = link.call(opts["slackMcpUrl"], tool["name"],
                              {"channel_id": channel_id, "message_ts": ts, emoji: reaction})
    text = " ".join(texts)
    # Slack's answer when the reaction is already in the state asked for.
    settled = "no_reaction" if remove else "already_reacted"
    if failed and settled not in text:
        raise SourceError("Slack refused the reaction: %s" % (text.strip()[:200] or "no reason given"))
    return not failed


def gh_binary():
    import settings_backup
    return os.environ.get("ORC_PR_MANAGER_GH") or settings_backup.gh_path() or "gh"


def graphql(query, variables, job="pr-queue"):
    """(data, errors) for one GraphQL request. gh exits non-zero when any
    alias failed, yet still prints the partial data, so stdout wins. `job`
    names the call on Settings' Integrations page."""
    body = json.dumps({"query": query, "variables": variables})
    # Every request reads GitHub's limit headers, so the Pull requests screen,
    # which spends most of the hour, pauses background checks before a push
    # finds the hour spent. Only these background jobs refuse while paused.
    background = job in ("pr-alerts", "run-prs")
    try:
        args = [gh_binary(), "api", "graphql", "--input", "-", "--include"]
        if background and integrations.graphql_waits():
            raise SourceError("GitHub checks are paused until the rate limit resets.")
        integrations.note(job)
        result = subprocess.run(args, input=body,
                                env=clean_env(), capture_output=True, text=True,
                                timeout=GITHUB_TIMEOUT, cwd=tempfile.gettempdir())
    except FileNotFoundError:
        raise SourceError("The GitHub CLI (gh) is not installed.") from None
    except OSError:
        raise SourceError("The GitHub CLI (gh) could not be started.") from None
    except subprocess.TimeoutExpired:
        raise SourceError("GitHub did not answer within %d seconds." % GITHUB_TIMEOUT) from None
    try:
        output = result.stdout
        if output.startswith("HTTP/"):
            header, _, output = output.replace("\r\n", "\n").partition("\n\n")
            headers = {k.lower(): v.strip() for k, _, v in (line.partition(":") for line in header.splitlines())}
            retry = headers.get("retry-after", "")
            reset = headers.get("x-ratelimit-reset", "")
            if retry.isdigit():
                integrations.github_refused("rate limit", reset=lambda now: now + int(retry))
            elif reset.isdigit():
                integrations.github_budget(headers.get("x-ratelimit-remaining"), reset)
        payload = json.loads(output)
    except ValueError:
        payload = None
    errors = payload.get("errors") if isinstance(payload, dict) else None
    if errors or result.returncode:
        integrations.github_refused(_first_error(errors) + " " + (result.stderr or ""))
    if isinstance(payload, dict) and isinstance(payload.get("data"), dict):
        return payload["data"], payload.get("errors") or []
    stderr = (result.stderr or "").strip().splitlines()
    last = stderr[-1] if stderr else "gh exited %d" % result.returncode
    if "auth login" in last or "not logged" in last.lower():
        raise SourceError("The GitHub CLI is not signed in. Run gh auth login.")
    raise SourceError("GitHub returned an error: %s" % last[:200])


def is_bot(actor):
    if not isinstance(actor, dict):
        return False
    return actor.get("__typename") == "Bot" or str(actor.get("login") or "").endswith("[bot]")


def review_status(reviews, author_login=None):
    """Port of workbench pr-inbox computeReviewStatus: each reviewer's latest
    APPROVED/CHANGES_REQUESTED/DISMISSED counts; COMMENTED never does."""
    author_key = (author_login or "").lower()
    filtered = [r for r in reviews if not author_key or r["login"].lower() != author_key]
    latest = {}
    for review in filtered:
        if review["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            latest[review["login"]] = review["state"]
    approvals = sum(1 for state in latest.values() if state == "APPROVED")
    changes = sum(1 for state in latest.values() if state == "CHANGES_REQUESTED")
    has_comments = any(r["state"] == "COMMENTED" and latest.get(r["login"]) in (None, "DISMISSED")
                       for r in filtered)
    status = None
    if changes:
        status = "changes_requested"
    elif approvals:
        status = "approved"
    elif not latest:
        status = "review_required"
    return {"reviewStatus": status, "approvals": approvals, "hasCommentReviews": has_comments}


def check_status(state):
    return {"SUCCESS": "success", "FAILURE": "failure", "ERROR": "failure",
            "PENDING": "pending", "EXPECTED": "pending"}.get((state or "").upper())


def _nodes(value):
    nodes = value.get("nodes") if isinstance(value, dict) else None
    return [node for node in nodes or [] if isinstance(node, dict)]


def _actor(value):
    if not isinstance(value, dict) or not value.get("login"):
        return {"login": "ghost", "bot": False, "avatarUrl": None}
    return {"login": value["login"], "bot": is_bot(value), "avatarUrl": value.get("avatarUrl")}


def _minimized(node):
    if not node.get("isMinimized"):
        return None
    return str(node.get("minimizedReason") or "hidden").lower().replace("_", "-")


def _thread_comment(node):
    return {"id": node.get("id"), "author": _actor(node.get("author")), "createdAt": node.get("createdAt"),
            "url": node.get("url"), "bodyHtml": node.get("bodyHTML") or "", "minimized": _minimized(node)}


def _thread(node):
    comments = _nodes(node.get("comments"))
    first = comments[0] if comments else {}
    lines = str(first.get("diffHunk") or "").split("\n")
    if lines and lines[0].startswith("@@"):
        lines = lines[1:]
    line = node.get("line") if node.get("line") is not None else node.get("originalLine")
    resolver = node.get("resolvedBy")
    return {"id": node.get("id"), "path": node.get("path"), "line": line,
            "outdated": bool(node.get("isOutdated")), "resolved": bool(node.get("isResolved")),
            "resolvedBy": resolver.get("login") if isinstance(resolver, dict) else None,
            "diffHunk": "\n".join(lines[-4:]), "createdAt": first.get("createdAt"),
            "comments": [_thread_comment(c) for c in comments]}


EVENTS = {"MergedEvent": "merged", "ClosedEvent": "closed", "ReopenedEvent": "reopened",
          "ReadyForReviewEvent": "ready", "ConvertToDraftEvent": "draft",
          "ReviewRequestedEvent": "review-requested", "HeadRefForcePushedEvent": "force-pushed"}


def _event_detail(node):
    kind = node.get("__typename")
    if kind == "MergedEvent":
        commit = node.get("commit") or {}
        return "%s into %s" % (commit.get("abbreviatedOid"), node.get("mergeRefName"))
    if kind == "ReviewRequestedEvent":
        reviewer = node.get("requestedReviewer") or {}
        return "team:%s" % reviewer.get("slug") if reviewer.get("slug") else reviewer.get("login")
    if kind == "HeadRefForcePushedEvent":
        return "%s \u2192 %s" % ((node.get("beforeCommit") or {}).get("abbreviatedOid"),
                                 (node.get("afterCommit") or {}).get("abbreviatedOid"))
    return None


def _commit_entry(node):
    commit = node.get("commit") or {}
    git_author = commit.get("author") or {}
    user = git_author.get("user") or {}
    return {"oid": commit.get("oid"), "shortOid": commit.get("abbreviatedOid"),
            "headline": commit.get("messageHeadline") or "", "url": node.get("url"),
            "author": user.get("login") or git_author.get("name") or None}


def _timeline_item(node, threads):
    kind = node.get("__typename")
    if kind == "IssueComment":
        return {"kind": "comment", **_thread_comment(node)}
    if kind == "PullRequestReview":
        attached = [_thread(t) for t in threads if _first_review_id(t) == node.get("id")]
        body = node.get("bodyHTML") or ""
        if node.get("state") == "COMMENTED" and not body.strip() and not attached:
            return None
        return {"kind": "review", "id": node.get("id"), "author": _actor(node.get("author")),
                "state": node.get("state"), "createdAt": node.get("submittedAt") or node.get("createdAt"),
                "url": node.get("url"), "bodyHtml": body, "threads": attached}
    if kind == "PullRequestCommit":
        return {"kind": "commits", "createdAt": (node.get("commit") or {}).get("committedDate"),
                "commits": [_commit_entry(node)]}
    if kind in EVENTS:
        return {"kind": "event", "event": EVENTS[kind], "actor": _actor(node.get("actor")),
                "createdAt": node.get("createdAt"), "detail": _event_detail(node)}
    return None


def _first_review_id(thread):
    comments = _nodes(thread.get("comments"))
    review = comments[0].get("pullRequestReview") if comments else None
    return review.get("id") if isinstance(review, dict) else None


def conversation(node):
    head_connection = node.get("timelineHead")
    head = _nodes(head_connection)
    union = list(head)
    seen = {item.get("id") for item in head}
    tail = [item for item in _nodes(node.get("timelineTail")) if item.get("id") not in seen]
    union += tail
    total = head_connection.get("totalCount") if isinstance(head_connection, dict) else 0
    missing = (total or 0) - len(union)
    threads = _nodes(node.get("reviewThreads"))
    items = []
    for index, raw in enumerate(union):
        if index == len(head) and missing > 0:
            items.append({"kind": "gap", "count": missing})
        item = _timeline_item(raw, threads)
        if item is None:
            continue
        if item["kind"] == "commits" and items and items[-1]["kind"] == "commits":
            items[-1]["commits"] += item["commits"]
        else:
            items.append(item)
    if missing > 0 and len(head) >= len(union):
        items.append({"kind": "gap", "count": missing})
    review_ids = {raw.get("id") for raw in union if raw.get("__typename") == "PullRequestReview"}
    for raw in threads:
        if _first_review_id(raw) in review_ids:
            continue
        thread = {"kind": "thread", **_thread(raw)}
        at = next((i for i, item in enumerate(items) if item["kind"] != "gap"
                   and (item.get("createdAt") or "") > (thread["createdAt"] or "")), len(items))
        items.insert(at, thread)
    return items


def _rollup(node, field="commits"):
    for commit in _nodes(node.get(field)):
        rollup = (commit.get("commit") or {}).get("statusCheckRollup")
        if isinstance(rollup, dict):
            return rollup
    return None


def human_reviews(node):
    reviews = []
    for review in _nodes(node.get("reviews")):
        author = review.get("author")
        if isinstance(author, dict) and author.get("login") and not is_bot(author):
            reviews.append({"login": author["login"], "state": review.get("state") or "",
                            "submittedAt": review.get("submittedAt")})
    return reviews


def body_ticket(body):
    match = LINEAR_LINK_RE.search(body or "")
    if not match:
        return None
    ref = match[2].upper()
    return {"ref": ref, "url": "https://linear.app/%s/issue/%s" % (match[1], ref), "workspace": match[1]}


def body_pull_links(body, own_url=None):
    """The pull requests a description links to, as canonical URLs in the
    order they first appear, leaving out the pull request itself."""
    own = key_for_url(own_url)
    found, seen = [], {own}
    for match in PR_LINK_RE.finditer(body or ""):
        url = "https://github.com/%s/%s/pull/%d" % (match[1], match[2], int(match[3]))
        key = key_for_url(url)
        if key not in seen:
            seen.add(key)
            found.append(url)
            if len(found) == BODY_LINKS_MAX:
                break
    return found


def ticket_for(record_body, head_ref, title, workspace):
    """Body link first, then the branch's `<author>/<ref>/...` slot (where
    `noticket` opts out), then a `REF | title` prefix."""
    linked = body_ticket(record_body)
    if linked:
        return {"ref": linked["ref"], "url": linked["url"]}
    segment = (head_ref or "").split("/")
    ref = None
    if len(segment) > 1 and segment[1].lower() == "noticket":
        return None
    if len(segment) > 1 and LINEAR_REF_RE.match(segment[1]):
        ref = segment[1].upper()
    if not ref:
        match = TITLE_REF_RE.match(title or "")
        ref = match[1].upper() if match else None
    if not ref:
        return None
    return {"ref": ref, "url": "https://linear.app/%s/issue/%s" % (workspace, ref) if workspace else None}


def normalize_pr(node):
    """One GraphQL PullRequest as a cacheable record, or None for a bot's PR.
    The body is kept only until tickets are resolved."""
    if not isinstance(node, dict) or not node.get("url"):
        return None
    author = node.get("author") if isinstance(node.get("author"), dict) else {}
    if is_bot(author):
        return None
    login = author.get("login") or "ghost"
    reviews = human_reviews(node)
    status = review_status(reviews, login)
    requested = []
    for request in _nodes(node.get("reviewRequests")):
        reviewer = request.get("requestedReviewer") or {}
        if reviewer.get("login"):
            requested.append(reviewer["login"])
        elif reviewer.get("slug"):
            requested.append("team:" + reviewer["slug"])
    rollup = _rollup(node)
    repository = node.get("repository") or {}
    repo = repository.get("nameWithOwner") or ""
    last_commit = next(((c.get("commit") or {}).get("committedDate") for c in _nodes(node.get("commits"))), None)
    record = {
        "url": node["url"], "repo": repo, "number": node.get("number"),
        "title": node.get("title") or "", "author": login, "isDraft": bool(node.get("isDraft")),
        "authorAvatarUrl": author.get("avatarUrl"), "ownerAvatarUrl": (repository.get("owner") or {}).get("avatarUrl"),
        "state": node.get("state") or "OPEN", "createdAt": node.get("createdAt"),
        "updatedAt": node.get("updatedAt"), "headRef": node.get("headRefName") or "",
        "baseRef": node.get("baseRefName") or "", "reviewStatus": status["reviewStatus"],
        "approvals": status["approvals"], "hasCommentReviews": status["hasCommentReviews"],
        "checkStatus": check_status(rollup.get("state") if rollup else None),
        "mergeable": node.get("mergeable") or "UNKNOWN", "reviewDecision": node.get("reviewDecision"),
        "comments": (node.get("comments") or {}).get("totalCount") or 0,
        "additions": node.get("additions") or 0, "deletions": node.get("deletions") or 0,
        "labels": [{"name": label.get("name"), "color": label.get("color")}
                   for label in _nodes(node.get("labels")) if label.get("name")],
        "requestedReviewers": requested, "body": node.get("body") or "",
        "reviews": [{"author": r["login"], "state": r["state"], "submittedAt": r["submittedAt"]}
                    for r in reviews],
        "lastCommitAt": last_commit, "headOid": node.get("headRefOid") or "",
        "changesRequestedBy": verdicts_by(reviews, login, "CHANGES_REQUESTED"),
        "approvedBy": verdicts_by(reviews, login, "APPROVED"),
    }
    record["approvedAt"] = max((r["submittedAt"] for r in reviews if r["state"] == "APPROVED" and r["submittedAt"]
                                and r["login"] in record["approvedBy"]), default=None)
    verdict = zerohands_review.review_labels(label["name"] for label in record["labels"])
    if verdict.get("approved"):
        verdict["reviewedAt"] = zerohands_approval_time(node)
    if verdict:
        record["zerohands"] = verdict
    if "recentComments" in node:
        record["recentComments"] = [
            {"author": (c.get("author") or {}).get("login") or "", "createdAt": c.get("createdAt")}
            for c in _nodes(node.get("recentComments"))]
    if "reviewThreads" in node:
        record["feedback"] = feedback_since(node, login, last_commit, verdict)
        record["commentIds"] = pr_comments.candidates(node, login)
    if "reRequests" in node:
        record["reviewRequests"] = [
            {"login": ((e.get("requestedReviewer") or {}).get("login") or ""), "at": e.get("createdAt")}
            for e in _nodes(node.get("reRequests")) if e.get("createdAt")]
    return record


def verdicts_by(reviews, author_login, verdict):
    """Reviewers other than the author whose latest verdict is this one."""
    latest = {}
    for review in reviews:
        if review["login"].lower() != author_login.lower() and \
                review["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            latest[review["login"]] = review["state"]
    return [login for login, state in latest.items() if state == verdict]


def zerohands_approval_time(node):
    """A thread reply also looks like a COMMENTED review. Date a label-only
    approval by when the label was applied, never by the newest reply."""
    approved = [r["submittedAt"] for r in _nodes(node.get("reviews"))
                if r.get("state") == "APPROVED" and r.get("submittedAt") and is_bot(r.get("author"))
                and zerohands_review.is_reviewer(r["author"].get("login"))]
    if approved:
        return max(approved)
    return max((event["createdAt"] for event in _nodes(node.get("labelEvents"))
                if event.get("createdAt") and str((event.get("label") or {}).get("name")).casefold()
                == zerohands_review.APPROVED_LABEL), default=None)


def feedback_since(node, author_login, since, verdict):
    """Who left feedback on this PR after its last push, newest first, one
    entry each. A bot counts only as a reviewer: CI and deploy bots post
    plain comments on every push, Zerohands reviews. A Zerohands pass, and
    the notes it left at or before it, ask nothing of you; what it says
    after still does."""
    events = []
    for review in _nodes(node.get("reviews")):
        if review.get("state") in ("COMMENTED", "CHANGES_REQUESTED"):
            events.append((review.get("author"), review.get("submittedAt"), True))
    for comment in _nodes(node.get("recentComments")):
        events.append((comment.get("author"), comment.get("createdAt"), False))
    for thread in _nodes(node.get("reviewThreads")):
        for comment in _nodes(thread.get("comments")):
            events.append((comment.get("author"), comment.get("createdAt"), True))
    latest = {}
    for author, at, reviewing in events:
        login = (author or {}).get("login") if isinstance(author, dict) else None
        bot = is_bot(author)
        if not login or not at or login.lower() == author_login.lower() or (bot and not reviewing):
            continue
        if since and at <= since:
            continue
        if bot and zerohands_review.covered_by_approval(verdict, login, at):
            continue
        if login not in latest or latest[login]["at"] < at:
            latest[login] = {"login": login, "bot": bot, "at": at}
    return sorted(latest.values(), key=lambda item: item["at"], reverse=True)


def reviewer_name(login, bot):
    if not bot:
        return login
    name = login[:-5] if login.endswith("[bot]") else login
    return "Zerohands" if zerohands_review.is_reviewer(name) else name


def action_reasons(row):
    """Why one of your open PRs needs you, each with the words the page and
    The assistant shows it."""
    reasons = []
    if row.get("mergeable") == "CONFLICTING":
        reasons.append({"kind": "conflict", "label": "Conflicts with %s" % (row.get("baseRef") or "its base")})
    for item in row.get("feedback") or []:
        reasons.append({"kind": "feedback", "label": reviewer_name(item["login"], item["bot"]),
                        "bot": item["bot"], "at": item["at"]})
    requested = [login for login in row.get("changesRequestedBy") or []
                 if not any(item["login"] == login for item in row.get("feedback") or [])]
    if row.get("reviewStatus") == "changes_requested" and (requested or not row.get("feedback")):
        reasons.append({"kind": "changes", "label": ", ".join(requested) or "a reviewer"})
    if row.get("checkStatus") == "failure":
        reasons.append({"kind": "checks", "label": "Checks failing"})
    return reasons


def review_activity(record, viewer):
    """What happened after the viewer last reviewed or commented: `repliedAt`
    for an author comment or review reply, `pushedAt` for a newer commit; and
    `reRequestedAt`, a request for your review since your last review. A
    commit's date is when it was committed, so a rebase counts as a push."""
    me, author = (viewer or "").lower(), record["author"].lower()
    events = [(r["author"], r["submittedAt"]) for r in record["reviews"]]
    events += [(c["author"], c["createdAt"]) for c in record.get("recentComments") or []]
    mine = [at for login, at in events if at and login.lower() == me]
    replies = [at for login, at in events if at and login.lower() == author]
    reviewed_at = max(mine, default=None)
    replied_at = max(replies, default=None)
    pushed_at = record.get("lastCommitAt")
    last_review = max((r["submittedAt"] for r in record["reviews"]
                       if r["submittedAt"] and r["author"].lower() == me), default=None)
    requested_at = max((r["at"] for r in record.get("reviewRequests") or [] if r["login"].lower() == me),
                       default=None)
    return {"reviewedAt": reviewed_at,
            "repliedAt": replied_at if reviewed_at and replied_at and replied_at > reviewed_at else None,
            "pushedAt": pushed_at if reviewed_at and pushed_at and pushed_at > reviewed_at else None,
            "reRequestedAt": requested_at if last_review and requested_at and requested_at > last_review else None}


def resolve_tickets(records, fallback_workspace=None):
    """Tickets for a fetch's records. A branch or title ref borrows the Linear
    workspace another PR body in the same fetch links to."""
    workspace = next((t["workspace"] for t in (body_ticket(r["body"]) for r in records) if t),
                     None) or fallback_workspace
    for record in records:
        body = record.pop("body", "")
        record["ticket"] = ticket_for(body, record["headRef"], record["title"], workspace)
        # Keep the first ticket for display, but never choose an audience from
        # the order of links to different Linear teams.
        if len({m[2].split('-')[0].upper() for m in LINEAR_LINK_RE.finditer(body)}) > 1:
            record["multipleTicketTeams"] = True
        links = [key_for_url(url) for url in body_pull_links(body, record["url"])]
        if links:
            record["bodyLinks"] = links
    return workspace


def _search_nodes(query, graphql_query):
    viewer, nodes, after = None, [], None
    for _page in range(SEARCH_PAGES):
        data, errors = graphql(graphql_query, {"q": query, "after": after})
        if not isinstance(data.get("search"), dict):
            raise SourceError("GitHub search failed: %s" % _first_error(errors))
        viewer = (data.get("viewer") or {}).get("login") or viewer
        nodes += [node for node in data["search"].get("nodes") or [] if isinstance(node, dict)]
        page = data["search"].get("pageInfo") or {}
        if not page.get("hasNextPage"):
            break
        after = page.get("endCursor")
    return viewer, nodes


def search(query, graphql_query=SEARCH_QUERY):
    viewer, nodes = _search_nodes(query, graphql_query)
    return viewer, [r for r in map(normalize_pr, nodes) if r]


def search_changed(query, fields, cached, viewer=None):
    """One search's PRs, asking GitHub for the full `fields` only of those
    that are new or changed since `cached` (the last refresh's records for
    the same search, by URL, read as `viewer`). An unchanged record is
    reused with fresh CI and mergeable state; it keeps the ticket and review
    activity worked out when it was read, and carries no body. A changed
    record is new from normalize_pr, body and all."""
    found_viewer, nodes = _search_nodes(query, INDEX_QUERY)
    if not found_viewer or found_viewer != viewer:
        cached = {}
    nodes = [node for node in nodes if node.get("url") and not is_bot(node.get("author"))]
    reused, held_over, stale = {}, {}, []
    for node in nodes:
        held = cached.get(node["url"])
        if held:
            rollup = _rollup(node)
            held = dict(held, mergeable=node.get("mergeable") or "UNKNOWN",
                        checkStatus=check_status(rollup.get("state") if rollup else None))
        if held and held.get("updatedAt") == node.get("updatedAt") and held.get("state") == node.get("state") \
                and held.get("headOid") == (node.get("headRefOid") or "") \
                and ("feedback" not in held or "commentIds" in held):
            reused[node["url"]] = held
        else:
            stale.append(node["url"])
            if held:
                held_over[node["url"]] = held
    # A changed PR GitHub did not return this time keeps its last record
    # rather than leaving the list until the next refresh.
    fresh = {record["url"]: record for record in fetch_linked(stale, fields)}
    found = [reused.get(url) or fresh.get(url) or held_over.get(url) for url in (node["url"] for node in nodes)]
    return found_viewer, [record for record in found if record]


def _first_error(errors):
    for error in errors or []:
        if isinstance(error, dict) and error.get("message"):
            return error["message"]
    return "no data"


def fetch_linked(urls, fields=PR_FIELDS):
    """PRs by URL, such as Slack's links, in aliased batches fetched at once.
    A deleted or private PR nulls only its own alias."""
    wanted = []
    for url in urls:
        match = PR_LINK_RE.search(url)
        if match:
            wanted.append((match[1], match[2], int(match[3])))
    batches = [wanted[start:start + LINKED_BATCH] for start in range(0, len(wanted), LINKED_BATCH)]
    if not batches:
        return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(len(batches), GITHUB_WORKERS)) as pool:
        return [record for found in pool.map(lambda batch: _fetch_linked_batch(batch, fields), batches)
                for record in found]


def _fetch_linked_batch(batch, fields=PR_FIELDS):
    aliases = "\n".join(
        "p%d: repository(owner: %s, name: %s) { pullRequest(number: %d) { %s } }"
        % (index, json.dumps(owner), json.dumps(name), number, "...Pr")
        for index, (owner, name, number) in enumerate(batch))
    query = "query {\n%s\n}\nfragment Pr on PullRequest { %s }" % (aliases, fields)
    data, errors = graphql(query, {})
    if not any(isinstance(data.get("p%d" % i), dict) for i in range(len(batch))) \
            and errors and not all(_is_not_found(e) for e in errors):
        raise SourceError("GitHub could not read the linked pull requests: %s" % _first_error(errors))
    found = []
    for index in range(len(batch)):
        repo = data.get("p%d" % index)
        record = normalize_pr(repo.get("pullRequest")) if isinstance(repo, dict) else None
        if record:
            found.append(record)
    return found


LINKING_SEARCH = """query($q: String!) {
  search(query: $q, type: ISSUE, first: %d) { nodes { ...Pr } }
}
fragment Pr on PullRequest { %s }""" % (BODY_LINKS_MAX, PR_FIELDS)


def fetch_linking(url):
    """Open pull requests whose description links to the one at `url`."""
    match = PR_LINK_RE.search(url or "")
    if not match:
        return []
    query = '"github.com/%s/%s/pull/%s" in:body is:pr is:open' % (match[1], match[2], match[3])
    data, _errors = graphql(LINKING_SEARCH, {"q": query})
    own = key_for_url(url)
    found = []
    for node in _nodes((data or {}).get("search")):
        record = normalize_pr(node)
        if record and key_for_url(record["url"]) != own and own in {
                key_for_url(link) for link in body_pull_links(record.get("body"))}:
            found.append(record)
    return found


def linked_pulls(record, body, project_for):
    """The open pull requests Review in Orc offers to start beside `record`:
    the ones its description links to, then the ones whose description links
    to it. `project_for(repo)` is the Orc project of a repository, or None.
    Each says whether it can start (`start`) and, when not, why."""
    urls = body_pull_links(body, record["url"])
    found, errors = [], []
    for read in (lambda: fetch_linked(urls), lambda: fetch_linking(record["url"])):
        try:
            found += read()
        except SourceError as error:
            errors.append(str(error))
    order = {key_for_url(url): index for index, url in enumerate(urls)}
    found.sort(key=lambda other: order.get(key_for_url(other["url"]), len(order)))
    linked, seen = [], {key_for_url(record["url"])}
    for other in found:
        key = key_for_url(other["url"])
        if key in seen or other["state"] != "OPEN":
            continue
        seen.add(key)
        project = project_for(other["repo"])
        if other["repo"].lower() == record["repo"].lower():
            start = {"available": False, "project": None,
                     "reason": "Same repository as this pull request. Review it on its own."}
        elif not project:
            start = {"available": False, "project": None, "reason": "No Orc project yet.", "addProject": True}
        else:
            start = {"available": True, "project": project, "reason": None}
        linked.append({"url": other["url"], "repo": other["repo"], "number": other["number"],
                       "title": other["title"], "author": other["author"], "isDraft": other["isDraft"],
                       "baseRef": other["baseRef"], "headRef": other["headRef"],
                       "via": "body" if key in order else "linking", "start": start})
        if len(linked) == LINKED_SHOWN_MAX:
            break
    return {"items": linked, "error": errors[0] if errors and not linked else None}


def _is_not_found(error):
    return isinstance(error, dict) and error.get("type") in ("NOT_FOUND", "FORBIDDEN")


def _epoch(stamp):
    """Seconds since the epoch of an iso() stamp, else None."""
    try:
        return datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except (TypeError, ValueError):
        return None


# A settled review card's outcome, strongest first: your approval wins over
# the PR merging or closing.
REVIEW_OUTCOMES = ("approved", "merged", "closed")


def stronger_outcome(held, outcome):
    if held is None:
        return outcome
    return min(held, outcome, key=REVIEW_OUTCOMES.index)


def review_outcome(record, viewer):
    """How a review of this PR settled on GitHub: "approved" when your
    latest verdict is an approval, whether the PR is still open or not, else
    "merged" or "closed" once it left the open state, else None."""
    if viewer and viewer in (login.lower() for login in record.get("approvedBy") or []):
        return "approved"
    state = str(record.get("state") or "").lower()
    return state if state in ("merged", "closed") else None


REVIEW_CHECK_FIELDS = "state author { login } reviews(last: 100) { nodes { author { login __typename } state } }"


def check_reviews(keys):
    """Outcomes, like review_outcome, of the PRs keyed like key_for_url,
    read with your login in one aliased GraphQL request per LINKED_BATCH PRs.
    A PR still open without your approval is left out."""
    wanted = []
    for key in keys:
        match = re.fullmatch(r"([^/]+)/([^#]+)#(\d+)", key or "")
        if match:
            wanted.append((key, match[1], match[2], int(match[3])))
    outcomes, failure = {}, None
    for start in range(0, len(wanted), LINKED_BATCH):
        batch = wanted[start:start + LINKED_BATCH]
        try:
            outcomes.update(_check_review_batch(batch))
        except SourceError as error:  # the other batches still count
            failure = error
    if failure is not None and not outcomes:
        raise failure
    return outcomes


def _check_review_batch(batch):
    """check_reviews for one aliased request."""
    outcomes = {}
    fields = "\n".join(
        "p%d: repository(owner: %s, name: %s) { pullRequest(number: %d) { %s } }"
        % (index, json.dumps(owner), json.dumps(name), number, REVIEW_CHECK_FIELDS)
        for index, (_key, owner, name, number) in enumerate(batch))
    data, errors = graphql("query {\nviewer { login }\n%s\n}" % fields, {}, "review-cards")
    viewer = str((data.get("viewer") or {}).get("login") or "").lower()
    if not viewer:
        raise SourceError("GitHub could not check the reviewed pull requests: %s"
                          % (_first_error(errors) if errors else "no login"))
    for index, (key, _owner, _name, _number) in enumerate(batch):
        repo = data.get("p%d" % index)
        node = repo.get("pullRequest") if isinstance(repo, dict) else None
        if not isinstance(node, dict):
            continue
        author = str(_actor(node.get("author")).get("login") or "")
        reviews = [{"login": _actor(review.get("author")).get("login") or "", "state": review.get("state")}
                   for review in _nodes(node.get("reviews")) if isinstance(review, dict)]
        outcome = review_outcome({"state": node.get("state"),
                                  "approvedBy": verdicts_by(reviews, author, "APPROVED")}, viewer)
        if outcome:
            outcomes[key] = outcome
    return outcomes


def _scope_clauses(orgs=(), repos=(), budget=190):
    tokens = ["org:" + org for org in orgs] + ["repo:" + repo for repo in repos]
    if not tokens:
        return [""]
    clauses, current, length = [], [], 0
    for token in tokens:
        needed = len(token) + 1
        if current and length + needed > budget:
            clauses.append("".join(" " + item for item in current))
            current, length = [], 0
        current.append(token)
        length += needed
    if current:
        clauses.append("".join(" " + item for item in current))
    return clauses


def _dedupe_records(records):
    seen, unique = set(), []
    for record in records:
        url = record.get("url")
        if url and url not in seen:
            seen.add(url)
            unique.append(record)
    return unique


def search_github(orgs=(), repos=(), mine=None, previous=None):
    """Your PRs, those waiting on your review and those you reviewed. With
    `previous` (the last refresh's data), each search asks GitHub for full
    fields only of PRs that changed since (search_changed); without it, every
    PR is read in full."""
    authored = "is:pr is:open author:@me archived:false"
    clauses = _scope_clauses(orgs, repos)
    kinds = (("mine", authored, MINE_QUERY),
             ("requested", "is:pr is:open user-review-requested:@me archived:false", SEARCH_QUERY),
             ("reviewed", "is:pr is:open reviewed-by:@me -author:@me archived:false", REVIEWED_QUERY))
    searches = [(kind, prefix + clause, gql) for clause in clauses for kind, prefix, gql in kinds
                if kind != "mine" or mine is None]

    def run(kind, query, gql):
        if previous is None:
            return search(query, gql)
        cached = {record["url"]: record for record in previous.get(kind) or []}
        return search_changed(query, SEARCH_FIELDS[kind], cached, previous.get("viewer"))

    grouped = {"mine": [], "requested": [], "reviewed": []}
    viewer = None
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(len(searches), max(3, GITHUB_WORKERS))) as pool:
        results = list(pool.map(lambda item: (item[0], *run(*item)), searches))
    for kind, found_viewer, records in results:
        viewer = viewer or found_viewer
        grouped[kind].extend(records)
    if not viewer:
        raise SourceError("GitHub did not say who is signed in.")
    if mine is not None:
        if viewer == mine[0]:
            scope = {"mode": "selected", "orgs": orgs, "repos": repos} if orgs or repos else None
            # Ticket resolution consumes the body and strips fields from its input.
            grouped["mine"] = [dict(row) for row in mine[1] if in_scope(row["repo"], scope)]
        else:
            for clause in clauses:
                _, records = run("mine", authored + clause, MINE_QUERY)
                grouped["mine"].extend(records)
    return (
        viewer,
        _dedupe_records(grouped["mine"]),
        _dedupe_records(grouped["requested"]),
        _dedupe_records(grouped["reviewed"]),
    )


def fetch_github(searched, slack_posts, linear_workspace=None, previous=None, prefetched=(), orgs=(), repos=()):
    """A merged PR never changes again, so the previous fetch's record of one
    is reused instead of asking GitHub; most Slack-linked PRs are merged. A
    reused record has no body left, so the Linear workspace an earlier body
    linked carries over."""
    viewer, mine, requested, reviewed = searched
    previous = previous or {}
    scope = ({"mode": "selected", "orgs": list(orgs), "repos": list(repos)}
             if (orgs or repos) else {"mode": "all", "orgs": [], "repos": []})
    merged = {key_for_url(r["url"]): r for r in previous.get("linked") or [] if r["state"] == "MERGED"}
    ready = {key_for_url(r["url"]): r for r in prefetched}
    known = {key_for_url(r["url"]) for r in mine + requested + reviewed}
    linked_urls, reused, fetched = [], [], []
    for post in slack_posts:
        for link in post["links"]:
            if link["key"] not in known and in_scope(link["key"], scope):
                known.add(link["key"])
                if link["key"] in merged:
                    reused.append(merged[link["key"]])
                elif link["key"] in ready:
                    fetched.append(ready[link["key"]])
                else:
                    linked_urls.append(link["url"])
    fetched += fetch_linked(linked_urls)
    # A record search_changed reused has no body: its ticket and review
    # activity were worked out when it was read, and its reviews are gone.
    workspace = resolve_tickets([r for r in mine + requested + reviewed + fetched if "body" in r],
                                linear_workspace or previous.get("linearWorkspace"))
    linked = fetched + reused
    for record in reviewed:
        if "reviews" in record:
            record["reviewActivity"] = review_activity(record, viewer)
    for record in mine + requested + reviewed + linked:
        record.pop("reviews", None)
        record.pop("recentComments", None)
        record.pop("reviewRequests", None)
    return {"viewer": viewer, "mine": mine, "requested": requested, "reviewed": reviewed, "linked": linked,
            "linearWorkspace": workspace}


# A run that takes no more work on its PR. Not complete: an Orc run whose PR
# is open sits there, and its PR feedback round is how it takes more.
RUN_FINISHED = ("cancelled", "merged", "merged-to-parent")


def orc_runs_by_pr(runs_dir):
    """The Orc run each PR belongs to. Assistant PR cards key on it, so the
    choice depends only on the runs themselves, never on which meta.json was
    written last: a run that made the PR over a review of it, a live run over
    a finished one, one that recorded the PR over one seeded from it, then
    the earliest started, by the time in its id."""
    best = {}
    for entry, _, run in pr_runs(runs_dir):
        if not run.links:
            continue
        review = run.review is not None
        finished = run.status in RUN_FINISHED
        stamp = RUN_STAMP.search(entry.name)
        started = (stamp[1], int(stamp[2] or 1)) if stamp else ("~", 0)
        for key in run.links:
            order = (review, finished, not run.recorded, started, entry.name)
            if key not in best or order < best[key][0]:
                best[key] = (order, {"runId": entry.name, "title": run.title or entry.name,
                                     **({"harness": run.harness} if run.harness is not None else {}),
                                     **({"review": True} if review else {}),
                                     **({"finished": True} if finished else {})})
    return {key: value for key, (_order, value) in best.items()}


# Find from my runs ticks the repositories a run worked in this recently.
RUN_REPOS_RECENT_DAYS = 90


def runs_by_repo(runs_dir, remote, now):
    """The GitHub repositories Orc's runs worked in, most runs first, each
    with how many runs and when the latest one started. `remote(path)` names
    a checkout's GitHub repository, or None. A repository is `recent` when a
    run worked in it in the last RUN_REPOS_RECENT_DAYS."""
    found = {}
    remotes = {}
    for entry, mtime, run in pr_runs(runs_dir):
        if run.project and run.project not in remotes:
            remotes[run.project] = remote(run.project)
        repo = remotes.get(run.project)
        if not repo:
            continue
        started = run_started(entry.name, mtime)
        item = found.setdefault(repo.lower(), {"repo": repo, "runs": 0, "last": None})
        item["runs"] += 1
        if started is not None and (item["last"] is None or started > item["last"]):
            item["last"] = started
    cutoff = now - RUN_REPOS_RECENT_DAYS * 86400
    repos = sorted(found.values(), key=lambda item: (-item["runs"], -(item["last"] or 0), item["repo"].lower()))
    return [{"repo": item["repo"], "runs": item["runs"], "lastRunAt": iso(item["last"]) if item["last"] else None,
             "recent": item["last"] is not None and item["last"] >= cutoff} for item in repos]


# Port of workbench pr-inbox lib/filter-engine.ts, so sections behave the same in both tools.

TITLE_OPERATORS = ("contains", "does_not_contain", "starts_with", "does_not_start_with",
                   "ends_with", "does_not_end_with", "equals", "does_not_equal")
FIELDS = {
    "author": (("is", "is_not"), None),
    "repo": (("is", "is_not"), None),
    "title": (TITLE_OPERATORS, None),
    "labels": (("includes", "does_not_include"), None),
    "pr_status": (("is", "is_not"), ("open", "draft", "merged", "closed")),
    "review_status": (("equals", "does_not_equal"), ("approved", "changes_requested", "review_required",
                                                      "has_approvals", "has_requested_reviewers",
                                                      "has_comment_reviews")),
    "requested_reviewers": (("includes", "does_not_include"), None),
    "check_status": (("is", "is_not"), ("success", "failure", "pending", "none")),
    "mergeable": (("is", "is_not"), ("conflicting", "mergeable")),
    # Orc's own field: feedback from a reviewer or Zerohands since the last push.
    "feedback": (("is", "is_not"), ("new",)),
}


def _positive(operator):
    return operator in ("is", "equals", "includes", "contains", "starts_with", "ends_with")


def evaluate_condition(pr, condition, viewer):
    field, operator, value = condition["field"], condition["operator"], condition["value"]
    if value == "@me":
        value = viewer or ""
    value = value.lower()
    if field == "title":
        title = pr["title"].lower()
        return {"contains": value in title, "does_not_contain": value not in title,
                "starts_with": title.startswith(value), "does_not_start_with": not title.startswith(value),
                "ends_with": title.endswith(value), "does_not_end_with": not title.endswith(value),
                "equals": title == value, "does_not_equal": title != value}[operator]
    if field == "author":
        match = pr["author"].lower() == value
    elif field == "repo":
        match = pr["repo"].lower() == value
    elif field == "labels":
        wanted = {v.strip() for v in value.split(",") if v.strip()}
        match = any(label["name"].lower() in wanted for label in pr["labels"])
    elif field == "requested_reviewers":
        match = any(reviewer.lower() == value for reviewer in pr["requestedReviewers"])
    elif field == "pr_status":
        state = pr["state"].upper()
        match = {"open": state == "OPEN" and not pr["isDraft"], "draft": pr["isDraft"],
                 "merged": state == "MERGED", "closed": state == "CLOSED"}[value]
    elif field == "review_status":
        match = {"approved": pr["reviewStatus"] == "approved",
                 "changes_requested": pr["reviewStatus"] == "changes_requested",
                 "review_required": pr["reviewStatus"] == "review_required",
                 "has_approvals": pr["approvals"] > 0,
                 "has_requested_reviewers": bool(pr["requestedReviewers"]),
                 "has_comment_reviews": bool(pr.get("hasCommentReviews"))}[value]
    elif field == "check_status":
        match = (pr["checkStatus"] or "none") == value
    elif field == "mergeable":
        match = pr["mergeable"].lower() == value
    elif field == "feedback":
        match = bool(pr.get("feedback"))
    else:
        return True
    return match if _positive(operator) else not match


def evaluate_section(pr, section, viewer):
    repos = section.get("repos")
    if repos and not any(pr["repo"].lower() == repo.lower() for repo in repos):
        return False
    groups = section["filters"]
    return not groups or any(all(evaluate_condition(pr, c, viewer) for c in group) for group in groups)


def validate_sections(value):
    """The configured sections, or raises ValueError naming the first problem."""
    if not isinstance(value, list) or not value:
        raise ValueError("it must be a non-empty list")
    sections, ids = [], set()
    for index, section in enumerate(value):
        where = "section %d" % (index + 1)
        if not isinstance(section, dict):
            raise ValueError(where + " is not an object")
        title = section.get("title")
        if not isinstance(title, str) or not title.strip():
            raise ValueError(where + " has no title")
        section_id = section.get("id")
        if section_id is None:
            section_id = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "section-%d" % (index + 1)
        if not isinstance(section_id, str) or not section_id or section_id in ids:
            raise ValueError(where + " has a missing or duplicate id")
        ids.add(section_id)
        repos = section.get("repos")
        if repos is not None and not (isinstance(repos, list) and all(isinstance(r, str) for r in repos)):
            raise ValueError(where + " repos must be a list of owner/name strings")
        groups = section.get("filters", [])
        if not isinstance(groups, list) or not all(isinstance(g, list) for g in groups):
            raise ValueError(where + " filters must be a list of condition lists")
        for group in groups:
            for condition in group:
                if not isinstance(condition, dict) or condition.get("field") not in FIELDS:
                    raise ValueError(where + " has an unknown filter field")
                operators, values = FIELDS[condition["field"]]
                if condition.get("operator") not in operators:
                    raise ValueError("%s: %s does not support %r" % (where, condition["field"],
                                                                    condition.get("operator")))
                if not isinstance(condition.get("value"), str) or not condition["value"]:
                    raise ValueError(where + " has a filter without a value")
                if values and condition["value"] not in values:
                    raise ValueError("%s: %s cannot be %r" % (where, condition["field"], condition["value"]))
        sections.append({"id": section_id, "title": title.strip(), "repos": repos, "filters": groups})
    return sections


def assign_sections(prs, sections, viewer):
    ordered = sorted(prs, key=lambda pr: pr.get("updatedAt") or "", reverse=True)
    assigned, result = set(), []
    for section in sections:
        items = []
        for pr in ordered:
            if pr["url"] not in assigned and evaluate_section(pr, section, viewer):
                assigned.add(pr["url"])
                items.append(pr)
        if items:
            result.append({"id": section["id"], "title": section["title"], "items": items})
    return result


def _pr_ref(row):
    return {"repo": row["repo"], "number": row["number"], "url": row["url"]}


def link_related(rows):
    """Marks PRs stacked on another PR (its base branch is that PR's head in
    the same repo) or sharing a ticket with one, and gives each connected set a
    group ordered from the bottom of the stack up."""
    parent = {row["url"]: row["url"] for row in rows}

    def root(url):
        while parent[url] != url:
            parent[url] = parent[parent[url]]
            url = parent[url]
        return url

    heads = {(row["repo"], row["headRef"]): row for row in rows if row.get("headRef")}
    for row in rows:
        base = heads.get((row["repo"], row.get("baseRef")))
        if base is not None and base is not row:
            row["stackedOn"] = _pr_ref(base)
            parent[root(row["url"])] = root(base["url"])
    stack_of = {row["url"]: root(row["url"]) for row in rows}
    by_ticket = {}
    for row in rows:
        ref = (row.get("ticket") or {}).get("ref")
        if ref:
            by_ticket.setdefault(ref, []).append(row)
    for linked in by_ticket.values():
        for row in linked:
            others = [_pr_ref(other) for other in linked if stack_of[other["url"]] != stack_of[row["url"]]]
            if others:
                row["linkedWith"] = others
            parent[root(row["url"])] = root(linked[0]["url"])
    # A description that links another pull request links the two, whichever
    # of them names the other.
    by_key = {key_for_url(row["url"]): row for row in rows}
    for row in rows:
        for key in row.get("bodyLinks") or ():
            other = by_key.get(key)
            if other is None or other is row:
                continue
            for one, two in ((row, other), (other, row)):
                with_ = one.setdefault("linkedWith", [])
                if stack_of[one["url"]] != stack_of[two["url"]] and all(t["url"] != two["url"] for t in with_):
                    with_.append(_pr_ref(two))
                if not with_:
                    one.pop("linkedWith")
            parent[root(row["url"])] = root(other["url"])

    by_url = {row["url"]: row for row in rows}

    def depth(row, seen=()):
        base = by_url.get((row.get("stackedOn") or {}).get("url"))
        return 0 if base is None or base["url"] in seen else 1 + depth(base, seen + (row["url"],))

    components = {}
    for index, row in enumerate(rows):
        components.setdefault(root(row["url"]), []).append((depth(row), index, row))
    for members in components.values():
        if len(members) < 2:
            continue
        members.sort(key=lambda member: member[:2])
        kind = "stack" if any("stackedOn" in row for _depth, _index, row in members) else "linked"
        for position, (_depth, _index, row) in enumerate(members):
            row["group"] = {"id": members[0][2]["url"], "kind": kind, "position": position, "size": len(members)}
    return rows


def stack_members(records, url):
    """The PRs stacked with the one at `url`, from the bottom of its stack
    up: each one whose base branch is another's head in the same repository,
    found both ways from it. A stack that forks keeps each level together,
    lowest number first. [] when that PR is not among `records`."""
    by_key = {key_for_url(record["url"]): record for record in records}
    target = by_key.get(key_for_url(url))
    if target is None:
        return []
    heads = {(record["repo"], record.get("headRef")): record for record in records if record.get("headRef")}
    bottom, seen = target, {key_for_url(target["url"])}
    while True:
        base = heads.get((bottom["repo"], bottom.get("baseRef")))
        if base is None or key_for_url(base["url"]) in seen:
            break
        seen.add(key_for_url(base["url"]))
        bottom = base
    members, level, seen = [], [bottom], {key_for_url(bottom["url"])}
    while level:
        members.extend(sorted(level, key=lambda record: record["number"]))
        above = [record for record in records
                 if key_for_url(record["url"]) not in seen
                 and any(record["repo"] == below["repo"] and below.get("headRef")
                         and record.get("baseRef") == below["headRef"] for below in level)]
        seen.update(key_for_url(record["url"]) for record in above)
        level = above
    return members


def stack_next(records, url, viewer=None, reviewed=()):
    """The PR to review after the one at `url`: the lowest in its stack that
    is open, not a draft, not the viewer's own and not in `reviewed` (PR
    keys), as {record, position, size} with position counted from 1 at the
    bottom. None when that PR is in no stack or nothing in it is left."""
    members = stack_members(records, url)
    if len(members) < 2:
        return None
    done = {key_for_url(url), *reviewed}
    for position, record in enumerate(members, 1):
        if (key_for_url(record["url"]) not in done and record.get("state") == "OPEN"
                and not record.get("isDraft")
                and not (viewer and (record.get("author") or "").lower() == viewer.lower())):
            return {"record": record, "position": position, "size": len(members)}
    return None


def reaction_names(opts):
    """Every reaction that marks a review post picked up or done: the two
    chosen in the Slack plugin's Reactions section and the older
    pickedUpReactions list."""
    return list(dict.fromkeys([opts["pickedUpReaction"], opts["doneReaction"], *opts["pickedUpReactions"]]))


def is_done(name, opts):
    """Whether `name` marks a post done: the chosen done reaction, or a
    check mark from the older list, so a teammate's ✔️ still counts."""
    return name == opts["doneReaction"] or (name in opts["pickedUpReactions"] and "check" in name)


def reaction_emoji(field, name):
    return next((emoji for choice, emoji in REACTION_CHOICES[field] if choice == name), ":%s:" % name)


def post_state(reactions, opts):
    names = {r["name"] for r in reactions if r.get("count", 0) > 0}
    if any(is_done(name, opts) for name in names):
        return "approved"
    if names & set(reaction_names(opts)):
        return "picked-up"
    return "waiting"


def shared_tick(post, opts, you):
    """Whether the only done mark on a post that links several PRs is yours.
    One reaction covers the whole post, so it cannot say which PRs you did."""
    done = [r["name"] for r in post["reactions"] if r.get("count", 0) > 0 and is_done(r["name"], opts)]
    return (bool(you and done) and len({link["key"] for link in post["links"]}) > 1
            and all((post.get("reactedById") or {}).get(name) == [you] for name in done))


def approved_by_viewer(data):
    """Keys of the PRs in a GitHub read whose latest review by the viewer approves them."""
    viewer = (data.get("viewer") or "").lower()
    return {key_for_url(record["url"]) for group in ("linked", "requested", "reviewed")
            for record in data.get(group) or ()
            if viewer and viewer in {login.lower() for login in record.get("approvedBy") or ()}}


def slack_by_pr(posts, opts, you=None, approved=()):
    """Each linked PR's Slack summary: its earliest post, the strongest state
    any post reached, and whether `you` (the viewer's Slack user ID) left a
    picked-up reaction on any of its posts. Your done mark on a post linking
    several PRs says you picked each one up, and approved only those in
    `approved`, the keys of the PRs you approved on GitHub."""
    workspace = re.sub(r"^https?://", "", opts.get("slackWorkspaceUrl") or "").strip("/")
    grouped = collections.defaultdict(list)
    for post in sorted(posts, key=lambda p: p["epoch"]):
        for link in post["links"]:
            grouped[link["key"]].append((post, link["tag"]))
    result = {}
    for key, entries in grouped.items():
        first = entries[0][0]
        tags = {t for _, t in entries if t}
        # The first tag it was posted under; None when every post left it untagged.
        tag = next((t for _, t in entries if t), None)
        reactions = {}
        for post, _tag in entries:
            for reaction in post["reactions"]:
                reactions[reaction["name"]] = max(reactions.get(reaction["name"], 0), reaction["count"])
        shared = [key not in approved and shared_tick(post, opts, you) for post, _ in entries]
        state = max(("picked-up" if tick else post_state(post["reactions"], opts)
                     for (post, _), tick in zip(entries, shared)), key=STATE_RANK.get)
        # The people behind the state: a tick for approved, eyes or the
        # like for picked up, which a shared tick counts as.
        post_marks = [[name for name in reaction_names(opts)
                       if (is_done(name, opts) and not tick) == (state == "approved")] for tick in shared]
        marks = list(dict.fromkeys(name for names in post_marks for name in names))
        by = [who for (post, _), names in zip(entries, post_marks) for name in names
              for who in (post.get("reactedBy") or {}).get(name) or []]
        # The same people with their Slack pictures, and which of them is you.
        people = {}
        for (post, _), names_shown in zip(entries, post_marks):
            pictures = post.get("reactedPictures") or {}
            for name in names_shown:
                names = (post.get("reactedBy") or {}).get(name) or []
                for who, user_id in zip(names, (post.get("reactedById") or {}).get(name) or []):
                    people.setdefault(who, {"name": who, "avatarUrl": pictures.get(user_id),
                                            "you": bool(you) and user_id == you})
        by_you = bool(you) and state != "waiting" and any(
            you in ((post.get("reactedById") or {}).get(name) or [])
            for post, _ in entries for name in reaction_names(opts))
        result[key] = {"tag": tag, "tags": sorted(tags),
                       "postedAt": iso(first["epoch"]), "postedBy": first["postedBy"],
                       # A later post about the same pull request is new activity on it.
                       "lastPostedAt": iso(entries[-1][0]["epoch"]),
                       "channel": first["channel"],
                       "channels": sorted({post["channel"] for post, _ in entries if post.get("channel")}),
                       "permalink": permalink(first["domain"] or workspace, first["channelId"], first["ts"]),
                       "reactions": [{"name": n, "count": c} for n, c in reactions.items()],
                       "state": state, "marks": marks, "by": list(dict.fromkeys(by)), "byYou": by_you,
                       "people": [] if state == "waiting" else list(people.values())}
    return result


# The most review asks the saved state keeps, newest first.
ASKED_MAX = 200


def open_pr_keys(data):
    """Keys of the open pull requests a GitHub read found, in every group."""
    return {key_for_url(r["url"]) for group in ("linked", "mine", "requested", "reviewed")
            for r in (data or {}).get(group) or () if isinstance(r, dict) and r.get("url")
            and r.get("state") not in ("MERGED", "CLOSED")}


def prune_asked(asked, open_keys, oldest):
    """The review asks worth keeping: those whose pull request is open, or
    posted at or after `oldest` (epoch seconds), as Slack's own posts are kept.
    At most ASKED_MAX, newest first. `open_keys` None keeps every PR's ask
    inside the cap, for when GitHub could not say which are open."""
    kept = {}
    for key, entry in (asked or {}).items():
        posted = _instant(entry.get("postedAt")) if isinstance(entry, dict) else None
        if posted is None:
            continue
        if open_keys is None or key in open_keys or posted.timestamp() >= oldest:
            kept[key] = (posted, entry)
    newest = sorted(kept, key=lambda key: kept[key][0], reverse=True)[:ASKED_MAX]
    return {key: kept[key][1] for key in newest}


def board_slack(state, opts, approved=()):
    """slack_by_pr of the saved reads, with your own marks told apart.
    `approved` adds PRs you approved since GitHub was last read."""
    return slack_by_pr(visible_slack_posts(state, opts), opts, viewer_slack_id(state, opts),
                       approved_by_viewer(state["github"].get("data") or {}).union(approved))


def approved_in_orc(last, state):
    """Keys of the PRs whose newest Orc review (`last_reviews`) you posted as
    an approval since GitHub was read. After a read GitHub says, as an
    approval can be dismissed there."""
    read_at = _epoch(state["github"].get("fetchedAt")) or 0
    return {key for key, review in last.items()
            if review["event"] == "APPROVE" and (_epoch(review["at"]) or 0) >= read_at}


def pr_posts(state, opts):
    """Each PR's Slack post as the PR card shows it: what a read of the
    watched channels found, else the review ask Orc saved. A review ask posted
    from Orc shows at once, and stays for a channel Pull requests does not
    read; once a read finds it, the read wins."""
    posts = board_slack(state, opts)
    for key, asked in (state.get("askedPosts") or {}).items():
        if key not in posts and isinstance(asked, dict):
            posts[key] = asked_summary(asked)
    return posts


def asked_already(post, now):
    """Why Ask for review is refused for a PR that has `post` already."""
    where = " in #%s" % post["channel"] if post.get("channel") else ""
    when = _instant(post.get("postedAt"))
    if when is None:
        return "Already asked for review%s." % where
    return "Already asked for review%s %s." % (where, _at(when, now))


def _at(when, now):
    """A time in the past in a few words: "at 14:05" today, else "on 19 Dec"."""
    local = when.astimezone()
    today = datetime.fromtimestamp(now).astimezone().date() == local.date()
    return local.strftime("at %H:%M") if today else "on %d %s" % (local.day, local.strftime("%b"))


def asked_summary(asked):
    """A review ask Orc posted, shaped like slack_by_pr's summary of a post
    no one has reacted to yet."""
    return {"tag": None, "tags": [], "postedAt": asked.get("postedAt"), "postedBy": None,
            "lastPostedAt": asked.get("postedAt"), "channel": asked.get("channel"),
            "channels": [asked["channel"]] if asked.get("channel") else [],
            "permalink": asked.get("permalink"), "reactions": [], "state": "waiting", "marks": [],
            "by": [], "byYou": False, "people": [], "asked": True}


def slack_channels(state, opts):
    """Select current channels in settings order and read single-channel caches from older versions."""
    slack = state["slack"]
    reads = slack.get("channels")
    if reads is None:
        name = (slack.get("data") or {}).get("channel")
        reads = {name: slack} if name else {}
    return {name: reads.get(name, {}) for name in opts["slackChannels"]}


def slack_read_at(state, opts):
    """When Orc last read each watched channel, by name; None for one it
    never has."""
    return {name: read.get("fetchedAt") for name, read in slack_channels(state, opts).items()}


def slack_metadata(state, opts):
    channels = slack_channels(state, opts)
    # The Slack plugin as Manager.options found it: "off", "signed-out" or "ready".
    plugin = opts.get("slackStatus", SLACK_READY)
    connected = plugin == SLACK_READY and (
        not channels or any(read.get("connected") is not False for read in channels.values()))
    enabled = opts.get("useSlack", True)
    shown = enabled and opts.get("repoScope") is not None and bool(channels) and connected
    errors = [(name, read["error"]) for name, read in channels.items() if read.get("error")] if shown else []
    error = " ".join("#%s: %s" % (name, err) if len(channels) > 1 else err for name, err in errors)
    times = [read["fetchedAt"] for read in channels.values() if read.get("fetchedAt")] if shown else []
    return {"channel": opts["slackChannel"], "channels": list(channels),
            "channelTeams": {name: team for name, team in (opts.get("slackChannelTeams") or {}).items()
                             if name in channels},
            "untaggedChannels": [name for name in opts.get("slackUntaggedChannels") or () if name in channels],
            "lookbackDays": opts["lookbackDays"],
            "nudge": opts.get("slackNudge"), "nudgeDefault": nudge_text(state, {"slackNudge": None}),
            "enabled": enabled, "plugin": plugin != SLACK_OFF, "connected": connected, "shown": shown,
            "ok": not errors, "error": error or None, "fetchedAt": max(times, default=None)}


def slack_posts(channels):
    posts = []
    for name, read in channels.items():
        if read.get("connected") is False:
            continue
        data = read.get("data") or {}
        posts.extend(dict(post, channel=name, channelId=data.get("channelId"), domain=data.get("domain"))
                     for post in data.get("posts") or [])
    return posts


def visible_slack_posts(state, opts):
    return slack_posts(slack_channels(state, opts)) if slack_metadata(state, opts)["shown"] else []


def slack_due(read, now, stale_after):
    attempted = read.get("attemptedAt")
    return attempted is None or now - attempted > stale_after


def stale_rows(posts, slack, records, orc_runs, requested_keys, now):
    """Open PRs whose first post is STALE_DAYS old and still has no picked-up
    reaction, oldest first. Yours count too, so you can bump them."""
    first = {}
    for post in posts:
        for link in post["links"]:
            first[link["key"]] = min(first.get(link["key"], post["epoch"]), post["epoch"])
    cutoff = now - STALE_DAYS * 86400
    rows = []
    for key, summary in slack.items():
        record = records.get(key)
        if (record and record["state"] == "OPEN" and not record["isDraft"]
                and summary["state"] == "waiting" and first[key] <= cutoff):
            row = to_row(record, slack, orc_runs, requested_keys)
            row["waitingSince"] = summary["postedAt"]
            rows.append(row)
    rows.sort(key=lambda row: row["waitingSince"] or "")
    return rows


def slack_self(posts, authors, viewer):
    """The viewer's Slack user ID: whoever posts the viewer's own PRs most
    often. Slack's reactions name people by ID, so this tells your 👀 apart."""
    if not viewer:
        return None
    counts = collections.Counter(
        post["userId"] for post in posts
        if not post["bot"] and post.get("userId")
        and any(authors.get(link["key"], "").lower() == viewer.lower() for link in post["links"]))
    return counts.most_common(1)[0][0] if counts else None


def viewer_slack_id(state, opts):
    """The viewer's Slack user ID from the saved reads, as slack_self finds
    it, or None while no read tells."""
    data = state["github"].get("data") or {}
    authors = {key_for_url(record["url"]): record["author"]
               for group in ("linked", "requested", "mine") for record in data.get(group) or []}
    return slack_self(visible_slack_posts(state, opts), authors, data.get("viewer") or "")


def record_reaction(post, reaction, added, you, posts):
    """Count the viewer's new `reaction` on a saved post. With the viewer's
    Slack ID known, add them to the people behind it, so the next read keeps
    the names; else forget the names so that read asks Slack again."""
    mine = next((r for r in post["reactions"] if r["name"] == reaction), None)
    if mine:
        mine["count"] += int(added)
    else:
        post["reactions"].append({"name": reaction, "count": 1})
    name = next((other["postedBy"] for other in posts if you and other.get("userId") == you), None)
    if not (you and name and isinstance(post.get("reactedBy"), dict) and isinstance(post.get("reactedById"), dict)):
        post.pop("reactedBy", None)
        post.pop("reactedById", None)
        return
    if you not in post["reactedById"].setdefault(reaction, []):
        post["reactedById"][reaction].append(you)
        post["reactedBy"].setdefault(reaction, []).append(name)


def forget_reaction(post, reaction, you):
    """Take the viewer's `reaction` off a saved post, the opposite of
    record_reaction, so the page shows it gone before Slack is read again."""
    mine = next((r for r in post["reactions"] if r["name"] == reaction), None)
    if mine:
        mine["count"] -= 1
        if mine["count"] <= 0:
            post["reactions"].remove(mine)
    ids, names = post.get("reactedById"), post.get("reactedBy")
    if not (isinstance(ids, dict) and isinstance(names, dict)):
        return
    people = ids.get(reaction) or []
    if you in people:
        index = people.index(you)
        del people[index]
        if index < len(names.get(reaction) or []):
            del names[reaction][index]
    for field in (ids, names):
        if not field.get(reaction):
            field.pop(reaction, None)


def posted_teams(posts, authors):
    """Each author's team as Slack shows it: the tag they post their own pull
    requests under most often, other than All, the latest breaking a tie.
    Keyed by lower-case GitHub login."""
    counts, latest = collections.defaultdict(collections.Counter), collections.defaultdict(dict)
    for post in posts:
        for link in post["links"]:
            author = authors.get(link["key"], "").lower()
            if link["tag"] and link["tag"] != "All" and author:
                counts[author][link["tag"]] += 1
                latest[author][link["tag"]] = max(latest[author].get(link["tag"], 0), post["epoch"])
    return {author: max(tags, key=lambda tag: (tags[tag], latest[author][tag])) for author, tags in counts.items()}


def detect_team(posts, authors, viewer):
    return posted_teams(posts, authors).get(viewer.lower()) if viewer else None


def viewer_team(opts, posts, authors, viewer):
    """Your team and where the suggestion came from."""
    low = (viewer or "").lower()
    typed = next((team["name"] for team in opts.get("teams") or []
                  if low and low in {login.lower() for login in team["members"]}), None)
    if typed:
        return typed, f"Your team in Pull requests settings is {typed}."
    detected = detect_team(posts, authors, viewer)
    return detected, f"Your PRs are most often tagged {detected} in Slack." if detected else None


def ask_buttons(opts, posts, team):
    """The buttons a pop-up asks for review with: yours, or else your team in
    its own channel, then everyone in the first shared channel where people
    tag posts All. The channel last posted to joins them when none of them
    posts there."""
    if opts.get("slackAsks"):
        return opts["slackAsks"]
    channels, placed, last = opts["slackChannels"], opts.get("slackChannelTeams") or {}, opts.get(ASK_CHANNEL)

    def ask(label, channel, tag):
        return {"label": label[:ASK_LABEL_MAX], "channel": channel,
                "message": "*%s:* %s" % (tag, ASK_PR) if tag else ASK_PR}

    shared = [name for name in channels if placed.get(name, "All") == "All"]
    own = next((name for name in channels if team and placed.get(name, "").lower() == team.lower()), None)
    everyone = {post["channel"] for post in posts if any(link["tag"] == "All" for link in post["links"])}
    asks = []
    if team and (own or shared):
        asks.append(ask("Ask %s" % team, own or shared[0], team))
    asks += [ask("Ask everyone", name, "All") for name in shared if name in everyone][:1]
    if not asks:
        first = last or next(iter(channels), None)
        return [ask("Ask for review", first, team)] if first else []
    if last and last not in {item["channel"] for item in asks}:
        asks.append(ask("Ask #%s" % last, last, team))
    return asks


def team_members(posts, authors, typed):
    """Who is in which team: the typed teams, then each other author's team
    from Slack. `order` lists the typed teams first, as typed, then the rest
    by name, so Group by team draws them in that order."""
    members = {author: {"team": team, "typed": False} for author, team in posted_teams(posts, authors).items()}
    for team in typed:
        for login in team["members"]:
            members[login.lower()] = {"team": team["name"], "typed": True}
    named = [team["name"] for team in typed]
    known = {name.lower() for name in named}
    order = named + sorted({item["team"] for item in members.values() if item["team"].lower() not in known})
    return {"members": members, "order": order}


def to_row(record, slack, orc_run, requested_keys):
    key = key_for_url(record["url"])
    row = {k: v for k, v in record.items() if k not in ("body", "reviews")}
    row.update(slack=slack.get(key), orcRun=orc_run.get(key),
               reviewRequestedFromYou=key in requested_keys, waitingSince=None)
    return row


def needs_rereview(row):
    activity = row.get("reviewActivity") or {}
    return bool(activity.get("repliedAt") or activity.get("pushedAt"))


def empty_state():
    return {"version": 1, "attemptedAt": None, "fetchedAt": None,
            "github": {"ok": True, "error": None, "fetchedAt": None, "data": None},
            "slack": {"channels": {}},
            "orcRuns": {}}


def assemble(state, opts, refreshing, now=None, approved=()):
    now = time.time() if now is None else now
    data = state["github"].get("data") or {}
    scope = _effective_scope(opts)
    tickets = opts.get("linearTickets", True)
    github = {group: [r if tickets else {**r, "ticket": None} for r in data.get(group) or []
                      if in_scope(r["repo"], scope)]
              for group in ("mine", "requested", "reviewed", "linked")}
    viewer = data.get("viewer")
    posts = visible_slack_posts(state, opts)
    notices = []
    sections = DEFAULT_SECTIONS
    if opts.get("sections") is not None:
        try:
            sections = validate_sections(opts["sections"])
        except ValueError as error:
            notices.append("prManager.sections is invalid: %s; using the default sections." % error)
    records = {}
    for group in ("linked", "requested", "mine"):
        for record in github[group]:
            records[key_for_url(record["url"])] = record
    requested_keys = {key_for_url(r["url"]) for r in github["requested"]}
    authors = {key: record["author"] for key, record in records.items()}
    slack = slack_by_pr(posts, opts, slack_self(posts, authors, viewer),
                        approved_by_viewer(data).union(approved))
    orc_runs = state.get("orcRuns") or {}
    # Drafts included: a list of yours can show them. Nothing waits on a
    # reviewer while it is a draft, so none of them waits here.
    posted = {key: records[key] for key in slack
              if key in records and records[key]["state"] == "OPEN"
              and (not viewer or records[key]["author"].lower() != viewer.lower())}
    waiting = {key: record for key, record in posted.items()
               if slack[key]["state"] == "waiting" and not record["isDraft"]}
    for record in github["requested"]:
        if record["state"] == "OPEN":
            waiting[key_for_url(record["url"])] = record
    # Your review re-requested on a PR you already reviewed is a review you
    # started, not a new one to pick up.
    started = {key_for_url(r["url"]) for r in github["reviewed"]
               if (r.get("reviewActivity") or {}).get("reviewedAt")}
    waiting_rows = []
    for key, record in waiting.items():
        if key in started:
            continue
        row = to_row(record, slack, orc_runs, requested_keys)
        row["waitingSince"] = (row["slack"] or {}).get("postedAt") or record["createdAt"]
        waiting_rows.append(row)
    waiting_rows.sort(key=lambda row: row["waitingSince"] or "")
    link_related(waiting_rows)
    posted_rows = []
    for record in posted.values():
        row = to_row(record, slack, orc_runs, requested_keys)
        row["waitingSince"] = row["slack"]["postedAt"]
        posted_rows.append(row)
    posted_rows.sort(key=lambda row: row["waitingSince"] or "")
    link_related(posted_rows)
    reviewed_rows = [to_row(r, slack, orc_runs, requested_keys) for r in github["reviewed"]
                     if r["state"] == "OPEN"
                     and (key_for_url(r["url"]) not in waiting or key_for_url(r["url"]) in started)
                     and (not viewer or r["author"].lower() != viewer.lower())]
    reviewed_rows.sort(key=lambda row: row.get("updatedAt") or "", reverse=True)
    reviewed_rows.sort(key=lambda row: (not (row.get("reviewActivity") or {}).get("reRequestedAt"),
                                        not needs_rereview(row)))
    link_related(reviewed_rows)
    mine = [to_row(r, slack, orc_runs, requested_keys) for r in github["mine"]
            if r["state"] == "OPEN"]
    for row in mine:
        row["actionReasons"] = action_reasons(row)
    link_related(mine)
    return {
        "viewer": {"login": viewer} if viewer else None,
        "onboardingComplete": opts.get("repoScope") is not None,
        "repoScope": opts.get("repoScope"),
        "visibleLists": opts["visibleLists"],
        # Null until you save a board; the page then orders the ticked lists.
        "boardLists": opts.get("boardLists"),
        # Pull requests you archived; the page hides each until it moves on.
        "archived": opts.get("archived") or {},
        "columns": opts["columns"],
        "linearTickets": opts.get("linearTickets", True),
        "refreshing": refreshing,
        "fetchedAt": state.get("fetchedAt"),
        "github": {k: state["github"].get(k) for k in ("ok", "error", "fetchedAt")},
        "slack": {**slack_metadata(state, opts),
                  # What the settings start from: your buttons, or Orc's own.
                  "asks": ask_buttons(opts, posts, viewer_team(opts, posts, authors, viewer)[0]),
                  "ownAsks": bool(opts.get("slackAsks"))},
        "team": {"detected": detect_team(posts, authors, viewer),
                 "tags": sorted({link["tag"] for post in posts for link in post["links"] if link["tag"]}),
                 "teams": opts.get("teams") or [],
                 **team_members(posts, authors, opts.get("teams") or [])},
        "notices": notices,
        "waiting": waiting_rows,
        # Every open post by someone else in the order it was posted, picked
        # up or not, drafts too: the page lists your team's from here.
        "posted": posted_rows,
        "stale": stale_rows(posts, slack, records, orc_runs, requested_keys, now),
        "reviewed": reviewed_rows,
        "sections": assign_sections(mine, sections, viewer),
        # Unfiltered, so a configured section that matches none of your PRs
        # never hides one from the assistant's proposals.
        "mine": mine,
        # Decided from the config, never from the sections sent back: only
        # sections with rows are sent, so an empty Ready to merge is normal.
        "customSections": sections is not DEFAULT_SECTIONS
        and not {"ready", "needs-action"} <= {section["id"] for section in sections},
        "readyToOpen": [],
    }


def refresh_slack_channel(name, read, opts, now, open_keys, sources_changed, link):
    if sources_changed is not None and sources_changed.is_set():
        return
    channel_opts = {**opts, "slackChannel": name,
                    "slackChannelId": opts["slackChannelId"] if name == opts["slackChannel"] else None}
    data = read.get("data") or {}
    read["attemptedAt"] = now
    try:
        fresh = fetch_slack(channel_opts, link, data.get("channelId"), now, data.get("posts"), open_keys)
        read.update(error=fresh.pop("warning", None), fetchedAt=iso(now), data=fresh, connected=True)
    except SlackNotConnected as error:
        read.update(error=str(error), connected=False)
    except SourceError as error:
        # A failed read says nothing about the sign-in.
        read.update(error=str(error), connected=None)
    except Exception as error:   # a parser bug must not take GitHub down with it
        read.update(error="Slack could not be read: %s." % error)


def refresh_state(previous, opts, runs_dir, now=None, force=False, slack=True, sources_changed=None,
                  link=None, mine=None):
    """A new state from GitHub, and from Slack, unless slack is False. With
    the Slack plugin's sign-in (`link`, None while that plugin is off), a
    channel is read when forced or when its read is SLACK_STALE_SECONDS old.
    Signed out, Slack is not read. A source that fails keeps its last good
    data and reports why."""
    now = time.time() if now is None else now
    state = json.loads(json.dumps(previous))
    state["attemptedAt"] = now
    channels = slack_channels(state, opts)
    state["slack"] = {"channels": channels}
    previous_linked = (previous["github"].get("data") or {}).get("linked") or []
    linked_keys = {link["key"] for post in visible_slack_posts(state, opts) for link in post["links"]}
    scope = _effective_scope(opts)
    orgs, repos = scope["orgs"], scope["repos"]
    # Check now reads every PR in full, and so does every FULL_REFRESH_EVERY-th
    # refresh; the others read in full only the PRs that changed.
    # A failed read keeps the last good data, which still says what changed.
    known = state["github"].get("data")
    light_reads = previous["github"].get("lightReads") or 0
    full = force or not known or light_reads >= FULL_REFRESH_EVERY - 1
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        searching = pool.submit(search_github, orgs, repos, mine, None if full else known)
        # Slack is the slow source, so PRs it linked last time load alongside it.
        # Every open PR the last refresh knew, yours and your reviews' too:
        # an old Slack post of one stays on the board.
        open_keys = open_pr_keys(previous["github"].get("data"))
        prefetching = pool.submit(fetch_linked, [
            r["url"] for r in previous_linked if r["state"] != "MERGED" and in_scope(r["repo"], scope)
            and key_for_url(r["url"]) in linked_keys
        ])
        if slack and opts.get("useSlack", True) and opts.get("repoScope") is not None and signed_in(link, opts):
            with concurrent.futures.ThreadPoolExecutor(max_workers=SLACK_WORKERS) as slack_pool:
                for name, read in channels.items():
                    if force or slack_due(read, now, SLACK_STALE_SECONDS):
                        slack_pool.submit(refresh_slack_channel, name, read, opts, now, open_keys, sources_changed,
                                          link)
            state["bumpEmoji"] = find_bump_emoji(link, opts, previous.get("bumpEmoji"), now)
        try:
            github = fetch_github(searching.result(), visible_slack_posts(state, opts), opts.get("linearWorkspace"),
                                  state["github"].get("data"), prefetching.result(), orgs, repos)
            state["github"] = {"ok": True, "error": None, "fetchedAt": iso(now), "data": github,
                               "lightReads": 0 if full else light_reads + 1}
        except SourceError as error:
            state["github"].update(ok=False, error=str(error))
    state["orcRuns"] = orc_runs_by_pr(runs_dir)
    state["fetchedAt"] = iso(now)
    return state


def signed_in(link, opts):
    """Whether the Slack plugin's sign-in can read the configured server. A
    plugin that is off, or a Keychain that cannot be read, counts as signed out."""
    if link is None:
        return False
    try:
        return link.signed_in(opts["slackMcpUrl"])
    except (OSError, ValueError):
        return False


def _start_thread(target):
    threading.Thread(target=target, name="orc-pr-manager-refresh", daemon=True).start()


def _write_json(path, data):
    """Replace the JSON file at `path` whole, so a reader never sees half of it."""
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".%s." % os.path.basename(path))
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(data, handle)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


# A conflict run that was cancelled or failed resolved nothing, so the page
# offers Resolve the conflict again.
CONFLICT_RUN_OVER = ("cancelled", "failed")


class Manager:
    PrManagerError = PrManagerError

    def __init__(self, config_dir, runs_dir, read_config, start=None, clock=time.time, slack=None, authored=None):
        self.config_dir = config_dir
        # The Slack plugin's sign-in, asked for on each use: None while that
        # plugin is off. Its errors hang on it, as NotSignedIn and SlackError.
        self.slack = slack or (lambda: None)
        self.authored = authored or (lambda: None)
        self.runs_dir = runs_dir
        self.cache_path = os.path.join(config_dir, "pr-manager", "cache.json")
        # The run Resolve the conflict started for each PR, keyed like key_for_url.
        self.conflict_runs_path = os.path.join(config_dir, "pr-manager", "conflict-runs.json")
        self._conflict_lock = threading.Lock()
        self.read_config = read_config
        self.clock = clock
        self._start = start or _start_thread
        self._lock = threading.Lock()
        self._state = None
        self._people = {}
        self._refreshing = False
        self._sources_changed = threading.Event()
        self._refresh_pending = False
        self._details = {}
        # Keys of the PRs whose review ask or nudge is on its way to Slack, so
        # a second window's press is refused while the first one is still sending.
        self._asking = set()
        self._remotes = {}
        self._repos_cache = None
        # What the review-card check found, as {key: (outcome, checked at)},
        # kept for the server's life unless a newer saved read finds the PR
        # waiting on you again.
        self._review_outcomes = {}
        self._review_checked_at = None
        self._review_checking = False
        self.reviews = ReviewQueue(self._start)

    def options(self):
        """Pull requests settings, with where the Slack plugin stands as
        slackStatus; that is never saved, so turning the plugin on again
        brings back the Slack settings as they were."""
        config, _mtime, _error = self.read_config()
        opts = settings(config if isinstance(config, dict) else {})
        link = self.slack()
        opts["slackStatus"] = SLACK_OFF if link is None else SLACK_READY if signed_in(link, opts) else SLACK_SIGNED_OUT
        # Linear ticket chips belong to the Linear conflict checks plugin.
        opts["linearTickets"] = linear_review.enabled(self.config_dir)
        if not opts["linearTickets"]:
            opts["linearWorkspace"] = None
        return opts, config

    def _state_locked(self):
        if self._state is None:
            try:
                with open(self.cache_path) as handle:
                    loaded = json.load(handle)
                self._state = loaded if isinstance(loaded, dict) and loaded.get("version") == 1 \
                    else empty_state()
            except (OSError, ValueError):
                self._state = empty_state()
        return self._state

    def request_refresh(self, force=False, slack=True, stale_after=GITHUB_STALE_SECONDS, after_save=False):
        """Start a refresh when one is due."""
        opts, _config = self.options()
        if opts.get("repoScope") is None:
            return False
        slack = slack and opts.get("useSlack", True)
        direct = slack and opts["slackStatus"] == SLACK_READY
        with self._lock:
            state = self._state_locked()
            now = self.clock()
            stale = state.get("attemptedAt") is None or now - state["attemptedAt"] > stale_after
            # The assistant's GitHub-only refreshes keep attemptedAt fresh, so
            # Slack goes by its own last read.
            stale = stale or (direct and any(slack_due(read, now, SLACK_STALE_SECONDS)
                                             for read in slack_channels(state, opts).values()))
            if self._refreshing:
                self._refresh_pending = self._refresh_pending or after_save
                return False
            if not (force or stale):
                return False
            # While GitHub's GraphQL hour is nearly spent, the screen and the
            # background keep the saved read; Check now, and a first read with
            # nothing saved, still go to GitHub.
            if not force and state.get("fetchedAt") is not None and integrations.graphql_waits():
                return False
            self._refreshing = True
        self._start(lambda: self._refresh(force, slack))
        return True

    @staticmethod
    def _covered_until(state):
        """How recent the last read is, even a failed one: when it began, or
        when the alert scan whose list of your PRs it reused did."""
        attempted = state.get("attemptedAt") or 0
        return min(attempted, state.get("mineReadAt", attempted))

    def refresh_since(self, moment):
        """Read GitHub now, in the caller's thread, unless a read began at or
        after ``moment`` (in clock seconds) or one is under way. Returns
        whether it read."""
        opts, config = self.options()
        if opts.get("repoScope") is None or not integrations.enabled(config, "github"):
            return False
        with self._lock:
            state = self._state_locked()
            if self._refreshing or state.get("fetchedAt") is None or self._covered_until(state) >= moment:
                return False
            self._refreshing = True
        self._refresh(slack=False, since=moment)
        return True

    def read_after(self, moment, wait=20, sleep=time.sleep):
        """Have a GitHub read that began at or after ``moment`` (clock
        seconds), as a relay's nudge needs: read now, or wait up to ``wait``
        seconds for a read already under way and read again if it began too
        early. Returns whether such a read finished."""
        deadline = time.monotonic() + wait
        while True:
            if self.refresh_since(moment):
                return True
            with self._lock:
                refreshing = self._refreshing
                covered = self._covered_until(self._state_locked())
            if not refreshing:
                return covered >= moment
            if time.monotonic() >= deadline:
                return False
            sleep(0.5)

    def _refresh(self, force=False, slack=True, since=None):
        """Read GitHub, and Slack unless ``slack`` is False. Your own PRs come
        from the alert scan when it has just listed them, unless forced or that
        scan began before ``since`` or before what the saved read already
        covers: going back would drop a review, then report it a second time."""
        with self._lock:
            previous = self._state_locked()
            sources_changed = self._sources_changed
        mine = None
        try:
            mine = None if force else self.authored()
            if mine and mine[2] < max(since or 0, self._covered_until(previous)):
                mine = None
            opts, _config = self.options()
            state = refresh_state(previous, opts, self.runs_dir, self.clock(), force, slack, sources_changed,
                                  self.slack(), mine=mine)
        except Exception as error:
            state = json.loads(json.dumps(previous))
            state["attemptedAt"] = self.clock()
            state["github"].update(ok=False, error="The PR refresh failed: %s." % error)
        # Set after a failed read too, so refresh_since does not ask a GitHub
        # that is down again on every watch tick.
        state["mineReadAt"] = min(mine[2], state["attemptedAt"]) if mine else state["attemptedAt"]
        with self._lock:
            if sources_changed.is_set():
                state["slack"] = self._state_locked()["slack"]
            # Only Ask for review and Nudge write these, so the state as it is
            # now has the newest, even when a post landed while this read ran.
            # Those for merged or closed PRs go once the look-back window
            # passes; a failed GitHub read can't say which are open, so drops none.
            for field in ("askedPosts", "nudges"):
                posted = self._state_locked().get(field)
                if posted is None:
                    continue
                github = state["github"]
                if github.get("ok") and github.get("data"):
                    state[field] = prune_asked(posted, open_pr_keys(github["data"]),
                                               lookback_start(opts, self.clock()))
                else:
                    state[field] = prune_asked(posted, None, 0)
            try:
                self._save(state)
            except OSError as error:
                state["github"].update(ok=False, error="The PR refresh could not be saved: %s." % error)
            self._state = state
            pending = self._refresh_pending
            self._refresh_pending = False
            self._refreshing = pending
        if pending:
            self._start(lambda: self._refresh(force=True))

    def _save(self, state):
        _write_json(self.cache_path, state)

    def _settle(self, key, live_state):
        """Carry a state the detail view read live into the list, so a PR seen
        merged there leaves the list before the next refresh."""
        with self._lock:
            state = self._state_locked()
            data = state["github"].get("data") or {}
            stale = [record for group in ("mine", "requested", "reviewed", "linked")
                     for record in data.get(group) or []
                     if key_for_url(record["url"]) == key and record["state"] != live_state]
            for record in stale:
                record["state"] = live_state
            if stale:
                self._save(state)

    def _project_remote(self, project):
        if not isinstance(project, str) or not project.strip():
            return None
        path = os.path.realpath(os.path.expanduser(project))
        if path not in self._remotes:
            self._remotes[path] = remote_repo(path)
        return self._remotes[path]

    def run_repositories(self):
        """The repositories this Orc's runs worked in, for Find from my runs."""
        return {"repos": runs_by_repo(self.runs_dir, self._project_remote, self.clock())}

    def _project_in_scope(self, project, scope):
        if scope is None or scope.get("mode") == "all":
            return True
        repo = self._project_remote(project)
        return bool(repo and in_scope(repo, scope))

    def snapshot(self, force=False):
        opts, config = self.options()
        scope = opts.get("repoScope")
        if scope is None:
            snapshot = {**assemble(empty_state(), opts, False), "readyToOpen": []}
            del snapshot["mine"]
            return snapshot
        self.request_refresh(force)
        with self._lock:
            state, refreshing = self._state_locked(), self._refreshing
        accept_project = None if scope["mode"] == "all" else lambda path: self._project_in_scope(path, scope)
        # Read on every poll rather than cached with GitHub's data, so a run
        # leaves the list as soon as its PR opens.
        reviews, last, runs = self._review_snapshot()
        snapshot = {**assemble(state, opts, refreshing, self.clock(), approved_in_orc(last, state)),
                    "readyToOpen": runs_ready_to_open(self.runs_dir, accept_project, runs=runs),
                    "repoProjects": self._repo_projects(config), "reviewRuns": reviews,
                    "lastReviews": last}
        # The page reaches these rows through its sections; sending them
        # twice would double the payload.
        del snapshot["mine"]
        # Signed out, Refresh leaves Slack alone, so the page says why it is old.
        snapshot["slack"]["signedIn"] = signed_in(self.slack(), opts)
        self._attach_conflict_drafts(snapshot)
        return snapshot

    def review_runs(self):
        """Each PR's review as its row shows it: queued, running, failed, or
        finished and waiting for you to post it."""
        return self.reviews.merge(self._read_reviews)

    def _read_reviews(self, runs=None):
        settled = sidebar_settled.read_store(self.config_dir)[0]
        return review_runs_by_pr(self.runs_dir, settled,
                                 lambda run_id: run_tasks.has_live_descendants(self.config_dir, run_id),
                                 runs=runs)

    def _review_snapshot(self):
        runs = []

        def read():
            # The listing must start inside merge so a queued review cannot
            # disappear between the directory read and the queue read.
            for entry, mtime, run in pr_runs(self.runs_dir):
                if run.review is not None or run.waiting:
                    runs.append((entry, mtime, run))
            return self._read_reviews(runs)

        current = self.reviews.merge(read)
        return current, last_reviews(self.runs_dir, runs=runs), runs

    def _attach_conflict_drafts(self, snapshot):
        """Give each open PR that conflicts with its base the prompt its Do
        next button puts in the composer, and the run Resolve the conflict
        already started for it, if one is still going."""
        for section in snapshot.get("sections") or ():
            for row in section.get("items") or ():
                if row.get("mergeable") != "CONFLICTING" or not row.get("url"):
                    continue
                row["conflictPrompt"] = run_pull_request.conflict_run_prompt(row)
                row["conflictRun"] = self.conflict_run(row["url"])

    def watched(self):
        """The snapshot the assistant watches for PRs that need you. The
        server's watch loop asks all day, so this is what reads Slack every
        SLACK_STALE_SECONDS with the page closed, once Orc is signed in. None
        until onboarding is complete and the Pull requests page has loaded once."""
        opts, _config = self.options()
        if opts.get("repoScope") is None:
            return None
        with self._lock:
            fetched = self._state_locked().get("fetchedAt")
        if fetched is None:
            return None
        # Off on Settings' Integrations page, the saved read is all it gets.
        if integrations.enabled(_config, "github"):
            self.request_refresh(slack=integrations.enabled(_config, "slack"), stale_after=WATCH_STALE_SECONDS)
        opts, _config = self.options()
        with self._lock:
            state = self._state_locked()
            # Built under the lock: Ask for review and Nudge add to these in place.
            asks = {"posts": pr_posts(state, opts), "nudges": dict(state.get("nudges") or {}),
                    "nudgeText": nudge_text(state, opts), "readAt": slack_read_at(state, opts)}
        return {**assemble(state, opts, False, self.clock()), "asks": asks}

    def vault_summary(self):
        """What the Pull requests screen last fetched, assembled as the screen
        would show it, for ``automation_summary``. It never starts a
        refresh, of GitHub or of Slack: the screen and the watch loop do that.
        None until onboarding is complete and the screen has fetched once."""
        opts, _config = self.options()
        if opts.get("repoScope") is None:
            return None
        with self._lock:
            state = self._state_locked()
        if state.get("fetchedAt") is None:
            return None
        return {**assemble(state, opts, False, self.clock()), "archived": opts.get("archived") or {}}

    def review_posts(self):
        """Each PR's Slack post from the last saved read, keyed like
        key_for_url. The run list asks on every poll, so with the Slack plugin
        signed in a read older than SLACK_STALE_SECONDS starts one background
        refresh, and never a first one: Slack is read only for someone who has
        completed onboarding and opened Pull requests."""
        opts, config = self.options()
        scope = opts.get("repoScope")
        if scope is None:
            return {}
        with self._lock:
            state = self._state_locked()
            reads = slack_channels(state, opts).values()
            # Built under the lock: Ask for review adds to askedPosts in place.
            posts = pr_posts(state, opts)
        if not opts.get("useSlack", True):
            return {}
        now = self.clock()
        # A refresh reads GitHub with Slack, so both switches must allow it.
        background = (integrations.enabled(config, "slack") and integrations.enabled(config, "github")
                      and opts["slackStatus"] == SLACK_READY)
        if background and any(read.get("attemptedAt") is not None
                              and slack_due(read, now, SLACK_STALE_SECONDS) for read in reads):
            self.request_refresh()
        return {key: post for key, post in posts.items() if in_scope(key, scope)}

    def slack_status(self):
        """What the Slack plugin's screen shows of Pull requests' Slack
        reads, from the saved reads alone: this never starts one."""
        opts, _config = self.options()
        with self._lock:
            reads = slack_channels(self._state_locked(), opts)
            checking = self._refreshing
        channels = [{"name": name, "connected": read.get("connected"), "error": read.get("error"),
                     "readAt": read.get("fetchedAt"), "attemptedAt": iso(read.get("attemptedAt"))}
                    for name, read in reads.items()]
        return {"onboarded": opts.get("repoScope") is not None, "useSlack": opts.get("useSlack", True),
                "channels": channels, "checking": checking, "everySeconds": SLACK_STALE_SECONDS,
                "reactions": {**{field: opts[field] for field in (*REACTION_CHOICES, "autoDoneOnApprove")},
                              "choices": {field: [{"name": name, "emoji": emoji} for name, emoji in choices]
                                          for field, choices in REACTION_CHOICES.items()}}}

    def check_slack(self):
        """Read every review channel now, for Check now on the Slack plugin's screen."""
        opts, _config = self.options()
        if opts.get("repoScope") is None:
            raise PrManagerError(409, "Choose your repositories in Pull requests first, then check Slack.")
        if not opts.get("useSlack", True):
            raise PrManagerError(409, "Slack is switched off in Pull requests settings.")
        if opts["slackStatus"] != SLACK_READY:
            raise PrManagerError(409, SLACK_NOT_CONNECTED)
        self.request_refresh(force=True, after_save=True)
        return self.slack_status()

    def review_outcomes(self, waiting=()):
        """How the PR behind each local review settled on GitHub, keyed like
        key_for_url: "approved" once your latest verdict is an approval, else
        "merged" or "closed". The last saved GitHub read counts PRs in any
        state, so an approval followed by a quick merge is not missed. The
        PRs in `waiting`, the review cards still on Ready or Needs you, are
        checked in one background GitHub request at most every
        REVIEW_CHECK_SECONDS until each settles."""
        opts, config = self.options()
        outcomes = {}
        with self._lock:
            state = self._state_locked()
            data = state["github"].get("data") or {}
            # When the saved GitHub data was read; a failed refresh keeps the
            # old data and leaves this alone.
            read_at = _epoch(state["github"].get("fetchedAt"))
            viewer = (data.get("viewer") or "").lower()
            records = [record for group in ("requested", "reviewed", "linked") for record in data.get(group) or []]
            if viewer:
                # A saved read newer than the check that finds the PR open and
                # waiting again, after a dismissed approval or a reopen, wins.
                for record in records:
                    key = key_for_url(record["url"])
                    held = self._review_outcomes.get(key)
                    if (held and read_at is not None and held[1] < read_at
                            and record.get("state") == "OPEN" and review_outcome(record, viewer) is None):
                        del self._review_outcomes[key]
            for key, (outcome, _checked_at) in self._review_outcomes.items():
                outcomes[key] = stronger_outcome(outcomes.get(key), outcome)
        if viewer and opts.get("repoScope") is not None:
            scope = _effective_scope(opts)
            for record in records:
                outcome = review_outcome(record, viewer)
                if outcome and in_scope(record["repo"], scope):
                    key = key_for_url(record["url"])
                    outcomes[key] = stronger_outcome(outcomes.get(key), outcome)
        pending = sorted(key for key in waiting if key and key not in outcomes)
        if pending and integrations.enabled(config, "github"):
            now = self.clock()
            with self._lock:
                due = not self._review_checking and (
                    self._review_checked_at is None or now - self._review_checked_at >= REVIEW_CHECK_SECONDS)
                if due:
                    self._review_checking, self._review_checked_at = True, now
            if due:
                try:
                    self._start(lambda: self._check_reviews(pending, now))
                except Exception:
                    with self._lock:
                        self._review_checking = False
        return outcomes

    def _check_reviews(self, keys, checked_at):
        try:
            found = check_reviews(keys)
        except Exception:  # the next check tries again; the run list never waits on it
            found = {}
        with self._lock:
            self._review_outcomes.update((key, (outcome, checked_at)) for key, outcome in found.items())
            self._review_checking = False

    def repositories(self, query="", force=False):
        """Organizations and repositories the viewer can select in onboarding."""
        opts, config = self.options()
        now = self.clock()
        org_names = {}
        repo_names = {}
        priority_orgs = set()
        local_repos = set()

        def add_org(login, priority=False):
            if not isinstance(login, str):
                return
            clean = login.strip()
            if not GITHUB_LOGIN_RE.fullmatch(clean):
                return
            key = clean.lower()
            if key not in org_names or priority:
                org_names[key] = clean
            if priority:
                priority_orgs.add(key)

        def add_repo(full_name, local=False):
            if not isinstance(full_name, str):
                return
            clean = full_name.strip()
            match = GITHUB_REPO_RE.fullmatch(clean)
            if not match:
                return
            key = clean.lower()
            if key not in repo_names or local:
                repo_names[key] = clean
            add_org(match[1], priority=local)
            if local:
                local_repos.add(key)

        repos_cfg = config.get("repos") if isinstance(config, dict) else None
        for project in repos_cfg if isinstance(repos_cfg, dict) else ():
            remote = self._project_remote(project)
            if remote:
                add_repo(remote, local=True)

        saved_scope = opts.get("repoScope")
        if isinstance(saved_scope, dict):
            for org in saved_scope.get("orgs") or ():
                add_org(org, priority=True)
            for repo in saved_scope.get("repos") or ():
                add_repo(repo, local=True)
        for org in opts.get("githubOrgs") or ():
            add_org(org, priority=True)

        with self._lock:
            cached_github = (self._state_locked()["github"].get("data") or {})
        viewer = cached_github.get("viewer")
        for group in ("mine", "requested", "reviewed", "linked"):
            for record in cached_github.get(group) or ():
                if isinstance(record, dict) and record.get("repo"):
                    add_repo(record["repo"])

        error = None
        cached = self._repos_cache
        if not force and cached and now - cached[0] < REPOS_CACHE_SECONDS:
            gh_viewer, gh_orgs, gh_repos = cached[1], cached[2], cached[3]
        else:
            gh_viewer, gh_orgs, gh_repos = None, [], []
            try:
                data, _errors = graphql(REPOS_QUERY, {})
                viewer_node = data.get("viewer") if isinstance(data.get("viewer"), dict) else {}
                gh_viewer = viewer_node.get("login")
                gh_orgs = [node.get("login") for node in _nodes(viewer_node.get("organizations")) if node.get("login")]
                for field in ("repositories", "repositoriesContributedTo"):
                    for node in _nodes(viewer_node.get(field)):
                        if not node.get("isArchived") and node.get("nameWithOwner"):
                            gh_repos.append(node["nameWithOwner"])
                self._repos_cache = (now, gh_viewer, gh_orgs, gh_repos)
            except SourceError as exc:
                error = str(exc)

        if gh_viewer:
            viewer = gh_viewer
            add_org(gh_viewer, priority=True)
        for org in gh_orgs:
            add_org(org, priority=True)
        for repo in gh_repos:
            add_repo(repo)

        needle = (query or "").strip()
        if len(needle) >= 2:
            try:
                data, _errors = graphql(REPO_SEARCH_QUERY, {"q": repo_search_terms(needle)})
                for node in _nodes(data.get("search")):
                    if not node.get("isArchived") and node.get("nameWithOwner"):
                        add_repo(node["nameWithOwner"])
            except SourceError as exc:
                if error is None:
                    error = str(exc)

        counts = collections.Counter(name.split("/", 1)[0].lower() for name in repo_names.values())
        orgs = [
            {"login": org_names[key], "repoCount": counts.get(key, 0)}
            for key in sorted(org_names, key=lambda item: (0 if item in priority_orgs else 1, item))
        ]
        repos = [
            repo_names[key]
            for key in sorted(repo_names, key=lambda item: (0 if item in local_repos else 1, item))
        ]
        if needle:
            low = needle.lower()
            orgs = [item for item in orgs if low in item["login"].lower()]
            repos = [item for item in repos if low in item.lower()]
        return {
            "viewer": {"login": viewer} if viewer else None,
            "orgs": orgs,
            "repos": repos,
            "error": error,
        }

    def save_repo_scope(self, raw_scope, update_config):
        """Validate the scope and the supplied board preferences before updating config."""
        scope = validate_repo_scope(raw_scope)
        use_slack = raw_scope.get("useSlack")
        if use_slack is not None and type(use_slack) is not bool:
            raise PrManagerError(400, "useSlack must be true or false.")
        channel = raw_scope.get("slackChannel")
        if channel is not None:
            channel = normalize_slack_channel(channel)
            if channel is None:
                raise PrManagerError(400, "slackChannel must be a Slack channel name, such as review-requests.")
        choices = {field: validate_choices(raw_scope[field], field, allowed, required)
                   for field, (allowed, required) in BOARD_CHOICES.items() if field in raw_scope}
        board_lists = validate_board_lists(raw_scope["boardLists"]) if "boardLists" in raw_scope else None
        teams = validate_teams(raw_scope["teams"]) if "teams" in raw_scope else None
        channel_teams = (validate_channel_teams(raw_scope["slackChannelTeams"])
                         if "slackChannelTeams" in raw_scope else None)
        untagged = (validate_untagged_channels(raw_scope["slackUntaggedChannels"])
                    if "slackUntaggedChannels" in raw_scope else None)
        nudge = raw_scope.get("slackNudge")
        if nudge is not None and (not isinstance(nudge, str) or len(nudge.strip()) > NUDGE_MAX):
            raise PrManagerError(400, "Keep the nudge message under %d characters." % (NUDGE_MAX + 1))
        asks = validate_asks(raw_scope["slackAsks"]) if "slackAsks" in raw_scope else None

        source_changed = False

        def apply(config):
            nonlocal source_changed
            raw = config.get("prManager")
            pr_cfg = dict(raw) if isinstance(raw, dict) else {}
            current = settings(config)
            pr_cfg["repoScope"] = scope
            if use_slack is not None:
                pr_cfg["useSlack"] = use_slack
            pr_cfg.update(choices)
            if "columns" in choices:
                pr_cfg[COLUMNS_PICKED] = True
            # The newer boardLists replaces the Layout step's old ticks, and
            # ticks saved alone (by an older page) drop it.
            if board_lists is not None:
                pr_cfg.update({"boardLists": board_lists, REVIEWS_OFFERED: True})
                pr_cfg.pop("visibleLists", None)
            elif "visibleLists" in choices:
                pr_cfg.pop("boardLists", None)
            if teams:
                pr_cfg["teams"] = teams
            elif teams is not None:
                pr_cfg.pop("teams", None)
            if "slackChannels" in choices:
                primary = next(iter(choices["slackChannels"]), current["slackChannel"])
            else:
                primary = channel or current["slackChannel"]
                if channel is not None and (channel != current["slackChannel"] or not current["slackChannels"]):
                    pr_cfg.pop("slackChannels", None)
            if "slackChannels" in choices or channel is not None:
                if primary != current["slackChannel"] or current["slackChannelId"] is None:
                    pr_cfg.pop("slackChannelId", None)
                pr_cfg["slackChannel"] = primary
            if channel_teams is not None:
                kept = {name: team for name, team in channel_teams.items()
                        if name in settings({"prManager": pr_cfg})["slackChannels"]}
                if kept:
                    pr_cfg["slackChannelTeams"] = kept
                else:
                    pr_cfg.pop("slackChannelTeams", None)
            if untagged is not None:
                kept = [name for name in untagged if name in settings({"prManager": pr_cfg})["slackChannels"]]
                if kept:
                    pr_cfg["slackUntaggedChannels"] = kept
                else:
                    pr_cfg.pop("slackUntaggedChannels", None)
            if nudge is not None:
                # Emptied, Orc picks the words again (nudge_text).
                pr_cfg.pop("slackNudge", None)
                if nudge.strip():
                    pr_cfg["slackNudge"] = nudge.strip()
            if asks:
                pr_cfg["slackAsks"] = asks
            elif asks is not None:
                # With none of yours, Orc offers its own again (ask_buttons).
                pr_cfg.pop("slackAsks", None)
            updated = settings({"prManager": pr_cfg})
            if updated["useSlack"] and not updated["slackChannels"]:
                raise PrManagerError(400, "Add a review channel or turn off Slack.")
            source_changed = any(current[key] != updated[key]
                                 for key in ("repoScope", "useSlack", "slackChannels", "slackChannelTeams",
                                             "slackUntaggedChannels"))
            config["prManager"] = pr_cfg
            return config

        try:
            update_config(apply)
        except OSError as error:
            raise PrManagerError(500, "Could not save repository settings: %s" % error) from None
        if source_changed:
            with self._lock:
                opts, _config = self.options()
                state = self._state_locked()
                self._state = {**state, "slack": {"channels": slack_channels(state, opts)}}
                self._sources_changed.set()
                self._sources_changed = threading.Event()
                self._details.clear()
            self.request_refresh(force=True, after_save=True)
        return self.snapshot()

    def save_board_lists(self, raw, update_config):
        """Save the board's lists from its tabs: names, order, filters, deletions."""
        if not isinstance(raw, dict) or "boardLists" not in raw:
            raise PrManagerError(400, "Send boardLists.")
        board_lists = validate_board_lists(raw["boardLists"])

        def apply(config):
            raw_cfg = config.get("prManager")
            pr_cfg = dict(raw_cfg) if isinstance(raw_cfg, dict) else {}
            pr_cfg.update({"boardLists": board_lists, REVIEWS_OFFERED: True})
            pr_cfg.pop("visibleLists", None)
            config["prManager"] = pr_cfg
            return config

        try:
            update_config(apply)
        except OSError as error:
            raise PrManagerError(500, "Could not save your lists: %s" % error) from None
        return self.snapshot()

    def save_archive(self, raw, update_config):
        """Archive a pull request until something newer than `seen` happens
        on it, or put it back."""
        if not isinstance(raw, dict) or type(raw.get("archived")) is not bool:
            raise PrManagerError(400, "Send archived as true or false.")
        key = key_for_url(raw.get("url") if isinstance(raw.get("url"), str) else "")
        if not key:
            raise PrManagerError(400, "Send the pull request's GitHub URL.")
        now = iso(time.time())
        seen = raw.get("seen")
        entry = {"at": now, "seen": seen if isinstance(seen, str) and ARCHIVE_TIME.fullmatch(seen) else now,
                 "from": raw.get("from") if isinstance(raw.get("from"), str) else ""}

        def apply(config):
            raw_cfg = config.get("prManager")
            pr_cfg = dict(raw_cfg) if isinstance(raw_cfg, dict) else {}
            archived = read_archived(pr_cfg.get("archived"))
            archived.pop(key, None)
            if raw["archived"]:
                archived = {key: entry, **archived}
            pr_cfg["archived"] = read_archived(archived)
            config["prManager"] = pr_cfg
            return config

        try:
            update_config(apply)
        except OSError as error:
            raise PrManagerError(500, "Could not save your archive: %s" % error) from None
        return self.snapshot()

    def prepare_review_worktree(self, project, repo, number, base_ref):
        return prepare_review_worktree(project, repo, number, base_ref)

    def review_prompt(self, detail, viewer):
        return review_prompt(detail, viewer)

    def refresh(self):
        self.request_refresh(force=True)
        with self._lock:
            return {"refreshing": self._refreshing}

    def detail(self, url):
        """The PR page's read of one pull request. The conflict run is read
        fresh each time, so the button turns into Open conflict run as soon
        as one starts, and back once it is cancelled."""
        result = self._detail(url)
        return {**result, "conflictRun": self.conflict_run(result["url"])}

    def _run_meta(self, run_id):
        """The meta.json of a run on this machine, or {}."""
        if not isinstance(run_id, str) or not run_id or os.sep in run_id or run_id.startswith("."):
            return {}
        try:
            with open(os.path.join(self.runs_dir, run_id, "meta.json")) as handle:
                meta = json.load(handle)
        except (OSError, ValueError):
            return {}
        return meta if isinstance(meta, dict) else {}

    def _merges_into(self, run, base):
        """The branch a merge of this pull request goes into: `base`, or main
        once the run it is stacked on, whose branch `base` is, has landed
        there (serve.py's note_landed_stack_parents_for_watch_tick)."""
        meta = self._run_meta((run or {}).get("runId"))
        return meta.get("prBaseLanded") or base if meta.get("prBase") == base else base

    def _read_conflict_runs(self):
        try:
            with open(self.conflict_runs_path) as handle:
                runs = json.load(handle)
        except (OSError, ValueError):
            return {}
        return runs if isinstance(runs, dict) else {}

    def conflict_run(self, url):
        """The run Resolve the conflict started for the PR at `url` while it
        is still on this machine and was not cancelled or failed, else None."""
        run_id = self._read_conflict_runs().get(key_for_url(url) or "")
        meta = self._run_meta(run_id)
        return run_id if meta and meta.get("status") not in CONFLICT_RUN_OVER else None

    def resolve_conflict(self, url, launch, start_run):
        """Start one run that merges the base into the PR's branch, resolves
        the conflicts and runs the checks, stopping before it pushes. It is
        nested under the run that built the PR, when one did. `start_run` is
        core's orchestrator_start_run. A second click opens the first run
        rather than starting another."""
        with self._conflict_lock:
            self._details.pop(url, None)
            detail = self.detail(url)
            if detail["conflictRun"]:
                return {"runId": detail["conflictRun"], "alreadyStarted": True}
            if detail["state"] != "OPEN" or detail.get("mergeable") != "CONFLICTING":
                raise PrManagerError(409, "This pull request does not conflict with %s now."
                                     % (detail.get("baseRef") or "its base branch"))
            review = detail["review"]
            if not review["available"]:
                raise PrManagerError(409, review["reason"])
            built = detail.get("orcRun") or {}
            parent = None if built.get("review") else built.get("runId")
            prompt = run_pull_request.conflict_run_prompt(detail)
            try:
                run_id = start_run(os.path.basename(review["project"]), "run", prompt, launch,
                                   parent_run=parent, pr={"url": detail["url"], "reason": "conflict"},
                                   source="pr-page")
            except ValueError as error:
                raise PrManagerError(409, str(error)) from None
            runs = self._read_conflict_runs()
            runs[key_for_url(detail["url"])] = run_id
            _write_json(self.conflict_runs_path, runs)
            self._details.pop(url, None)
            return {"runId": run_id}

    def asset(self, url, src):
        """A picture the PR at `url` shows that only a signed-in github.com
        session can load, as (bytes, content type)."""
        match = PR_URL_RE.fullmatch(url or "")
        if not match:
            raise PrManagerError(400, "Use a GitHub pull request URL like https://github.com/owner/repo/pull/1.")
        try:
            return run_pull_request.fetch_asset(src, repository="%s/%s" % (match[1], match[2]))
        except run_pull_request.PullRequestError as error:
            raise PrManagerError(error.status, error.message) from None

    def _detail(self, url):
        match = PR_URL_RE.fullmatch(url or "")
        if not match:
            raise PrManagerError(400, "Use a GitHub pull request URL like https://github.com/owner/repo/pull/1.")
        now = self.clock()
        opts, config = self.options()
        with self._lock:
            state = self._state_locked()
        cached = self._details.get(url)
        if cached and now - cached[0] < DETAIL_CACHE_SECONDS and cached[2] == opts and cached[3] is state:
            return cached[1]
        owner, name, number = match[1], match[2], int(match[3])
        try:
            data, errors = graphql(DETAIL_QUERY, {"owner": owner, "name": name, "number": number})
        except SourceError as error:
            raise PrManagerError(502, str(error)) from None
        repo = data.get("repository")
        node = repo.get("pullRequest") if isinstance(repo, dict) else None
        if not isinstance(node, dict):
            if errors and not all(_is_not_found(e) for e in errors):
                raise PrManagerError(502, "GitHub returned an error: %s" % _first_error(errors))
            raise PrManagerError(404, "That pull request was not found on GitHub.")
        author = node.get("author") if isinstance(node.get("author"), dict) else {}
        record = normalize_pr({**node, "author": {**author, "__typename": "User"}})
        self._settle(key_for_url(record["url"]), record["state"])
        opts, config = self.options()
        with self._lock:
            state = self._state_locked()
        cached_github = state["github"].get("data") or {}
        body = record.pop("body")
        record["ticket"] = (ticket_for(body, record["headRef"], record["title"],
                                       cached_github.get("linearWorkspace") or opts.get("linearWorkspace"))
                            if opts.get("linearTickets", True) else None)
        assembled = assemble(state, opts, False, now)
        key = key_for_url(record["url"])
        known = next((row for row in assembled["waiting"] + [item for section in assembled["sections"]
                                                            for item in section["items"]]
                      if key_for_url(row["url"]) == key), None)
        viewer = (data.get("viewer") or {}).get("login") or cached_github.get("viewer")
        rollup = _rollup(node, "checkRollup")
        orc_run = (state.get("orcRuns") or {}).get(key)
        result = {**{k: v for k, v in record.items() if k != "reviews"},
                  "slack": board_slack(state, opts, approved_in_orc(last_reviews(self.runs_dir), state)).get(key),
                  "orcRun": orc_run,
                  "reviewRequestedFromYou": viewer is not None and viewer.lower() in
                  {r.lower() for r in record["requestedReviewers"]},
                  "waitingSince": None,
                  "viewer": {"login": viewer} if viewer else None,
                  "slackChannel": opts["slackChannel"],
                  "slackChannels": opts["slackChannels"],
                  "slackShown": assembled["slack"]["shown"],
                  # Markdown, for Review in Orc's QA steps (qa_steps.seeded_document).
                  "body": body,
                  "bodyHtml": node.get("bodyHTML") or "",
                  "reviews": record["reviews"],
                  "checks": [check_row(item) for item in _nodes((rollup or {}).get("contexts"))],
                  "changedFiles": node.get("changedFiles") or 0,
                  "conversation": conversation(node),
                  "commits": (node.get("commitCount") or {}).get("totalCount") or 0,
                  "review": self.review_availability(record["repo"], config),
                  "linked": linked_pulls(record, body, lambda repo: self.project_for(repo, config)),
                  "merge": {**merge_availability(record, node.get("id"), node.get("headRefOid"), repo, viewer),
                            "into": self._merges_into(orc_run, record["baseRef"])}}
        if known:
            result["waitingSince"] = known.get("waitingSince")
            result["actionReasons"] = known.get("actionReasons") or []
            result["reviewRequestedFromYou"] = result["reviewRequestedFromYou"] or known["reviewRequestedFromYou"]
        self._details = {u: v for u, v in self._details.items() if now - v[0] < DETAIL_CACHE_SECONDS}
        self._details[url] = (now, result, opts, state)
        return result

    def merge(self, url, head, method=None, base=None, point_at_main=None):
        """Merge the PR on GitHub with `method`, or else the viewer's default
        one, only while its head is still the commit the page showed, and it
        still goes into the branch the page named, when it named one. A stacked
        PR whose parent has landed is pointed at main first: core's
        `point_at_main(run_id)` moves it, or returns why not."""
        self._details.pop(url, None)
        detail = self.detail(url)
        merge = detail["merge"]
        if not merge["available"]:
            raise PrManagerError(409, merge["reason"])
        if head != merge["headOid"]:
            raise PrManagerError(409, "The pull request changed since this page loaded. Check it again before merging.")
        if base is not None and base != merge["into"]:
            raise PrManagerError(409, "The pull request now targets %s. Check it again before merging."
                                 % (merge["into"] or "another branch"))
        method = method or merge["method"]
        if not any(item["method"] == method and item["allowed"] for item in merge["methods"]):
            raise PrManagerError(409, "This repository does not allow that way of merging.")
        if merge["into"] != detail.get("baseRef"):
            self._point_first(url, detail["orcRun"]["runId"], point_at_main)
        try:
            data, errors = graphql(MERGE_MUTATION, {"id": merge["id"], "method": method, "head": head}, "actions")
        except SourceError as error:
            raise PrManagerError(502, str(error)) from None
        self._details.pop(url, None)
        if errors:
            raise PrManagerError(409, "GitHub did not merge it: %s" % _first_error(errors))
        state = (((data.get("mergePullRequest") or {}).get("pullRequest")) or {}).get("state") or "MERGED"
        self._settle(key_for_url(url), state)
        return {"state": state}

    def _point_first(self, url, run_id, point_at_main):
        """Point a stacked PR at main and wait for GitHub to say it can merge
        there. Raises with the reason when it cannot."""
        refused = point_at_main(run_id)
        if refused:
            raise PrManagerError(refused[0], refused[1])
        for wait in MERGEABLE_WAITS:
            time.sleep(wait)
            self._details.pop(url, None)
            detail = self.detail(url)
            if detail["mergeable"] != "UNKNOWN":
                break
        if not detail["merge"]["available"]:
            raise PrManagerError(409, detail["merge"]["reason"])

    def request_review(self, url):
        """Ask GitHub for the viewer's own review of someone else's open PR."""
        self._details.pop(url, None)
        detail = self.detail(url)
        viewer = (detail.get("viewer") or {}).get("login")
        if detail["state"] != "OPEN":
            raise PrManagerError(409, "This pull request is already %s." % detail["state"].lower())
        if viewer and detail["author"].lower() == viewer.lower():
            raise PrManagerError(409, "This is your own pull request, so you can't be its reviewer.")
        try:
            data, errors = graphql(VIEWER_ID_QUERY, {}, "actions")
            user = (data.get("viewer") or {}).get("id")
            if not user:
                raise SourceError("GitHub did not say who you are: %s" % _first_error(errors))
            _data, errors = graphql(REQUEST_REVIEW_MUTATION, {"id": detail["merge"]["id"], "user": user}, "actions")
        except SourceError as error:
            raise PrManagerError(502, str(error)) from None
        if errors:
            raise PrManagerError(409, "GitHub did not add you as a reviewer: %s" % _first_error(errors))
        self._details.pop(url, None)
        return {"requested": True}

    def _review_routes(self, key):
        import harness_context
        registry = harness_context._plugin_registry(self.config_dir)
        repo = key.split("#")[0]
        return next((rules[repo] for _, rules in registry.contributions("reviewRoutes") if repo in rules), [])

    def _label_review(self, url, channel, label, head, channel_label):
        """Check the original channel pairing even when the author picked a
        different configured label. A retry may already have the right label."""
        key = key_for_url(url)
        routes = self._review_routes(key)
        paired = label if channel_label is None else channel_label
        if (not any(r["channel"] == channel and r["githubLabel"] == paired for r in routes)
                or not any(r["githubLabel"] == label for r in routes)):
            raise PrManagerError(409, "This label and channel are no longer offered. Reopen Ask for review.")
        owner, name, number = PR_URL_RE.fullmatch(url).groups()
        try:
            data, errors = graphql(REVIEW_LABEL_QUERY, {"owner": owner, "name": name, "number": int(number),
                                                       "label": label}, "actions")
            repo = data.get("repository") or {}
            pr, target = repo.get("pullRequest") or {}, repo.get("label") or {}
            if errors:
                raise SourceError(_first_error(errors))
            if not (pr.get("id") and pr.get("viewerDidAuthor") and pr.get("state") == "OPEN"
                    and not pr.get("isDraft") and key_for_url(pr.get("url")) == key):
                raise PrManagerError(409, "Only your own open, non-draft PRs can be labelled for review.")
            if head and pr.get("headRefOid") != head:
                raise PrManagerError(409, "This PR has new commits. Check the latest review before posting.")
            if not target.get("id") or target.get("name") != label:
                raise PrManagerError(409, 'GitHub could not find the label “%s”. Nothing posted.' % label)
            labels = pr.get("labels") or {}
            if not isinstance(labels.get("nodes"), list) or (labels.get("pageInfo") or {}).get("hasNextPage"):
                raise PrManagerError(409, "Could not verify all GitHub labels. Nothing posted.")
            current = {node["name"].casefold() for node in _nodes(labels)}
            for route in routes:
                other = route["githubLabel"]
                if other != label and other.casefold() in current:
                    raise PrManagerError(409, 'This PR already has “%s”. Check its GitHub labels before posting.' % other)
            if label.casefold() in current:
                return
            data, errors = graphql(ADD_REVIEW_LABEL, {"id": pr["id"], "label": target["id"]}, "actions")
            self._details.pop(url, None)
            run_pull_request.forget({key})
            saved = (data.get("addLabelsToLabelable") or {}).get("labelable") or {}
            if errors or saved.get("id") != pr["id"]:
                raise SourceError(_first_error(errors))
        except SourceError as error:
            raise PrManagerError(502, 'GitHub could not confirm “%s”. Nothing posted. %s' % (label, error)) from None

    def ask_review_offer(self, url):
        """What Ask for review on a run's PR card offers for `url`: whether
        Orc can post (`state` ready, or sign-in, or off), the review channels
        Pull requests reads, the channel last posted to, and the team label and
        PR title the message starts with. `asks` is a pop-up's buttons, and
        `waitsAt` the commit the PR still waits to be asked about at, or None
        when it doesn't or isn't in GitHub's last read, begun at `readAt`. It
        never calls Slack."""
        if not PR_URL_RE.fullmatch(url or ""):
            raise PrManagerError(400, "Use a GitHub pull request URL like https://github.com/owner/repo/pull/1.")
        opts, _config = self.options()
        if not opts.get("useSlack", True) or opts["slackStatus"] == SLACK_OFF:
            return {"state": "off"}
        link = self.slack()
        if not signed_in(link, opts):
            return {"state": "sign-in", "reason": SLACK_NOT_CONNECTED}
        if not can_post(link, opts):
            return {"state": "sign-in", "reason": SLACK_CANNOT_POST}
        key = key_for_url(url)
        with self._lock:
            state = self._state_locked()
            data = state["github"].get("data") or {}
            records = {key_for_url(record["url"]): record
                       for group in ("mine", "requested", "reviewed", "linked")
                       for record in data.get(group) or () if isinstance(record, dict) and record.get("url")}
            posts = visible_slack_posts(state, opts)
            post = pr_posts(state, opts).get(key)
            read_at = state["github"].get("fetchedAt")
        authors = {k: record.get("author") or "" for k, record in records.items()}
        team, reason = viewer_team(opts, posts, authors, data.get("viewer") or "")
        channels = list(opts["slackChannels"])
        last = opts[ASK_CHANNEL]
        record = records.get(key) or {}
        waits = record.get("state") == "OPEN" and pr_next.awaits_ask(record, post)
        offer = {"state": "ready", "channels": channels, "channel": last or (channels[0] if channels else ""),
                 "lastUsed": last is not None, "team": team, "title": record.get("title") or None,
                 "asks": ask_buttons(opts, posts, team), "waitsAt": record.get("headOid") if waits else None,
                 "readAt": read_at}
        routes = self._review_routes(key)
        if not routes:
            return offer
        ticket = record.get("ticket") if opts["linearTickets"] and not record.get("multipleTicketTeams") else None
        prefix = (ticket or {}).get("ref", "").split("-")[0]
        ticket_team = next((r["team"] for r in routes if prefix in r.get("linearPrefixes", [])), None)
        if ticket_team:
            reason = f'Linear ticket {ticket["ref"]} matches the {prefix} prefix for {ticket_team}.'
        suggested = ticket_team or team
        choices = [{"team": r["team"], "channel": r["channel"], "githubLabel": r["githubLabel"],
                    "label": "Ask everyone" if r["team"].lower() == "all" else "Ask " + r["team"],
                    "message": "*%s:* %s" % (r["team"], ASK_PR)} for r in routes]
        selected = next((r for r in choices if r["team"].casefold() == (suggested or "").casefold()), None)
        if selected:
            selected["reason"] = reason
        # The pop-up has room for the recommendation and everyone. The card
        # also lets the author pick a different team, even on a shared channel.
        asks = ([selected] if selected else []) + [r for r in choices if r != selected and r["team"].lower() == "all"]
        return {**offer, "routes": choices, "asks": asks, "lastUsed": False, "head": record.get("headOid"),
                "team": selected["team"] if selected else None, "channel": selected["channel"] if selected else ""}

    def ask_review(self, url, channel, text, update_config, github_label=None, head=None, channel_label=None):
        """Post `text` to #`channel` as the viewer, after they pressed Post on
        a run's PR card, then show the post on the card at once and remember
        the channel for the next ask. Nothing else calls this."""
        opts, key, link = self._slack_write(url)
        name = normalize_slack_channel(channel)
        if name is None:
            raise PrManagerError(400, "Pick a Slack channel, such as review-requests.")
        if not isinstance(text, str) or not text.strip():
            raise PrManagerError(400, "Write a message to post.")
        if len(text) > slack_post.TEXT_MAX:
            raise PrManagerError(400, "That message is too long for a review ask: keep it under %d characters."
                                 % slack_post.TEXT_MAX)
        if not can_post(link, opts):
            raise PrManagerError(409, SLACK_CANNOT_POST)
        def check(state):
            existing = pr_posts(state, opts).get(key)
            if existing is not None:
                raise PrManagerError(409, asked_already(existing, self.clock()))
            read = slack_channels(state, opts).get(name) or {}
            return {"channel": name, "channelId": (read.get("data") or {}).get("channelId"),
                    "githubLabel": github_label, "channelLabel": channel_label, "url": url, "head": head}

        asked = self._post_once(link, opts, key, text.strip(), "askedPosts", check)

        def remember(config):
            raw = config.get("prManager")
            config["prManager"] = {**(raw if isinstance(raw, dict) else {}), ASK_CHANNEL: name}
            return config

        try:
            update_config(remember)
        except OSError:
            pass  # The next ask starts from the old channel; the post stands.
        if name in opts["slackChannels"]:
            self.request_refresh(force=True)
        return {"post": asked_summary(asked)}

    def nudge(self, url):
        """Bump the review post of one of the viewer's own open PRs in its own
        thread, after they pressed Nudge. Only a post in a channel Pull
        requests reads can be nudged: elsewhere Orc can't see that someone
        already picked it up."""
        opts, key, link = self._slack_write(url)
        if not can_post(link, opts):
            raise PrManagerError(409, SLACK_CANNOT_POST)

        def check(state):
            mine = (state["github"].get("data") or {}).get("mine") or ()
            row = next((row for row in mine if key_for_url(row["url"]) == key), None)
            if row is None:
                raise PrManagerError(409, "Only your own open pull requests can be nudged.")
            post = self._review_post(state, opts, key)
            if post is None:
                raise PrManagerError(409, "This pull request has no post in a channel Pull requests reads.")
            if post_state(post["reactions"], opts) != "waiting":
                raise PrManagerError(409, "Someone has already reacted to this pull request's post.")
            last = ((state.get("nudges") or {}).get(key) or {}).get("postedAt")
            if last and not pr_next.nudge_due(last, self.clock()):
                raise PrManagerError(409, "Already nudged %s." % _at(_instant(last), self.clock()))
            if pr_next.nudge(row, pr_posts(state, opts)[key], last, self.clock()) is None:
                raise PrManagerError(409, "This pull request has not waited a working day for a reviewer.")
            return {"channel": post["channel"], "channelId": post["channelId"], "thread": post["ts"]}

        with self._lock:
            state = self._state_locked()
            text, post = nudge_text(state, opts), pr_posts(state, opts).get(key) or {}
            fresh = pr_next.read_lately(post.get("channels") or (), slack_read_at(state, opts), self.clock())
        if not fresh:
            self.request_refresh(force=True)
            raise PrManagerError(409, "Orc is checking #%s first, as someone may have reacted since it last looked. "
                                 "Try again in a moment." % post["channel"])
        nudged = self._post_once(link, opts, key, text, "nudges", check)
        return {"nudge": {"text": text, **{field: nudged[field] for field in ("channel", "postedAt", "permalink")}}}

    def _post_once(self, link, opts, key, text, field, check):
        """Post `text` about the PR `key` and save it under `field` by PR.
        `check` reads the state and says where to post ({channel, channelId,
        thread}) or refuses. Two windows can both show the button: the first
        press holds the PR until its post is saved, and a later one is refused."""
        with self._lock:
            state = self._state_locked()
            to = check(state)
            if key in self._asking:
                raise PrManagerError(409, "A %s for this PR is being posted from another window."
                                     % ("nudge" if field == "nudges" else "review ask"))
            self._asking.add(key)
        try:
            label = to.get("githubLabel")
            if label is not None:
                self._label_review(to["url"], to["channel"], label, to["head"], to["channelLabel"])
            try:
                ts, link_url, channel_id = _direct(link, lambda: post_direct(
                    link, opts, to["channel"], to["channelId"], text, to.get("thread")))
            except SourceError as error:
                status = 409 if isinstance(error, SlackNotConnected) or SLACK_CANNOT_POST in str(error) else 502
                applied = 'GitHub has “%s”. Check #%s before retrying. ' % (label, to["channel"]) if label else ''
                raise PrManagerError(status, applied + str(error)) from None
            workspace = re.sub(r"^https?://", "", opts.get("slackWorkspaceUrl") or "").strip("/")
            posted = {"channel": to["channel"], "channelId": channel_id, "ts": ts, "postedAt": iso(self.clock()),
                      "permalink": link_url or permalink(workspace, channel_id, ts)
                      or "https://slack.com/app_redirect?channel=%s" % channel_id}
            with self._lock:
                state = self._state_locked()
                state[field] = prune_asked({**(state.get(field) or {}), key: posted}, None, 0)
                # Freed with the post saved, so no press slips in between.
                self._asking.discard(key)
                try:
                    self._save(state)
                except OSError:
                    pass  # Posted either way; it is remembered until a restart.
                self._details.clear()
        finally:
            with self._lock:
                self._asking.discard(key)
        return posted

    def slack_people(self, url, term):
        """The Slack people Ask for review's @ list offers for `term`, the
        start of a name typed after @ in the box: {people: [{id, name, title,
        picture}]}, with `error` instead when Slack can't be searched. Typing
        never fails loudly, so only a bad PR URL is refused. A term's answer is
        kept PEOPLE_CACHE_SECONDS, so typing back over it asks Slack once."""
        try:
            opts, _key, link = self._slack_write(url)
        except PrManagerError as error:
            if error.status == 400:
                raise
            return {"people": [], "error": str(error)}
        term = (term or "").strip().lstrip("@")
        if not PEOPLE_TERM_RE.fullmatch(term):
            return {"people": []}
        key, now = term.lower(), self.clock()
        with self._lock:
            self._people = {k: v for k, v in self._people.items() if now - v[0] < PEOPLE_CACHE_SECONDS}
            known = self._people.get(key)
        if known:
            return {"people": known[1]}
        try:
            people = _direct(link, lambda: search_people(link, opts, term))
        except (SlackNotConnected, SourceError) as error:
            return {"people": [], "error": str(error)}
        with self._lock:
            self._people[key] = (now, people)
        return {"people": people}

    def add_eyes(self, url):
        """Put the viewer's picked-up reaction on the PR's Slack post, and
        show it on the page before the next Slack read."""
        opts, key, link = self._slack_write(url)
        with self._lock:
            target = self._review_post(self._state_locked(), opts, key)
        if target is None:
            names = ", ".join("#" + name for name in opts["slackChannels"]) or "the selected Slack channels"
            raise PrManagerError(409, "This pull request has no post in %s to react to." % names)
        return {"slack": self._react(opts, link, key, target, opts["pickedUpReaction"])}

    def add_done(self, url):
        """Put the viewer's done reaction on the PR's Slack post that carries
        their picked-up reaction, after they approved it, and take the
        picked-up one off so the done one replaces it. Only a click on the
        review card, or the opt-in autoDoneOnApprove, calls this."""
        opts, key, link = self._slack_write(url)
        with self._lock:
            state = self._state_locked()
            you = viewer_slack_id(state, opts)
            # Without your Slack ID no post is known to carry your reaction.
            target = None if you is None else self._review_post(state, opts, key, mine=you)
        if target is None:
            raise PrManagerError(409, "Your %s is not on this pull request's Slack post, so Orc leaves it alone."
                                 % reaction_emoji("pickedUpReaction", opts["pickedUpReaction"]))
        # You just approved it, which the saved GitHub read may not show yet.
        summary = self._react(opts, link, key, target, opts["doneReaction"], approved={key})
        picked_up = opts["pickedUpReaction"]
        if picked_up != opts["doneReaction"]:
            try:
                summary = self._react(opts, link, key, target, picked_up, remove=True, approved={key})
            except PrManagerError:
                pass  # The done reaction is on the post either way.
        return {"slack": summary, "done": self.done_offer(url)}

    def done_offer(self, url):
        """What the review card offers once you approve: the PR's Slack post
        that carries your picked-up reaction, and whether your done reaction
        is on it yet. None when Slack is off or signed out, or no such post
        is in the last read. Reads only the saved read, never Slack."""
        if not PR_URL_RE.fullmatch(url or ""):
            return None
        opts, _config = self.options()
        if not opts.get("useSlack", True) or opts["slackStatus"] != SLACK_READY:
            return None
        key = key_for_url(url)
        with self._lock:
            state = self._state_locked()
            you = viewer_slack_id(state, opts)
            post = None if you is None else self._review_post(state, opts, key, mine=you)
        if post is None:
            return None
        done, picked_up = opts["doneReaction"], opts["pickedUpReaction"]
        reacted = post.get("reactedById") or {}
        added = you in (reacted.get(done) or [])
        return {"channel": post["channel"], "pickedUp": reaction_emoji("pickedUpReaction", picked_up),
                "done": reaction_emoji("doneReaction", done), "auto": opts["autoDoneOnApprove"],
                "added": added}

    def next_in_stack(self, url):
        """The PR to review after `url` in its stack, for a posted review's
        Chat: {url, repo, number, title, position, size, waitingSince,
        slack}. Reads the board's saved read, so only PRs the board lists
        count; None when Pull requests has no repositories chosen, the PR is
        not on the board, or nothing in its stack is left for you. `slack`
        carries the post's state and who picked it up, None without a post."""
        if not PR_URL_RE.fullmatch(url or ""):
            return None
        opts, _config = self.options()
        if opts.get("repoScope") is None:
            return None
        with self._lock:
            state = self._state_locked()
        # Kept as fresh as the background watch keeps it, never Slack and
        # never a first read: with no saved read the board is not in use.
        if (state.get("github") or {}).get("fetchedAt"):
            self.request_refresh(slack=False, stale_after=WATCH_STALE_SECONDS)
        data = (state.get("github") or {}).get("data") or {}
        scope = _effective_scope(opts)
        records = {}
        for group in ("mine", "requested", "reviewed", "linked"):
            for record in data.get(group) or ():
                if isinstance(record, dict) and record.get("url") and in_scope(record["repo"], scope):
                    records.setdefault(key_for_url(record["url"]), record)
        reviewed = {key_for_url(record["url"]) for record in data.get("reviewed") or ()
                    if isinstance(record, dict) and record.get("url")}
        # A review under way or finished in Orc counts before GitHub knows of it.
        reviews, last, _ = self._review_snapshot()
        reviewed.update(last)
        reviewed.update(key for key, review in reviews.items() if review["state"] != "failed")
        viewer = data.get("viewer")
        found = stack_next(list(records.values()), url, viewer, reviewed)
        if found is None:
            return None
        record, key = found["record"], key_for_url(found["record"]["url"])
        summary = board_slack(state, opts, approved_in_orc(last, state)).get(key) if opts.get("useSlack", True) else None
        return {"url": record["url"], "repo": record["repo"], "number": record["number"],
                "title": record.get("title") or "", "position": found["position"], "size": found["size"],
                "waitingSince": (summary or {}).get("postedAt") or record.get("createdAt"),
                # Your 👀 beside a colleague's ✅ is not your approval.
                "slack": summary and {"state": summary["state"], "by": summary["by"], "byYou": summary["byYou"] and (
                    summary["state"] != "approved" or any(person["you"] for person in summary["people"]))}}

    def after_approve(self, url):
        """The card's offer straight after you approve, with the done
        reaction already added when autoDoneOnApprove is on. A refusal from
        Slack rides along as `error`; the approval stands either way."""
        offer = self.done_offer(url)
        if offer is None or offer["added"] or not offer["auto"]:
            return offer
        try:
            return self.add_done(url)["done"] or offer
        except PrManagerError as error:
            return {**offer, "error": error.message}

    def save_reactions(self, raw, update_config):
        """Save the Slack plugin's Reactions section: which reaction means
        picked up, which means done, and whether approving adds done."""
        if not isinstance(raw, dict):
            raise PrManagerError(400, "Send the reactions to save.")
        saved = {}
        for field, choices in REACTION_CHOICES.items():
            if field in raw:
                if raw[field] not in {name for name, _emoji in choices}:
                    raise PrManagerError(400, "%s must be one of %s." % (
                        field, ", ".join(name for name, _emoji in choices)))
                saved[field] = raw[field]
        if "autoDoneOnApprove" in raw:
            if type(raw["autoDoneOnApprove"]) is not bool:
                raise PrManagerError(400, "autoDoneOnApprove must be true or false.")
            saved["autoDoneOnApprove"] = raw["autoDoneOnApprove"]
        if not saved:
            raise PrManagerError(400, "Send pickedUpReaction, doneReaction or autoDoneOnApprove.")

        def apply(config):
            raw_cfg = config.get("prManager")
            config["prManager"] = {**(raw_cfg if isinstance(raw_cfg, dict) else {}), **saved}
            return config

        try:
            update_config(apply)
        except OSError as error:
            raise PrManagerError(500, "Could not save your reactions: %s" % error) from None
        with self._lock:
            self._details.clear()

    def _slack_write(self, url):
        """The options, PR key and Slack sign-in a reaction needs, or the
        reason Orc can't add one."""
        if not PR_URL_RE.fullmatch(url or ""):
            raise PrManagerError(400, "Use a GitHub pull request URL like https://github.com/owner/repo/pull/1.")
        opts, _config = self.options()
        if not opts.get("useSlack", True):
            raise PrManagerError(409, "Slack is turned off in the Pull requests settings.")
        link = self.slack()
        if not signed_in(link, opts):
            raise PrManagerError(409, SLACK_NOT_CONNECTED)
        return opts, key_for_url(url), link

    @staticmethod
    def _review_post(state, opts, key, mine=None):
        """The PR's earliest Slack post; with `mine`, a Slack user ID, the
        earliest one carrying that person's picked-up reaction, or their done
        reaction once it has replaced the picked-up one."""
        posts = [post for post in visible_slack_posts(state, opts)
                 if any(link["key"] == key for link in post["links"])]
        if mine is not None:
            posts = [post for post in posts
                     if any(mine in ((post.get("reactedById") or {}).get(name) or [])
                            for name in (opts["pickedUpReaction"], opts["doneReaction"]))]
        return min(posts, key=lambda post: post["epoch"], default=None)

    def _react(self, opts, link, key, target, reaction, remove=False, approved=()):
        """Add `reaction` to `target` as the viewer, or with `remove` take it
        off, then record that in the saved read so the page shows it before
        Slack is read again. Slack without a tool for taking one off leaves
        the post as it was."""
        ts, channel, channel_id = target["ts"], target["channel"], target["channelId"]
        try:
            changed = (remove_slack_reaction if remove else add_slack_reaction)(opts, channel_id, ts, link, reaction)
        except SourceError as error:
            raise PrManagerError(502, str(error)) from None
        with self._lock:
            opts, _config = self.options()
            state = self._state_locked()
            you = viewer_slack_id(state, opts)
            selected = slack_channels(state, opts).get(channel) or {}
            data = selected.get("data") or {}
            posts = (data.get("posts") or []) if data.get("channelId") == channel_id else []
            post = next((post for post in posts if post["ts"] == ts), None)
            # Only a reaction this call took off leaves the count: Slack's
            # no_reaction means it was never yours to take.
            if post is not None and (changed if remove else True):
                if remove:
                    forget_reaction(post, reaction, you)
                else:
                    record_reaction(post, reaction, changed, you, visible_slack_posts(state, opts))
                self._save(state)
            self._details.clear()
            summary = board_slack(state, opts, approved_in_orc(last_reviews(self.runs_dir), state).union(approved))
        return summary.get(key)

    def automation_options(self):
        """The settings an automation reads GitHub with. Raises what somebody has to do first."""
        opts, config = self.options()
        if not integrations.enabled(config, "github"):
            raise SourceError("GitHub is off in Integrations.")
        if opts.get("repoScope") is None:
            raise SourceError("Choose repositories in Pull requests first.")
        return opts

    def automation_summary(self):
        """``vault_summary`` from a GitHub read that ended just now, for an
        automation that writes from it. Raises why when there is none: an old
        list would pass for today's."""
        self.automation_options()
        read = self.read_after(self.clock() - AUTOMATION_STALE_SECONDS)
        summary = self.vault_summary()
        if summary is None:
            raise SourceError("Open Pull requests once, so that Orc can list yours.")
        if not read or not summary["github"]["ok"]:
            raise SourceError(summary["github"]["error"] or "GitHub is taking too long to answer. Try again.")
        return summary

    def automation_snapshot(self):
        """Reuse the board's in-flight refresh and cached PR discovery even with the board closed."""
        opts = self.automation_options()
        self.request_refresh(slack=False, stale_after=AUTOMATION_STALE_SECONDS)
        with self._lock:
            state = self._state_locked()
            github = state.get("github") or {}
            if not github.get("ok") and github.get("error"):
                raise SourceError(github["error"])
            data = github.get("data") or {}
            return {**data, "runs": state.get("orcRuns", {}), "scope": _effective_scope(opts)}

    def light_rows(self, max_age=LIGHT_ROWS_MAX_AGE):
        """{PR key: {state, updatedAt, headOid, checkStatus}} for each PR in
        the saved GitHub read, when that read is under ``max_age`` seconds
        old; {} otherwise. Never asks GitHub: a run's PR panel and merge check
        use it to skip a PR this list already shows unchanged or open."""
        with self._lock:
            github = self._state_locked().get("github") or {}
        fetched = _epoch(github.get("fetchedAt"))
        if fetched is None or not 0 <= self.clock() - fetched < max_age:
            return {}
        data = github.get("data") or {}
        rows = {}
        for record in (row for name in ("mine", "requested", "reviewed", "linked")
                       for row in data.get(name) or () if isinstance(row, dict)):
            key = key_for_url(record.get("url"))
            if key:
                rows[key] = {field: record.get(field)
                             for field in ("state", "updatedAt", "headOid", "checkStatus")}
        return rows

    graphql = staticmethod(graphql)
    in_scope = staticmethod(in_scope)

    def _repo_projects(self, config):
        """Each configured project's folder by its GitHub repository, lower-cased."""
        repos = config.get("repos") if isinstance(config, dict) else None
        found = {}
        for key in repos if isinstance(repos, dict) else ():
            remote = self._project_remote(key) if isinstance(key, str) else None
            if remote:
                found.setdefault(remote.lower(), os.path.realpath(os.path.expanduser(key)))
        return found

    def project_for(self, repo, config):
        return self._repo_projects(config).get(repo.lower())

    def review_availability(self, repo, config):
        project = self.project_for(repo, config)
        if not project:
            return {"available": False, "project": None,
                    "reason": "No Orc project for %s. Add it in Settings first." % repo}
        return {"available": True, "reason": None, "project": project}


def merge_availability(record, node_id, head, repository, viewer):
    default = repository.get("viewerDefaultMergeMethod")
    method = default if default in MERGE_METHODS else "MERGE"
    methods = [{"method": name, "allowed": repository.get(setting) is not False}
               for name, setting in MERGE_METHODS.items()]
    reason = None
    if record["state"] != "OPEN":
        reason = "This pull request is already %s." % record["state"].lower()
    elif not viewer or (record["author"] or "").lower() != viewer.lower():
        reason = "Orc only merges your own pull requests. Merge this one on GitHub."
    elif record["isDraft"]:
        reason = "Mark it ready for review on GitHub before merging."
    elif record["mergeable"] == "CONFLICTING":
        reason = "Resolve the conflict with %s before merging." % (record["baseRef"] or "the base branch")
    elif not node_id or not head:
        reason = "GitHub did not say which commit to merge."
    return {"available": reason is None, "reason": reason, "method": method, "methods": methods,
            "id": node_id, "headOid": head}


def check_row(item):
    if item.get("__typename") == "StatusContext":
        return {"name": item.get("context") or "Status", "state": item.get("state") or "PENDING",
                "url": safe_web_url(item.get("targetUrl"))}
    completed = (item.get("status") or "").upper() == "COMPLETED"
    run = (item.get("checkSuite") or {}).get("workflowRun") or {}
    workflow = (run.get("workflow") or {}).get("name")
    return {"name": run_pull_request.check_name(item.get("name"), workflow), "workflow": workflow,
            "state": (item.get("conclusion") or "UNKNOWN") if completed else "PENDING",
            "url": safe_web_url(item.get("detailsUrl"))}


def git(repo, *args):
    try:
        result = subprocess.run(["git", "-C", str(repo), *args], env=clean_env(),
                                capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired):
        raise PrManagerError(409, "git %s did not finish." % args[0]) from None
    if result.returncode:
        lines = [line for line in (result.stderr or "").strip().splitlines() if line.strip()]
        raise PrManagerError(409, lines[-1][:240] if lines else "git %s failed." % args[0])
    return result.stdout.strip()


def git_no_hooks(repo, *args):
    """Run git without repository hooks or ext:: transport so checking out an
    untrusted pull request branch cannot execute hook scripts."""
    return git(repo, "-c", "core.hooksPath=/dev/null", "-c", "protocol.ext.allow=never", *args)


def remote_repo(path):
    try:
        match = GITHUB_REMOTE_RE.fullmatch(git(path, "remote", "get-url", "origin"))
    except PrManagerError:
        return None
    return match[1] if match else None


def review_worktree_path(project, repo, number):
    project = Path(project)
    return project.parent / (project.name + "-worktrees") / ("review-%s-pr-%d" % (repo.split("/")[-1], number))


_worktree_locks = {}
_worktree_locks_guard = threading.Lock()


def _worktree_lock(project):
    with _worktree_locks_guard:
        return _worktree_locks.setdefault(os.path.realpath(project), threading.Lock())


def prepare_review_worktree(project, repo, number, base_ref):
    """The PR's head checked out on `orc-review/pr-<n>` in a sibling worktree.
    Only refs are fetched in the project itself; its branch and files are
    never touched. An existing worktree is reused only when it is clean.
    Repository Git hooks are disabled during checkout so a hostile branch
    cannot run hook scripts. A project makes one at a time, since two git
    commands writing its refs or config at once can fail on each other's lock."""
    with _worktree_lock(project):
        return _prepare_review_worktree(project, repo, number, base_ref)


def _prepare_review_worktree(project, repo, number, base_ref):
    if not re.fullmatch(r"[A-Za-z0-9._/-]{1,200}", base_ref or "") or base_ref.startswith(("-", "/")):
        raise PrManagerError(409, "The pull request's base branch name is not usable: %s" % base_ref)
    branch = review_branch(number)
    pull_ref = "refs/orc-pull/%d/head" % number
    git_no_hooks(project, "fetch", "--no-tags", "--no-write-fetch-head", "origin",
                 "+refs/pull/%d/head:%s" % (number, pull_ref),
                 "+refs/heads/%s:refs/remotes/origin/%s" % (base_ref, base_ref))
    head = git_no_hooks(project, "rev-parse", "--verify", pull_ref + "^{commit}")
    path = review_worktree_path(project, repo, number)
    if path.exists():
        common = git_no_hooks(path, "rev-parse", "--path-format=absolute", "--git-common-dir")
        expected = git_no_hooks(project, "rev-parse", "--path-format=absolute", "--git-common-dir")
        if os.path.realpath(common) != os.path.realpath(expected):
            raise PrManagerError(409, "%s exists and is not a worktree of %s." % (path, project))
        if git_no_hooks(path, "status", "--porcelain"):
            raise PrManagerError(409, "The review worktree at %s has uncommitted changes." % path)
        git_no_hooks(path, "checkout", "-q", "-B", branch, head)
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        git_no_hooks(project, "worktree", "prune")
        git_no_hooks(project, "worktree", "add", "-q", "-B", branch, str(path), head)
    # gh resolves `gh pr view` in the worktree through this upstream.
    git_no_hooks(project, "config", "branch.%s.remote" % branch, "origin")
    git_no_hooks(project, "config", "branch.%s.merge" % branch, "refs/pull/%d/head" % number)
    return str(path)


def review_prompt(detail, viewer=None):
    url, title, number = detail["url"], detail["title"], detail["number"]
    where = review_where(number, detail["baseRef"])
    return ('Review pull request %s by %s: "%s". %s Read-only: do not edit files.'
            % (url, detail["author"], title, where))
