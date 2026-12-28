"""Linear's GraphQL API, asked with a key saved in Orc's Secrets."""
from __future__ import annotations

import contextlib
import http.client
import json
import time

SECRET = "LINEAR_API_KEY"
# How long to wait before each question about a thing whose making was never answered for, and for its answer.
WAITS, PATIENCE = (0, 2, 4), 8
# Linear's codes for a key it does not know, or one that may not do what it was asked.
TURNED_DOWN = ("AUTHENTICATION_ERROR", "FORBIDDEN")


class LinearError(ValueError):
    """Why Linear gave no data. `code` is `linear_key_missing`, `linear_http`
    or `linear_graphql` when it said no, `linear_busy` when it would not say for
    now, and `linear_network` when no answer came, so a change it was asked for
    may have been made all the same. `turned_down` says that it was the key:
    another one may do."""

    def __init__(self, message, code, *, turned_down=False):
        super().__init__(message)
        self.code, self.turned_down = code, turned_down


def _reason(raw):
    """What Linear gave as its reason, in the words it wrote for people when it has some, and its code."""
    try:
        errors = json.loads(raw).get("errors")
    except (ValueError, AttributeError):
        return "", ""
    first = errors[0] if isinstance(errors, list) and errors and isinstance(errors[0], dict) else {}
    more = first.get("extensions") if isinstance(first.get("extensions"), dict) else {}
    # It gives some only as a type, such as "forbidden".
    code = str(more.get("code") or more.get("type") or "").upper().replace(" ", "_")
    return str(more.get("userPresentableMessage") or first.get("message") or ""), code


def _refusal(status, raw, secret):
    """The error for an answer that is not HTTP 200."""
    said, code = _reason(raw)
    if code == "RATELIMITED" or status == 429:
        return LinearError("Linear has had too many requests with this key. Try again in a few minutes.", "linear_busy")
    if status in (401, 403):
        return LinearError(f"Linear did not accept {secret}. Check it in Orc’s Secrets.", "linear_http", turned_down=True)
    return LinearError(said or f"Linear returned HTTP {status}. Check {secret} and network access.",
                       "linear_busy" if status >= 500 else "linear_http", turned_down=code in TURNED_DOWN)


def ask(token, query, variables=None, *, timeout=25, secret=SECRET):
    """The `data` of one request. `secret` is the name `token` is saved under, for a refusal to name."""
    if not token:
        raise LinearError(f"Save {secret} in Orc’s Secrets to connect Linear.", "linear_key_missing")
    client = http.client.HTTPSConnection("api.linear.app", timeout=timeout)
    try:
        client.request("POST", "/graphql", json.dumps({"query": query, "variables": variables or {}}),
                       {"Authorization": token, "Content-Type": "application/json"})
        response = client.getresponse()
        raw = response.read()
        if response.status != 200:
            raise _refusal(response.status, raw, secret)
        payload = json.loads(raw.decode("utf-8", "replace"))
        if payload.get("errors"):
            said, code = _reason(raw)
            raise LinearError(said or "Linear could not answer that.", "linear_graphql", turned_down=code in TURNED_DOWN)
        return payload.get("data") or {}
    except LinearError:
        raise
    except (OSError, ValueError, AttributeError, http.client.HTTPException) as error:
        raise LinearError(f"Could not reach Linear: {error}", "linear_network") from error
    finally:
        client.close()


def row_of(call, find, key):
    """The `row` that `find` gives for an ID, or None when Linear has nothing by it.
    Raises the LinearError when Linear doesn't say."""
    try:
        return call(find, {"id": key}, PATIENCE)["row"]
    except LinearError as error:
        if error.turned_down or error.code not in ("linear_http", "linear_graphql"):
            raise
        return None


def look_again(call, find, key, waits=(0,)):
    """`row_of`, asked after each of `waits` for as long as Linear doesn't say. None can mean that it never did."""
    for wait in waits:
        time.sleep(wait)
        with contextlib.suppress(LinearError):
            return row_of(call, find, key)
    return None


def make(call, create, find, given):
    """Makes one thing under the ID that `given` has for it, and returns the `row` that `create` asks for.

    `call(query, variables, timeout)` sends a request. When no answer came, or the ID is
    taken because an earlier answer was lost, `find` looks for the thing by its ID. So
    sending one twice makes one. Raises the LinearError when it is not there."""
    problem = LinearError("Linear did not accept this.", "linear_graphql")
    try:
        answer = call(create, {"input": given}, 25)["made"]
        if answer["success"] and answer["row"]:
            return answer["row"]
    except LinearError as error:
        problem = error
    found = look_again(call, find, given["id"], WAITS if problem.code == "linear_network" else (0,))
    if not found:
        raise problem
    return found
