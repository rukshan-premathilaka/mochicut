# MochiCut skills

Skills are plain Markdown playbooks for the planner — the LLM that turns one prompt and the numbered transcript lines into a JSON edit plan. A skill is advice, not code: it cannot add features, execute commands or see video frames. MochiCut validates the planner's reply afterwards, so a skill can only steer choices inside the plan schema.

## Built-in skills

| Skill id | Title | Use it for |
|---|---|---|
| `short-form-reel` | Short-form vertical reel | TikTok, Reels and YouTube Shorts: vertical 9:16 short cuts |
| `clean-talking-head` | Clean talking-head cut | remove pauses, filler, retakes, rambling intros and outros from a talking-head or tutorial |
| `captions` | Captions and subtitles | add or remove burned-in captions; keep caption-friendly, complete lines |
| `highlight-reel` | Highlight reel | the best moments, a montage or recap from one long video or several clips |
| `speed-control` | Speed control | slow motion, speed-ups, timelapse and pace changes on chosen ranges |
| `color-mood` | Color and mood | warm, cool, cinematic, vivid, bright, black-and-white or faded looks |
| `podcast-clip` | Podcast clip | one self-contained quote, answer or exchange from a podcast or interview |

Each skill is one folder with one `SKILL.md`: `skills/<id>/SKILL.md`. This `README.md` is documentation only; the loader reads only `<id>/SKILL.md`.

## How a skill is used

1. MochiCut loads every built-in skill from `skills/` (and user skills from `data/skills/`) and builds a catalogue: id, description, triggers.
2. Before planning, triggers are matched case-insensitively, on word boundaries, against the user's prompt. Skills already in `project.loaded_skills` are active too. The full text of every active skill is added to the planner prompt under "ACTIVE SKILLS — follow these instructions".
3. The planner may also ask for an inactive skill with `{"use_skills": ["<id>"]}` and no `segments`. MochiCut adds those instructions and asks again. On the final plan, `use_skills` should be `[]` (this is also what the built-in skills tell the model).
4. The planner replies with ONE JSON object. MochiCut validates it, converts line numbers to exact seconds, applies prompt keyword hints (aspect, captions, fit, color_preset), and saves it as `last_plan`. Nothing changes on the timeline until the user clicks Apply.
5. The planner sees only numbered transcript lines and source metadata (name, duration, size, fps, audio yes/no). It never sees video frames, hears audio, runs code or reads files.

## SKILL.md format

Every `SKILL.md` starts with a front matter block and then the instructions:

```markdown
---
name: short-form-reel
title: Short-form vertical reel
description: Turn a longer video into a punchy vertical short for TikTok, Reels or YouTube Shorts.
triggers: tiktok, reels, shorts, vertical, short-form, 9:16
version: 0.1.0
author: MochiCut
---
```

- `name` — lowercase id; must match the folder name and use only lowercase letters, digits and hyphens.
- `title` — short human name shown in the Skills panel.
- `description` — one sentence shown in the catalogue the planner sees. Say what the skill is for.
- `triggers` — comma-separated words or phrases likely to appear in a user prompt; matched case-insensitively on word boundaries.
- `version`, `author` — display metadata.
- The front matter is read line by line as `key: value` (no nested YAML or multi-line values). The body is everything after the closing `---` and is sent verbatim to the planner, so keep it short and scannable. Built-in bodies are 30–60 lines.

## What the planner can control

The numbered lines look like this (the id is global across all clips):

```
L12 | interview.mp4 | 14.20-19.80 | So the first thing is to keep your audio close.
```

A plan selects content with `segments`. `from_line` and `to_line` are inclusive, use the bare number (`12`, not `"L12"`), must be in the same clip, and must satisfy `from_line <= to_line`. A segment shorter than 0.4 s is skipped. Adjacent segments from the same clip with the same speed are merged by MochiCut; no start/end timestamps are ever written by the model.

| Plan field | Allowed values | Notes |
|---|---|---|
| `title` | short string | at most 140 characters |
| `summary` | short string | one sentence; at most 600 characters |
| `checklist` | list of strings | the model's checklist of the user's requests |
| `use_skills` | list of skill ids | `[]` on the final plan; ids only when requesting an inactive skill |
| `aspect` | `original`, `vertical`, `landscape`, `square` | vertical = 1080×1920, landscape = 1920×1080, square = 1080×1080 |
| `captions` | `true` / `false` | burned-in captions built from kept word timings; no text is written by the model |
| `fit` | `contain`, `cover`, `auto` | contain keeps the whole frame (may add bars); cover fills the frame by cropping |
| `color_preset` | `none`, `warm`, `cool`, `cinematic`, `vivid`, `bright`, `bw`, `faded` | one preset for the whole video |
| `segments` | non-empty list | each item: `from_line`, `to_line`, optional `speed` and `transition_in` |
| `segments[].speed` | `0.25`–`4.0` | default 1.0; output length = (end - start) / speed |
| `segments[].transition_in` | `{"type": "none" or "fade", "duration": 0.05–3.0}` | default none / 0.4 s; a fade-in on that segment, not a crossfade |
| `total_duration`, `skills_used` | computed | filled in by MochiCut, never written by the model |

Prompt keywords can override the model's `aspect`, `captions`, `fit` and `color_preset` (for example "vertical", "no captions", "no crop", "black and white"). Skills should not fight an explicit request from the user.

## Limits to respect

- Cuts are whole transcript lines only: no word-level trims, no caption text edits or translations, no invented B-roll, music, keyframes, zooms or motion graphics.
- One `color_preset` applies to the whole video; brightness, contrast and saturation numbers are not part of a plan.
- Caption styling (plain/bold) is a UI setting, not a plan field. Captions cannot be translated or corrected by the planner.
- `transition_in` is a fade-in at the start of a segment; v0.1 has one sequential video track and no crossfades.
- The planner cannot see or hear the footage. Visual requests ("the prettiest shot", "where he jumps") can only be answered from the words, and the skill should say so in `summary`.

## Writing or changing a skill

- Follow the fixed front matter order above; put the skill id in `name` and use the same id as the folder name.
- Start the body with the hard rules: numbered transcript lines only, JSON only, no code, no invented line ids.
- Say when to use the skill and when to use a different skill instead.
- Give concrete rules for choosing lines: what to open with, what to cut, how many ranges, how to hit a target length, how to handle several clips.
- Name the exact plan fields and allowed values from the table above; never invent fields (no `caption_text`, `brightness`, `music`, `broll`).
- Show one realistic JSON example and end with a short checklist the model can re-read before replying.
- Remind the model that it cannot see images and must answer with `from_line`/`to_line` segments only.
- Keep bullets flat and short — the whole body is sent on every planning call alongside the transcript.

## Trying your own skill

Put a folder and `SKILL.md` under `data/skills/<name>/SKILL.md` (runtime, git-ignored) or import one from the UI. User skills use the same format; a user skill may not reuse a built-in id. To test a local model, pick a prompt whose triggers hit the skill, check the Skills panel and the plan's `skills_used`, then review the plan before applying it.
