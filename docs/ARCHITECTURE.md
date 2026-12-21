# MochiCut — architecture

> v0.1 · 2026-12-21 · see [PLAN.md](PLAN.md) for milestones, [DATA_MODEL.md](DATA_MODEL.md) for the JSON shapes.

## Picture

```
┌──────────────────────────── Browser (http://127.0.0.1:8765) ─────────────────────────────┐
│   web/index.html · app.js · style.css   (no build step, vanilla JS, offline friendly)    │
│   media bin │ skills │ preview │ "Ask Mochi" box │ inspector │ timeline │ activity log  │
└───────────────────────────────────────┬──────────────────────────────────────────────────┘
                                        │ JSON + multipart uploads (localhost only)
┌───────────────────────────────────────▼──────────────────────────────────────────────────┐
│ FastAPI  src/mochicut/server.py                                                          │
│  /api/projects … media … transcribe … plan … plan/apply … export … skills … settings    │
└───────┬────────────────┬───────────────────┬────────────────────┬────────────────────────┘
        │                │                   │                    │
   store.py          media.py            transcript.py          skills.py
   (JSON files)     (ffprobe/copy)        (faster-whisper)       (SKILL.md library)
        │                │                   │                    │
        │                └──────────────┬────┴──────────┬─────────┘
        │                            planner.py      llm.py
        │                    (prompt, lines, validation)  ├─ OllamaProvider  (local)
        │                                                 └─ OpenAICompatProvider (paid/free)
        │
     timeline.py ──► render.py ──► ffmpeg ──► data/exports/<project>/<time>.mp4
                       ▲
                 captions.py (word timings → ASS / SRT)
```

## Layers and rules

| Layer | Files | May do | May not |
|---|---|---|---|
| Web UI | `web/*` | render state, call /api, drag drop, timeline interaction | call models or ffmpeg directly |
| API | `server.py` | HTTP, upload streaming, orchestrate calls | contain edit math or prompt text |
| Domain | `models.py`, `store.py`, `timeline.py`, `media.py`, `transcript.py`, `skills.py` | pure logic, JSON storage, Whisper | call LLM for editing decisions |
| Intelligence | `llm.py`, `planner.py` | model calls, prompt building, validation | write files outside the store |
| Render | `render.py`, `captions.py` | build filter graph, write ASS, run ffmpeg | change project state |

## Data flow 1 — import

1. UI sends `POST /api/projects/{id}/media` (`multipart`).
2. `media.py` saves the stream under `data/media/<project_id>/<uid>_<name>`.
3. `ffprobe` → duration, width, height, fps, has_audio, kind.
4. `store.py` appends a `MediaAsset` to the project JSON (atomic write).
5. The media panel shows a card; **Add to timeline** creates a `Clip`.

## Data flow 2 — transcribe

1. UI: "Transcribe".
2. `transcript.py` loops over video media without a transcript.
3. faster-whisper `small` (config), CPU (auto), VAD on, word timestamps on.
4. Saved: `data/projects/<id>/transcripts/<media_id>.json` plus `.srt`.
5. `build_lines()` produces globally numbered sentence lines: `L1, L2, …` with
   `media_id, start, end, text` — the only thing the planner reads.

## Data flow 3 — plan (skills-aware)

1. UI: `POST /api/projects/{id}/plan` `{"prompt": "…"}`.
2. Load transcript lines for all video media (ask to transcribe if missing).
3. **Skills**: `skills.match(prompt)` finds keyword matches. The user-loaded list is
   `project.loaded_skills`. Both are put in the prompt.
4. The prompt contains: source metadata, numbered transcript lines, the user's prompt,
   the skill catalogue, and active skill playbooks.
5. The model replies JSON (schema below). It may first ask for skills:
   `{"use_skills": ["short-form-reel"]}` → MochiCut adds those skill texts to the
   context and asks again (max 2 rounds). Then it returns the plan.
6. `validate_plan()` checks line numbers, same-video ranges, 0.4 s minimum, merges
   neighbours. Format hints from keywords (aspect, captions, fit) fill gaps.
7. `last_plan` is stored. The UI shows title / summary / skills used / total time / cuts.
   **Nothing changes on the timeline until the user presses Apply.**

Plan JSON (saved in `project.last_plan`):

```json
{
  "title": "Three Tips for Better Videos",
  "summary": "Kept the three tips, removed intro/outro, captions on.",
  "checklist": ["vertical", "three tips", "captions"],
  "use_skills": ["short-form-reel"],
  "skills_used": ["short-form-reel"],
  "aspect": "vertical",
  "captions": true,
  "fit": "cover",
  "segments": [{"from_line": 3, "to_line": 8}],
  "total_duration": 20.03
}
```

## Data flow 4 — apply

`POST /api/projects/{id}/plan/apply` → for each segment find the line's video + start/end,
create `Clip` records (source in/out seconds), replace `clips`, set `aspect` / `captions`,
append an activity event. The client reloads the project.

## Data flow 5 — export

`POST /api/projects/{id}/export` → `render.render_project(project)`:

1. Resolve output size: `vertical=1080×1920`, `square=1080×1080`, `landscape=1920×1080`,
   `original` = first video's size capped at 1920 on the long side. Force even numbers.
2. For each clip add an ffmpeg input for its source file. Build a filter chain:
   `trim → setpts → scale/pad → fps → setsar → eq colour → fade-in → [vN]`
   and audio `atrim → asetpts → atempo → volume → afade → apad → atrim → [aN]`.
3. `concat=n=N:v=1:a=1[cv][ca]` (the v0.1 timeline is one sequential video track).
4. If captions are on: `captions.py` selects word timestamps inside each kept range,
   shifts them to the new timeline (dividing by clip speed), writes `captions.ass` and
   `captions.srt`; the filter graph ends with `[cv]ass=captions.ass[vcap]`.
5. Encode: libx264 `-crf 20 -preset medium`, AAC 192k, yuv420p, +faststart.
6. Move temp file to `data/exports/<project_id>/<timestamp>_<slug>.mp4`, append an
   `ExportRecord` to the project, return URL `/api/projects/{id}/exports/{file}`.

## Directory layout

```
<repo>/
  src/mochicut/    config.py models.py store.py timeline.py media.py transcript.py
                   skills.py llm.py planner.py captions.py render.py server.py __main__.py
  web/             index.html app.js style.css
  skills/          <skill-id>/SKILL.md  (built-in)
  docs/            plans and references
  tests/           pytest
  data/            GIT-IGNORED runtime: config.json, projects/, media/, exports/, skills/
  models/          GIT-IGNORED: whisper/ (Hugging Face cache), ollama/
```

Paths in `data/` are relative to the repo. `MOCHICUT_DATA_DIR` overrides `data/` (used by tests).
`MOCHICUT_MODELS_DIR` overrides `models/`.

## Safety boundaries

- Bind to **127.0.0.1** only. No auth in v0.1 because it is a single-user localhost tool.
- Model output is data, not code: only validated line ranges and enum values are used.
- No shell interpolation: subprocess receives argument lists.
- Upload names are sanitised; files are written under `data/media/<pid>/` with generated ids.
- API keys live only in `data/config.json` (git-ignored) and are never returned by the API
  (the UI only learns whether a key exists).
- Cloud providers are used only after the user saves such a provider in Settings.

## Technology choices (why)

- **Python 3.10 + FastAPI** — easy local run, built-in docs at `/docs`, matches the Whisper/FFmpeg ecosystem.
- **Vanilla JS single page, no build step** — clone and run; no Node needed.
- **JSON files per project** — inspectable, hackable, no database to install.
- **FFmpeg filter graphs** — everybody has it, reliable, deterministic, fast enough.
- **faster-whisper** — local, word timestamps, multilingual, CPU friendly.
- **Ollama + OpenAI-compatible API** — covers local, paid and free models with one interface.
- **Markdown skills** — readable, editable by users, no code execution.
