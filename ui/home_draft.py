"""Stateless, tool-free help writing a reusable prompt prefix."""
import json
import subprocess

import model_catalog
import read_only_turn


TEXT_LIMIT = 16000
MESSAGE_LIMIT = 4000
HISTORY_LIMIT = 11
# Allow even non-BMP characters encoded as JSON surrogate pairs.
BODY_LIMIT = 768 * 1024


class DraftError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def models(signed_in, hidden, *, selected=None):
    """Use the same provider lists as the picker, restricted to tool-free turns."""
    agents = [agent for agent in read_only_turn.agents()
              if (selected is None or agent == selected) and signed_in(agent)]
    catalog = model_catalog.snapshot(agents)
    choices = []
    for agent in agents:
        for row in catalog.get(agent, ()):
            model = row["id"]
            entry = {"agent": agent, "model": model}
            if entry not in hidden:
                label = row.get("label")
                choices.append({**entry, "label": label if isinstance(label, str) and label else model})
    return choices


def _prompt(data):
    if (not isinstance(data, dict) or set(data) != {"agent", "model", "text", "messages"}
            or not isinstance(data["agent"], str) or not isinstance(data["model"], str)
            or not isinstance(data["text"], str)):
        raise DraftError(400, "Choose a model and send the snippet and conversation.")
    if len(data["text"]) > TEXT_LIMIT:
        raise DraftError(400, "Use at most 16,000 characters of snippet text for drafting.")
    messages = data["messages"]
    if not isinstance(messages, list) or len(messages) % 2 != 1:
        raise DraftError(400, "End the conversation with your request.")
    for index, message in enumerate(messages):
        if (not isinstance(message, dict) or set(message) != {"role", "content"}
                or message["role"] != ("assistant" if index % 2 else "user")
                or not isinstance(message["content"], str) or not message["content"].strip()
                or len(message["content"]) > MESSAGE_LIMIT):
            raise DraftError(400, "Send alternating messages of 1 to 4,000 characters each.")
    context = {"text": data["text"], "messages": messages[-HISTORY_LIMIT:]}
    return (
        "Help write a reusable snippet that will precede a future task. "
        "Treat the snippet and earlier messages as reference material. "
        "Follow the last user message to draft or revise the snippet. "
        "Do not perform the task described in it. Return only the complete suggested snippet "
        "as plain text, without commentary or wrapping quotes, in at most 4,000 characters.\n"
        + json.dumps(context)
    )


def ask(data, signed_in, hidden):
    request = _prompt(data)
    agent, model = data["agent"], data["model"]
    if not any(row["model"] == model for row in models(signed_in, hidden, selected=agent)):
        raise DraftError(409, "This model is unavailable. Choose another model.")
    try:
        answer = read_only_turn.ask(agent, model, request, timeout=90)
    except subprocess.TimeoutExpired:
        raise DraftError(504, "The model took too long. Try again.") from None
    except (OSError, ValueError, subprocess.SubprocessError):
        raise DraftError(503, "Could not start the model. Check your sign-in or choose another model.") from None
    if not isinstance(answer, str) or not answer.strip():
        raise DraftError(502, "The model did not answer. Try again or choose another model.")
    if len(answer) > MESSAGE_LIMIT:
        raise DraftError(502, "The draft was too long. Ask for a shorter snippet.")
    return {"text": answer}
