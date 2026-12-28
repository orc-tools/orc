"""The ``<orc-context>`` block Orc puts ahead of a turn's text.

A turn whose agent has no system prompt or hooks for Orc carries Orc's
context in one leading block instead, which Chat leaves out of the person's
message.
"""
import re

CONTEXT = re.compile(r"\A<orc-context>\n.*?\n</orc-context>\n\n", re.S)


def wrap(context, text):
    return "<orc-context>\n%s\n</orc-context>\n\n%s" % (context.strip(), text) if context else text


def strip(text):
    return CONTEXT.sub("", text, count=1) if isinstance(text, str) else text


def for_chat(text):
    """Keep just the choices sent on this turn, never other hook context or later settings."""
    block = CONTEXT.match(text)
    if not block:
        return text.strip(), None
    setup = re.search(r"\n<project-setup>\n([^<>]{1,4096})\n</project-setup>\n", block[0])
    return text[block.end():].strip(), setup[1].splitlines() if setup else None
