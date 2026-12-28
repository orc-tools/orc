"""Read text from screenshots for UI location and visual feedback."""
from pathlib import Path
import shutil
import subprocess
import sys

MAX_IMAGE = 4 * 1024 * 1024


def read_image(data):
    if len(data) > MAX_IMAGE or not data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
        raise ValueError
    if sys.platform == "darwin" and shutil.which("swift"):
        cmd = ["swift", str(Path(__file__).with_name("qa_ocr.swift"))]
    else:
        cmd = ["tesseract", "stdin", "stdout"]
    return subprocess.run(cmd, input=data, capture_output=True, timeout=15, check=True).stdout.decode()
