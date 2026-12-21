"""Local speech-to-text (faster-whisper) with transcript caching and numbered lines."""
from __future__ import annotations

import json
import site
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from . import config, store
from .models import Project


def _cuda_runtime_available() -> bool:
    """Check for the NVIDIA DLLs faster-whisper needs when using CUDA."""
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() <= 0:
            return False
    except Exception:
        return False
    if sys.platform != "win32":
        return True
    found_cublas = found_cudnn = False
    try:
        for sp in site.getsitepackages():
            b = Path(sp) / "nvidia" / "cublas" / "bin"
            if b.is_dir() and list(b.glob("cublas*.dll")):
                found_cublas = True
            d = Path(sp) / "nvidia" / "cudnn" / "bin"
            if d.is_dir() and list(d.glob("cudnn*.dll")):
                found_cudnn = True
    except Exception:
        return False
    if found_cublas and found_cudnn:
        for sp in site.getsitepackages():
            for sub in ("nvidia/cublas/bin", "nvidia/cudnn/bin"):
                p = Path(sp) / sub
                if p.is_dir():
                    try:
                        os_add_dll = __import__("os").add_dll_directory
                        os_add_dll(str(p))  # keep a reference: handles live in _DLL_HANDLES
                        _DLL_HANDLES.append(os_add_dll(str(p)))
                    except Exception:
                        pass
        return True
    return False


_DLL_HANDLES = []


def _collect(segments):
    out = []
    for s in segments:
        words = []
        for w in (s.words or []):
            text = (w.word or "").strip()
            if text:
                words.append({
                    "text": text, "start": round(float(w.start), 3),
                    "end": round(float(w.end), 3), "prob": round(float(w.probability), 3),
                })
        out.append({
            "start": round(float(s.start), 3), "end": round(float(s.end), 3),
            "text": (s.text or "").strip(), "words": words,
        })
    return out


def transcribe_file(path: str | Path, model_name: str = "small", device: str = "auto",
                    language: str | None = None, vad: bool = True) -> dict:
    """Transcribe one local file with faster-whisper. Returns a JSON-serialisable dict."""
    from faster_whisper import WhisperModel

    path = Path(path)
    if language in ("", "auto", "none"):
        language = None

    if device == "auto":
        attempts = ([("cuda", "float16"), ("cuda", "int8_float16")] if _cuda_runtime_available() else []) + [("cpu", "int8")]
    elif device == "cuda":
        attempts = [("cuda", "float16"), ("cuda", "int8_float16"), ("cpu", "int8")]
    else:
        attempts = [("cpu", "int8")]

    errors = []
    for dev, ct in attempts:
        t0 = time.time()
        try:
            print(f"[mochicut] transcribing with Whisper '{model_name}' on {dev} ({ct}) ...", flush=True)
            model = WhisperModel(model_name, device=dev, compute_type=ct,
                                 download_root=str(Path(config.MODELS_DIR) / "whisper"))
            it, info = model.transcribe(
                str(path), language=language, beam_size=5, vad_filter=bool(vad),
                vad_parameters={"min_silence_duration_ms": 500},
                word_timestamps=True, condition_on_previous_text=False,
            )
            segs = _collect(it)
            result = {
                "source": str(path), "source_name": path.name,
                "duration": round(float(getattr(info, "duration", 0) or 0), 3),
                "language": getattr(info, "language", None),
                "language_probability": round(float(getattr(info, "language_probability", 0) or 0), 3),
                "model": model_name, "device": dev, "compute_type": ct,
                "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "speech_seconds": round(sum(s["end"] - s["start"] for s in segs), 1),
                "segments": segs,
            }
            print(f"[mochicut] transcript done in {time.time()-t0:.1f}s: {len(segs)} lines, "
                  f"language={result['language']} ({result['language_probability']:.2f})", flush=True)
            return result
        except Exception as e:  # missing CUDA libs, out of memory, ...
            errors.append(f"{dev}/{ct}: {type(e).__name__}: {e}")
            print(f"[mochicut] whisper attempt failed: {errors[-1]}", file=sys.stderr, flush=True)
            try:
                del model
            except Exception:
                pass
    raise RuntimeError("Whisper could not run. " + " | ".join(errors[-2:]))


# ------------------------------------------------------------- transcript io --

def load_transcript(project_id: str, media_id: str) -> dict | None:
    p = store.transcript_path(project_id, media_id)
    if not p.is_file():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None


def save_transcript(project_id: str, media_id: str, tr: dict) -> None:
    p = store.transcript_path(project_id, media_id)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(tr, ensure_ascii=False, indent=1), encoding="utf-8")


def transcribe_missing(project: Project, force: bool = False, cfg: dict | None = None) -> dict:
    """Transcribe all video media that have no cached transcript (or all if force)."""
    cfg = cfg or config.get_config()
    wcfg = cfg.get("whisper", {})
    from . import media as media_mod
    done, skipped, errors = [], [], []
    for m in project.media:
        if m.kind != "video":
            continue
        if not force and load_transcript(project.id, m.id) is not None:
            skipped.append(m.id)
            continue
        try:
            tr = transcribe_file(
                media_mod.abs_path(m),
                model_name=wcfg.get("model") or "small",
                device=wcfg.get("device") or "auto",
                language=(wcfg.get("language") or None),
                vad=bool(wcfg.get("vad", True)),
            )
            save_transcript(project.id, m.id, tr)
            done.append(m.id)
        except Exception as e:
            errors.append({"media_id": m.id, "name": m.name, "error": str(e)[:300]})
    return {"done": done, "skipped": skipped, "errors": errors}


# ------------------------------------------------------------ transcript lines --

def _words_of(tr: dict) -> list[dict]:
    words = []
    for s in tr.get("segments", []):
        ws = s.get("words") or []
        if ws:
            for w in ws:
                t = (w.get("text") or "").strip()
                if t:
                    words.append({"text": t, "start": float(w["start"]), "end": float(w["end"])})
        elif (s.get("text") or "").strip():
            words.append({"text": s["text"].strip(), "start": float(s["start"]), "end": float(s["end"])})
    words.sort(key=lambda x: x["start"])
    return words


def build_lines(entries: list[dict]) -> list[dict]:
    """Turn transcripts into sentence-sized, globally numbered lines.

    entries: [{"media_id": str, "transcript": dict}, ...] (in project order).
    """
    lines: list[dict] = []
    for entry in entries:
        media_id = entry["media_id"]
        tr = entry["transcript"]
        words = _words_of(tr)
        cur: list[dict] = []

        def flush():
            if cur:
                lines.append({
                    "media_id": media_id,
                    "start": round(cur[0]["start"], 3),
                    "end": round(cur[-1]["end"], 3),
                    "text": " ".join(x["text"] for x in cur).strip(),
                })
                cur.clear()

        for w in words:
            if cur and (w["start"] - cur[-1]["end"] > 1.2):
                flush()
            cur.append(w)
            txt = " ".join(x["text"] for x in cur).strip()
            if txt.endswith((".", "?", "!", "…")) or len(cur) >= 16 or (cur[-1]["end"] - cur[0]["start"]) >= 8.0:
                flush()
        flush()
    for i, line in enumerate(lines, 1):
        line["id"] = i
    return lines


def project_lines(project: Project) -> tuple[list[dict], list[str]]:
    """Return (lines, missing_media_ids) for all video media with cached transcripts."""
    entries, missing = [], []
    for m in project.media:
        if m.kind != "video":
            continue
        tr = load_transcript(project.id, m.id)
        if tr is None:
            missing.append(m.id)
        else:
            entries.append({"media_id": m.id, "transcript": tr})
    return build_lines(entries), missing


def lines_to_prompt(lines: list[dict], media_names: dict[str, str], limit_chars: int = 18000) -> tuple[str, int]:
    rows, used, shown = [], 0, 0
    for line in lines:
        name = media_names.get(line["media_id"], line["media_id"])
        row = (f"L{line['id']} | {name} | {line['start']:.2f}-{line['end']:.2f} | {line['text']}")
        if used + len(row) + 1 > limit_chars:
            break
        rows.append(row)
        used += len(row) + 1
        shown += 1
    return "\n".join(rows), shown


def _srt_time(t: float) -> str:
    ms = max(0, int(round(float(t) * 1000)))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def write_simple_srt(tr: dict, path: str | Path) -> None:
    parts = []
    for i, seg in enumerate(tr.get("segments", []), 1):
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        parts.append(f"{i}\n{_srt_time(seg['start'])} --> {_srt_time(seg['end'])}\n{text}\n")
    Path(path).write_text("\n".join(parts), encoding="utf-8")
