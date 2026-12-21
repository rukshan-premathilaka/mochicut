"""Timeline math and edit operations — no ffmpeg, no LLM here."""
from __future__ import annotations

from typing import Iterable

from .models import Clip, MediaAsset, Project, Transition, new_id

MIN_CLIP_SECONDS = 0.08


def clip_duration(clip: Clip) -> float:
    return max(0.0, (clip.end - clip.start) / clip.speed)


def timeline_ranges(project: Project) -> list[tuple[float, float]]:
    """Return [(start_seconds, end_seconds)] in the OUTPUT timeline for each clip."""
    out: list[tuple[float, float]] = []
    t = 0.0
    for clip in project.clips:
        d = clip_duration(clip)
        out.append((round(t, 3), round(t + d, 3)))
        t += d
    return out


def total_duration(project: Project) -> float:
    return round(sum(clip_duration(c) for c in project.clips), 3)


def locate(project: Project, timeline_t: float):
    """Find the clip at a timeline position.

    Returns (clip_index, seconds_into_that_clip_output_time) or None.
    At the exact end of the timeline, the last clip is returned (local at its end).
    """
    if not project.clips:
        return None
    t = max(0.0, float(timeline_t))
    acc = 0.0
    for i, clip in enumerate(project.clips):
        d = clip_duration(clip)
        if t < acc + d or i == len(project.clips) - 1:
            return i, max(0.0, min(d, t - acc))
        acc += d
    return None


def _media_or_raise(project: Project, media_id: str) -> MediaAsset:
    media = project.media_by_id(media_id)
    if media is None:
        raise ValueError(f"Unknown media: {media_id}")
    return media


def add_clip(project: Project, media_id: str, start: float | None = None,
             end: float | None = None, position: int | None = None) -> Clip:
    media = _media_or_raise(project, media_id)
    if media.kind != "video":
        raise ValueError("v0.1 can only put video clips on the timeline "
                         f"(this asset is '{media.kind}')")
    if media.duration <= 0:
        raise ValueError("This video has no readable duration.")
    start = 0.0 if start is None else float(start)
    end = media.duration if end is None else float(end)
    end = min(end, media.duration)
    if start < 0 or end <= start:
        raise ValueError("Clip range is invalid (start must be >= 0 and smaller than end).")
    clip = Clip(media_id=media_id, start=round(start, 3), end=round(end, 3))
    if position is None:
        project.clips.append(clip)
    else:
        project.clips.insert(max(0, min(len(project.clips), position)), clip)
    return clip


def remove_clip(project: Project, clip_id: str) -> Clip:
    clip = project.clip_by_id(clip_id)
    if clip is None:
        raise ValueError(f"Unknown clip: {clip_id}")
    project.clips = [c for c in project.clips if c.id != clip_id]
    return clip


def move_clip(project: Project, clip_id: str, direction: int) -> None:
    """Move one clip left (-1) or right (+1) in the sequence."""
    idx = next((i for i, c in enumerate(project.clips) if c.id == clip_id), None)
    if idx is None:
        raise ValueError(f"Unknown clip: {clip_id}")
    new_idx = idx + (1 if direction > 0 else -1)
    if new_idx < 0 or new_idx >= len(project.clips):
        return
    project.clips[idx], project.clips[new_idx] = project.clips[new_idx], project.clips[idx]


def reorder_clips(project: Project, ordered_ids: Iterable[str]) -> None:
    """Place clips in the given id order. Missing ids are dropped."""
    by_id = {c.id: c for c in project.clips}
    project.clips = [by_id[i] for i in ordered_ids if i in by_id]


def duplicate_clip(project: Project, clip_id: str) -> Clip:
    clip = project.clip_by_id(clip_id)
    if clip is None:
        raise ValueError(f"Unknown clip: {clip_id}")
    copy = clip.model_copy(deep=True)
    copy.id = new_id("c")
    idx = project.clips.index(clip)
    project.clips.insert(idx + 1, copy)
    return copy


def split_clip(project: Project, clip_id: str, at_source_time: float) -> tuple[Clip, Clip]:
    """Split a clip at a source-media time (seconds). Both halves stay in place."""
    clip = project.clip_by_id(clip_id)
    if clip is None:
        raise ValueError(f"Unknown clip: {clip_id}")
    t = round(float(at_source_time), 3)
    if t <= clip.start + MIN_CLIP_SECONDS or t >= clip.end - MIN_CLIP_SECONDS:
        raise ValueError("The split point is too close to the start or end of the clip.")
    left = clip.model_copy(deep=True)
    left.end = t
    right = clip.model_copy(deep=True)
    right.id = new_id("c")
    right.start = t
    right.transition_in = Transition(type="none")
    idx = project.clips.index(clip)
    project.clips[idx:idx + 1] = [left, right]
    return left, right


def split_at_timeline(project: Project, timeline_t: float) -> tuple[Clip, Clip]:
    """Split the clip under the playhead at a point in OUTPUT timeline seconds."""
    loc = locate(project, timeline_t)
    if loc is None:
        raise ValueError("There is nothing on the timeline to split.")
    idx, local = loc
    clip = project.clips[idx]
    source_t = clip.start + local * clip.speed
    return split_clip(project, clip.id, source_t)


def resolve_output(project: Project):
    """Return (width, height, fps) for the rendered timeline."""
    if project.aspect == "vertical":
        w, h = 1080, 1920
    elif project.aspect == "square":
        w, h = 1080, 1080
    elif project.aspect == "landscape":
        w, h = 1920, 1080
    else:  # original: use the first video on the timeline (or the first video asset)
        media = None
        if project.clips:
            media = project.media_by_id(project.clips[0].media_id)
        if media is None:
            media = next((m for m in project.media if m.kind == "video"), None)
        if media is None:
            w, h = 1920, 1080
        else:
            w, h = media.width or 1920, media.height or 1080
        scale = min(1.0, 1920.0 / max(w, h))
        w, h = int(w * scale), int(h * scale)

    if project.width and project.height:
        w, h = project.width, project.height
    w = max(2, int(w) - int(w) % 2)
    h = max(2, int(h) - int(h) % 2)

    if project.fps:
        fps = float(project.fps)
    else:
        media = None
        if project.clips:
            media = project.media_by_id(project.clips[0].media_id)
        fps = float(media.fps) if (media and media.fps) else 30.0
    fps = max(1.0, min(60.0, round(float(fps), 3)))
    return w, h, fps
