"""What the signed-in Amp account has left, read from ``amp usage``.

The command prints sentences for a person and has no JSON form, so each line
is matched on its own and one this file does not know is ignored.
"""
import re
import subprocess
from datetime import datetime, timedelta, timezone

TIMEOUT_SECONDS = 10

_NUMBER = r"([\d,]+(?:\.\d+)?)"
_ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
_EMAIL = re.compile(r"Signed in as (\S+@[^\s()]+)", re.I)
_PLAN = re.compile(r"Amp (.{1,40}?) (?:Tier|Subscription):\s*(.+)", re.I)
_AGENT_DOLLARS = re.compile(r"agent usage \$%s of \$%s remaining" % (_NUMBER, _NUMBER), re.I)
_ORB_HOURS = re.compile(r"orb usage %s\s*h? of %s\s*h?\b" % (_NUMBER, _NUMBER), re.I)
_AGENT_PERCENT = re.compile(_NUMBER + r"% (?:other|agent) usage", re.I)
_ORB_PERCENT = re.compile(_NUMBER + r"% orb usage", re.I)
_PERIOD_END = re.compile(r"period \d{4}-\d\d-\d\d to (\d{4}-\d\d-\d\d)", re.I)
_RENEWS_IN = re.compile(r"renewal in (\d{1,4}) (day|hour|minute)s?\b", re.I)
_FREE = re.compile(r"Amp Free:\s*(.+)", re.I)
_FREE_DOLLARS = re.compile(r"\$%s\s*/\s*\$%s remaining" % (_NUMBER, _NUMBER), re.I)
_FREE_PERCENT = re.compile(_NUMBER + r"% remaining", re.I)
_CREDITS = re.compile(r"Individual credits:\s*\$%s remaining" % _NUMBER, re.I)
_WORKSPACE = re.compile(r"Workspace .+?:\s*\$%s remaining" % _NUMBER, re.I)
_ENTERPRISE = re.compile(r"Workspace .+?:\s*usage paid by your enterprise", re.I)


class UsageError(Exception):
    """The command did not answer. Its message is safe to show: the command's
    own output names the account, so none of it is repeated."""


class UsageRateLimited(UsageError):
    """Amp asked us to wait an hour before checking again."""


def _value(text):
    return float(text.replace(",", ""))


def _left(line, amounts, percent):
    """The percentage a line gives: from its two amounts when it has them,
    since the printed one is rounded. None when it gives neither, or the
    allowance is nothing."""
    found = amounts.search(line)
    if found:
        remaining, limit = map(_value, found.groups())
        return max(0.0, min(100.0, remaining * 100 / limit)) if limit else None
    found = percent and percent.search(line)
    return max(0.0, min(100.0, _value(found.group(1)))) if found else None


def _resets_at(line, now):
    found = _PERIOD_END.search(line)
    if found:
        try:
            end = datetime.fromisoformat(found.group(1)).replace(tzinfo=timezone.utc)
        except ValueError:
            end = now
        # Amp just reported these figures, so a date already past is not theirs.
        if end > now:
            return end.isoformat()
    found = _RENEWS_IN.search(line)
    return (now + timedelta(**{found.group(2).lower() + "s": int(found.group(1))})).isoformat() if found else None


def parse(text, now):
    """``windows``, ``plan``, ``balance``, ``email`` and ``enterprise`` from
    what ``amp usage`` printed at ``now``."""
    agent = daily = orbs = plan = email = credits = None
    workspaces, enterprise = [], False
    for line in _ANSI.sub("", text).replace("**", "").splitlines():
        line = line.strip()
        if found := _EMAIL.match(line):
            email = found.group(1)
        elif found := _PLAN.match(line):
            plan = plan or found.group(1)
            resets_at = _resets_at(line, now)
            for label, amounts, percent in (("Agent", _AGENT_DOLLARS, _AGENT_PERCENT), ("Orbs", _ORB_HOURS, _ORB_PERCENT)):
                left = _left(line, amounts, percent)
                if left is None:
                    continue
                window = {"label": label, "remainingPercent": left, "resetsAt": resets_at}
                if label == "Agent":
                    agent = agent or window
                else:
                    orbs = orbs or {**window, "sidebar": True}
        elif found := _FREE.match(line):
            left = _left(found.group(1), _FREE_DOLLARS, _FREE_PERCENT)
            if left is not None:
                # Amp says it refills daily and not when.
                daily = {"label": "Daily", "remainingPercent": left, "resetsAt": None}
        elif found := _CREDITS.match(line):
            credits = _value(found.group(1))
        elif found := _WORKSPACE.match(line):
            workspaces.append(_value(found.group(1)))
        elif _ENTERPRISE.match(line):
            enterprise = True
    # Orb hours alone would read as what Amp's agent has left.
    windows = [window for window in (agent, daily, orbs) if window] if agent or daily else []
    # Several workspaces have no one balance to show.
    if not credits and len(workspaces) == 1:
        credits = workspaces[0] or credits
    # No credits of your own says nothing about what a workspace pays for.
    if credits == 0 and (enterprise or len(workspaces) > 1):
        credits = None
    return {"windows": windows, "plan": plan, "email": email, "enterprise": enterprise,
            "balance": None if credits is None else f"${credits:,.2f}"}


def run_usage(binary, run=subprocess.run):
    try:
        # A signed-out Amp waits for a browser sign-in, hence no stdin and a timeout.
        done = run([binary, "usage"], capture_output=True, text=True, timeout=TIMEOUT_SECONDS, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError, ValueError):
        raise UsageError("Amp did not say what is left. Try again shortly.") from None
    if re.search(r"usage information is limited to [\d,]+ requests per hour",
                 (done.stderr or "") + "\n" + (done.stdout or ""), re.I):
        raise UsageRateLimited("Amp reached its hourly usage check limit. Orc will retry automatically.")
    if done.returncode != 0:
        raise UsageError("Amp could not check what is left. Try again shortly.")
    return done.stdout or ""


def row(text, now):
    """The Subscription usage row for what ``amp usage`` printed."""
    read = parse(text, now)
    result = {"provider": "amp", "label": "Amp", "status": "available", "windows": read["windows"],
              "credits": None, "balance": read["balance"], "plan": read["plan"], "email": read["email"],
              "checkedAt": now.isoformat()}
    if not read["windows"] and read["balance"] is None:
        result.update(status="unavailable", message=(
            "Your enterprise pays for this Amp workspace, so there is no allowance to show." if read["enterprise"]
            else "Orc could not find an allowance in what Amp reported."))
    return result
