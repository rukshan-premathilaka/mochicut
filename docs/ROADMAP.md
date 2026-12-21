# MochiCut roadmap

> Status: v0.1 is out. This page is where we want to go next. Order and timing are
> a best guess, not a promise — the [PLAN](PLAN.md) is the contract for what is being built now.

## How we choose what comes next

1. **Accuracy first.** Does it make the plan → review → apply loop more trustworthy?
   A feature that makes the edit better beats a feature that only looks flashy.
2. **Local by default.** It should work with local models and local files. Anything that
   sends data away must be an explicit choice.
3. **Small enough to test.** We prefer something we can ship, explain and test in one
   milestone over a big half-finished rewrite.
4. **Asked for by users.** Issues with real examples count a lot.

## What v0.1 already does

Local transcription, prompt-to-plan via a local or OpenAI-compatible model, a real
editable timeline (trim, split, reorder, speed, volume, colour, fade-in), burned-in
captions plus SRT, skills, MP4 export, setup and doctor, and the test suite.
See the [README](../README.md) and [CHANGELOG](../CHANGELOG.md) for the full list.

## v0.2 — *See and shape* (next)

These are the first candidates; expect the list to change as the v0.1 evaluation grows.

| Idea | Why it matters | Shape in v0.1 | What v0.2 would add |
|---|---|---|---|
| **Frame-level vision** | The planner only knows text. It cannot tell a wide shot from a close-up or see an on-screen demo. | Prompt/plan format is text-only; `fit` and `color_preset` give some visual intent. | Sample a few frames, ask a vision model a small set of questions (with timestamps), and feed answers into the plan. Only with a vision-capable provider and explicit opt-in. |
| **Crossfade and richer transitions** | A fade-in on every clip is basic; real edits need transitions between shots. | `transition_in` supports `none` and `fade`. | Crossfade/xfade (a short overlap between clips) and a short list of extra transition types. Needs the render graph to handle overlaps. |
| **Keyframes** | Colour and volume changes that move over time (for example a dip to black or a volume ramp). | One fixed colour grade and volume per clip. | Optional keyframe lists for brightness, saturation, volume and opacity; still compiled to FFmpeg filters. |
| **Proxy preview** | Long sources make the browser preview slow to scrub. | The preview uses the source video files directly. | Build small local proxies for preview, keep the real sources for export. The project JSON stays the single source of truth. |
| **Preview/export parity** | What you see should match what you get. | Preview uses the browser and source files; export is always FFmpeg. | A clearer preview of aspect crop, captions and speed, or a low-res render preview from the same filter graph. |

## v0.3 — *Story and sound* (after v0.2)

- **B-roll and overlays** — a second video track for cutaways, picture-in-picture and simple text layers.
- **Motion graphics** — animated titles, lower-thirds and moving text, built from templates rather than free-form code.
- **Music and ducking** — an audio track under the video with automatic ducking when someone speaks.
- **Audio-only timelines and image clips** — podcast edits and still-image slideshows. v0.1 only puts video assets on the timeline.
- **Better colour** — LUTs and curves beyond the simple preset + brightness/contrast/saturation controls.
- **Multi-track editing** — the sequential single track in v0.1 is a deliberate simplification. v0.3 is where tracks, gaps and overlapping clips would land.

## Later / exploring

- **Agent action replay with an animated cursor** — show what the assistant did, step by step, in the UI (for example: loaded a skill, chose lines 4–9, set aspect to vertical).
- **Reusable edit recipes** — save a prompt + skill set + format hints as a named recipe for repeatable shows.
- **Batch export** — render several aspect ratios or versions from one timeline.
- **Skill sharing and packs** — import/export a set of Markdown skills; maybe a community gallery.
- **More languages in the UI** — the transcript side already handles many languages; the interface is English-only today.
- **Linux and macOS setup scripts** — the Python app should run anywhere Python + FFmpeg run; the one-command setup scripts are Windows-first.

## Not planned for now

- Accounts, cloud sync, team spaces or telemetry.
- Uploading video or audio to a website as part of the normal flow. Cloud planners are opt-in and receive text, not media.
- A fully automatic, unreviewed "make it go viral" button. v0.1 is **plan → review → apply → export**, and that stays.
- Full non-linear editor parity (compositing, masks, complex animation) — that is a different kind of tool.
- Character-level motion graphics in v0.2.

## How to suggest something

Open a GitHub issue with the label **roadmap idea** and tell us: what you are trying to edit,
what MochiCut does today, and what you wish it did. A small screenshot or transcript example
helps more than a long wish list. If you want to build it, read [CONTRIBUTING.md](../CONTRIBUTING.md)
and start with a short issue or discussion so we can agree on the shape first.
