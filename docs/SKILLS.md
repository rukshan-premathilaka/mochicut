# MochiCut skills

> v0.1.0 · 2026-12-21 · Markdown playbooks the planner can load.

Skills are small, plain-English editing playbooks. They live as `SKILL.md` files and are
fed to the planner as **prompt text** — never executed. A skill can explain how to choose
lines, which plan settings to set and what to check before answering; it cannot add new
actions, run code or see video frames. MochiCut still validates the model's reply.

Built-in playbooks are in [`skills/`](../skills) and there is a short companion guide in
[skills/README.md](../skills/README.md). This page is the reference: format, matching,
the planning flow and how to write your own.

## Built-in skills

| Skill id | What it is for | Trigger examples |
|---|---|---|
| `short-form-reel` | Turn a longer video into a punchy vertical short for TikTok, Reels or YouTube Shorts. | tiktok, reels, shorts, vertical, short-form, 9:16 |
| `clean-talking-head` | Tighten a talking-head, tutorial or YouTube video: remove pauses, filler, retakes, intros and outros. | talking head, clean, filler, pauses, retake, fluff, um, silence |
| `captions` | Turn on clean burned-in captions and keep lines caption-friendly. | captions, subtitles, srt, text on screen, burn in, muted, accessibility |
| `highlight-reel` | Pick the strongest self-contained moments from one long video or several clips. | highlight, best moments, montage, compilation, recap, several clips |
| `speed-control` | Slow motion, speed-ups, timelapse and light pace changes on chosen lines. | speed, slow motion, fast forward, timelapse, 2x, 0.5x, pacing |
| `color-mood` | Choose one colour preset for a mood (warm, cool, cinematic, black-and-white…). | colour, grade, mood, warm, cool, cinematic, vivid, black and white, faded |
| `podcast-clip` | Pull one self-contained quote, answer or exchange from a podcast or interview. | podcast, interview, guest, quote, conversation, episode, host |

Those are trigger *examples*; each skill file lists its full trigger set. Each built-in
body is roughly 30–60 lines: when to use it, how to choose lines, what to set, a JSON
example and a short checklist.

## How a planning run uses skills

1. **Catalogue.** `skills.list_skills()` loads built-in skills (`skills/<id>/SKILL.md`),
   then user skills (`data/skills/<id>/SKILL.md`). Built-ins come first; a user skill whose
   id matches a built-in is ignored. The planner sees the catalogue as
   `- <id>: <description> (triggers: <triggers>)`.
2. **Active set.** Before the model is called, MochiCut starts with the project's
   `loaded_skills` (the ones you clicked **Load** on) and adds keyword matches from
   `skills.match_skills(prompt)`. Unknown ids are ignored and duplicates removed. The
   full text of every active skill is placed in the prompt under **ACTIVE SKILLS — follow
   these instructions**.
3. **The model may ask for more.** It can reply with a skill-only JSON object:
   `{"use_skills": ["short-form-reel"]}` and no `segments`. Valid, not-yet-active ids
   are added to the active set; their instructions are appended to the conversation and
   the model is asked to return the complete plan again. The final answer should have
   `"use_skills": []`.
4. **Final plan.** When the reply contains `segments`, it is validated. The list of skills
   that were actually active is saved as `skills_used` in `project.last_plan` (and shown
   in the UI). An id merely listed in a plan that has segments does not load anything.
5. **Apply.** Skills have no direct effect on the timeline. Only the validated plan's
   fields (`aspect`, `captions`, `fit`, `color_preset`, segments and their `speed` /
   `transition_in`) change the project, and only when you click **Apply to timeline**.

One **Ask Mochi** run can call the model up to **five** times in total — for example a
skill request plus the final plan, plus JSON-correction or plan-repair retries. Network
or provider errors are reported straight away instead of being retried.

An auto-match or a loaded skill does not guarantee the plan follows it. You can see
`skills_used` in the plan review; if the plan ignored the skill, unload it or make the
prompt more explicit.

## SKILL.md format

One folder per skill, one `SKILL.md` inside:

```
skills/<id>/SKILL.md          built-in (part of the repo)
data/skills/<id>/SKILL.md     user skill in your runtime data folder
```

Other files (like a README) are ignored by the loader. The file is a small front matter
block followed by the instructions:

```markdown
---
name: short-form-reel
title: Short-form vertical reel
description: Turn a longer video into a punchy vertical short for TikTok, Reels or YouTube Shorts.
triggers: tiktok, reels, shorts, vertical, short-form, 9:16
version: 0.1.0
author: MochiCut
---

# Short-form vertical reel — playbook

You plan a short vertical video from the transcript alone...
```

### Front matter fields

| Field | Required? | Used for |
|---|---|---|
| `name` | recommended | The skill id. Lower-case letters, digits and hyphens; 2–41 characters, starting with a letter or digit. If missing, the folder name is used. The loader lower-cases it and replaces other characters with hyphens. |
| `title` | optional | Friendly name in the Skills panel and in prompt headings. Defaults to the id in Title Case. |
| `description` | optional | One sentence shown in the catalogue the planner sees. Defaults to `Custom skill: <title>`. |
| `triggers` | optional | Comma-separated words or phrases that auto-activate the skill. `a, b, c` or `[a, b, c]` both work; quotes around items are stripped. |
| `version` | optional | Display metadata; default `0.1.0`. |
| `author` | optional | Display metadata; default `custom`. |

The parser is deliberately tiny, not a full YAML reader: front matter starts with `---`
on the first line, ends at the next line beginning `---`, and each line is `key: value`.
No nested objects, lists or multi-line values. Unknown keys are ignored. The body —
everything after the closing `---` — is sent to the planner **verbatim**. Keep the folder
name and `name` identical; the loader uses `name` as the id.

### What a good skill body contains

- **Ground rules first:** numbered transcript lines only, JSON only, no code or shell
  commands, never invent line ids or timestamps, a range must stay inside one clip.
- **When to use it** — and when a different skill is a better fit.
- **How to choose lines:** what makes a strong opening, what to drop, how many ranges,
  how to reach a target length, how to handle several clips.
- **Output settings:** the exact allowed values for `aspect`, `captions`, `fit`,
  `color_preset`, and when to use optional `speed` or `transition_in`.
- **One realistic JSON example** and a short **before-you-answer checklist**.
- A reminder that the planner **cannot see the footage** — it only has words and timings
  — so it should not claim visual judgements.

Only use the fields from the plan schema: `title`, `summary`, `checklist`, `use_skills`,
`aspect`, `captions`, `fit`, `color_preset`, `segments[{from_line, to_line, speed,
transition_in}]`. Never invent fields like `caption_text`, `brightness`, `music`, `broll`
or `keyframes` — they would be ignored or rejected.

### The plan fields a skill may set

| Plan field | Allowed values | Notes |
|---|---|---|
| `title` | short string | At most 140 characters. |
| `summary` | short string | One sentence; at most 600 characters. |
| `checklist` | list of strings | Up to 20 short items. |
| `use_skills` | list of skill ids | `[]` in the final answer; ids only when requesting an inactive skill. |
| `aspect` | `original`, `vertical`, `landscape`, `square` | vertical = 1080×1920, landscape = 1920×1080, square = 1080×1080. |
| `captions` | `true` / `false` | Burned-in captions; the model never writes caption text. |
| `fit` | `contain`, `cover`, `auto` | `contain` keeps the whole frame (may add bars); `cover` fills it by cropping. |
| `color_preset` | `none`, `warm`, `cool`, `cinematic`, `vivid`, `bright`, `bw`, `faded` | One preset for the whole video; optional (default `none`). |
| `segments` | non-empty list | At least one; up to 20 is the guidance in the prompt. |
| `segments[].speed` | `0.25`–`4.0` | Optional; default `1.0`. Output length = `(end − start) / speed`. |
| `segments[].transition_in` | `{"type": "none"|"fade", "duration": 0.05–3.0}` | Optional; default none / 0.4 s. A fade-in, not a crossfade. |

`from_line` and `to_line` are inclusive **bare numbers** (`3`, not `"L3"`), refer to the
global line ids in the prompt, and must be in the same source video. `total_duration`,
`skills_used`, `media_id`, `start` and `end` are computed by MochiCut — the model must not
write them.

### Prompt keywords beat the model

After the model replies, MochiCut applies deterministic format hints from your prompt and
they **override** the model's `aspect`, `captions`, `fit` and `color_preset` when they
match. Skills should say so and not fight an explicit request: for example "no captions"
always wins over a skill that prefers captions on. See the keyword tables in
[ACCURACY.md](ACCURACY.md).

### Topic and format checklist for a new skill

- Is it about **choosing lines** and/or **plan settings**, rather than a feature the
  planner cannot perform (visual effects, audio edits, translations)?
- Is the body short and scannable? It is sent on every planning call and competes with
  the transcript for context space.
- Are triggers specific enough not to fire on unrelated prompts (for example `clean`
  can appear in "clean audio", not just "clean talking head")?
- Does it handle multiple clips, target lengths, and the no-vision limit?
- Does it end with a JSON example in the exact reply shape and a checklist?

## How trigger matching works

`skills.match_skills(prompt)` runs on the **user's prompt only** (not the transcript, not
other skills):

- Matching is case-insensitive. A trigger matches when it appears as a whole word or
  phrase: the character before and after it must not be a letter or digit. So `warm`
  matches "warm it up" and "warm-toned" but not "swarm"; `9:16` matches "9:16";
  `2x` matches "2x".
- Each matching trigger counts as a hit. Skills are ranked by hit count; at most **6**
  auto-matched skill ids are added (ties break deterministically by id).
- `project.loaded_skills` are always active, whether or not a trigger matches.
- Auto-matched ids are added to the prompt's active skills — they are not written back
  into `project.loaded_skills`.

Examples:

| Prompt | Likely active skills |
|---|---|
| "Make a 30-second vertical TikTok with captions" | `short-form-reel` (tiktok/vertical), `captions` |
| "Clean up the talking head: remove the ums and retakes, no captions" | `clean-talking-head` (clean/talking head/retakes/um) |
| "Give it a warm, cinematic look" | `color-mood` (warm/cinematic) |
| "Speed up the intro to 2x and slow the last tip to 0.5x" | `speed-control` (speed/2x/0.5x) |
| "Pull the best 60-second quote from this podcast" | `podcast-clip`, `highlight-reel` (quote/podcast; best moments may not match) |

## Loading, loading by hand, and user skills

### Loading for a project

- On a skill card, **Load** adds the id to `project.loaded_skills`; unload removes it.
  `POST /api/projects/{id}/skills/load` with `{"skill_id": "captions", "load": true}`
  does the same. The list is saved in `project.json` with the project.
- Loading does not change the timeline or any setting. It only adds the playbook text
  to the planner prompt on the next plan. Unload a skill if it keeps pushing the plan in
  a direction you do not want.

### Adding your own skill

1. **From the UI:** Skills panel → import a `SKILL.md` (text or file). MochiCut parses it
   and saves it to `data/skills/<id>/SKILL.md`.
2. **By hand:** create `data/skills/<your-id>/SKILL.md` with the same format and reload
   the page. No restart is needed — the list is read from disk on each request.

Rules for user skills:

- The `name` (id) must not be the id of a built-in skill. Importing with a built-in id
  is rejected with a message asking you to change `name:`. A hand-placed user skill with
  a built-in id is hidden, because built-ins are listed first.
- Importing again with the same user id replaces that user skill's file.
- User skills can only be deleted from the UI/API (`DELETE /api/skills/<id>`); built-in
  skills cannot be deleted. Deleting a user skill does not edit projects that still list
  its id in `loaded_skills` — the id is simply skipped because it no longer exists.
- If the front matter is missing, the import filename (minus `.md`) becomes the id and a
  default description is used. Front matter is strongly recommended.

### API quick reference

| Method and path | What it does |
|---|---|
| `GET /api/skills` | All skills: `[{id, title, description, triggers, version, author, content, builtin}, …]`. |
| `POST /api/skills/import` | Body `{"markdown": "---\nname: …", "filename": "my-skill.md"}` → `{skill}`. |
| `DELETE /api/skills/{skill_id}` | Delete a user skill; 404 for built-ins. |
| `POST /api/projects/{id}/skills/load` | Body `{"skill_id": "…", "load": true|false}` → updated project. |

## Worked example: a travel montage skill

```markdown
---
name: travel-montage
title: Travel montage
description: Turn holiday or trip footage into an upbeat highlight montage.
triggers: travel, holiday, vacation, trip, montage
version: 0.1.0
author: you
---

# Travel montage — playbook

## Ground rules
- You see only numbered transcript lines (L12 | clip name | 14.20-19.80 | text).
- Choose whole lines with segments: [{"from_line": 3, "to_line": 5, "speed": 1.25}].
- Same clip per range, from_line <= to_line, bare numbers, JSON only.
- You cannot see scenery, so choose by words and timing and say so in summary.

## When to use
- The user asks for a travel montage, holiday highlight or trip recap.

## How to choose lines
- Read every clip. Pick short, vivid moments that work on their own.
- Open with the strongest moment; aim for 30-60 s unless a length is given.
- Keep all ranges inside one clip. Drop filler, logistics and sign-offs.

## Settings
- aspect: vertical for TikTok/Reels/Shorts, otherwise original.
- captions: true for vertical social edits, false unless asked otherwise.
- fit: cover for vertical, contain if the user says no crop.
- color_preset: warm for a sunny holiday look, otherwise none.
- speed: optional 1.25 on a slow setup; otherwise leave 1.0.

## Reply shape
{"title": "…", "summary": "…", "checklist": ["…"], "use_skills": [],
 "aspect": "vertical", "captions": true, "fit": "cover",
 "color_preset": "warm", "segments": [{"from_line": 4, "to_line": 6}]}

## Before you answer
- [ ] Every range is in one clip with real line ids and from <= to.
- [ ] Every requested moment is covered; only whole lines are kept.
- [ ] Settings follow the prompt; the reply is one JSON object.
```

Then import it or drop it in `data/skills/travel-montage/SKILL.md`, reload, and try a
prompt like "Make a 45-second vertical travel montage from these clips with a warm look."
Check the plan's `skills_used` and review the cut list before applying.

## Troubleshooting

| Problem | What to check |
|---|---|
| A skill did not activate automatically | Is one of its triggers in your **prompt** (not just the transcript)? Whole-word match only. Click **Load** to force it on. |
| The wrong skill activated | Tighten its triggers or unload it for this project. Skills from `data/skills/` are easy to edit and re-test. |
| The model ignored an active skill | Smaller models follow playbooks unevenly. Make the requirement explicit in the prompt, load fewer skills, or try a stronger model ([MODELS.md](MODELS.md)). |
| The model listed a skill in `use_skills` with a plan | Only a skill-only reply (no `segments`) triggers loading; the final answer should have `use_skills: []`. |
| Import says the id is taken | Built-in ids cannot be reused. Change `name:` in the front matter. |
| A plan uses a field you invented | Only the schema fields are read. Remove unsupported fields from your skill and point the model at the table above. |

## Safety notes

- Skills are prompt text, not code. MochiCut never executes a skill; the only actions the
  model can propose are validated plan fields, and nothing touches the timeline until
  you press Apply.
- A skill can still steer the model badly (or try prompt injection). Only import skills
  you trust and read the plan before applying it. See [SECURITY.md](SECURITY.md).
- Do not put secrets, personal data or huge transcripts into a skill; its text is sent
  to whichever planner provider you selected, including a cloud provider.
