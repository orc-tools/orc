"""Video encoding, chaptering, before/after PNG-header compositing, and HTTP Range streaming."""
from __future__ import annotations

import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import zlib

CONTENT_TYPES = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".json": "application/json; charset=utf-8",
    ".js": "text/plain; charset=utf-8",
}

# Minimal crisp 5x7 uppercase bitmap glyphs used for Before/After header PNGs so
# compositing never relies on ffmpeg's optional libfreetype `drawtext` filter.
FONT_5X7 = {
    " ": ("00000", "00000", "00000", "00000", "00000", "00000", "00000"),
    "(": ("00010", "00100", "01000", "01000", "01000", "00100", "00010"),
    ")": ("01000", "00100", "00010", "00010", "00010", "00100", "01000"),
    "A": ("00100", "01010", "10001", "10001", "11111", "10001", "10001"),
    "B": ("11110", "10001", "10001", "11110", "10001", "10001", "11110"),
    "C": ("01110", "10001", "10000", "10000", "10000", "10001", "01110"),
    "E": ("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
    "F": ("11111", "10000", "10000", "11110", "10000", "10000", "10000"),
    "H": ("10001", "10001", "10001", "11111", "10001", "10001", "10001"),
    "I": ("01110", "00100", "00100", "00100", "00100", "00100", "01110"),
    "M": ("10001", "11011", "10101", "10101", "10001", "10001", "10001"),
    "N": ("10001", "11001", "10101", "10011", "10001", "10001", "10001"),
    "O": ("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
}


def find_node() -> str | None:
    for candidate in (
        shutil.which("node"),
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        str(Path.home() / ".local/bin/node"),
    ):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return None


def find_ffmpeg() -> str | None:
    for candidate in (shutil.which("ffmpeg"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return None


def find_playwright(repo_root: Path | None = None) -> str | None:
    candidates = [
        Path.home() / ".orc/playwright/node_modules/playwright",
        Path.home() / ".orc/playwright/node_modules/playwright-core",
    ]
    if repo_root:
        candidates.extend([
            Path(repo_root) / "node_modules/playwright",
            Path(repo_root) / "node_modules/playwright-core",
        ])
    node_path = os.environ.get("NODE_PATH", "")
    for entry in node_path.split(os.pathsep):
        if entry:
            candidates.append(Path(entry) / "playwright")
    for path in candidates:
        if path.is_dir() and ((path / "index.mjs").is_file() or (path / "index.js").is_file() or (path / "package.json").is_file()):
            return str(path)
    return None


def probe_tools(repo_root: Path | None = None) -> dict:
    ffmpeg = find_ffmpeg()
    node = find_node()
    playwright = find_playwright(repo_root)
    issues = []
    if not ffmpeg:
        issues.append("ffmpeg is not installed on PATH.")
    if not node:
        issues.append("Node.js is not installed on PATH.")
    if not playwright:
        issues.append("Playwright runtime was not found under ~/.orc/playwright or node_modules.")
    return {
        "ok": bool(ffmpeg and node and playwright),
        "ffmpeg": ffmpeg,
        "node": node,
        "playwright": playwright,
        "issues": issues,
    }


def _escape_ffmeta(text: str) -> str:
    return (
        str(text or "")
        .replace("\\", "\\\\")
        .replace("=", "\\=")
        .replace(";", "\\;")
        .replace("#", "\\#")
        .replace("\n", " ")
    )


def build_ffmetadata(chapters: list[dict], total_ms: int) -> str:
    lines = [";FFMETADATA1"]
    total = max(1, int(total_ms or 1))
    for idx, ch in enumerate(chapters or []):
        start = max(0, int(ch.get("startMs", 0)))
        end = max(start + 100, int(ch.get("endMs", total)))
        title = ch.get("title") or f"Step {idx + 1}"
        verdict = ch.get("verdict")
        label = f"{idx + 1}. {title}" + (f" [{verdict}]" if verdict else "")
        lines.extend([
            "[CHAPTER]",
            "TIMEBASE=1/1000",
            f"START={start}",
            f"END={end}",
            f"title={_escape_ffmeta(label)}",
        ])
    return "\n".join(lines) + "\n"


def _run(cmd: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip().splitlines()
        raise RuntimeError(err[-1] if err else f"Command failed ({proc.returncode}): {cmd[0]}")
    return proc


def encode_mp4(
    src_video: Path,
    dst_mp4: Path,
    *,
    chapters: list[dict] | None = None,
    total_ms: int = 0,
    fps: int = 18,
    timeout: int = 180,
) -> Path:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to encode MP4")
    dst_mp4.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", suffix=".mp4", dir=str(dst_mp4.parent))
    os.close(fd)
    tmp = Path(tmp_name)
    meta_file = None
    try:
        cmd = [ffmpeg, "-y", "-i", str(src_video)]
        if chapters:
            mfd, meta_name = tempfile.mkstemp(prefix=".ffmeta-", suffix=".txt", dir=str(dst_mp4.parent))
            meta_file = Path(meta_name)
            with os.fdopen(mfd, "w", encoding="utf-8") as handle:
                handle.write(build_ffmetadata(chapters, total_ms))
            cmd.extend(["-i", str(meta_file), "-map_metadata", "1", "-map_chapters", "1"])
        cmd.extend([
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-r", str(int(fps or 18)),
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "23",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-an",
            str(tmp),
        ])
        _run(cmd, timeout=timeout)
        os.replace(tmp, dst_mp4)
        return dst_mp4
    finally:
        tmp.unlink(missing_ok=True)
        if meta_file:
            meta_file.unlink(missing_ok=True)


def encode_gif(
    src_video: Path,
    dst_gif: Path,
    *,
    width: int = 900,
    fps: int = 10,
    max_bytes: int = 8 * 1024 * 1024,
    timeout: int = 180,
) -> Path:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to encode GIF")
    dst_gif.parent.mkdir(parents=True, exist_ok=True)
    attempts = ((width, fps), (640, 8), (480, 7))
    for w, f in attempts:
        fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", suffix=".gif", dir=str(dst_gif.parent))
        os.close(fd)
        tmp = Path(tmp_name)
        try:
            vf = (
                f"fps={f},scale=min({w}\\,iw):-2:flags=lanczos,"
                "split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3"
            )
            _run([ffmpeg, "-y", "-i", str(src_video), "-vf", vf, "-loop", "0", str(tmp)], timeout=timeout)
            if tmp.stat().st_size <= max_bytes or (w, f) == attempts[-1]:
                os.replace(tmp, dst_gif)
                return dst_gif
        finally:
            tmp.unlink(missing_ok=True)
    return dst_gif


def slice_clip(
    src_video: Path,
    start_ms: int,
    end_ms: int,
    dst_mp4: Path,
    dst_gif: Path | None = None,
    timeout: int = 120,
) -> tuple[Path, Path | None]:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to slice clips")
    start_s = max(0.0, (int(start_ms) - 400) / 1000.0)
    duration_s = max(1.5, ((int(end_ms) + 600) - int(start_ms)) / 1000.0)
    dst_mp4.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-clip-", suffix=".mp4", dir=str(dst_mp4.parent))
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        _run([
            ffmpeg, "-y",
            "-ss", f"{start_s:.3f}",
            "-t", f"{duration_s:.3f}",
            "-i", str(src_video),
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
            str(tmp),
        ], timeout=timeout)
        os.replace(tmp, dst_mp4)
    finally:
        tmp.unlink(missing_ok=True)
    gif_out = None
    if dst_gif is not None:
        gif_out = encode_gif(dst_mp4, dst_gif, width=720, fps=10, timeout=timeout)
    return dst_mp4, gif_out


def before_after_header_png(total_width: int = 1280, height: int = 34) -> bytes:
    """Render a crisp 2-column PNG banner ('BEFORE (MAIN)' | 'AFTER (BRANCH)') in pure Python."""
    w = max(320, int(total_width))
    h = max(24, int(height))
    half = w // 2
    bg = (22, 24, 27)
    divider = (59, 69, 64)
    before_fg = (230, 146, 87)   # Swamp night gate-orange
    after_fg = (157, 199, 107)   # Swamp night pass-green

    # Build RGB buffer
    row_base = bytearray()
    for x in range(w):
        rgb = divider if abs(x - half) <= 1 else bg
        row_base.extend(rgb)
    pixels = [bytearray(row_base) for _ in range(h)]
    # Bottom hairline
    for x in range(w):
        pixels[h - 1][x * 3:x * 3 + 3] = bytes(divider)

    def draw_text(text: str, x0: int, y0: int, fg: tuple[int, int, int], scale: int = 2) -> None:
        cx = x0
        for ch in text:
            glyph = FONT_5X7.get(ch, FONT_5X7[" "])
            for gy, row in enumerate(glyph):
                for gx, bit in enumerate(row):
                    if bit != "1":
                        continue
                    for sy in range(scale):
                        py = y0 + gy * scale + sy
                        if not (0 <= py < h):
                            continue
                        for sx in range(scale):
                            px = cx + gx * scale + sx
                            if 0 <= px < w:
                                pixels[py][px * 3:px * 3 + 3] = bytes(fg)
            cx += 6 * scale

    draw_text("BEFORE (MAIN)", 16, max(4, (h - 14) // 2), before_fg, scale=2)
    draw_text("AFTER (BRANCH)", half + 16, max(4, (h - 14) // 2), after_fg, scale=2)

    raw = b"".join(b"\x00" + bytes(row) for row in pixels)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")


def find_ffprobe() -> str | None:
    ffmpeg = find_ffmpeg()
    candidates = [
        str(Path(ffmpeg).with_name("ffprobe")) if ffmpeg else "",
        shutil.which("ffprobe") or "",
        "/opt/homebrew/bin/ffprobe",
        "/usr/local/bin/ffprobe",
    ]
    for candidate in candidates:
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return None


def probe_duration(video_path: Path, default: float = 5.0) -> float:
    ffprobe = find_ffprobe()
    if not ffprobe or not video_path.is_file():
        return default
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(video_path)],
            capture_output=True, text=True, timeout=15,
        )
        if proc.returncode == 0:
            val = float(proc.stdout.strip())
            if val > 0:
                return val
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return default


def compose_before_after(
    before_video: Path,
    after_video: Path,
    dst_mp4: Path,
    *,
    dst_gif: Path | None = None,
    timeout: int = 180,
) -> tuple[Path, Path | None]:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to compose Before/After video")
    dst_mp4.parent.mkdir(parents=True, exist_ok=True)
    before_dur = probe_duration(before_video, default=5.0)
    after_dur = probe_duration(after_video, default=5.0)
    target_dur = max(before_dur, after_dur, 0.5)
    pad_b = max(0.1, target_dur - before_dur + 0.5)
    pad_a = max(0.1, target_dur - after_dur + 0.5)

    pane_w, pane_h, header_h = 640, 400, 34
    hfd, header_name = tempfile.mkstemp(prefix=".tmp-hdr-", suffix=".png", dir=str(dst_mp4.parent))
    header_png = Path(header_name)
    with os.fdopen(hfd, "wb") as handle:
        handle.write(before_after_header_png(pane_w * 2, header_h))

    vfd, tmp_name = tempfile.mkstemp(prefix=".tmp-ba-", suffix=".mp4", dir=str(dst_mp4.parent))
    os.close(vfd)
    tmp = Path(tmp_name)
    try:
        filter_complex = (
            f"[0:v]fps=18,scale={pane_w}:{pane_h}:force_original_aspect_ratio=decrease,"
            f"pad={pane_w}:{pane_h}:(ow-iw)/2:(oh-ih)/2:color=#16181b,"
            f"tpad=stop_mode=clone:stop_duration={pad_b:.3f}[b];"
            f"[1:v]fps=18,scale={pane_w}:{pane_h}:force_original_aspect_ratio=decrease,"
            f"pad={pane_w}:{pane_h}:(ow-iw)/2:(oh-ih)/2:color=#16181b,"
            f"tpad=stop_mode=clone:stop_duration={pad_a:.3f}[a];"
            f"[b][a]hstack=inputs=2:shortest=1[side];"
            f"[2:v]format=rgb24[hdr];"
            f"[hdr][side]vstack=inputs=2:shortest=1"
        )
        _run([
            ffmpeg, "-y",
            "-i", str(before_video),
            "-i", str(after_video),
            "-loop", "1", "-i", str(header_png),
            "-filter_complex", filter_complex,
            "-t", f"{target_dur:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
            str(tmp),
        ], timeout=timeout)
        os.replace(tmp, dst_mp4)
    finally:
        tmp.unlink(missing_ok=True)
        header_png.unlink(missing_ok=True)

    gif_out = None
    if dst_gif is not None:
        gif_out = encode_gif(dst_mp4, dst_gif, width=960, fps=9, timeout=timeout)
    return dst_mp4, gif_out


def parse_byte_range(header: str | None, total: int):
    if not header or not header.startswith("bytes=") or total <= 0:
        return None
    spec = header[6:].strip()
    if "," in spec or "-" not in spec:
        return "invalid"
    start_s, end_s = spec.split("-", 1)
    try:
        if start_s == "":
            suffix = int(end_s)
            if suffix <= 0:
                return "invalid"
            start = max(0, total - suffix)
            end = total - 1
        else:
            start = int(start_s)
            end = int(end_s) if end_s else total - 1
            if start < 0 or end < start or start >= total:
                return "invalid"
            end = min(end, total - 1)
        return start, end
    except ValueError:
        return "invalid"


def serve_range_file(handler, file_path: Path, content_type: str | None = None) -> None:
    if not file_path.is_file():
        handler.json_error(404, "Media file not found.", False)
        return
    ctype = content_type or CONTENT_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
    data = file_path.read_bytes()
    total = len(data)
    parsed = parse_byte_range(handler.headers.get("Range") if hasattr(handler, "headers") else None, total)
    if parsed == "invalid":
        handler._respond(416, extra_headers={"Content-Range": f"bytes */{total}"})
        return
    headers = {"Accept-Ranges": "bytes", "Cache-Control": "no-cache"}
    if parsed is not None:
        start, end = parsed
        headers["Content-Range"] = f"bytes {start}-{end}/{total}"
        handler._respond(206, data[start:end + 1], ctype, headers)
        return
    handler._respond(200, data, ctype, headers)
