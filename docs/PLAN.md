# MochiCut — build plan

> **Status:** active development · v0.1 · updated 2026-12-21
>
> This is the document we write and update **before** building. If code and this plan disagree, fix one of them.

## 1. The one-sentence product

**Turn local video clips plus one plain-language prompt into a finished, editable video — on the user's own PC — with a friendly UI, a real timeline, and skills the AI can load when it needs them.**

## 2. Who it is for

- Creators who have raw footage (talking-head, tutorials, vlogs, podcasts) and want short-form edits fast.
- People who care that their clips stay local.
- Developers who want to add skills and connect their own model.

## 3. What v0.1 must do (acceptance criteria)

| # | Requirement | Done means |
|---|---|---|
| A1 | Run locally | `python -m mochicut serve` (or `run.cmd`) opens a UI on `127.0.0.1:8765` |
| A2 | Import media | Drag-and-drop / file picker uploads video into the local library |
| A3 | Transcribe | One click transcribes every video locally with faster-whisper, word timestamps, any language |
| A4 | Timeline | Clips appear in order; select, trim, split at playhead, reorder, delete, duplicate |
| A5 | Prompt → plan | "Ask Mochi" produces a reviewable plan from numbered transcript lines |
| A6 | Apply plan | One click turns the plan into timeline clips, aspect, captions |
| A7 | Effects | Speed 0.25×–4×, volume, colour grade (brightness/contrast/saturation), fade-in transition |
| A8 | Captions | Burned-in captions generated from kept word timings + downloadable SRT |
| A9 | Skills | Built-in skill library; user can load/unload; AI can request skills; user can import own SKILL.md |
| A10 | Models | Ollama local (default) **and** any OpenAI-compatible API (paid or free tier) via Settings |
| A11 | Export | Renders MP4 (H.264 + AAC) from the timeline; download from the UI |
| A12 | Setup / doctor | `setup.ps1` sets up environment; `python -m mochicut doctor` reports what is missing; can reuse existing models |
| A13 | Quality | Tests cover timeline math, skills, plan validation, API smoke, and at least one real ffmpeg render |

## 4. Explicit non-goals for v0.1 (later → ROADMAP.md)

- Frame-level vision / VLM frame questions (planned for v0.2 — API field already shaped for it)
- Character-level motion graphics, keyframe animation, B-roll, music ducking, advanced colour curves/LUT editing
- Crossfade/xfade (v0.1 has a fade-in transition), audio-only timelines, image clips (please add next)
- Multi-user, cloud sync, accounts, telemetry
- Perfect one-shot results — v0.1 is **plan → review → apply → export**

## 5. Milestones — build in this order

### M0 — Documents first ✅ (this commit)
- [x] README, LICENSE, CONTRIBUTING, CODE_OF_CONDUCT
- [x] PLAN, ARCHITECTURE, DATA_MODEL, SKILLS, MODELS, ACCURACY, ROADMAP, SETUP, TESTING, SECURITY
- [x] Decisions recorded in docs/DECISIONS.md

### M1 — Core domain (no UI)
- [x] `models.py` — Pydantic project / media / clip models
- [x] `store.py` — create, load, list, save (atomic JSON)
- [x] `timeline.py` — clip durations, time lookup, split, add/remove/move, normalise
- [x] `media.py` — ffprobe, import copy, kind detection
- [x] `captions.py` — caption chunks from word timings, ASS + SRT

### M2 — Intelligence
- [x] `transcript.py` — faster-whisper wrapper + transcript cache + numbered lines
- [x] `skills.py` — skill parsing, catalogue, trigger matching, user skills
- [x] `llm.py` — Ollama + OpenAI-compatible providers, settings
- [x] `planner.py` — prompt builder, JSON parsing, validation, skill loading, format hints
- [x] `activity` log — what the agent did and why

### M3 — Render engine
- [x] `render.py` — timeline → ffmpeg filter graph → MP4
- [x] speed (setpts/atempo), volume, colour eq, fade-in, captions
- [x] output at resolved width/height, fps
- [x] integration test with a real ffmpeg render

### M4 — Server + UI
- [x] `server.py` — FastAPI JSON API + static files + media streaming
- [x] `web/index.html`, `app.js`, `style.css` — no build step, offline friendly
- [x] media panel, skills panel, prompt/plan panel, timeline, inspector, settings modal, export

### M5 — Setup, tests, release
- [x] `setup.ps1`, `setup.cmd`, `run.cmd`, `run.ps1`, `pyproject.toml`, `requirements.txt`
- [x] `setup.py` (mochicut setup / doctor) — reuse existing models, optional download
- [x] pytest suite green; UI smoke via HTTP; real render checked with ffprobe
- [x] v0.1 commit + push → https://github.com/rukshan-premathilaka/mochicut

> Progress is checked as it is completed. Items that move to a later version are moved to ROADMAP.md, not silently dropped.

## 6. Module map (single responsibility each)

| Module | Responsibility | Must NOT |
|---|---|---|
| config.py | paths, config.json load/save | contain business logic |
| models.py | data shapes + light validation | run ffmpeg |
| store.py | project folders, load/save | know about LLM |
| media.py | probe + import + kind | edit timeline |
| timeline.py | time math, edit operations | call ffmpeg |
| transcript.py | Whisper + cache + numbered lines | decide edits |
| skills.py | parse/match/load skills | execute shell |
| llm.py | provider calls | build prompts |
| planner.py | prompts, validation, format hints | write files outside project store |
| render.py | timeline → ffmpeg → MP4 | mutate project |
| captions.py | word timing → ASS/SRT | run ffmpeg |
| server.py | HTTP + JSON + files | contain rendering logic |
| web/* | UI only | know model internals |

## 7. Accuracy strategy — how we get better results

This is not "ask an LLM and pray". The pipeline is built so errors are visible and cheap to fix.

1. **Transcript-first, line numbers, never timestamps.** Whisper gives word timings. We build sentence-sized numbered lines (`lines.json`). The model picks `from_line / to_line` ranges. Python turns those to exact seconds — no invented time codes.
2. **Structured JSON only + validation + repair retry.** If the model's reply is invalid earlier, we retry once with the error message. Ranges out of bounds or crossing videos are rejected. Adjacent ranges are merged.
3. **Skills as expert playbooks.** The right playbook (short-form reel, clean talking head, captions…) is loaded by keyword/auto-match or by the model itself, then becomes part of the prompt.
4. **Deterministic format hints.** Words like "vertical", "TikTok", "captions", "no crop" set aspect/captions/fit in code — small models forget instructions.
5. **Plan → review → apply.** The UI shows title, summary, skills used, total length and cut list before touching the timeline. Undo = reload previous state; the plan is plain JSON.
6. **Validate edits against source bounds.** Clip start/end/speed are checked before saving and again before rendering.
7. **Measure.** Keep a small evaluation sheet (`docs/EVALUATION.md`) with prompt → model → plan → verdict. We already saw qwen2.5:3b miss tips while qwen3:4b got 3/3 but missed one explanation line. Document the wins and failures; pick defaults from evidence.
8. **Use a stronger model when it matters.** Local models for privacy; a paid/free API for hard reasoning or vision. The same prompts work.
9. **User wording matters.** The accuracy guide gives prompt templates: goal, platform/shape, length, keep, remove, style, don't change.
10. **Fast iteration.** Transcripts are cached; re-planning a 38 s clip takes ~30–60 s on CPU, re-render ~5 s.

## 8. Working rules

- Docs first; update docs with behaviour changes.
- Every module has one job and a focused test.
- No automatic upload of video. Cloud model use is always an explicit choice.
- No arbitrary shell commands from the model — only vetted editor actions.
- Commit at each milestone; messages describe the change.
- Keep the user experience plain and friendly; error messages say what to do next.

## 9. Risks and how we answer them

| Risk | Answer |
|---|---|
| Local 3–4B model follows instructions poorly | line ids, validators, skill hints, retry, plan review; recommend cloud for hard jobs |
| 4 GB GPU is slow for LLMs | use CPU for Ollama (~10 tok/s vs ~0.5 on the buggy GPU run); no local VLM by default |
| Timeline/render engine is the big work | v0.1 sequential clip model + ffmpeg filter compiler; build up to tracks/keyframes in v0.2 |
| Browser preview ≠ export | single source of truth = project JSON; final always through ffmpeg; preview uses source videos |
| “Exactly what I want” is impossible | clarify → plan → approve → undo → iterate; never promise magic |
| Secrets leak | API keys only in git-ignored data/config.json; UI masks them; never bundled |
| Automatic setup fails | doctor command, clear messages, manual instructions, reuse existing models |
