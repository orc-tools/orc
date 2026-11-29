"""The Markdown exported from a finished Orc plan."""
from pathlib import Path
import re


def read_markdown(run_dir):
    """Keep the source path for resolving relative links in portable copies."""
    root = Path(run_dir).resolve()
    source = (root / "planning" / "planning.mdx").resolve(strict=True)
    source.relative_to(root)
    text = source.read_bytes().decode("utf-8-sig", errors="replace")
    return source, re.sub(r"\A---[ \t]*\r?\n.*?\r?\n---[ \t]*(?:\r?\n|\Z)", "", text, count=1, flags=re.S)
