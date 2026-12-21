"""Create caption chunks from word timings and write ASS / SRT files."""
from __future__ import annotations

from pathlib import Path

from .models import Project
from . import transcript as transcript_mod


def _chunk_words(words: list[dict], max_chars: int, max_dur: float = 3.0, max_words: int = 7) -> list[dict]:
    out: list[dict] = []
    cur: list[dict] = []

    def emit():
        if cur:
            text = " ".join(w["text"] for w in cur).strip()
            if text:
                out.append({"start": cur[0]["start"],
                            "end": max(cur[-1]["end"], cur[0]["start"] + 0.15),
                            "text": text})
        cur.clear()

    for w in words:
        if cur:
            gap = w["start"] - cur[-1]["end"]
            dur = w["end"] - cur[0]["start"]
            joined = (" ".join(x["text"] for x in cur) + " " + w["text"]).strip()
            ended = cur[-1]["text"].endswith((".", "?", "!", "…"))
            if ended or gap > 0.55 or dur > max_dur or len(joined) > max_chars or len(cur) >= max_words:
                emit()
        cur.append(w)
    emit()
    return out


def build_caption_chunks(project: Project, transcripts: dict[str, dict],
                         width: int, height: int) -> list[dict]:
    """Captions for the OUTPUT timeline (accounts for cuts, order and speed)."""
    vertical = height > width
    max_chars = 22 if vertical else 42
    max_words = 6 if vertical else 8
    chunks: list[dict] = []
    t = 0.0
    for clip in project.clips:
        dur = clip.out_duration
        tr = transcripts.get(clip.media_id)
        if tr:
            words = transcript_mod._words_of(tr)
            local: list[dict] = []
            for w in words:
                if w["end"] <= clip.start + 0.02:
                    continue
                if w["start"] >= clip.end - 0.02:
                    break
                ws, we = max(w["start"], clip.start), min(w["end"], clip.end)
                if we - ws < 0.03:
                    continue
                local.append({
                    "text": w["text"],
                    "start": t + (ws - clip.start) / clip.speed,
                    "end": t + (we - clip.start) / clip.speed,
                })
            for ch in _chunk_words(local, max_chars, max_words=max_words):
                ch["end"] = min(ch["end"], t + dur)
                if ch["end"] - ch["start"] >= 0.15 and ch["text"]:
                    chunks.append(ch)
        t += dur
    return chunks


def _ass_time(t: float) -> str:
    cs = max(0, int(round(float(t) * 100)))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _srt_time(t: float) -> str:
    ms = max(0, int(round(float(t) * 1000)))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _wrap(text: str, max_chars: int) -> str:
    out, line = [], ""
    for word in text.split():
        if not line:
            line = word
        elif len(line) + 1 + len(word) <= max_chars:
            line += " " + word
        else:
            out.append(line)
            line = word
    if line:
        out.append(line)
    return "\n".join(out) if out else text


def make_ass(chunks: list[dict], width: int, height: int, style: str = "plain") -> str:
    vertical = height > width
    max_chars = 22 if vertical else 42
    fontsize = max(26, round(min(width, height) * (0.066 if style == "bold" else 0.062)))
    margin_v = round(height * (0.14 if vertical else 0.07))
    margin_lr = round(width * 0.06)
    outline = max(2, round(fontsize * 0.06))
    shadow = max(1, round(fontsize * 0.025))

    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}", f"PlayResY: {height}",
        "WrapStyle: 2", "ScaledBorderAndShadow: yes", "YCbCr Matrix: TV.709", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Caption,Arial,{fontsize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,"
        f"-1,0,0,0,100,100,0,0,1,{outline},{shadow},2,{margin_lr},{margin_lr},{margin_v},1",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for ch in chunks:
        text = (ch["text"] or "").replace("{", "(").replace("}", ")").replace("\n", " ").strip()
        if not text:
            continue
        wrapped = _wrap(text, max_chars).replace("\n", "\\N")
        lines.append(f"Dialogue: 0,{_ass_time(ch['start'])},{_ass_time(ch['end'])},Caption,,0,0,0,,{wrapped}")
    return "\n".join(lines) + "\n"


def make_srt(chunks: list[dict]) -> str:
    vertical = True
    parts = []
    for i, ch in enumerate(chunks, 1):
        text = (ch["text"] or "").strip()
        if not text:
            continue
        parts.append(f"{i}\n{_srt_time(ch['start'])} --> {_srt_time(ch['end'])}\n{text}\n")
    return "\n".join(parts)


def write_captions(chunks: list[dict], width: int, height: int, out_dir: str | Path,
                   style: str = "plain") -> tuple[Path, Path]:
    out_dir = Path(out_dir)
    ass = out_dir / "captions.ass"
    srt = out_dir / "captions.srt"
    ass.write_text(make_ass(chunks, width, height, style), encoding="utf-8-sig")
    srt.write_text(make_srt(chunks), encoding="utf-8")
    return ass, srt
