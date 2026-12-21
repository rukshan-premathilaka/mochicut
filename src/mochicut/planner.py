"""The skills-aware planner: prompt -> validated edit plan -> apply to timeline."""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone

from . import config, llm, skills, store
from . import transcript as transcript_mod
from .models import Clip, ColorGrade, Transition


class PlannerError(RuntimeError):
    pass


# name -> (brightness, contrast, saturation)  (plain ffmpeg eq values)
COLOR_PRESETS: dict[str, tuple[float, float, float]] = {
    "none": (0.0, 1.0, 1.0),
    "warm": (0.02, 1.04, 1.12),
    "cool": (-0.02, 1.04, 1.03),
    "cinematic": (-0.03, 1.15, 0.90),
    "vivid": (0.0, 1.08, 1.35),
    "bright": (0.07, 1.02, 1.05),
    "bw": (0.0, 1.10, 0.0),
    "faded": (0.04, 0.92, 0.82),
}


def color_for_preset(name: str | None) -> ColorGrade:
    name = (name or "none").lower()
    if name not in COLOR_PRESETS:
        name = "none"
    b, c, s = COLOR_PRESETS[name]
    return ColorGrade(preset=name, brightness=b, contrast=c, saturation=s)


def infer_format(prompt: str) -> dict:
    """Cheap keyword hints so a small model cannot forget obvious format requests."""
    r = (prompt or "").lower()
    out = {"aspect": None, "captions": None, "fit": None, "color_preset": None}

    def has(pat: str) -> bool:
        return re.search(pat, r) is not None

    if has(r"\byoutube\s+shorts?\b") or has(r"\b(shorts|short-form|shortform|reel|reels|tiktok|vertical|9\s*[:x]\s*16|story)\b"):
        out["aspect"] = "vertical"
    elif has(r"\b(square|1\s*[:x]\s*1)\b"):
        out["aspect"] = "square"
    elif has(r"\b(landscape|16\s*[:x]\s*9|widescreen|horizontal)\b"):
        out["aspect"] = "landscape"
    elif has(r"\byoutube\b"):
        out["aspect"] = "landscape"

    if has(r"\b(no|without|do not add|don't add|remove|skip)\b.{0,15}\b(caption|captions|subtitle|subtitles)\b"):
        out["captions"] = False
    elif has(r"\b(caption|captions|subtitle|subtitles|srt|text on screen|text overlay)\b"):
        out["captions"] = True

    if has(r"\b(no|without)\s+(black bars?|bars|letterbox(ing)?)\b"):
        out["fit"] = "cover"
    elif has(r"\b(no crop|do not crop|don't crop|full frame|whole frame|black bars?|letterbox(ing)?)\b"):
        out["fit"] = "contain"
    elif has(r"\b(crop|cropped|fill the frame|fill frame)\b"):
        out["fit"] = "cover"

    if has(r"\b(black and white|black-and-white|grayscale|greyscale|b&w)\b"):
        out["color_preset"] = "bw"
    elif "cinematic" in r:
        out["color_preset"] = "cinematic"
    elif "warm" in r:
        out["color_preset"] = "warm"
    elif has(r"\b(cool|cold)\b"):
        out["color_preset"] = "cool"
    elif has(r"\b(vivid|vibrant)\b"):
        out["color_preset"] = "vivid"
    elif "bright" in r:
        out["color_preset"] = "bright"
    elif has(r"\b(faded|vintage)\b"):
        out["color_preset"] = "faded"
    return out


def _as_bool(v, default: bool = False) -> bool:
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "yes", "on", "y")
    if isinstance(v, (int, float)):
        return bool(v)
    return default


def extract_json(text: str):
    t = (text or "").strip()
    fence = chr(96) * 3
    if t.startswith(fence):
        t = re.sub(r"^" + fence + r"[A-Za-z0-9_-]*\s*", "", t)
        t = re.sub(r"\s*" + fence + r"\s*$", "", t)
    try:
        return json.loads(t)
    except Exception:
        pass
    a, b = t.find("{"), t.rfind("}")
    if a != -1 and b > a:
        return json.loads(t[a:b + 1])
    raise ValueError("no JSON object found in the model reply")


def build_plan_messages(project, prompt: str, lines: list[dict], block: str,
                        shown: int, total: int, active_ids: list[str],
                        catalog: str) -> list[dict]:
    names = {m.id: m.name for m in project.media}
    source_rows = []
    for m in project.media:
        if m.kind == "video" and any(l["media_id"] == m.id for l in lines):
            source_rows.append(f"{m.name} | {m.duration:.1f}s | {m.width}x{m.height} | {m.fps} fps | audio: {'yes' if m.has_audio else 'no'}")

    note = ""
    if shown < total:
        note = ("\nNOTE: Only the first " + str(shown) + " of " + str(total) + " transcript lines fit "
                "in the context window. Plan using ONLY the lines shown above.\n")

    active_text = skills.active_instructions(active_ids) or "(no skills loaded yet)"

    schema = (
        "{\n"
        "  \"title\": \"short title for the edited video\",\n"
        "  \"summary\": \"one sentence describing what you kept and why\",\n"
        "  \"checklist\": [\"the requirements you found in the user request\"],\n"
        "  \"use_skills\": [\"id of a skill from the catalog that you need and that is not active yet\"],\n"
        "  \"aspect\": \"original\",\n"
        "  \"captions\": false,\n"
        "  \"fit\": \"contain\",\n"
        "  \"color_preset\": \"none\",\n"
        "  \"segments\": [\n"
        "    {\"from_line\": 3, \"to_line\": 8, \"speed\": 1.0, "
        "\"transition_in\": {\"type\": \"none\", \"duration\": 0.4}}\n"
        "  ]\n"
        "}\n"
    )

    user_msg = (
        "USER REQUEST:\n" + prompt.strip() + "\n\n"
        "SOURCE VIDEOS:\n" + "\n".join(source_rows) + "\n\n"
        "TRANSCRIPT LINES (line-id | source | start-end seconds | spoken text):\n" + block + "\n" + note + "\n"
        "AVAILABLE SKILLS (id: description — triggers):\n" + catalog + "\n\n"
        "ACTIVE SKILLS — follow these instructions:\n" + active_text + "\n\n"
        "HOW TO BUILD THE PLAN\n"
        "1. First write a checklist of the user's requirements (topic, what to keep, what to remove, "
        "target length, format).\n"
        "2. Keep only content the request asks for. If the request says 'only the three tips', EVERY "
        "one of the three tips must be included, and the intro, outro and unrelated talk left out.\n"
        "3. A segment {\"from_line\": X, \"to_line\": Y} keeps every line from X to Y, in order. X and Y "
        "must be line ids from the SAME source video (line ids are global), with X <= Y.\n"
        "4. Use as many ranges as you need (usually 1-6, at most 20). Do NOT stop after the first match "
        "— cover ALL parts of the request.\n"
        "5. Each line is a complete sentence. Never invent line numbers or write times.\n"
        "6. Keep the original order unless the request says to reorder.\n"
        "7. The output length is the sum of (line end - line start) / speed for your segments. If the "
        "request gives a target length, get close (within about 15%).\n"
        "8. aspect: original = keep source shape; vertical = 9:16 (TikTok/Reels/Shorts); square = 1:1; "
        "landscape = 16:9. Pick 'original' unless the request asks for a shape.\n"
        "9. captions: true only when the request asks for subtitles/captions, or when a vertical short "
        "clearly benefits from them.\n"
        "10. fit: 'contain' keeps the whole frame (maybe black bars); 'cover' fills the frame by "
        "cropping edges. Use 'contain' unless filling the frame is clearly better.\n"
        "11. Optional per-segment \"speed\" (0.25-4.0; default 1.0) — use only for an explicit slow "
        "motion / speed-up request.\n"
        "12. Optional per-segment \"transition_in\": {\"type\": \"fade\"} when a fade is wanted; "
        "\"none\" otherwise.\n"
        "13. Optional \"color_preset\": none, warm, cool, cinematic, vivid, bright, bw, faded. "
        "Use 'none' unless a look is requested.\n"
        "14. If a skill from AVAILABLE SKILLS is clearly needed and not already active, put its id in "
        "\"use_skills\". Otherwise use []. You will get the skill instructions and then answer again.\n"
        "15. Before finishing, re-read the request and check that every requirement is met.\n\n"
        "Reply with ONE JSON object in exactly this shape (no markdown):\n" + schema
    )
    sys_msg = ("You are MochiCut, a careful video editor who plans transcript-based edits. "
               "You reply with one valid JSON object only and never invent line numbers or times.")
    return [{"role": "system", "content": sys_msg}, {"role": "user", "content": user_msg}]


def normalize_plan(raw: dict, lines: list[dict], prompt: str,
                   active_skills: list[str] | None = None,
                   provider_meta: dict | None = None):
    """Validate and clean an LLM plan. Returns (plan_or_None, issues)."""
    issues: list[str] = []
    if not isinstance(raw, dict):
        return None, ["the reply was not a JSON object"]
    items = raw.get("segments")
    if not isinstance(items, list) or not items:
        return None, ["the reply has no segments list"]

    segs: list[dict] = []
    for i, it in enumerate(items):
        if not isinstance(it, dict):
            issues.append(f"segment {i+1} is not an object")
            continue
        try:
            if "from_line" not in it and "to_line" not in it:
                issues.append(f"segment {i+1}: needs from_line/to_line")
                continue
            f = int(it.get("from_line"))
            t = int(it.get("to_line"))
            if f > t:
                f, t = t, f
            if not (1 <= f <= len(lines)) or not (1 <= t <= len(lines)):
                issues.append(f"segment {i+1}: line id out of range")
                continue
            if lines[f - 1]["media_id"] != lines[t - 1]["media_id"]:
                issues.append(f"segment {i+1}: lines from two different videos")
                continue
            speed = float(it.get("speed") or 1.0)
            speed = max(0.25, min(4.0, speed))
            ti = it.get("transition_in")
            if isinstance(ti, str):
                ti = {"type": ti}
            if not isinstance(ti, dict):
                ti = {}
            tt = str(ti.get("type", "none") or "none").lower()
            if tt not in ("none", "fade"):
                tt = "none"
            try:
                tdur = float(ti.get("duration", 0.4))
            except Exception:
                tdur = 0.4
            tdur = max(0.05, min(3.0, tdur))
            st = float(lines[f - 1]["start"])
            en = float(lines[t - 1]["end"])
            if en - st < 0.4:
                issues.append(f"segment {i+1}: shorter than 0.4s, skipped")
                continue
            segs.append({
                "from_line": f, "to_line": t, "media_id": lines[f - 1]["media_id"],
                "start": round(st, 3), "end": round(en, 3), "speed": round(speed, 3),
                "transition_in": {"type": tt, "duration": round(tdur, 3)},
            })
        except Exception as e:
            issues.append(f"segment {i+1}: {e}")
            continue

    if not segs:
        return None, issues + ["no usable segments"]

    # Merge touching ranges when nothing else differs.
    merged: list[dict] = []
    for s in segs:
        if (merged and merged[-1]["media_id"] == s["media_id"]
                and s["start"] <= merged[-1]["end"] + 0.05
                and abs(merged[-1]["speed"] - s["speed"]) < 1e-6
                and s["transition_in"]["type"] == "none"):
            merged[-1]["end"] = max(merged[-1]["end"], s["end"])
            merged[-1]["to_line"] = s["to_line"]
        else:
            merged.append(dict(s))
    segs = merged

    aspect = str(raw.get("aspect") or "original").lower()
    if aspect not in ("original", "vertical", "landscape", "square"):
        aspect = "original"
    fit = str(raw.get("fit") or "auto").lower()
    if fit not in ("auto", "contain", "cover"):
        fit = "auto"
    cp = str(raw.get("color_preset") or "none").lower()
    if cp not in COLOR_PRESETS:
        cp = "none"
    captions = _as_bool(raw.get("captions", False))

    hints = infer_format(prompt)
    if hints["aspect"]:
        aspect = hints["aspect"]
    if hints["captions"] is not None:
        captions = hints["captions"]
    if hints["fit"]:
        fit = hints["fit"]
    if hints["color_preset"]:
        cp = hints["color_preset"]

    total = round(sum((s["end"] - s["start"]) / s["speed"] for s in segs), 2)
    used = list(dict.fromkeys(list(active_skills or [])))
    raw_used = raw.get("use_skills")
    if isinstance(raw_used, list):
        for sid in raw_used:
            if isinstance(sid, str) and sid in used:
                continue
            if isinstance(sid, str) and skills.get_skill(sid):
                used.append(sid)

    checklist = raw.get("checklist")
    if not isinstance(checklist, list):
        checklist = []
    checklist = [str(x)[:200] for x in checklist[:20]]

    plan = {
        "title": str(raw.get("title") or "MochiCut edit")[:140],
        "summary": str(raw.get("summary") or "")[:600],
        "checklist": checklist,
        "skills_used": used,
        "aspect": aspect,
        "captions": captions,
        "fit": fit,
        "color_preset": cp,
        "segments": segs,
        "total_duration": total,
        "prompt": prompt,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    if provider_meta:
        plan["model"] = provider_meta.get("model")
        plan["provider"] = provider_meta.get("provider")
    return plan, issues


def plan_edit(project, prompt: str, cfg: dict | None = None) -> dict:
    """Ask the configured model for a plan. Saves project.last_plan (clips unchanged)."""
    cfg = cfg or config.get_config()
    prompt = (prompt or "").strip()
    if not prompt:
        raise PlannerError("Write a prompt first — what do you want the edit to be?")

    lines, missing = transcript_mod.project_lines(project)
    if not lines:
        raise PlannerError("No transcript yet. Click “Transcribe” first (local Whisper).")

    names = {m.id: m.name for m in project.media}
    limit = int(cfg.get("limits", {}).get("transcript_chars", 18000))
    block, shown = transcript_mod.lines_to_prompt(lines, names, limit)

    all_skills = skills.list_skills()
    catalog = skills.catalog_for_prompt(all_skills)
    valid_ids = {s["id"] for s in all_skills}
    active: list[str] = []
    for sid in list(project.loaded_skills) + skills.match_skills(prompt):
        if sid in valid_ids and sid not in active:
            active.append(sid)
    if active:
        store.add_activity(project, "skill", "Loaded skill(s): " + ", ".join(active),
                           skills=active, source="auto")
    else:
        store.add_activity(project, "skill", "No skill matched by keywords — the model may load one.")

    messages = build_plan_messages(project, prompt, lines, block, shown, len(lines), active, catalog)
    provider = llm.get_provider(cfg)
    last_error = ""
    plan = None
    fallback_plan = None
    model_meta: dict = {}

    for call_no in range(1, 6):
        print(f"[mochicut] planner call {call_no} ({provider.name} · {getattr(provider, 'model', '?')}) ...", flush=True)
        try:
            raw, model_meta = provider.chat(messages)
        except Exception as e:
            raise PlannerError(str(e)) from None
        try:
            _pdir = store.project_dir(project.id)
            _pdir.mkdir(parents=True, exist_ok=True)
            (_pdir / f"plan_attempt_{call_no}.txt").write_text(raw, encoding="utf-8")
        except Exception:
            pass
        try:
            obj = extract_json(raw)
        except Exception as e:
            last_error = "invalid JSON: " + str(e)
            messages += [
                {"role": "assistant", "content": raw[:4000] or "{}"},
                {"role": "user", "content": "That was not valid JSON (" + str(e) + "). Return ONE corrected JSON object in the required shape."},
            ]
            continue
        if not isinstance(obj, dict):
            last_error = "the reply was not a JSON object"
            continue

        # The model may ask for skills first.
        asked = obj.get("use_skills")
        wanted: list[str] = []
        if isinstance(asked, list):
            for sid in asked:
                if isinstance(sid, str) and sid in valid_ids and sid not in active and sid not in wanted:
                    wanted.append(sid)
        if wanted and not obj.get("segments"):
            active.extend(wanted)
            store.add_activity(project, "skill", "The model asked for skill(s): " + ", ".join(wanted),
                               skills=wanted, source="model")
            extra = skills.active_instructions(wanted)
            messages += [
                {"role": "assistant", "content": raw[:4000]},
                {"role": "user", "content": (
                    "You asked for these skill instructions:\n\n" + extra +
                    "\n\nNow follow them and return the COMPLETE final plan JSON object "
                    "(same required shape). Include use_skills: [] this time.")},
            ]
            continue

        if obj.get("segments"):
            plan, issues = normalize_plan(obj, lines, prompt, active, model_meta)
            if plan:
                for it in issues:
                    print("  note:", it)
                if issues and call_no < 5:
                    # Give the model one chance to fix invalid line ids/segments; keep the valid part as a fallback.
                    fallback_plan = plan
                    last_error = "; ".join(issues)[:500]
                    messages += [
                        {"role": "assistant", "content": raw[:4000]},
                        {"role": "user", "content": (
                            "Your JSON had these problems: " + last_error +
                            ". Return a corrected COMPLETE plan JSON object. Use only valid line ids from the transcript; omit invalid segments.")},
                    ]
                    continue
                break
            last_error = "; ".join(issues)[:500]
        else:
            last_error = "the reply had no segments list"

        messages += [
            {"role": "assistant", "content": raw[:4000]},
            {"role": "user", "content": "That plan could not be used: " + last_error +
             ". Reply again with ONE corrected JSON object in the exact required shape, using only valid line ids."},
        ]

    if not plan:
        plan = fallback_plan
    if not plan:
        raise PlannerError("The model did not return a usable plan (" + (last_error or "no answer") + ").")

    # Drop skills the model listed but did not actually get instructions for (unless already active).
    plan["skills_used"] = list(dict.fromkeys(active))
    plan["model"] = model_meta.get("model") or getattr(provider, "model", "")
    plan["provider"] = model_meta.get("provider") or provider.name
    plan["prompt"] = prompt
    project.last_plan = plan
    store.add_activity(project, "plan",
                       f"Plan ready: “{plan['title']}” — {len(plan['segments'])} cut(s), "
                       f"{plan['total_duration']:.1f}s",
                       total_duration=plan["total_duration"], segments=len(plan["segments"]),
                       skills=plan.get("skills_used", []))
    store.save_project(project)
    return plan


def apply_plan(project, plan: dict | None = None) -> dict:
    """Replace the timeline with the plan's segments and set aspect/captions/colour."""
    plan = plan or project.last_plan
    if not plan or not isinstance(plan.get("segments"), list) or not plan["segments"]:
        raise PlannerError("There is no plan to apply.")
    clips: list[Clip] = []
    for s in plan["segments"]:
        media = project.media_by_id(s.get("media_id", ""))
        if media is None:
            raise PlannerError("The plan refers to a missing media file. Make a new plan.")
        st, en = float(s["start"]), float(s["end"])
        en = min(en, media.duration)
        if en - st < 0.3:
            continue
        c = Clip(media_id=media.id, start=round(st, 3), end=round(en, 3),
                 speed=float(s.get("speed") or 1.0))
        ti = s.get("transition_in") or {}
        c.transition_in = Transition(type=str(ti.get("type", "none")), duration=float(ti.get("duration", 0.4)))
        c.color = color_for_preset(plan.get("color_preset", "none"))
        clips.append(c)
    if not clips:
        raise PlannerError("No usable segments in the plan.")
    project.clips = clips
    project.aspect = plan.get("aspect") or "original"
    project.fit = plan.get("fit") or "auto"
    project.captions.enabled = bool(plan.get("captions"))
    project.captions.style = project.captions.style or "plain"
    store.add_activity(project, "apply",
                       f"Applied plan to the timeline — {len(clips)} clip(s), "
                       f"{sum(c.out_duration for c in clips):.1f}s",
                       clips=len(clips), aspect=project.aspect, captions=project.captions.enabled)
    store.save_project(project)
    return {"clips": len(clips), "aspect": project.aspect,
            "captions": project.captions.enabled,
            "duration": round(sum(c.out_duration for c in clips), 2)}