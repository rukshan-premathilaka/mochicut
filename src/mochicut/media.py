"""Local media probing and import (ffprobe + file copy)."""
from __future__ import annotations

import json
import mimetypes
import re
import shutil
import subprocess
import uuid
from pathlib import Path

from . import config
from .models import MediaAsset, Project

VIDEO_EXT = {".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v", ".ts", ".flv", ".wmv", ".mpg", ".mpeg"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"}
SUBTITLE_EXT = {".srt", ".vtt", ".ass", ".ssa"}
_KIND_BY_EXT = {**{e: "video" for e in VIDEO_EXT}, **{e: "image" for e in IMAGE_EXT},
                **{e: "audio" for e in AUDIO_EXT}, **{e: "subtitle" for e in SUBTITLE_EXT}}


def _fraction(s) -> float:
    try:
        if s is None:
            return 0.0
        if "/" in str(s):
            a, b = str(s).split("/", 1)
            return float(a) / float(b) if float(b) else 0.0
        return float(s)
    except Exception:
        return 0.0


def probe(path: str | Path) -> dict:
    """Probe a local media file with ffprobe and return a dict of facts."""
    p = Path(path)
    if not p.is_file():
        raise FileNotFoundError(f"Media file not found: {p}")
    cmd = ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(p)]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError("ffprobe could not read this file: " + (r.stderr or "").strip()[:400])
    data = json.loads(r.stdout or "{}")
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"
              and not (s.get("disposition") or {}).get("attached_pic")), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt = data.get("format", {})

    if v is not None:
        kind = "video"
        duration = float(fmt.get("duration") or v.get("duration") or 0)
        w = int(v.get("width") or 0)
        h = int(v.get("height") or 0)
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                try:
                    rot = abs(int(float(sd["rotation"])))
                except Exception:
                    pass
        if rot in (90, 270):
            w, h = h, w
        fps = _fraction(v.get("avg_frame_rate")) or _fraction(v.get("r_frame_rate"))
        if fps <= 0 or fps > 240:
            fps = 30.0
    elif a is not None:
        kind = "audio"
        duration = float(fmt.get("duration") or a.get("duration") or 0)
        w = h = 0
        fps = 0.0
    else:
        kind = "other"
        duration = float(fmt.get("duration") or 0)
        w = h = 0
        fps = 0.0

    return {
        "kind": kind, "duration": round(duration, 3), "width": w, "height": h,
        "fps": round(float(fps), 3), "has_audio": a is not None,
        "bytes": int(fmt.get("size") or p.stat().st_size),
    }


def kind_from_name(name: str) -> str:
    return _KIND_BY_EXT.get(Path(name).suffix.lower(), "other")


def sanitize_filename(name: str) -> str:
    name = Path(name or "file").name
    name = re.sub(r"[^\w.\- ()\[\]\u0080-\uffff]+", "_", name, flags=re.UNICODE).strip() or "file"
    return name[:120]


def media_dir(project_id: str) -> Path:
    return Path(config.DATA_DIR) / "media" / project_id


def abs_path(media: MediaAsset) -> Path:
    return Path(config.DATA_DIR) / media.path


def _new_asset(project: Project, dest: Path, name: str, kind: str, facts: dict | None) -> MediaAsset:
    rel = dest.relative_to(Path(config.DATA_DIR)).as_posix()
    facts = facts or {}
    asset = MediaAsset(
        name=name, path=rel, kind=kind,
        duration=float(facts.get("duration") or 0),
        width=int(facts.get("width") or 0), height=int(facts.get("height") or 0),
        fps=float(facts.get("fps") or 0),
        has_audio=bool(facts.get("has_audio")),
        bytes=int(facts.get("bytes") or dest.stat().st_size),
    )
    project.media.append(asset)
    return asset


def _safe_id_name(filename: str) -> str:
    return uuid.uuid4().hex[:10] + "_" + sanitize_filename(filename)


def import_file(project: Project, src: str | Path, name: str | None = None) -> MediaAsset:
    """Copy a local file into the project's media folder and add a MediaAsset."""
    src = Path(src)
    if not src.is_file():
        raise FileNotFoundError(f"File not found: {src}")
    dest_dir = media_dir(project.id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    display_name = name or src.name
    suffix = src.suffix.lower()
    kind = kind_from_name(display_name)
    dest = dest_dir / _safe_id_name(display_name)
    shutil.copyfile(src, dest)

    facts = None
    if suffix in SUBTITLE_EXT:
        kind = "subtitle"
    else:
        try:
            facts = probe(dest)
            kind = facts["kind"]
        except Exception:
            kind = kind or "other"
    return _new_asset(project, dest, display_name, kind, facts)


def import_bytes(project: Project, filename: str, data: bytes) -> MediaAsset:
    """Save uploaded bytes as a media asset (used by the API upload endpoint)."""
    dest_dir = media_dir(project.id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    display_name = sanitize_filename(filename or "upload.mp4")
    dest = dest_dir / _safe_id_name(display_name)
    dest.write_bytes(data)
    suffix = dest.suffix.lower()
    kind = kind_from_name(display_name)
    facts = None
    if suffix not in SUBTITLE_EXT:
        try:
            facts = probe(dest)
            kind = facts["kind"]
        except Exception:
            pass
    return _new_asset(project, dest, display_name, kind, facts)


def remove_media(project: Project, media_id: str) -> None:
    media = project.media_by_id(media_id)
    if media is None:
        raise ValueError(f"Unknown media: {media_id}")
    project.media = [m for m in project.media if m.id != media_id]
    project.clips = [c for c in project.clips if c.media_id != media_id]
    try:
        abs_path(media).unlink(missing_ok=True)
    except OSError:
        pass
    try:
        from . import store
        store.transcript_path(project.id, media.id).unlink(missing_ok=True)
    except Exception:
        pass
