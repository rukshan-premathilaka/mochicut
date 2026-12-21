# 🍡 MochiCut

**A local-first AI video editing pet.** Tell it what you want in one prompt — it transcribes, picks the cuts, captions, colours and exports. Your videos never leave your PC unless you choose a cloud model.

> Status: **early v0.1** — foundations and the first working build are in this repo. See [docs/PLAN.md](docs/PLAN.md) for what is done and what comes next.

## Why MochiCut?

- **Local first** — Whisper speech-to-text, a local Ollama planner, and FFmpeg rendering all run on your own machine.
- **A real editable timeline** — not a one-shot black box. AI proposes; you can trim, split, reorder, change speed, colour and captions.
- **Skills** — small Markdown playbooks (in `skills/`) that the AI loads when a task needs them, or that you load with one click.
- **Your choice of brain** — Ollama (local), any OpenAI-compatible API (paid), or free-tier compatible APIs.
- **Cute, simple UI** — a soft little video-editing pet that shows what it is doing and why.

## Quick start (Windows)

Requirements: Python 3.10+, FFmpeg on PATH, Node is **not** required.

```powershell
git clone https://github.com/rukshan-premathilaka/mochicut.git
cd mochicut
.\setup.ps1            # creates .venv, installs dependencies, finds/copies models
.\run.cmd              # starts http://127.0.0.1:8765
```

If you already have Ollama and Whisper models, point setup at them (no re-download):

```powershell
.\setup.ps1 -ReuseModels "E:\automate video editing\models"
```

Manual setup:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
python -m mochicut doctor      # checks ffmpeg, whisper model, Ollama
python -m mochicut serve
```

The app is served at **http://127.0.0.1:8765** and binds to localhost only.

## Use it in four steps

1. **Create a project** and import clips (drag-and-drop into the Media panel).
2. **Transcribe** — local Whisper turns speech into text with word timings (any language).
3. **Ask Mochi** — type a prompt like:
   > Make a 30-second vertical video for TikTok. Keep only the three tips and their explanations. Remove intro and outro. Add captions.
   Review the plan, then **Apply to timeline**.
4. **Export video** — FFmpeg renders an H.264 MP4 in `data/exports/`.

You can also edit by hand at any time: select a clip, trim, split at the playhead, change speed, colour, a fade transition, or remove captions.

## Features in v0.1

- [x] Projects, drag-and-drop media import, local media library, video preview
- [x] Transcript panel from local Whisper (any language, word timestamps)
- [x] Prompt → plan (numbered transcript lines) → apply → timeline
- [x] Timeline: reorder, trim, split at playhead, delete, duplicate
- [x] Clip speed (0.25×–4×), volume, colour (brightness / contrast / saturation)
- [x] Fade-in transition, captions burned in (ASS/SRT generated)
- [x] Skills: built-in library, user-loaded, AI-driven loading, custom skill upload
- [x] Planner: local Ollama or any OpenAI-compatible API (paid or free tier)
- [x] Export MP4 (H.264 + AAC) and download from the UI
- [x] One-command setup, doctor, tests

Planned (see [docs/ROADMAP.md](docs/ROADMAP.md)): frame-level vision, crossfade and richer transitions, motion graphics, B-roll, music ducking, keyframes, proxy preview, agent action replay with an animated cursor.

## Skills

Skills are plain Markdown playbooks with a tiny front matter. MochiCut ships with:

| Skill | When it is useful |
|---|---|
| `short-form-reel` | TikTok / Reels / YouTube Shorts edits |
| `clean-talking-head` | remove pauses, filler, repeats, intro/outro |
| `captions` | subtitles and caption styling |
| `highlight-reel` | pick the best moments from long or several clips |
| `speed-control` | slow motion and speed-ups |
| `color-mood` | colour grades and looks |
| `podcast-clip` | interview / podcast quote clips |

The AI sees the skill catalogue. If a skill is needed it can ask for it (`use_skills` in its JSON reply) and MochiCut feeds the instructions back before planning. You can also click **Load** on a skill card, or drop a new `SKILL.md` into `data/skills/<name>/`. Read [docs/SKILLS.md](docs/SKILLS.md).

## Models

| Option | What you need | Notes |
|---|---|---|
| **Local Ollama** | Ollama running + a model (default `qwen3:4b`; `qwen2.5:3b` also works) | Free, private, works offline after download |
| **Paid API** | an OpenAI-compatible API key (OpenAI, Claude via compatible endpoint, Gemini, …) | Best understanding and vision |
| **Free API tier** | key from Google AI Studio, Groq, OpenRouter free models, … | Rate-limited; data leaves your PC |

Whisper (speech-to-text) is always local and handles 90+ languages. Configure the planner in **Settings** in the UI, or in `data/config.json`. See [docs/MODELS.md](docs/MODELS.md).

## What makes the results accurate?

Short answer: use transcript **line numbers** instead of invented timestamps, load the right skill, keep prompts specific, and review the plan before export. The full practical guide — including prompt templates and what we measured with the local models — is in [docs/ACCURACY.md](docs/ACCURACY.md).

## Project layout

```
opensource project/          (the repository root)
├─ src/mochicut/             Python package: models, store, skills, planner, render, server
├─ web/                      zero-build UI (HTML + CSS + JS), served by FastAPI
├─ skills/                   built-in Markdown skills
├─ docs/                     plan, architecture, data model, accuracy guide, …
├─ tests/                    pytest suite
├─ setup.ps1 / setup.cmd     one-command environment setup (Windows)
├─ run.cmd                   start the local server and open the browser
├─ pyproject.toml
└─ data/                     runtime only (git-ignored): projects, media, export, config
```

## Docs

- [docs/PLAN.md](docs/PLAN.md) — what we are building and in what order
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the pieces fit
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md) — project & timeline JSON
- [docs/SKILLS.md](docs/SKILLS.md) — skill format and loading
- [docs/MODELS.md](docs/MODELS.md) — local / paid / free model setup
- [docs/ACCURACY.md](docs/ACCURACY.md) — getting accurate edits
- [docs/ROADMAP.md](docs/ROADMAP.md) — later milestones
- [docs/SETUP.md](docs/SETUP.md), [docs/TESTING.md](docs/TESTING.md), [docs/SECURITY.md](docs/SECURITY.md)

## Contributing

Ideas, issues and PRs are welcome — start with [CONTRIBUTING.md](CONTRIBUTING.md). Be kind; read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

MIT © 2026 Rasintha Rukshan — see [LICENSE](LICENSE).
