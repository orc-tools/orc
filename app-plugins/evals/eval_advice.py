"""What an eval says about the user's Swarm profiles.

Each job of the practice benchmark is one a Swarm profile routes, so the
setup that did best at it is worth routing there. An ordinary eval says one
thing: which setup did the whole task best, the Implementer's job when set.

A change is suggested only for a clear lead, or for the same quality at clearly
less money. Nothing is applied here: the page saves what the user picks through
Swarm's own rules.
"""
from __future__ import annotations

import orchestrate_rules

from . import eval_report

# The benchmark job each role is judged by, and how the page names the role.
ROLES = (("build", "implementation"), ("review", "review"), ("tests", "test"), ("design", "design"))
ROLE_NAMES = {"lead": "Orchestrator", "implementation": "Implementer", "review": "Reviewer", "test": "Test", "design": "Design"}
CHEAPER = 0.85
DID = {"score": "scored %s of 5", "build": "built %s rules right", "review": "found %s planted bugs",
       "tests": "caught %s broken copies", "design": "matched the design %s"}


def _cost(item):
    return eval_report._dict(item["values"].get("cost")).get("v")


def _runs_on(item, route):
    """Whether a candidate is the setup a profile's route launches."""
    if not route or (item["agent"], item["model"]) != (route.get("provider"), route.get("model")):
        return False
    if bool(item["fast"]) != bool(route.get("fast")):
        return False
    span, order = route.get("effort"), orchestrate_rules.EFFORTS
    if not span or item["effort"] not in order:
        return True
    return order.index(span[0]) <= order.index(item["effort"]) <= order.index(span[1])


def _cheaper(item, than):
    return None not in (_cost(item), _cost(than)) and _cost(item) <= _cost(than) * CHEAPER


def _close(row, key):
    """How far apart two scores can be and still say nothing after a run or
    two: a judge's half point, five points of a picture, one item of a list."""
    if key == "score":
        return 100 * eval_report.CLOSE[5] / 5
    of = next((item["jobs"][key]["of"] for item in row["candidates"] if (item["jobs"] or {}).get(key, {}).get("of")), 100)
    # Scores are whole numbers, so one item can be half a point more than its share.
    return eval_report.CLOSE[100] if of == 100 else 100 / of + 0.5


def _pick(scored, close):
    """The best of ``scored`` ({candidate: score}), the one level with it for
    clearly less money when there is one, and how many are level."""
    best = max(scored, key=lambda at: scored[at][1])
    level = [item for item, score in scored.values() if scored[best][1] - score <= close]
    priced = [item for item in level if _cost(item) is not None]
    cheapest = min(priced, key=_cost) if len(priced) == len(level) > 1 else None
    return best, cheapest["index"] if cheapest and _cheaper(cheapest, scored[best][0]) else best, len(level)


def _scores(row, key):
    """Each setup's score out of 100, as {candidate's index: (candidate,
    score)}. One that ran several times counts once, by its middle run, so a
    lucky run decides nothing."""
    if key == "score":
        found = [(item, 100 * item["score"]["v"] / item["score"]["of"]) for item in row["candidates"] if item["score"]]
    else:
        found = [(item, item["jobs"][key]["score"]) for item in row["candidates"]
                 if eval_report._dict(item["jobs"]).get(key) and item["jobs"][key].get("score") is not None]
    runs = {}
    for item, score in found:
        if not item["ownPrompt"] and not item.get("combined") and item["model"]:
            runs.setdefault(eval_report.setup_of(item), []).append((item, score))
    middle = [sorted(same, key=lambda run: run[1])[(len(same) - 1) // 2] for same in runs.values()]
    return {item["index"]: (item, score) for item, score in middle}


def _got(item, key, did="%s"):
    """What it got, as ``did`` says it, with the false alarms that came with it."""
    if key == "score":
        return did % item["score"]["text"]
    alarms = len(item["jobs"][key].get("alarms") or [])
    return did % item["values"][key]["text"].lower() + (" with %d false alarm%s" % (alarms, "" if alarms == 1 else "s") if alarms else "")


def _price(item, than, benchmark):
    """What one cost against another, as the end of a sentence."""
    if None in (_cost(item), _cost(than)):
        return ""
    against = "%s against %s" % (eval_report.dollars(_cost(item)), eval_report.dollars(_cost(than)))
    over = " over all four jobs" if benchmark else ""
    return ", and cost %s" % ("%d%% less%s (%s)" % (round(100 - 100 * _cost(item) / _cost(than)), over, against)
                              if _cheaper(item, than) else against + over)


def suggest(row, key, role, routes):
    """One change to who does a profile's ``role``, or None when it stands."""
    route = routes.get(role)
    used = route or orchestrate_rules.lead_route(routes)
    scored, close = _scores(row, key), _close(row, key)
    if len(scored) < 2 or not any(score for _item, score in scored.values()):
        return None
    best, chosen, level = _pick(scored, close)
    now = next((at for at, (item, _score) in scored.items() if _runs_on(item, used)), None)
    if now is None and level == len(scored):
        # Nobody stood out, and the profile's own setup was not here to compare.
        return None
    if now is not None:
        def worth(at):
            ahead = scored[at][1] - scored[now][1]
            return ahead > close or (ahead >= -close and _cheaper(scored[at][0], scored[now][0]))
        chosen = next((at for at in (chosen, best) if worth(at)), None)
        if chosen is None:
            return None
    pick = scored[chosen][0]
    did = _got(pick, key, DID[key])
    if now is None:
        why = "It %s, the best here. What the profile uses now was not in this eval." % did
    else:
        rival = scored[now][0]
        why = "It %s, against %s for %s, which does this now%s." % (did, _got(rival, key), rival["label"], _price(pick, rival, row["benchmark"]))
    return {"role": role, "roleName": ROLE_NAMES[role], "measure": key, "index": pick["index"], "label": pick["label"],
            "tested": now is not None, "why": why, "now": route, "against": used,
            "route": {"provider": pick["agent"], "model": pick["model"],
                      **({"effort": [pick["effort"], pick["effort"]]} if pick["effort"] else {}),
                      **({"fast": pick["fast"]} if pick["fast"] else {})}}


def advise(row, presets):
    """What each Swarm profile might change after ``row``: [{id, name, changes}],
    the profiles in the user's order, with those that stand left empty."""
    if row["state"] != "done" or any(item["orchestration"] for item in row["candidates"]):
        # An orchestrated candidate is a whole profile's work, not one model's.
        return []
    found = []
    for preset in presets:
        routes = {**preset["routes"], **orchestrate_rules.task_routes(preset)}
        builder = "implementation" if "implementation" in routes else "lead"
        jobs = [(key, builder if role == "implementation" else role) for key, role in ROLES] if row["benchmark"] else [("score", builder)]
        changes = [change for change in (suggest(row, key, role, routes) for key, role in jobs) if change]
        if not row["benchmark"] and row["winner"] is None:
            changes = []
        found.append({"id": preset["id"], "name": preset["name"], "changes": changes})
    return found if any(entry["changes"] for entry in found) or row["benchmark"] else []
