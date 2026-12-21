"""Timeline -> ffmpeg filtergraph -> MP4 (local render engine for v0.1)."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from . import captions as captions_mod
from . import config, media as media_mod, store, timeline
from . import transcript as transcript_mod
from .models import ExportRecord, Project


class RenderError(RuntimeError):
    pass


def ffmpeg_exe() -> str:
    exe = os.environ.get("MOCHICUT_FFMPEG") or shutil.which("ffmpeg")
    if not exe:
        raise RenderError("FFmpeg was not found on PATH. Install FFmpeg or set MOCHICUT_FFMPEG.")
    return exe


def _atempo_chain(speed: float) -> list[str]:
    """FFmpeg atempo accepts 0.5..2.0 per filter, so chain for extreme speeds."""
    f = float(speed)
    out = []
    while f > 2.0:
        out.append("atempo=2.0")
        f /= 2.0
    while f < 0.5:
        out.append("atempo=0.5")
        f /= 0.5
    if abs(f - 1.0) > 1e-4:
        out.append(f"atempo={f:.5f}")
    return out


def _is_default_color(c) -> bool:
    return (abs(c.brightness) < 1e-6 and abs(c.contrast - 1.0) < 1e-6
            and abs(c.saturation - 1.0) < 1e-6)


def _fit_for_clip(project: Project, media) -> str:
    fit = (project.fit or "auto").lower()
    if fit in ("cover", "contain"):
        return fit
    # auto: fill the frame when the source shape is very different from the output shape
    src = (media.width or 16) / max(1, (media.height or 9))
    tgt = 16 / 9 if project.aspect == "landscape" else (9 / 16 if project.aspect == "vertical" else (1 if project.aspect == "square" else src))
    if project.aspect == "original" or abs(src - tgt) < 0.08:
        return "contain"
    return "cover"


def build_filtergraph(project: Project, width: int, height: int, fps: float,
                      transcripts: dict[str, dict], work_dir: Path):
    """Return (filter_complex_string, v_label). Also writes captions.ass if needed."""
    filters: list[str] = []
    concat_in: list[str] = []

    for i, clip in enumerate(project.clips):
        media = project.media_by_id(clip.media_id)
        if media is None:
            raise RenderError(f"Clip {clip.id} points at missing media {clip.media_id}.")
        if media.kind != "video":
            raise RenderError(f"v0.1 can only render video clips (got {media.kind}: {media.name}).")
        dur_out = clip.out_duration
        speed = clip.speed

        v = (f"[{i}:v]trim=start={clip.start:.3f}:end={clip.end:.3f},"
             f"setpts=PTS-STARTPTS")
        if abs(speed - 1.0) > 1e-6:
            v += f",setpts=PTS/{speed:.4f}"
        if _fit_for_clip(project, media) == "cover":
            v += (f",scale={width}:{height}:force_original_aspect_ratio=increase,"
                  f"crop={width}:{height}")
        else:
            v += (f",scale={width}:{height}:force_original_aspect_ratio=decrease,"
                  f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black")
        v += f",fps={fps},setsar=1,format=yuv420p"
        if not _is_default_color(clip.color):
            c = clip.color
            v += f",eq=brightness={c.brightness:.4f}:contrast={c.contrast:.4f}:saturation={c.saturation:.4f}"

        fade_d = 0.0
        if clip.transition_in.type == "fade" and clip.transition_in.duration > 0:
            fade_d = min(float(clip.transition_in.duration), max(0.05, dur_out * 0.6))
            v += f",fade=t=in:st=0:d={fade_d:.3f}"
        v += f"[v{i}]"
        filters.append(v)

        if media.has_audio:
            a = (f"[{i}:a]atrim=start={clip.start:.3f}:end={clip.end:.3f},"
                 f"asetpts=PTS-STARTPTS")
            for f in _atempo_chain(speed):
                a += "," + f
            if abs(clip.volume - 1.0) > 1e-6:
                a += f",volume={clip.volume:.4f}"
            if fade_d > 0:
                a += f",afade=t=in:st=0:d={fade_d:.3f}"
            a += (",aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                  f"apad,atrim=duration={dur_out:.3f},asetpts=PTS-STARTPTS[a{i}]")
        else:
            a = (f"anullsrc=channel_layout=stereo:sample_rate=48000,"
                 f"atrim=duration={dur_out:.3f},asetpts=PTS-STARTPTS[a{i}]")
        filters.append(a)
        concat_in.append(f"[v{i}][a{i}]")

    filters.append("".join(concat_in) + f"concat=n={len(project.clips)}:v=1:a=1[cv][ca]")
    v_label = "[cv]"

    if project.captions.enabled:
        chunks = captions_mod.build_caption_chunks(project, transcripts, width, height)
        if chunks:
            captions_mod.write_captions(chunks, width, height, work_dir, project.captions.style)
            filters.append("[cv]ass=filename=captions.ass[vcap]")
            v_label = "[vcap]"

    return ";".join(filters), v_label


def render_project(project: Project, cfg: dict | None = None, filename: str | None = None) -> ExportRecord:
    """Render the project timeline to an MP4 and register an ExportRecord on the project."""
    if not project.clips:
        raise RenderError("The timeline is empty — add a clip first.")
    cfg = cfg or config.get_config()
    rcfg = cfg.get("render", {})
    width, height, fps = timeline.resolve_output(project)

    transcripts: dict[str, dict] = {}
    for c in project.clips:
        if c.media_id not in transcripts:
            tr = transcript_mod.load_transcript(project.id, c.media_id)
            if tr:
                transcripts[c.media_id] = tr

    for c in project.clips:
        m = project.media_by_id(c.media_id)
        if m is None:
            raise RenderError(f"Clip points at missing media id: {c.media_id}")
        if c.end > m.duration + 0.05:
            raise RenderError(f"Clip '{m.name}' ends after the source video ({c.end:.2f}s > {m.duration:.2f}s).")
    out_dir = store.export_dir(project.id)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d_%H%M%S")
    fname = filename or f"{stamp}.mp4"
    out_path = out_dir / fname
    tmp_path = out_dir / ("_rendering_" + fname)
    work_dir = Path(tempfile.mkdtemp(prefix="mochicut_render_"))
    proc = None
    try:
        filtergraph, v_label = build_filtergraph(project, width, height, fps, transcripts, work_dir)
        cmd = [ffmpeg_exe(), "-y", "-hide_banner", "-loglevel", "error", "-nostdin"]
        for c in project.clips:
            cmd += ["-i", str(media_mod.abs_path(project.media_by_id(c.media_id)))]
        cmd += ["-filter_complex", filtergraph, "-map", v_label, "-map", "[ca]"]
        cmd += ["-c:v", "libx264", "-preset", str(rcfg.get("preset") or "medium"),
                "-crf", str(rcfg.get("crf") or 20), "-pix_fmt", "yuv420p"]
        cmd += ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"]
        cmd += ["-movflags", "+faststart", str(tmp_path)]

        t0 = time.time()
        print(f"[mochicut] rendering {width}x{height} @ {fps}fps, "
              f"{len(project.clips)} clip(s), {timeline.total_duration(project):.1f}s ...", flush=True)
        proc = subprocess.run(cmd, cwd=str(work_dir), capture_output=True, text=True,
                              encoding="utf-8", errors="replace")
        if proc.returncode != 0:
            raise RenderError("FFmpeg failed: " + (proc.stderr or proc.stdout or "")[-1500:])
        os.replace(tmp_path, out_path)

        info = media_mod.probe(out_path)
        rec = ExportRecord(
            filename=fname, duration=float(info["duration"]), width=int(info["width"]),
            height=int(info["height"]), bytes=int(info["bytes"]),
        )
        project.exports.append(rec)
        print(f"[mochicut] render done in {time.time()-t0:.1f}s -> {out_path}", flush=True)
        # keep a copy of captions for the user
        try:
            for src_name, dst_name in (("captions.srt", "last_captions.srt"), ("captions.ass", "last_captions.ass")):
                sp = work_dir / src_name
                if sp.is_file():
                    shutil.copyfile(sp, store.project_dir(project.id) / dst_name)
        except Exception:
            pass
        return rec
    finally:
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except OSError:
            pass
        try:
            shutil.rmtree(work_dir, ignore_errors=True)
        except Exception:
            pass