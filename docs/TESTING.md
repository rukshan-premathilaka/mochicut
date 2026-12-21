# Testing MochiCut

> v0.1.0 · 2026-12-21 · how to run the suite, what it covers, and how to check the UI by hand.

The automated suite lives in [`tests/`](../tests) and uses pytest. It covers the timeline
maths, the JSON store and media import, caption timing, skills, plan validation, the HTTP
API and a **real FFmpeg render**. It never calls a real model, never needs the internet and
never touches your real `data/` folder.

## Run the tests

From the repo root on Windows:

```powershell
# pytest and httpx are development extras — install them once
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

.\.venv\Scripts\python.exe -m pytest
```

`pyproject.toml` already sets `testpaths = ["tests"]` and `-q`, so plain `pytest` is quiet
and sufficient. `requirements.txt` lists the same test dependencies if you prefer
`pip install -r requirements.txt`.

Useful variations:

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_timeline.py      # one file
.\.venv\Scripts\python.exe -m pytest -k render -vv              # by keyword, verbose
.\.venv\Scripts\python.exe -m pytest -x                        # stop at the first failure
.\.venv\Scripts\python.exe -m pytest --collect-only -q          # list tests only
```

On macOS/Linux with a local virtualenv the command is `.venv/bin/python -m pytest` (the
`run.ps1`/`setup.ps1` convenience scripts are Windows-only).

### What the tests need

| Need | Why |
|---|---|
| Python 3.10+ with this repo installed editable (`pip install -e .`) | Imports `mochicut` from `src/`. |
| `pytest` and `httpx` (the `[dev]` extras) | Test runner and FastAPI's `TestClient`. |
| **FFmpeg and ffprobe** on `PATH`, built with `libx264` and `libass` | The video fixture makes tiny MP4s; the render test burns ASS captions. |

You do **not** need an Ollama server, a downloaded Whisper model or an API key to run the
suite: the planner tests use a fake provider and a fake transcript.

`MOCHICUT_FFMPEG` is honoured by the renderer, but the tests and `media.probe()` call
`ffmpeg`/`ffprobe` from PATH; keep both on PATH for testing.

## How the suite stays clean

- `tests/conftest.py` gives each test a `data_env` fixture that points `config.DATA_DIR`
  and `config.MODELS_DIR` at fresh `tmp_path` folders and creates the subdirectories. Your
  real projects, media and exports are never read or written.
- The session-scoped `make_video` fixture generates tiny MP4s with FFmpeg's `lavfi` colour
  and sine inputs (160×120, 10 fps, a 440 Hz tone) into a temporary folder — no sample
  videos are stored in the repo.
- No test opens a network connection. Skills tests use the real built-ins but user-skill
  tests write into the temporary data folder.

## What is covered

At v0.1.0 there are **36 tests** across seven files (plus the fixtures in `conftest.py`).

| File | Tests | What it checks |
|---|---|---|
| `test_timeline.py` | 9 | Add defaults, audio assets rejected, speed changes output duration, `locate` on the output timeline, split with speed, split-too-close guard, move/duplicate/reorder/remove, original/aspect/override output sizes, field clamping and transition fallback. |
| `test_skills.py` | 7 | Front matter and comma triggers, fallback id without front matter, built-ins present, keyword matching, import/match/delete a user skill, cannot overwrite a built-in, active instructions contain the body. |
| `test_store_media.py` | 4 | Project save/load/list/delete, import a generated MP4 and probe it (copied file, size, fps, audio), subtitle import, remove media and its file. |
| `test_captions.py` | 3 | Chunk timings follow cut + 2× speed and exclude text outside the cut, ASS/SRT formatting and brace escaping, writing `captions.ass`/`.srt`. |
| `test_planner.py` | 8 | JSON extraction from fences/text, keyword format hints, plan normalisation with speed/fade/colour, merging touching ranges, rejecting bad line ids, hints overriding model booleans, clamps and `color_for_preset`, and a fake-provider run where the model asks for `captions` then returns a plan, followed by Apply. |
| `test_api.py` | 3 | `/api/health`, `/api/meta`, `/api/skills`; project create/get/upload/clip PATCH; transcript missing → friendly 400 on plan; skill load; settings never return the API key and an empty key does not erase it. |
| `test_render.py` | 2 | A real FFmpeg render: two clips (one 2× speed, warm colour, 0.3 s fade), vertical 270×480 at 10 fps, captions on, transcript with word timings. Checks file, dimensions, duration ≈ 3 s, audio present, `last_captions.srt` content and the export record. Empty timeline raises `RenderError`. |

Not covered by automation: real Ollama/OpenAI calls, the Whisper transcription itself,
the browser UI (manual checklist below), cloud provider quirks, and upload-limit edge cases.

## Manual smoke test

Run this before a release or after a UI change. It takes a few minutes and needs one short
talking-head clip (10–40 s, with speech) — or use a generated test video plus any audio.

1. **Start clean.** Run `python -m mochicut doctor`; fix anything marked `[!!]`
   (FFmpeg, faster-whisper, Whisper cache, chosen planner model). Start with `.\run.cmd`;
   the browser should open `http://127.0.0.1:8765`. `/api/health` should report `ok: true`.
2. **Create a project** in the UI. Reload the page: it is still in the project list.
3. **Import** a video by drag-and-drop (or the file picker). Check it appears in the media
   panel with a preview and a duration; the activity log records the import.
4. **Add it to the timeline**; check the clip appears with the right length. Try trim (drag
   an edge or the inspector numbers), **split at the playhead**, duplicate, move left/right
   and delete. Change speed to 2×, set volume, brightness/contrast/saturation or a colour
   preset, and turn on a fade-in. Reload: everything persists.
5. **Transcribe.** Click **Transcribe**; when it finishes, the transcript panel shows
   numbered lines. Transcribe again: cached transcripts are re-used unless you force it.
6. **Ask Mochi.** Example: *"Make a 30-second vertical video for TikTok. Keep only the three
   tips and their explanations. Remove intro and outro. Add captions."* Check: a plan
   appears with title, summary, checklist, skills used, total time and cuts; the timeline
   has **not** changed yet.
7. **Review then Apply.** Check the total time, that every requested part is present, and
   aspect/captions/fit/colour. Press **Apply to timeline**. Clips are replaced, aspect
   changes, captions turn on. The activity log gets an `apply` entry.
8. **Captions.** Confirm the caption preview/export uses the words inside kept ranges and
   excludes words outside them; check that the plan's speed change shifts caption timing.
9. **Export.** Press **Export video**; when it finishes, download/open the MP4. The activity
   log has an `export` entry and the export record is in the project.
10. **Verify the file** with ffprobe (below): H.264, AAC, 48 kHz stereo, yuv420p, right size
    and duration, faststart.
11. **Skills.** Click **Load** on a skill card, Ask Mochi again and check `skills_used`.
    Import a small custom `SKILL.md` from the Skills panel; it lists alongside the built-ins;
    delete it again. A prompt containing the skill's trigger should auto-match it.
12. **Settings.** Open Settings, switch provider (for example to OpenAI-compatible with a
    test key), save, reload the page: the key field is blank/`has_key` is true and the API
    response never contains the key. Switch back to Ollama.
13. **Error paths.** Ask Mochi with no transcript and confirm a friendly message; ask with
    an unreachable model/URL and confirm the error says what to check.
14. **Cleanup.** Delete the test project; its project and export folders are removed and it
    leaves the project list. (Media copies under `data/media/` are not auto-removed in v0.1.)

### Checking the exported MP4

```powershell
ffprobe -v error -show_entries format=duration,size,format_name -of default=nw=1 exports\final.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate -of default=nw=1 exports\final.mp4
ffprobe -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate,channels -of default=nw=1 exports\final.mp4
```

Replace the path with the real file under `data/exports/<project_id>/` (the export record
and download link in the UI give the name). Expect `h264`, `yuv420p`, the aspect you asked
for, `aac` at `48000` Hz with `2` channels, and a duration close to the timeline's total.
For a quick API check:

```powershell
Invoke-RestMethod http://127.0.0.1:8765/api/health | Format-List
# interactive API docs: http://127.0.0.1:8765/api/docs
```

## Writing tests for a change

- Put unit tests next to the module they cover (`test_timeline.py`, `test_planner.py`, …).
- Use the `data_env` fixture for anything that touches projects, user skills, exports or
  config; never point a test at the real `data/`.
- Need a video? Use `make_video(name="x.mp4", seconds=1.5, width=320, height=240, fps=15)`
  rather than checking in a binary file.
- For planner tests, monkeypatch `planner.llm.get_provider` with a small fake exposing
  `name`, `model` and `chat(messages)` — do not call a real model from the suite.
- Keep the tests deterministic and fast. The real render belongs in `test_render.py`;
  everything else should be pure logic.
- Every bug fix gets a regression test that fails before the fix. Update this page and the
  expected test counts if you add a file.

## When a test fails

| Message | Likely fix |
|---|---|
| `ModuleNotFoundError: mochicut` | Install the package: `.venv\Scripts\python.exe -m pip install -e .` (plus `.[dev]` for pytest/httpx). |
| `No module named pytest` / `httpx` | Install dev extras: `pip install -e ".[dev]"` or `pip install -r requirements.txt`. |
| `ffmpeg fixture failed` | FFmpeg is missing or lacks libx264. Install a full build and reopen the terminal so PATH is refreshed. |
| `FFmpeg was not found on PATH` | Same as above; check `ffmpeg -version` and `ffprobe -version`. |
| Render test: `No such filter: 'ass'` | Your FFmpeg build lacks libass. Use a full build (Windows: gyan.dev or BtbN). |
| API tests fail with a missing table/fixture or old state | Make sure you are on the latest test files; the `data_env` fixture isolates every test. Delete `.pytest_cache` if collection looks stale. |
| Tests pass on Windows but fail on POSIX | Report it with the traceback — paths in project JSON are meant to be POSIX-style and relative; this is a bug. |

For anything else, open an issue with the full pytest output and environment details from
[CONTRIBUTING.md](../CONTRIBUTING.md). There is no hosted CI workflow in the repo at the
time of writing — run the suite locally before opening a pull request.
