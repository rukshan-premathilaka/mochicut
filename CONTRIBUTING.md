# Contributing to MochiCut

Thanks for wanting to make MochiCut better! This guide is for anyone who wants to fix a
bug, improve the docs, add a skill, suggest a model, or write code. You do not need to
be an expert — clear pull requests with a short explanation are very welcome.

Everyone who takes part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Start here

1. Read [README.md](README.md) to see what MochiCut does.
2. Read [docs/PLAN.md](docs/PLAN.md) — what v0.1 must do and the working rules.
3. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the pieces fit and where your
   change belongs.
4. Check [docs/ROADMAP.md](docs/ROADMAP.md) for what is planned for later.
5. For a big change (a new layer, a model provider, a data-model field), open a short
   issue first so we can agree on the shape before you spend a weekend on it.

## Ways to help

- **Report bugs** with the details listed below.
- **Try prompts and record what worked** in [docs/EVALUATION.md](docs/EVALUATION.md) —
  accuracy evidence is one of our most valuable contributions.
- **Write or improve a skill** in `skills/<id>/SKILL.md` (see [docs/SKILLS.md](docs/SKILLS.md)).
- **Improve the docs** — if a step confused you, it will confuse someone else too.
- **Share a model setup** (base URL, model name, quirks) in an issue or a docs PR.
- **Fix a bug or build a roadmap item** with a focused PR and a test.

## Development setup

You need Python 3.10+, FFmpeg on PATH (with ffprobe and libx264), and Git. Node is not
needed for the web UI.

On Windows:

```powershell
git clone https://github.com/rukshan-premathilaka/mochicut.git
cd mochicut
.\setup.ps1
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"   # pytest + httpx; setup installs runtime deps only
.\.venv\Scripts\python.exe -m pytest
.\run.cmd          # http://127.0.0.1:8765
```

If PowerShell blocks the script, run it for this process only:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

Manual setup (any OS where Python + FFmpeg work):

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"   # runtime deps + pytest and httpx
.\.venv\Scripts\python.exe -m mochicut doctor
.\.venv\Scripts\python.exe -m mochicut serve
```

More detail, including reusing an existing Whisper/Ollama model folder, is in
[docs/SETUP.md](docs/SETUP.md).

Use a throwaway data folder while developing so your real projects stay untouched:

```powershell
$env:MOCHICUT_DATA_DIR = "$PWD\tmp_dev_data"
.\.venv\Scripts\python.exe -m mochicut serve
```

## Project layout

```
src/mochicut/      Python package: models, store, timeline, media, transcript,
                   skills, llm, planner, captions, render, server, config
web/               zero-build UI: index.html, app.js, style.css
skills/            built-in Markdown skills
docs/              plan, architecture and references
tests/             pytest suite
data/              runtime only, git-ignored
```

## Where does my change belong?

The module map in [docs/PLAN.md](docs/PLAN.md) is the rule of thumb:

| If you are changing... | Edit... | Keep in mind |
|---|---|---|
| A field or shape stored in a project | `models.py` | Update [docs/DATA_MODEL.md](docs/DATA_MODEL.md) and its example. |
| Clip maths (duration, split, locate, resize) | `timeline.py` | Pure logic only — no ffmpeg, no LLM. Add a unit test. |
| JSON load/save or project files | `store.py` | Atomic writes; do not let it know about LLMs. |
| Import, ffprobe or media kinds | `media.py` | Do not edit the timeline here. |
| Whisper or transcript lines | `transcript.py` | Transcript cache format changes are data-model changes too. |
| Skill parsing/matching | `skills.py` | Skills are text, never executed. |
| Provider HTTP calls, settings | `llm.py` | Do not build prompts here. |
| Prompt, validation, format hints | `planner.py` | Output must stay data: validated JSON, no side effects. |
| FFmpeg filter graph, export | `render.py` | Do not change project state (except the export record); captions in `captions.py`. |
| HTTP routes | `server.py` | Thin orchestration; no edit maths or prompt text. |
| UI only | `web/*` | No model or ffmpeg calls from the browser; no build step. |

If you need a new module, give it one clear job and mention it in the architecture docs.

## Coding style

- **Python 3.10+**, standard library plus what is in `requirements.txt` / `pyproject.toml`.
  Type hints are welcome; public functions get short docstrings.
- **Small modules, one job each.** If a function starts doing three things, split it.
- **Pydantic models are the source of truth** for project data. Put limits in validators
  and keep them gentle: clamp or explain, don't crash the whole project on a typo.
- **Errors should say what to do next**, in plain language, e.g. "FFmpeg was not found on
  PATH. Install FFmpeg or set MOCHICUT_FFMPEG."
- **No shell interpolation.** Build argument lists for `subprocess.run(..., shell=False)`.
  Never pass user or model text through a shell string.
- **Model output is data.** Validate it; never `eval`, never import it, never pass it as
  an argument that could be a flag or a filter expression without checking it.
- **Files stay inside the data folder.** Use the helpers in `config.py`/`store.py`; do not
  write absolute user paths into project JSON.
- **Web UI:** plain HTML, CSS and vanilla JS, served by FastAPI. No Node, no bundler, no new
  framework without discussing it first. Escape text that comes from transcripts, names or
  prompts before putting it into the DOM (prefer `textContent`).
- Keep the tone friendly. It is a small video-editing pet, not a robot.

## Tests

Run the suite before opening a PR:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest tests/test_timeline.py -q   # one file
.\.venv\Scripts\python.exe -m pytest -k render -q               # by keyword
```

- Add a test for every bug fix and every new behaviour. Small, focused tests are best.
- Tests use the `data_env` fixture in `tests/conftest.py`, which points `config.DATA_DIR`
  and `config.MODELS_DIR` at a fresh temporary folder (`tmp_path`); never write into a
  contributor's real `data/`.
- No network calls in the default test run. The FFmpeg-dependent tests need `ffmpeg` and
  `ffprobe` on PATH (with libx264 and libass); they fail with a clear message rather than
  skipping when FFmpeg is missing, so install it first.
- [docs/TESTING.md](docs/TESTING.md) explains what is covered and includes a manual
  smoke-test checklist for UI changes.

## Docs

Docs are part of the product — we write them first and update them with behaviour changes:

- New field or limit → `docs/DATA_MODEL.md` and the example JSON.
- New skill format rule → `docs/SKILLS.md`; new built-in skill → the table in README and
  `docs/SKILLS.md`.
- New setting or provider → `docs/MODELS.md` and `docs/SETUP.md`.
- New safety behaviour → `docs/SECURITY.md`.
- New choice with trade-offs → a short record in `docs/DECISIONS.md`.
- User-visible change → `CHANGELOG.md` under `[Unreleased]`.
- If you change what v0.1 promised, update `docs/PLAN.md`; if a code and plan disagree, fix
  one of them in the same PR.

Keep the English plain and friendly. Use concrete commands, JSON snippets and prompt
examples instead of vague words. Link to related pages.

## Adding a built-in skill

1. Create `skills/<skill-id>/SKILL.md` (lower-case, hyphens, e.g. `travel-montage`).
2. Start with the front matter: `name`, `title`, `description`, `triggers` (comma-separated
   keywords) and `version`. See [docs/SKILLS.md](docs/SKILLS.md) for the exact format.
3. Write 30–60 lines of practical editing guidance: when to use it, how to choose lines,
   which output settings to set, and an output checklist. The planner only sees numbered
   transcript lines — it cannot look at frames in v0.1.
4. Remind the model to answer with the JSON plan shape (`from_line` / `to_line`), and never
   put code, shell commands or secrets in a skill.
5. Test it by loading the skill in the UI and running a matching prompt, then add it to the
   table in README and `docs/SKILLS.md`.

## Adding or changing a model provider

Any OpenAI-compatible endpoint should work today via **Settings → OpenAI-compatible API**: set
the base URL, model name and API key. If you need a provider that is not
OpenAI-compatible, open an issue first; it means a new small provider class in `llm.py`,
configuration defaults in `config.py`, a test that does not hit the network, and docs in
[docs/MODELS.md](docs/MODELS.md).

## Pull request checklist

- [ ] The PR does one thing and the description says **why**.
- [ ] Tests added or updated; `pytest -q` passes locally.
- [ ] Docs updated where behaviour changed (and `CHANGELOG.md` for user-visible changes).
- [ ] No secrets, API keys, private media, `data/`, `models/`, `.venv/` or `__pycache__`
      staged. Run `git status --short` before committing.
- [ ] For UI changes: a screenshot or short description of the before/after, plus the
      manual smoke path you followed.
- [ ] New files use the same licence (MIT) and you have the right to contribute them.

## Commit messages

Short, clear and in the imperative mood. A scope is nice but not required:

```
timeline: reject splits too close to the clip edge
planner: add optional color_preset to the plan schema
docs: explain how to reuse an existing Whisper folder
```

If the change needs context, add a body that explains the old behaviour, the new
behaviour and why. One logical change per commit makes review and `git bisect` much easier.

## Reporting a bug

Open a GitHub issue with:

- MochiCut version or commit, OS, Python version;
- the output of `ffmpeg -version` (first line) and `python -m mochicut doctor`;
- whether you used Ollama or an API, and the model name;
- what you did, what you expected, and what happened instead;
- the prompt and, if possible, the plan JSON from `last_plan`, and a small transcript
  excerpt — **remove secrets and private content first**.

Screenshots of the UI or the export help a lot. If a render fails, include the last lines
of the FFmpeg error shown in the app or terminal.

## Suggesting a feature

Open an issue labelled **roadmap idea**. Tell us the editing job you have, what you do
today and what you wish MochiCut did. Check [docs/ROADMAP.md](docs/ROADMAP.md) first — if
it is already there, add your use case to the discussion. For a small improvement, a PR
is often faster than a long discussion.

## Security

Please do not report security problems in public issues. See [docs/SECURITY.md](docs/SECURITY.md)
for the private reporting route and what to include.

## Licence

MochiCut is MIT-licensed. By submitting a pull request you agree that your contribution
is provided under the same [MIT licence](LICENSE). There is no CLA. Only contribute code,
text, prompts or skills that you wrote or have the right to share, and respect the licence
of any snippets or assets you reuse.

## Be kind

Beginners' questions, imperfect English and small fixes are all welcome. Read
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), assume good intent, and give specific, useful
feedback. If something here is unclear, that's a docs bug — please tell us or send a fix.
