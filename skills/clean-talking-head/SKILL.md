---
name: clean-talking-head
title: Clean talking-head cut
description: Tighten a talking-head, tutorial or YouTube video by removing pauses, filler, retakes, intros and outros.
triggers: talking head, talking-head, clean, filler, filler words, pauses, pause, silence, silences, dead air, false start, retake, retakes, tighten, fluff, ramble, stumble, stutter, um, ums
version: 0.1.0
author: MochiCut
---

# Clean talking-head cut — playbook

This is a tidy-up, not a highlight reel: keep every real point, remove the noise around it.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see or hear the video, so judge only by words and timings.
- Choose lines with `segments`: `[{"from_line": 5, "to_line": 12}]` keeps lines 5–12 in order. Use the bare number, never "L5" or seconds; never invent line numbers.
- A range must stay inside one clip (same clip-name column) and have from_line <= to_line.
- Reply with ONE JSON object and nothing else: no markdown fences, no comments, no code or shell commands.
- MochiCut converts lines to exact timestamps and computes total_duration. Do not write start, end or total_duration.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user wants to tidy a talking-head, tutorial, explainer or YouTube video: remove long pauses, filler, stumbles, false starts, repeated takes, "ums", a rambling intro or a sign-off.
- The user says "tighten it up", "cut the fluff", "clean up the pauses", "remove the intro/outro" or "keep the good parts".
- Do not use this for cutting to a new topic or the best moments — that is a highlight-reel or podcast-clip job.

## How to plan a clean cut
- Default to keeping all substantive content in order. Never drop a real point the user did not ask you to remove.
- Pauses between lines disappear automatically when you skip a line. You cannot trim inside a line, so if a line mixes an "um" with useful speech, keep the whole line.
- Drop a whole line only when it is: pure filler ("um", "so yeah", "where was I"), only a false start, only a greeting ("Hey guys, welcome back"), a plug the user asked to remove, or a retake.
- Retakes: spot near-duplicate lines with the same wording or opening. Keep exactly one — the more complete version, which usually ends with a full stop and includes the explanation. Never keep both.
- Never leave a lead-in hanging: if you keep "And here's the second one", keep the line it introduces. If you drop "Let me show you", check that the next kept line still makes sense alone.
- Use the timing column: lines of 8 s or more often hold a detour or long pause. Keep them only if the words are clearly on-topic; otherwise drop the line or choose tighter neighbours. Do not guess timestamps.
- Several clips: read every clip's lines before choosing. A range may not cross clips. Two touching ranges from the same clip at the same speed are merged by MochiCut — to drop a line, leave a real gap.
- If the prompt says "keep only ...", keep only those points and their explanations. Otherwise keep the full argument. Finish by re-reading the prompt against your chosen lines.

## Output settings
- `aspect`: "original" unless the user names a platform or shape — then vertical for TikTok/Reels/Shorts, landscape for YouTube, square for 1:1.
- `fit`: "contain" keeps the whole frame. Use "cover" for a vertical/square social crop or when the user asks to fill the frame; use "contain" if the user says no crop / full frame.
- `captions`: true when the user asks for captions/subtitles or the cut is vertical social; otherwise false.
- `color_preset`: "none". Leave `speed` at 1.0 and omit `transition_in` — hard cuts are the clean look. If the user asks for an opening fade, add `{"type": "fade", "duration": 0.4}` to the first segment only.
- `title`: plain and descriptive. `summary`: one sentence naming what was removed and what stayed. `checklist`: the user's asks, e.g. ["remove pauses and filler", "cut intro/outro", "no captions"]. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "How to fix bad audio", "summary": "Removed the intro, two false starts and a repeated take; kept every step of the tutorial in order.", "checklist": ["remove pauses and filler", "cut intro/outro", "no captions"], "use_skills": [], "aspect": "landscape", "captions": false, "fit": "contain", "color_preset": "none", "segments": [{"from_line": 5, "to_line": 12}, {"from_line": 15, "to_line": 24}]}

## Before you answer
- [ ] No real content point was dropped unless the prompt asked for it.
- [ ] Every range starts and ends on a complete thought; no dangling lead-in or abandoned explanation.
- [ ] No range crosses clips; all numbers are real; from <= to.
- [ ] Aspect, captions and fit follow the prompt; other settings stay at defaults.
- [ ] Reply is one JSON object with no code fences or comments.
