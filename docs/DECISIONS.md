# MochiCut decisions

> Short records of the choices that shape MochiCut — what we picked, why, and what it
> costs. They describe v0.1 and are kept as history: if a decision changes, add a new
> record that says so instead of deleting the old one.

## Product and scope

### D-01 — Docs first; the plan is a contract

**Status:** accepted · 2026-12-21

We write [PLAN.md](PLAN.md) and [ARCHITECTURE.md](ARCHITECTURE.md) before building, and
update them with behaviour changes. If code and plan disagree, one of them is a bug and
gets fixed in the same change. Decision notes like this page keep the *why* next to the
*what*.

**Cost:** a little more writing per change. **Benefit:** decisions are reviewable and new
contributors can see the rules without reading every module.

### D-02 — Local-first, cloud opt-in

**Status:** accepted

Video and audio never leave the PC through MochiCut. Transcription is always local
(faster-whisper) and the default planner is local Ollama. A cloud planner is used only
after you save one in Settings; in that case the **text** prompt (including transcript
lines) goes to that provider. There is no telemetry, account or automatic upload.

**Cost:** local small models are weaker; cloud users must understand that transcript text
leaves the machine. That is spelled out in [SECURITY.md](SECURITY.md).

### D-03 — The AI proposes; the user applies

**Status:** accepted

A plan is stored in `project.last_plan` and shown for review. Timeline clips, aspect,
fit, captions and colour change only when the user presses **Apply to timeline**
(`POST /api/projects/{id}/plan/apply`). The planner never edits the timeline directly.

**Cost:** one extra click and the plan can be wrong; **benefit:** the user sees the cut
list, checklist, total length and skills before trusting it, and the planner has no
unreviewed write path. This is why we can ship a 3–4B local model at all.

### D-04 — One sequential video track in v0.1

**Status:** accepted (v0.1); revisit for multi-track in v0.3

The timeline is a single ordered list of clips with no gaps or overlaps. Output duration is
`(end − start) / speed` per clip, summed in order. Image and audio assets can be imported
but only `video` assets can be placed on the timeline. Transitions are per-clip fade-ins.

**Why:** a sequential model is enough for the core job (cut talking-head footage, reorder
highlights, change speed/look) and keeps the JSON, the UI and the FFmpeg graph small enough
to finish and test. **Cost:** no B-roll, overlays, audio-only edits or crossfades.

### D-05 — No undo-history stack in v0.1

**Status:** accepted for v0.1

Review-before-apply is the main safety net. `last_plan` and the whole project are plain JSON
you can copy before applying. Applying replaces all clips and there is no undo stack;
re-applying `last_plan` restores the plan's clips but not hand edits made afterwards.

**Cost:** users must be careful before a destructive apply or hand edit. A snapshot/history
feature would be a new decision if we add it.

## Stack and storage

### D-06 — Python 3.10 + FastAPI, bound to localhost

**Status:** accepted

One Python process serves the JSON API and the static UI with uvicorn. It binds to
`127.0.0.1:8765` by default. Python matches the Whisper/FFmpeg ecosystem and is easy for
contributors to run; FastAPI gives typed routes and built-in API docs at `/api/docs`.

**Cost:** no authentication in v0.1; it is a single-user local tool. The server must not be
exposed to a network (see D-24). **Benefit:** no Node, no database, no service to install.

### D-07 — Vanilla JS, zero build step

**Status:** accepted

The web UI is `web/index.html`, `web/app.js` and `web/style.css`, served by FastAPI. No
Node, bundler or framework. It keeps "clone and run" true and keeps the offline story
simple. **Cost:** we write small DOM helpers by hand and have no JS test runner.

### D-08 — JSON files per project, no database

**Status:** accepted

Each project is `data/projects/<id>/project.json`; saves write a temp file then
`os.replace()` it so a crash cannot leave half a file. Media, transcripts and exports are
plain files next to it. `activity` is capped at the newest 300 entries. `data/` and
`models/` are git-ignored and can be moved with `MOCHICUT_DATA_DIR` /
`MOCHICUT_MODELS_DIR`.

**Cost:** no queries, transactions or concurrent editors; file-level rollback only. **Why:**
inspectable, hackable and no database to install for a local single-user editor.

### D-09 — Pydantic models are the schema

**Status:** accepted

`models.py` defines `Project`, `MediaAsset`, `Clip`, `ColorGrade`, `Transition`,
`CaptionSettings`, `Activity` and `ExportRecord`; `project.json` is their `model_dump`.
Field validators clamp numeric ranges (speed 0.25–4.0, volume 0–2, brightness −0.5–0.5,
contrast 0.5–2.0, saturation 0–2, fade duration 0.05–3.0) and unknown enum values fall
back to safe defaults. Hard errors are for broken references/ranges. The same shapes are
documented in [DATA_MODEL.md](DATA_MODEL.md).

**Cost:** clamping hides some bad input; we surface real errors for anything that would
produce a broken timeline. **Benefit:** one place to read the shape, and old files load
with defaults when fields are missing.

### D-10 — Imported media is copied and owned by the project

**Status:** accepted

Import copies the file to `data/media/<project_id>/<10-hex>_<sanitised-name>`; the project
stores a path relative to `data/`. Deleting the original elsewhere does not break the
project. Names are sanitised and prefixed so uploads cannot overwrite each other or leave
the media folder (see [SECURITY.md](SECURITY.md)).

**Cost:** disk usage (an upload needs its own size twice while it is copied) and deleting
a project does not remove its media copies in v0.1. **Benefit:** reproducible projects
that survive moving your source footage.

## Intelligence

### D-11 — Transcript-first: line numbers, not model-written timestamps

**Status:** accepted

Whisper gives word timings. `build_lines()` turns them into sentence-sized, globally
numbered lines (`id`, `media_id`, `start`, `end`, `text`) using gaps > 1.2 s, sentence
punctuation, 16 words or 8 s. The model chooses `from_line` / `to_line`; Python maps those
to exact seconds. It never writes timestamps. Lines are derived on demand from the cached
transcript JSON (v0.1 does not store a separate lines file).

**Why:** LLMs are unreliable at inventing seconds; line ids are easy to validate and are
the main reason small models produce usable plans. **Cost:** whole-line cuts only — no
mid-line trimming by the planner.

### D-12 — One JSON plan per ask; validate, then retry

**Status:** accepted

The model must reply with JSON. MochiCut extracts an object from fences or surrounding
text, then validates it: line ids in range and in the same video, 0.4 s minimum, speed and
fade clamped, touching same-speed ranges merged. Bad JSON or an unusable plan gets a
correction message and another try. A usable plan with some skipped or adjusted segments
gets a chance to be corrected, with the last usable plan kept as a fallback. One run makes
at most **five** model calls including skill requests — and network/provider errors are
raised, not retried. The raw reply of each call is saved as `plan_attempt_<n>.txt` beside
the project for debugging.

**Cost:** up to five slow local calls in a bad run; validation cannot judge whether the
*content* is right. **Benefit:** structural errors are recoverable without asking the user
to retry manually, and the saved plan is always well formed.

### D-13 — Deterministic format hints override the model

**Status:** accepted

`planner.infer_format(prompt)` scans the prompt for simple words and sets `aspect`,
`captions`, `fit` and `color_preset` in code; matching hints overwrite whatever the model
said. Examples: "TikTok" → vertical, "no captions" → false, "no crop" → contain,
"black and white" → `bw`. The exact rules are listed in [ACCURACY.md](ACCURACY.md).

**Cost:** an accidental keyword can win (e.g. "story" makes it vertical). We document the
tables and keep the rules conservative. **Benefit:** small models cannot forget the obvious
format request.

### D-14 — Skills are prompt text, not code

**Status:** accepted

A skill is a `SKILL.md` file with line-based front matter (`name`, `title`, `description`,
`triggers`, `version`, plus optional `author`) and a Markdown body. Built-ins live in
`skills/<id>/`; users add `data/skills/<id>/`. MochiCut auto-matches triggers in the prompt
(at most 6), adds `project.loaded_skills`, and lets the model request more with a
skill-only `{"use_skills": [...]}` reply. Skills cannot run commands, add fields or change
the timeline.

**Cost:** prompt size and possible prompt-injection from untrusted skills; the plan and its
Apply click remain the guard. **Benefit:** anyone can write, read and share an edit playbook
without code.

### D-15 — Ollama first, OpenAI-compatible second — one planner interface

**Status:** accepted

`llm.py` exposes two providers with the same `chat(messages) -> (text, meta)` shape:
`OllamaProvider` (default, localhost:11434, `format: json`, auto-start when local) and
`OpenAICompatProvider` (any `POST {base_url}/chat/completions` endpoint, Bearer key,
`response_format: json_object` with a retry without it if a provider rejects it).
`planner.py` builds prompts and validates without knowing the provider.

**Cost:** lowest-common-denominator message format and no provider-specific features (e.g.
images) in v0.1. **Benefit:** local, paid and free endpoints share one prompt, one validator
and one set of skills.

### D-16 — `qwen3:4b` is the default; `qwen2.5:3b` is supported

**Status:** accepted · based on the 2026-12-21 check

In our first comparison on a 38 s talking-head clip, `qwen2.5:3b` missed two of the three
tips while `qwen3:4b` kept all three (but missed the final explanation sentence). So the
Ollama default is `qwen3:4b`; `qwen2.5:3b` remains a lighter option and any installed
Ollama model or compatible API model can be chosen in Settings. `think` is `false` for
qwen3 by default to keep plans fast.

**Cost:** the sample is one clip and one run each — weak evidence, honestly labelled in
[EVALUATION.md](EVALUATION.md). **Benefit:** the default is not a guess, and the known
failure (missing explanations) is written down rather than hidden.

### D-17 — Optional plan extras: colour preset, per-segment speed and fade

**Status:** accepted · 2026-12-21 schema update

Beyond the required line ranges, a plan may carry a top-level `color_preset`
(`none|warm|cool|cinematic|vivid|bright|bw|faded`) and, per segment, optional `speed`
(0.25–4.0) and `transition_in` (`{"type": "fade", "duration": 0.05–3.0}`). These are
clamped/validated like other fields; Apply fills each clip's numeric colour grade from the
preset table, sets `speed`, and sets the fade. Defaults leave everything unchanged (none,
1.0, no transition).

**Why:** they cover frequent real asks (a look, slow motion, a soft opening) inside the
simple sequential model without adding keyframes or arbitrary filters. **Cost:** one
preset for the whole video; no per-clip colour choices; speed affects audio and captions
as well as picture.

### D-18 — The activity log records what the assistant did

**Status:** accepted

`project.activity` holds friendly entries (`info`, `media`, `transcribe`, `skill`, `plan`,
`apply`, `export`, `error`) with an optional `data` object; newest last, capped at 300.
Skills loaded automatically, requested by the model, plans created, applies and exports all
leave a trace. It is a UI/explainability aid and never changes the edit.

**Why:** the product promise is "shows what it is doing and why"; a plain log is cheap and
debuggable. **Cost:** activity lives inside `project.json`, so the file grows; the cap keeps
it bounded.

## Rendering

### D-19 — FFmpeg filter graph is the only export path

**Status:** accepted

`render.build_filtergraph()` builds one `-filter_complex` per render from the project JSON:
per clip `trim → setpts → scale/pad (fit) → fps → setsar → eq → fade`, audio `atrim →
asetpts → atempo chain → volume → afade → apad/atrim → 48 kHz stereo`, then
`concat=n=N:v=1:a=1`; captions add `ass=...`; encode libx264 (CRF 20, preset medium), AAC
192k, yuv420p, +faststart. FFmpeg runs with an argument list (`shell=False`); output goes
to a temp file and is moved into place; the MP4 is probed and recorded. Clips without
audio get a silent stereo track so concat always has audio.

**Why:** deterministic, local, already installed everywhere, and the project JSON is the
single source of truth for both preview and export. **Cost:** compile errors surface as
FFmpeg messages; the filter graph must keep pace with schema features.

### D-20 — Captions come from kept word timings, and are never written by the model

**Status:** accepted

At export, `captions.py` takes words inside each kept range (0.02 s tolerance), clips them,
shifts them onto the output timeline (`(word − clip.start) / speed`), chunks them into
short captions (about 22 chars / 6 words vertical, 42 / 8 otherwise, max 3 s, split on
0.55 s gaps or sentence ends) and writes `captions.ass` (burned in) plus `captions.srt`
(downloadable; copied to `last_captions.srt/.ass`). `plain` and `bold` styles change font
size; ASS braces in speech are replaced with parentheses. The model only sets the boolean
`captions`.

**Why:** captions stay in sync with cuts, order and speed without trusting an LLM's timing
or spelling. **Cost:** caption text follows Whisper's words; no hand editing or translation
in v0.1.

### D-21 — Fit `auto`: contain when safe, cover when shapes differ

**Status:** accepted

`fit` is a project field: `contain` (whole frame, pads with black), `cover` (fill, crop
centred) or `auto`. For `auto`, MochiCut uses `contain` when the aspect is `original` or the
source and target ratios differ by less than 0.08, otherwise `cover` — so a 16:9 talking
head becomes a filled 9:16 short but a landscape YouTube cut keeps its full frame. Users
and plans can override per project; prompt words steer it (D-13).

**Why:** the common vertical-short request expects a filled frame; a same-shape edit should
not lose edges. **Cost:** `auto` is a heuristic; review the preview and choose contain/cover
explicitly when it matters.

### D-22 — Fade-in only; crossfade is deferred

**Status:** accepted for v0.1

`transition_in.type` is `none` or `fade` with a duration; at render the fade is capped at
60% of the clip's output duration (at least 0.05 s), with a matching audio fade. There is no
xfade: an overlapping crossfade needs two overlapping inputs and a different concat graph.

**Cost:** no dissolves between shots yet. **Why:** a real fade-in is simple and testable; a
half-working xfade would complicate the timeline model for little gain now. See
[ROADMAP.md](ROADMAP.md).

### D-23 — Quality settings are fixed, honest defaults

**Status:** accepted

v0.1 exports H.264 (libx264) at CRF 20 with preset `medium`, AAC 192k at 48 kHz stereo,
pixel format yuv420p, `+faststart`; width/height are made even and fps is clamped to 1–60.
`render.crf` and `render.preset` in `config.json` are the only knobs exposed. The UI offers
no codec picker, bitrate slider or hardware encoder.

**Why:** one known-good output that plays everywhere; fewer choices that can break exports.
**Cost:** power users cannot tune the encode from the UI; they can edit the two config keys.

## Safety and quality

### D-24 — No auth on localhost; do not expose it

**Status:** accepted for v0.1

The server binds to `127.0.0.1` only by default and has no accounts, tokens or TLS; there
is no CORS permission for other origins. `serve --host` warns when you bind elsewhere, and
we document that as unsupported. Anything that can reach the port can change projects, so
it stays a single-user tool on a trusted PC.

**Cost:** not safe on shared machines or the public internet; a malicious page could still
try requests to localhost from your browser (host-only binding is not a CSRF boundary). Use
a trusted browser profile, don't expose the port, and read [SECURITY.md](SECURITY.md).
**Benefit:** no login friction and no account data for a local editor.

### D-25 — API keys live only in `data/config.json` and are masked

**Status:** accepted

The key is stored in plain text in the git-ignored runtime config. `public_config()` blanks
`openai.api_key` and returns only `has_key`; the Settings response and the web UI never get
the key back. `PATCH /api/settings` with an empty `api_key` does not erase the saved key.
The key is sent only to the configured provider as a Bearer token (or, for some local
OpenAI-compatible servers, no key).

**Cost:** anyone with access to your user account can read the file; it is not encrypted at
rest. We tell users to protect `data/` and prefer a limited key. **Benefit:** no secret in
the repo, browser storage or logs from MochiCut.

### D-26 — Tests include a real FFmpeg render and never touch the network

**Status:** accepted

pytest covers timeline maths, the store and media import, caption timing/formatting, skill
parsing and matching, plan validation (with a fake model provider), the HTTP API and one
real FFmpeg render with captions, speed, colour and a fade. A `data_env` fixture points the
app at a temporary data folder. No test calls a real model or the internet; the browser UI
has a manual smoke checklist instead of automation.

**Cost:** the integration tests need `ffmpeg` and `ffprobe` with libx264/libass, so they
are slower and environment-dependent. **Benefit:** the riskiest code path (timeline →
FFmpeg → MP4) is exercised for real on every run. Details in [TESTING.md](TESTING.md).

### D-27 — Plain, friendly language is part of the product

**Status:** accepted

Error messages say what to do next; docs and UI use everyday words, with concrete
examples and commands rather than jargon. The docs are written for a creator who has never
used a terminal, not only for contributors.

**Cost:** a little more care in every message. **Benefit:** if someone is stuck, the app
tells them how to get unstuck — and docs issues are treated as real bugs.
