# Setting up MochiCut

> v0.1.0 · 2026-12-21 · from a fresh clone to your first export, plus what to do when a
> step complains.

MochiCut is a local web app: a small Python server on `http://127.0.0.1:8765`, a no-build
HTML/JS interface, local Whisper for speech and a local or cloud planner. This page covers
Windows first (the one-command scripts are Windows), then manual steps for other systems.

## What you need

| Requirement | Notes |
|---|---|
| **Python 3.10 or newer** | `python --version` must work in the terminal you use. The setup script checks this. Python 3.10–3.12 are the usual choices; the `venv` module is included. |
| **FFmpeg and ffprobe on PATH** | A full build with `libx264` (H.264) and `libass` (burned-in captions). Without it MochiCut cannot probe, preview or export. |
| **Git** | Only to clone the repo; a source ZIP works too. |
| **Internet for the first setup** | To install Python packages and (optionally) download models. After that, local editing works offline. |
| **Disk space** | Several GB if setup downloads everything: Whisper `small` ≈ 0.5 GB, portable Ollama ≈ 1.7 GB, `qwen3:4b` ≈ 2.5 GB, plus Python packages. Reusing existing models skips most of this. |
| **A video with speech** | MP4/MOV/MKV/WebM etc. for your first edit. Any language; Whisper auto-detects. |

Node is **not** required — the UI has no build step. An NVIDIA GPU is optional: Whisper and
Ollama use one when it helps and fall back to CPU.

### Installing FFmpeg (if you do not have it)

On Windows the easiest route is winget:

```powershell
winget install --id Gyan.FFmpeg -e
```

or download a full build from <https://www.gyan.dev/ffmpeg/builds/> (or
<https://ffmpeg.org/download.html>), unzip it and add its `bin` folder to PATH. Close and
reopen the terminal, then confirm:

```powershell
ffmpeg -version
ffprobe -version
```

If `ffmpeg` works but `ffprobe` does not, finish the PATH setup — MochiCut needs both.

## Quick start (Windows)

```powershell
git clone https://github.com/rukshan-premathilaka/mochicut.git
cd mochicut
.\setup.ps1
.\run.cmd
```

That is the whole install. `setup.ps1` builds `.venv`, installs the dependencies, reuses
models it finds nearby or downloads the defaults, and runs `doctor`. `run.cmd` starts the
server and opens **http://127.0.0.1:8765** in your browser. Press **Ctrl+C** in the terminal
to stop it.

If PowerShell blocks the script (`…setup.ps1 cannot be loaded because running scripts is disabled`),
either use the wrapper or run it for this process only:

```powershell
.\setup.cmd
# or
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

After setup finishes, `.\.venv\Scripts\python.exe -m mochicut doctor` should say
"Everything looks ready" (or list the few things still missing).

## What `setup.ps1` does

1. Checks `python` is 3.10+ and creates `.venv` if it does not exist.
2. Installs this package editable (`pip install -e .`). If it can find `uv` — or download
   the portable `uv.exe` into `tools/uv/` — it uses uv for a faster install; otherwise it
   uses pip.
3. Unless you pass `-SkipModels`:
   - copies existing models when you pass `-ReuseModels <folder>`, or when it finds a
     `models/` folder here or one level up with `whisper/` or `ollama/` inside;
   - downloads Whisper `small` (about 0.5 GB) if there is no Whisper cache in `models/whisper`;
   - downloads a portable Ollama into `tools/ollama/` (about 1.7 GB) if there is no
     `ollama` command and no portable copy yet;
   - pulls the planner model (`qwen3:4b`, about 2.5 GB) when Ollama is available.
4. Runs `doctor` and prints how to start the app.

Downloads need internet and can take a while. Re-running setup is safe: the virtualenv,
model folders and pulled model are reused. The script installs only the runtime
dependencies; for development/tests also install the `[dev]` extras (see
[TESTING.md](TESTING.md)).

### Setup options

```powershell
.\setup.ps1                                    # normal one-command setup
.\setup.ps1 -ReuseModels "E:\my\models"         # copy whisper/ and ollama/ from there
.\setup.ps1 -SkipModels                         # only the Python environment; no model work
.\setup.ps1 -WhisperModel base                   # download a different Whisper model
.\setup.ps1 -PlannerModel qwen2.5:3b             # pull a different Ollama planner
.\setup.cmd -ReuseModels "E:\my\models"          # same via the .cmd wrapper
```

`-ReuseModels` expects a folder containing `whisper/` and/or `ollama/` subfolders (the same
shape as this repo's `models/`). Missing subfolders are skipped and then downloaded as
needed. After copying, the models live in this repo's `models/` folder and no download is
needed for them.

For example, an existing shared models folder:

```powershell
.\setup.ps1 -ReuseModels "E:\automate video editing\models"
```

### Manual setup (any OS)

Use this if you prefer pip, a different Python, or macOS/Linux. The one-command scripts are
Windows-only; the Python app and `python -m mochicut` are not.

**Windows PowerShell:**

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m mochicut setup --reuse-models "E:\my\models"
#   no existing models? download Whisper and pull a planner instead:
.\.venv\Scripts\python.exe -m mochicut setup --download-whisper --whisper-model small
.\.venv\Scripts\python.exe -m mochicut setup --pull-model qwen3:4b
.\.venv\Scripts\python.exe -m mochicut doctor
.\.venv\Scripts\python.exe -m mochicut serve
```

**macOS / Linux (bash):**

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
python -m mochicut setup --download-whisper --whisper-model small
python -m mochicut setup --pull-model qwen3:4b      # needs Ollama installed
python -m mochicut doctor
python -m mochicut serve --no-browser
```

v0.1 is Windows-first: the scripts and tests are exercised there. The Python code uses
portable libraries, so the manual path should work on macOS/Linux with Python 3.10+ and
FFmpeg; bug reports and fixes for those platforms are welcome.

## Run it

```powershell
.\run.cmd            # or .\run.ps1
```

Both wrappers set `PYTHONUTF8=1`, `HF_HUB_DISABLE_XET=1` and `OLLAMA_MODELS` to this repo's
`models\ollama`, then run `python -m mochicut serve` with any extra arguments. They open
the browser after a moment. Useful flags:

```powershell
.\run.cmd --port 8766          # something else is using 8765
.\run.cmd --no-browser         # do not open a browser window
.\.venv\Scripts\python.exe -m mochicut serve --host 127.0.0.1 --port 8765 --no-browser
```

**Do not** use `--host 0.0.0.0` or port-forward the server: v0.1 has no login. It binds to
`127.0.0.1` by default for that reason (see [SECURITY.md](SECURITY.md)).

Once running:

- App: <http://127.0.0.1:8765>
- Interactive API docs: <http://127.0.0.1:8765/api/docs> · OpenAPI JSON: `/api/openapi.json`
- Health check: <http://127.0.0.1:8765/api/health>

## Command reference

Run from the repo root; `mochicut` (installed in `.venv\Scripts`) is the same as
`python -m mochicut`.

| Command | What it does |
|---|---|
| `python -m mochicut serve [--host H] [--port P] [--no-browser]` | Start the local web app. Opens the browser unless `--no-browser`; warns if the host is not local. |
| `python -m mochicut doctor` | Check this PC: Python, FFmpeg/ffprobe, faster-whisper import, Whisper cache, data/models folders, provider, Ollama program and models. Prints `[ok]`, `[--]` (optional) and `[!!]` (needs fixing); exits 1 if anything needs attention. It does not start Ollama or download anything. |
| `python -m mochicut setup [--reuse-models PATH] [--download-whisper] [--whisper-model NAME] [--pull-model NAME]` | Copy models from another folder, download Whisper, pull an Ollama planner. `--whisper-model` defaults to `small`; `--pull-model` uses the Ollama program MochiCut finds. |
| `python -m mochicut --version` | Print the version (`0.1.0`). |
| `python -m mochicut --help` / `<command> --help` | Usage. |

`python -m mochicut setup` with no options still copies models it auto-detects in `./models`
or `../models`. `doctor` checks `ffmpeg`/`ffprobe` on PATH (not `MOCHICUT_FFMPEG`); if you
use a custom ffmpeg path, keep ffprobe on PATH too.

## Where things go

```
<repo>/
├─ .venv/          Python environment (created by setup)
├─ src/mochicut/   the app package
├─ web/            the no-build UI
├─ skills/         built-in skills
├─ data/           runtime: projects, media copies, exports, config, user skills
├─ models/         runtime: whisper/ cache and ollama/ models (used by setup/run)
├─ tools/uv/       portable uv downloaded by setup (optional)
└─ tools/ollama/   portable Ollama downloaded by setup (optional)
```

`data/`, `models/`, `tools/`, `.venv/`, `.uv-cache/`, `.env` and logs are git-ignored.
`data/` and `models/` can be moved with `MOCHICUT_DATA_DIR` and `MOCHICUT_MODELS_DIR` — set
the same values for every command and run, or keep a `config.json` inside the data folder.
The other environment variables (`MOCHICUT_PORT`, `MOCHICUT_FFMPEG`, `OLLAMA_HOST`,
`OLLAMA_PLANNER_MODEL`, `OLLAMA_EXE`, `OLLAMA_MODELS`) are listed in
[MODELS.md](MODELS.md#environment-variables).

`data/config.json` holds settings including API keys; it is created when you save Settings.
See [DATA_MODEL.md](DATA_MODEL.md) for the folder layout in detail.

## Your first edit

1. In the app, **create a project** and drag your clip into the Media panel.
2. Click **Transcribe** (local Whisper, one button for all videos).
3. Type a prompt in **Ask Mochi** — for example: *"Make a 30-second vertical video for
   TikTok. Keep only the three tips and their explanations. Remove intro and outro. Add
   captions."* — and wait for the plan.
4. Review the title, summary, checklist, skills, total time and cuts. Press **Apply to
   timeline** when it looks right.
5. Press **Export video**. The MP4 is saved in `data/exports/<project_id>/` and offered for
   download.

Full walkthrough and prompt tips: [README.md](../README.md) and [ACCURACY.md](ACCURACY.md).

## Updating

```powershell
git pull
.\setup.ps1 -SkipModels     # refresh dependencies; keeps your models and data
.\run.cmd
```

`-SkipModels` also skips copying models; re-run without it if a release adds a model. Your
`data/` (projects, media, exports, settings) and `models/` are left alone by an update.

## Reset or uninstall

- **Wipe all MochiCut data:** stop the server, then delete `data/`. That removes projects,
  media copies, exports, config/API keys and user skills. Built-in skills are part of the
  repo and come back with a fresh clone.
- **Remove the app:** delete the repo folder (including `.venv/`, `tools/`, `models/`).
  Nothing is installed as a Windows service. You can keep `models/` to reuse later.
- **Be careful:** deleting `data/` cannot be undone from inside MochiCut.

## Troubleshooting

| Problem | What to do |
|---|---|
| `python` is not recognised, or setup says Python 3.10+ was not found | Install Python 3.10+ from <https://www.python.org/downloads/> and tick **Add python to PATH**; reopen the terminal. `python --version` should work. |
| `setup.ps1 cannot be loaded because running scripts is disabled` | Run `.\setup.cmd`, or `powershell -ExecutionPolicy Bypass -File .\setup.ps1`. |
| Dependency install fails | Check your internet connection/proxy. Try `.venv\Scripts\python.exe -m pip install --upgrade pip` then `pip install -e .`; or install `uv` and rerun setup. |
| `ffmpeg`/`ffprobe` not found | Install FFmpeg (above), add its `bin` folder to PATH, reopen the terminal, check `where.exe ffmpeg`. Or point `MOCHICUT_FFMPEG` at `ffmpeg.exe` and keep `ffprobe` on PATH. |
| Doctor shows `[!!] faster-whisper missing` | Re-run the dependency install: `.venv\Scripts\python.exe -m pip install -e .` (or `pip install -r requirements.txt`). |
| Doctor shows `[!!] Whisper model is not downloaded` | `.\.venv\Scripts\python.exe -m mochicut setup --download-whisper` (needs internet), or copy an existing `models/whisper` folder into `models/`. |
| Doctor shows `[!!] Selected local model is not installed` | `.\.venv\Scripts\python.exe -m mochicut setup --pull-model qwen3:4b`, or run `ollama pull qwen3:4b`, or pick an installed model from **Settings → Test connection & list models**. |
| Setup could not download portable Ollama | Install Ollama from <https://ollama.com/download> and re-run setup; or put `ollama.exe` in `tools\ollama\`. |
| Doctor says Ollama server is not running | That is not counted as a problem: MochiCut auto-starts a local Ollama when needed if `auto_start` is on. If auto-start is off, start Ollama yourself. |
| Port 8765 is already in use | Start with `.\run.cmd --port 8766`, or set `MOCHICUT_PORT=8766`. Use the new address in the browser. |
| The browser did not open | Open <http://127.0.0.1:8765> yourself; some terminals/browsers block auto-open. |
| Planning is very slow or Whisper says it is using CPU | Expected on some hardware. For Ollama, try `ollama.num_gpu: 0` to force CPU; the first model load is slow. See [MODELS.md](MODELS.md). |
| CUDA errors during transcription | MochiCut falls back to CPU automatically; the transcript JSON notes the device. For Ollama, use `num_gpu: 0`. |
| Model/HTTP errors when asking for a plan | See the troubleshooting table in [MODELS.md](MODELS.md#common-provider-problems). |
| Tests say pytest/httpx is missing | The setup script installs runtime dependencies only: `.venv\Scripts\python.exe -m pip install -e ".[dev]"`. See [TESTING.md](TESTING.md). |

Still stuck? Run `python -m mochicut doctor`, copy its output and open an issue using the
template in [CONTRIBUTING.md](../CONTRIBUTING.md). Never paste your API key.
