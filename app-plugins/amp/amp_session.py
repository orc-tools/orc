"""Orc's run context for Amp turns.

Each Amp turn's prompt carries Orc's run context in one leading
``<orc-context>`` block built by ``harness_context``.
"""
import harness_context

HEADLESS = harness_context.HEADLESS
power_mode = harness_context.power_mode
CONFIG_DIR = None


def launch_prompt(meta, run_dir, entry, arguments, **kwargs):
    if CONFIG_DIR is not None and "config_dir" not in kwargs:
        kwargs["config_dir"] = CONFIG_DIR
    return harness_context.launch_prompt(meta, run_dir, entry, arguments, **kwargs)


def turn_prompt(meta, text, **kwargs):
    if CONFIG_DIR is not None and "config_dir" not in kwargs:
        kwargs["config_dir"] = CONFIG_DIR
    return harness_context.turn_prompt(meta, text, **kwargs)
