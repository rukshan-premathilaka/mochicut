# MochiCut data model

> v0.1.0 · 2026-12-21 · the JSON shapes behind a project. For how the pieces fit, see
> [ARCHITECTURE.md](ARCHITECTURE.md); for the code that defines the fields, see
> `src/mochicut/models.py`.

Everything MochiCut knows about an edit lives in plain JSON plus the files it points at:
no database, no hidden state. That makes a project easy to inspect, copy, back up or
script. This page is the reference for those shapes.

## On disk

```
data/                                  git-ignored runtime folder (MOCHICUT_DATA_DIR)
├─ config.json                         settings, including the API key (see MODELS.md)
├─ projects/<project_id>/
│  ├─ project.json                     the Project object — the single source of truth
│  ├─ transcripts/<media_id>.json      one cached Whisper transcript per video
│  ├─ plan_attempt_<n>.txt             raw reply of planner call n (1–5), for debugging
│  ├─ last_captions.ass                copy of the latest export's captions
│  └─ last_captions.srt                copy of the latest export's captions
├─ media/<project_id>/<uid>_<name>     copied source files (uid = 10 random hex chars)
├─ exports/<project_id>/<timestamp>.mp4 rendered videos
└─ skills/<skill_id>/SKILL.md           user skills (built-ins live in the repo's skills/)
```

`MOCHICUT_DATA_DIR` (and `MOCHICUT_MODELS_DIR` for `models/`) override the default
folders, which is how the tests keep a clean data directory.

## Conventions

- **IDs** are generated strings: `p_` + 10 hex chars for projects, `m_` + 10 hex chars for
  media, `c_` + 10 hex chars for clips (for example `c_7d1e4b9a20`). Treat them as opaque.
- **Timestamps** are ISO 8601 in UTC with seconds, e.g. `2026-12-21T10:17:52+00:00`.
  `save_project()` bumps `updated_at` on every save.
- **Times are seconds** (floats). Source in/out points and plan line timings are rounded
  to milliseconds where they are recorded.
- **Media paths** in the JSON are POSIX-style paths relative to `data/` (for example
  `media/p_4f2a9c1b7e/9c0ffee123_three-tips.mp4`). Never absolute paths.
- **Export `filename`** is a plain file name inside `data/exports/<project_id>/`.
- v0.1 project files have no `schema_version` field. Shape changes are noted in
  [CHANGELOG.md](../CHANGELOG.md); this page always describes the current build.

## Project

Saved at `data/projects/<id>/project.json`. A project owns its media assets, timeline
clips, last plan, activity log and export history.

| Field | Type | Default | Notes |
|---|---|---|---|
| `id` | string | `p_` + 10 hex | Generated on create. |
| `name` | string | `"Untitled"` | Cut to 80 characters when created/renamed. |
| `created_at` | datetime string | now (UTC) | ISO 8601, seconds. |
| `updated_at` | datetime string | now (UTC) | Set by `store.save_project()`. |
| `aspect` | `"original"` \| `"vertical"` \| `"landscape"` \| `"square"` | `"original"` | Shape of the export. Unknown values fall back to `original`. |
| `fit` | `"auto"` \| `"contain"` \| `"cover"` | `"auto"` | How source video fills the output frame. See [Fit](#fit-and-output-size). |
| `width` | int \| null | `null` | Optional explicit output width. Overrides the aspect preset when both `width` and `height` are set. |
| `height` | int \| null | `null` | Optional explicit output height. |
| `fps` | number \| null | `null` | Optional output fps. `null` = first clip's source fps, else 30. Clamped to 1–60. |
| `captions` | object | `{enabled: false, style: "plain"}` | `enabled`: burn captions in. `style`: `"plain"` or `"bold"`. |
| `media` | MediaAsset[] | `[]` | Imported assets (video, audio, image, subtitle, other). |
| `clips` | Clip[] | `[]` | The timeline, in output order. |
| `loaded_skills` | string[] | `[]` | Skill ids the user explicitly loaded for this project. |
| `last_plan` | object \| null | `null` | The last validated plan. Does not change the timeline until you apply it. |
| `activity` | Activity[] | `[]` | Recent what-happened log; newest last, capped at 300 entries. |
| `exports` | ExportRecord[] | `[]` | Completed renders, newest last. |

`Project` also exposes two helpers used by the app: `total_duration()` (sum of clip
output durations, rounded to 3 decimals) and `media_by_id()` / `clip_by_id()` lookups.

### Example project.json

```json
{
  "id": "p_4f2a9c1b7e",
  "name": "Three tips — vertical cut",
  "created_at": "2026-12-21T10:02:11+00:00",
  "updated_at": "2026-12-21T10:18:42+00:00",
  "aspect": "vertical",
  "fit": "cover",
  "width": null,
  "height": null,
  "fps": null,
  "captions": { "enabled": true, "style": "plain" },
  "media": [
    {
      "id": "m_a1b2c3d4e5",
      "name": "three-tips.mp4",
      "path": "media/p_4f2a9c1b7e/9c0ffee123_three-tips.mp4",
      "kind": "video",
      "duration": 38.24,
      "width": 1920,
      "height": 1080,
      "fps": 30.0,
      "has_audio": true,
      "bytes": 48291883,
      "created_at": "2026-12-21T10:03:00+00:00"
    }
  ],
  "clips": [
    {
      "id": "c_7d1e4b9a20",
      "media_id": "m_a1b2c3d4e5",
      "start": 8.52,
      "end": 15.87,
      "speed": 1.0,
      "volume": 1.0,
      "color": { "preset": "warm", "brightness": 0.02, "contrast": 1.04, "saturation": 1.12 },
      "transition_in": { "type": "fade", "duration": 0.4 }
    },
    {
      "id": "c_2f8c0d5e11",
      "media_id": "m_a1b2c3d4e5",
      "start": 21.3,
      "end": 31.05,
      "speed": 1.0,
      "volume": 1.0,
      "color": { "preset": "warm", "brightness": 0.02, "contrast": 1.04, "saturation": 1.12 },
      "transition_in": { "type": "none", "duration": 0.4 }
    }
  ],
  "loaded_skills": ["short-form-reel"],
  "last_plan": null,
  "activity": [
    {
      "ts": "2026-12-21T10:17:52+00:00",
      "kind": "plan",
      "message": "Plan ready: “Three tips for better videos” — 2 cut(s), 17.1s",
      "data": { "total_duration": 17.1, "segments": 2, "skills": ["short-form-reel"] }
    }
  ],
  "exports": [
    {
      "filename": "20261221_101842.mp4",
      "created_at": "2026-12-21T10:18:42+00:00",
      "duration": 17.1,
      "width": 1080,
      "height": 1920,
      "bytes": 14283911
    }
  ]
}
```

## CaptionSettings

`project.captions` — whether captions are burned in and which style to use.

| Field | Type | Default | Notes |
|---|---|---|---|
| `enabled` | bool | `false` | When true, export burns captions into the video. |
| `style` | `"plain"` \| `"bold"` | `"plain"` | ASS caption style. `bold` uses a slightly larger font size. |

Caption text is built at export time from the kept word timings (see
[Captions and SRT](#captions-and-srt)); the chunks themselves are not stored in the
project. `captions.srt` and `captions.ass` from the latest export are copied to
`data/projects/<id>/last_captions.srt` and `last_captions.ass`.

## MediaAsset

One imported file. Import **copies** the file into `data/media/<project_id>/` with a
10-hex-character random prefix, so later moves of the original do not break the project.

| Field | Type | Default | Notes |
|---|---|---|---|
| `id` | string | `m_` + 10 hex | Generated. |
| `name` | string | — | Display name, usually the original file name (sanitised on upload). |
| `path` | string | — | Path relative to the data directory, POSIX-style, e.g. `media/<pid>/<uid>_<name>`. |
| `kind` | `"video"` \| `"audio"` \| `"image"` \| `"subtitle"` \| `"other"` | `"video"` | Decided by extension, then by ffprobe for real media. **Only `video` assets can go on the v0.1 timeline.** |
| `duration` | number (s) | `0.0` | From ffprobe, rounded to 3 decimals. |
| `width`, `height` | int (px) | `0` | From ffprobe. Rotation of 90°/270° is applied, so these are display dimensions. |
| `fps` | number | `0.0` | From ffprobe for video; `0` for non-video. Invalid video values become 30. |
| `has_audio` | bool | `false` | True when the file has an audio stream. |
| `bytes` | int | `0` | File size. |
| `created_at` | datetime string | now (UTC) | When the asset was imported. |

Notes:

- Subtitle files (`.srt`, `.vtt`, `.ass`, `.ssa`) are kept as `kind: "subtitle"`; other
  audio/image files are imported as their own kind. They are visible in the media list but
  v0.1 can only put `video` on the timeline.
- A file that ffprobe cannot read is still imported (kind from its extension, or `other`) —
  you can remove it from the media panel.
- Deleting a media asset also deletes its clips and its cached transcript JSON.
- Uploads are limited by `limits.max_upload_mb` (default 8000 MB) and return HTTP 413
  when too big. Names are sanitised (see [SECURITY.md](SECURITY.md)).

## Clip

One slice of one source video, at one position on the sequential timeline.

| Field | Type | Default | Limits / notes |
|---|---|---|---|
| `id` | string | `c_` + 10 hex | New id for each clip. Duplicate/split create new ids. |
| `media_id` | string | — | Must point at a `video` asset in `project.media`. |
| `start` | number (s) | `0.0` | Source in-point, ≥ 0, inclusive. |
| `end` | number (s) | `1.0` | Source out-point (exclusive). Must be greater than `start`; clamped to the media duration when added. |
| `speed` | number | `1.0` | 0.25–4.0 (values outside are clamped). |
| `volume` | number | `1.0` | 0.0–2.0 (0 = muted, 1 = original). |
| `color` | ColorGrade | see below | Per-clip grade. |
| `transition_in` | Transition | `{type: "none", duration: 0.4}` | Fade-in at the start of the clip. |

### ColorGrade

| Field | Type | Default | Range | Notes |
|---|---|---|---|---|
| `preset` | string | `"none"` | — | Label from the plan's `color_preset` (`none`, `warm`, `cool`, `cinematic`, `vivid`, `bright`, `bw`, `faded`). |
| `brightness` | number | `0.0` | −0.5 – 0.5 | Maps to FFmpeg `eq=brightness`. |
| `contrast` | number | `1.0` | 0.5 – 2.0 | Maps to `eq=contrast`. |
| `saturation` | number | `1.0` | 0.0 – 2.0 | Maps to `eq=saturation` (0 = black and white). |

The numeric values are what get rendered. Applying a plan's `color_preset` fills them from
the preset table below. If all three are at their defaults, no colour filter is added.

| Preset | brightness | contrast | saturation |
|---|---|---|---|
| `none` | 0.0 | 1.0 | 1.0 |
| `warm` | 0.02 | 1.04 | 1.12 |
| `cool` | −0.02 | 1.04 | 1.03 |
| `cinematic` | −0.03 | 1.15 | 0.90 |
| `vivid` | 0.0 | 1.08 | 1.35 |
| `bright` | 0.07 | 1.02 | 1.05 |
| `bw` | 0.0 | 1.10 | 0.0 |
| `faded` | 0.04 | 0.92 | 0.82 |

### Transition

| Field | Type | Default | Notes |
|---|---|---|---|
| `type` | `"none"` \| `"fade"` | `"none"` | v0.1 only has a fade-in. Unknown values become `none`. |
| `duration` | number (s) | `0.4` | 0.05–3.0. At render time it is capped to 60% of the clip's output duration (and at least 0.05 s). |

A `fade` fades the picture in from black; if the source has audio, the clip's audio fades in
over the same time. The first clip may also have a fade — it is not special-cased.

### Output duration

A clip's duration **on the output timeline** (its `out_duration`) is:

```
output cut duration = (end - start) / speed
```

Example: `start: 8.52`, `end: 15.87`, `speed: 2.0` → `(15.87 − 8.52) / 2.0 = 3.675 s`.
At `speed: 1.0` it is 7.35 s. The whole timeline is the sum of these durations in clip
order — there are no gaps or overlapping tracks in v0.1.

`Project.total_duration()` and `timeline.total_duration()` round the sum to 3 decimals. A
plan's `total_duration` is the same sum rounded to 2 decimals, so tiny rounding
differences (≤ 0.01 s) between a plan and the timeline are normal.

### Editing operations and their rules

`timeline.py` implements the pure maths (no ffmpeg, no LLM):

| Operation | Rule |
|---|---|
| `add_clip` | `end` defaults to the media duration; values past the source are clamped; start must be < end. |
| `remove_clip` | Removes one clip; the rest move up. |
| `move_clip` / `reorder_clips` | Change the order of `clips`; order *is* the output order. |
| `duplicate_clip` | Deep-copies a clip directly after the original with a new `id`. |
| `split_clip` | Splits at a source time; both halves keep the same settings, the right half gets `transition_in.type = "none"` and a new id. Refused if within **0.08 s** of either edge. |
| `split_at_timeline` | Finds the clip under an output-time playhead and converts to source time with `start + local × speed`. |
| `locate(project, t)` | Maps an output time to `(clip_index, seconds_into_clip)`; the exact end of the timeline maps to the end of the last clip. |

The API's `PATCH /api/projects/{id}` accepts a full `clips` array and validates each clip:
unique ids, known media, media kind `video`, source end within the media duration (with
0.08 s tolerance, then clamped), and at least 0.05 s long. It replaces the whole array.

## Fit and output size

`timeline.resolve_output(project)` returns `(width, height, fps)`:

| Setting | Output size |
|---|---|
| `aspect: "vertical"` | 1080 × 1920 |
| `aspect: "square"` | 1080 × 1080 |
| `aspect: "landscape"` | 1920 × 1080 |
| `aspect: "original"` | First clip's source size (or first video asset), scaled down so the long side is at most 1920. Fallback 1920 × 1080. |

`project.width` **and** `project.height` (both non-null) override the preset. Width and
height are then forced to even numbers (rounded down) so H.264 is happy. `project.fps`
overrides the frame rate; otherwise the first clip's source fps is used, else 30. FPS is
clamped to 1–60.

**Fit** controls how each source is placed into that frame:

| `fit` | Behaviour |
|---|---|
| `contain` | Scale to fit, pad with black bars if needed. Nothing is cropped. |
| `cover` | Scale to fill, crop the overflow (centred). No bars. |
| `auto` (default) | `contain` for `aspect: original` or when the source/format ratio is close (difference < 0.08); otherwise `cover`. |

The planner may set `fit`; plain words like "no crop" or "no black bars" set it via
format hints ([ACCURACY.md](ACCURACY.md)).

## Activity

`project.activity` is the friendly what-happened log shown in the UI. Newest entries are
last; the list is trimmed to the newest **300** entries whenever it is added to.

| Field | Type | Notes |
|---|---|---|
| `ts` | datetime string | UTC, seconds. |
| `kind` | string | `info` \| `media` \| `transcribe` \| `skill` \| `plan` \| `apply` \| `export` \| `error`. |
| `message` | string | Human-readable one-liner. |
| `data` | object | Optional structured extras (counts, ids, skills, duration…). Free-form; `{}` by default. |

Example: `{"ts": "2026-12-21T10:17:52+00:00", "kind": "skill", "message": "Loaded skill(s): short-form-reel", "data": {"skills": ["short-form-reel"], "source": "auto"}}`

## ExportRecord

Appended to `project.exports` when a render finishes. The file itself is
`data/exports/<project_id>/<filename>`.

| Field | Type | Notes |
|---|---|---|
| `filename` | string | `<YYYYMMDD_HHMMSS>.mp4`, local time of the export. |
| `created_at` | datetime string | UTC, seconds. |
| `duration` | number (s) | From ffprobe on the finished MP4. |
| `width`, `height` | int | From ffprobe; should match `resolved_output`. |
| `bytes` | int | File size. |

Failed renders do not add an export record; the error becomes an `error` activity
entry. After a successful export, `last_captions.ass` and `last_captions.srt` are copied
into the project folder (when captions were produced).

## last_plan

`project.last_plan` is the last validated plan, produced by `planner.plan_edit()` and
stored as-is (`dict`) in the project. A plan is a **proposal**: storing it changes
nothing on the timeline. `POST /api/projects/{id}/plan/apply` turns it into clips,
aspect, fit, colour and caption settings.

| Field | Type | Notes |
|---|---|---|
| `title` | string | Max 140 chars. |
| `summary` | string | Max 600 chars. |
| `checklist` | string[] | Up to 20 items, each max 200 chars. |
| `skills_used` | string[] | Skill ids whose instructions were active for this plan. |
| `aspect` | enum | `original` \| `vertical` \| `landscape` \| `square`. |
| `captions` | bool | Whether captions should be on after apply. |
| `fit` | enum | `auto` \| `contain` \| `cover`. |
| `color_preset` | enum | `none` \| `warm` \| `cool` \| `cinematic` \| `vivid` \| `bright` \| `bw` \| `faded`. |
| `segments` | PlanSegment[] | The cuts, in order. At least one. |
| `total_duration` | number (s) | Sum of `(end − start) / speed`, rounded to 2 decimals. |
| `prompt` | string | The exact prompt the plan was made from. |
| `created_at` | datetime string | UTC. |
| `model` | string | Model that produced the plan, e.g. `qwen3:4b`. |
| `provider` | string | `ollama` or `openai`. |

### PlanSegment

| Field | Type | Notes |
|---|---|---|
| `from_line` | int | First transcript line id to keep (1-based, global). |
| `to_line` | int | Last line id to keep, inclusive. Same source video as `from_line`. |
| `media_id` | string | Filled in by MochiCut from the line's source. |
| `start` | number (s) | Filled in by MochiCut: the first line's start in its source. |
| `end` | number (s) | Filled in by MochiCut: the last line's end in its source. |
| `speed` | number | Optional in the model reply; default 1.0; clamped to 0.25–4.0. |
| `transition_in` | object | Optional in the reply; `{type: "none"|"fade", duration: 0.05–3.0}`. Default `{type: "none", duration: 0.4}`. A bare string like `"fade"` is also accepted. |

Ranges must be within the numbered lines and on one source video; ranges shorter than
**0.4 s** are skipped. If `from_line` > `to_line` the two are swapped. Touching (or
slightly overlapping) segments on the same video with the same speed and no transition on
the later one are merged (within 0.05 s). If any segment was skipped or adjusted, MochiCut
shows the model the issues and asks for a corrected complete plan while calls remain; the
last usable plan (with the bad segments removed) is kept as a fallback. See
[ACCURACY.md](ACCURACY.md) for what the model is asked to return.

The raw reply of each planner call is saved beside the project as
`data/projects/<project_id>/plan_attempt_<n>.txt` (n = 1–5). These files are a debugging
aid for "what did the model actually say?"; they may contain transcript text, so treat them
like the transcript. A later plan that makes the same number of calls overwrites them; a
shorter run can leave older higher-numbered attempts behind.

### Example last_plan

```json
{
  "title": "Three tips for better videos",
  "summary": "Kept all three tips, removed the intro and outro, captions on.",
  "checklist": ["vertical 9:16", "keep all three tips", "remove intro and outro", "add captions"],
  "skills_used": ["short-form-reel"],
  "aspect": "vertical",
  "captions": true,
  "fit": "cover",
  "color_preset": "warm",
  "segments": [
    {
      "from_line": 3,
      "to_line": 6,
      "media_id": "m_a1b2c3d4e5",
      "start": 8.52,
      "end": 15.87,
      "speed": 1.0,
      "transition_in": { "type": "fade", "duration": 0.4 }
    },
    {
      "from_line": 8,
      "to_line": 12,
      "media_id": "m_a1b2c3d4e5",
      "start": 21.3,
      "end": 31.05,
      "speed": 1.0,
      "transition_in": { "type": "none", "duration": 0.4 }
    }
  ],
  "total_duration": 17.1,
  "prompt": "Make a 30-second vertical video for TikTok. Keep only the three tips and their explanations. Remove intro and outro. Add captions.",
  "created_at": "2026-12-21T10:17:52+00:00",
  "model": "qwen3:4b",
  "provider": "ollama"
}
```

### What the model returns vs what is stored

The model is asked for `title`, `summary`, `checklist`, `use_skills`, `aspect`,
`captions`, `fit`, optional `color_preset`, and `segments` whose items contain
`from_line`, `to_line` and optional `speed` / `transition_in`. It is **not** asked for
seconds, `media_id` or `total_duration` — MochiCut fills those from the transcript lines.
`use_skills` is a request from the model (see [SKILLS.md](SKILLS.md)); the saved plan
records what was actually loaded in `skills_used` and does not keep the raw `use_skills`.

### What Apply does

`planner.apply_plan()` then:

1. Replaces `project.clips` with one new `Clip` per plan segment (old clips are discarded;
   segments under 0.3 s would be skipped).
2. Copies `speed` and `transition_in` from each segment; `volume` stays at 1.0.
3. Sets every clip's `color` from the plan's `color_preset` using the preset table.
4. Sets `project.aspect`, `project.fit`, and `project.captions.enabled`. The caption
   `style` is left as it was (plain unless you changed it). `width`, `height`, `fps` and
   `loaded_skills` are not touched.
5. Adds an `apply` activity entry and saves the project. `last_plan` is kept for reference.

Because segments carry their own `media_id`, `start` and `end`, applying a stored plan
does not depend on the current line numbering. If you add media or re-transcribe after
planning, make a fresh plan instead of applying an old one.

## Transcript JSON and numbered lines

Each transcribed video gets `data/projects/<project_id>/transcripts/<media_id>.json`
(written by `transcript.save_transcript()`):

| Field | Type | Notes |
|---|---|---|
| `source` | string | Path of the copied media file that was transcribed. |
| `source_name` | string | File name of that copy. |
| `duration` | number (s) | Audio duration reported by Whisper. |
| `language` | string \| null | Detected (or forced) language code, e.g. `en`. |
| `language_probability` | number | 0–1. |
| `model` | string | Whisper model name, default `small`. |
| `device`, `compute_type` | string | What actually ran, e.g. `cpu` / `int8` or `cuda` / `float16`. |
| `created_at` | datetime string | UTC. |
| `speech_seconds` | number (s) | Sum of segment durations. |
| `segments` | array | `{start, end, text, words}` — see below. |

Each `words` item is `{"text": "hello", "start": 1.02, "end": 1.31, "prob": 0.97}`
(times in source seconds, rounded to 3 decimals). If word timings are missing for a
segment, its `text` is treated as one word entry with the segment's start/end.

```json
{
  "source": "C:/mochicut/data/media/p_4f2a9c1b7e/9c0ffee123_three-tips.mp4",
  "source_name": "9c0ffee123_three-tips.mp4",
  "duration": 38.24,
  "language": "en",
  "language_probability": 0.99,
  "model": "small",
  "device": "cpu",
  "compute_type": "int8",
  "created_at": "2026-12-21T10:05:30+00:00",
  "speech_seconds": 36.2,
  "segments": [
    {
      "start": 0.0,
      "end": 3.84,
      "text": "Hi everyone, today I want to share three tips for better videos.",
      "words": [
        { "text": "Hi", "start": 0.0, "end": 0.22, "prob": 0.97 },
        { "text": "everyone,", "start": 0.24, "end": 0.71, "prob": 0.98 }
      ]
    }
  ]
}
```

(The `words` array above is shortened for readability; a real transcript lists every word.)

### Numbered lines

`transcript.build_lines()` turns the cached transcripts of all video media into
**sentence-sized, globally numbered lines**. They are derived on demand (the UI calls
`GET /api/projects/{id}/transcript`); v0.1 does not store a separate lines file. Each
line is:

| Field | Type | Notes |
|---|---|---|
| `id` | int | 1-based, global across all sources (the `L` number in the prompt). |
| `media_id` | string | Which video the line came from. |
| `start`, `end` | number (s) | First word's start / last word's end, in the source video. |
| `text` | string | The line's words joined with spaces. |

Lines are added to in the order of `project.media`. A new line starts when there is a
silence gap of more than 1.2 s, after sentence-ending punctuation (`.`, `?`, `!`, `…`),
after 16 words, or after 8.0 s — whichever comes first. The planner sees one row per
line:

```
L3 | three-tips.mp4 | 8.52-15.87 | The first tip is to start with a strong hook.
```

The prompt only includes lines that fit in `limits.transcript_chars` (default **18,000**
characters). If some lines are left out, the prompt says so and tells the model to plan
only from the shown lines. Media without a transcript are not represented; planning
needs at least one transcript line. Line numbers are recomputed from the current
transcripts, so re-plan after changing them.

## Validation and limits at a glance

| What | Limit | Where |
|---|---|---|
| Project name | 80 characters | `server.PATCH`, `store.create_project` |
| Upload size | `limits.max_upload_mb` (8000) | `server.upload_media` → HTTP 413 |
| Source in/out | `0 ≤ start < end`; end clamped to media duration | `models.Clip`, `timeline.add_clip` |
| Speed | 0.25–4.0 (clamped) | `models.Clip` |
| Volume | 0.0–2.0 (clamped) | `models.Clip` |
| Brightness / contrast / saturation | −0.5–0.5 / 0.5–2.0 / 0.0–2.0 (clamped) | `models.ColorGrade` |
| Transition | type `none` or `fade`; duration 0.05–3.0 s | `models.Transition` |
| Rendered fade length | at most 60% of clip output duration (≥ 0.05 s) | `render.build_filtergraph` |
| Split point | at least 0.08 s from each edge | `timeline.split_clip` |
| API clip edit | at least 0.05 s; end ≤ media duration + 0.08 s | `server.PATCH` |
| Plan segment | at least 0.4 s, valid line ids, same video | `planner.normalize_plan` |
| Apply segment | shorter than 0.3 s is skipped | `planner.apply_plan` |
| Prompt budget | 18,000 chars of transcript lines | `limits.transcript_chars` |
| Planner calls per run | 5 (including skill requests and repair retries) | `planner.plan_edit` |
| Activity log | newest 300 entries | `store.add_activity` |
| Output dimensions | even numbers; long side of `original` ≤ 1920 | `timeline.resolve_output` |
| Output fps | 1–60 | `timeline.resolve_output` |

Field validators **clamp** out-of-range numbers (they do not reject the project). Bad
ranges, unknown media or wrong kinds are rejected with a readable error. The Plan's 0.4 s
minimum is a different check from the timeline's 0.08 s split guard.

## What the API adds (not saved)

`GET /api/projects/{id}` and the write endpoints return the saved `Project` plus a few
computed helpers (`project_payload()` in `server.py`):

| Added field | Meaning |
|---|---|
| `media[].has_transcript` | Whether a cached transcript JSON exists for that asset. |
| `duration` | `project.total_duration()`. |
| `timeline_ranges` | `[[start, end], …]` per clip on the output timeline. |
| `resolved_output` | `{width, height, fps}` that export would use. |
| `exports[].url` | `/api/projects/{id}/exports/<filename>` download URL. |

`GET /api/projects` returns lighter summaries: `id`, `name`, `created_at`, `updated_at`,
`clip_count`, `media_count`, `duration`, `aspect`. None of these computed fields are
written to `project.json`.

## Editing a project by hand

- Prefer the UI or the HTTP API. They run the validators and keep files consistent.
- If you do edit `project.json`, stop the server or reload the project afterwards (the
  server reads the file per request, so it picks up changes on the next call).
- Keep a copy first. A malformed JSON file makes the project fail to load; the list endpoint
  skips folders it cannot parse.
- Keep `media[].path` relative to `data/` and leave imported files in place.
- Clips must come before anything that points at them: deleting media or a transcript
  the plan relies on can make **Apply** fail with a friendly message; re-plan instead.
