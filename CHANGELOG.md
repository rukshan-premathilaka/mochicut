# Changelog

All notable changes to MochiCut are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[semantic versioning](https://semver.org/) once it reaches 1.0.

## [Unreleased]

Nothing yet. Ideas and candidate work live in [docs/ROADMAP.md](docs/ROADMAP.md).

## [0.1.0] - 2026-12-21

The first working build: a local-first, prompt-driven video editor with a real timeline.

### Added

- **Projects and media** — local projects, drag-and-drop upload, copied media library, video preview, per-project JSON.
- **Local transcription** — faster-whisper `small` via faster-whisper, word timestamps, language auto-detect, cached transcripts and numbered transcript lines.
- **Prompt-to-plan** — numbered transcript lines go to an LLM; the reply is a validated JSON plan of `from_line`/`to_line` ranges, with format hints, a repair retry, and optional `color_preset` and per-segment `speed` / `transition_in`.
- **Plan review and apply** — read the title, summary, checklist and cut list first; timeline changes only when you press **Apply to timeline**.
- **Timeline editing** — reorder, trim, split at the playhead, duplicate, delete; clip speed 0.25×–4×, volume, colour (preset plus brightness, contrast, saturation), fade-in transition.
- **Captions** — burned-in ASS captions built from kept word timings, downloadable SRT, `plain` and `bold` styles.
- **Export** — FFmpeg render to MP4 (H.264 + AAC 48 kHz stereo, yuv420p, faststart) at vertical, square, landscape or original aspect; download from the UI.
- **Skills** — seven built-in Markdown playbooks (`short-form-reel`, `clean-talking-head`, `captions`, `highlight-reel`, `speed-control`, `color-mood`, `podcast-clip`), keyword auto-matching, user-loaded skills, AI-requested skills via `use_skills`, and custom skill upload.
- **Model choice** — local Ollama (default `qwen3:4b`; `qwen2.5:3b` also available) and any OpenAI-compatible API; settings in the UI or in `data/config.json`.
- **Setup and health checks** — `setup.ps1`, `run.cmd`, `python -m mochicut doctor`, `python -m mochicut setup`, and reuse of existing Whisper/Ollama model folders.
- **Tests** — pytest coverage for timeline maths, skills, plan validation, the JSON API, and a real FFmpeg render.

### Known limitations

- The planner only reads the transcript. v0.1 has no frame-level vision, so it cannot see what is on screen.
- Local 3–4B models are inconsistent on subtle instructions. In our first evaluation, `qwen2.5:3b` missed two of the three tips; `qwen3:4b` kept all three tips but missed the final explanation sentence. See [docs/EVALUATION.md](docs/EVALUATION.md).
- One sequential video track: no overlays, B-roll, audio-only timelines or image clips yet.
- Fade-in is the only transition. There is no crossfade/xfade and no keyframe animation in v0.1.
- No accounts, cloud sync, telemetry or multi-user support. The server binds to localhost and has no authentication.
- Reviewing the plan before export is the safety net; there is no full undo-history stack.

[0.1.0]: https://github.com/rukshan-premathilaka/mochicut/releases/tag/v0.1.0
