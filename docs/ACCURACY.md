# Getting accurate edits

> v0.1.0 · 2026-12-21 · practical guide: how the planner chooses cuts, how to phrase your
> prompt, and how to catch mistakes before export.

Short version: **use transcript line numbers, load the right skill, say what to keep and
what to drop, ask for a length, and review the plan before you apply it.** MochiCut is
built so mistakes are visible and cheap to fix, not so a small model is perfect.

## How a plan is made

1. **Transcribe first.** Whisper turns each video's speech into a cached transcript with
   word timings. Numbered, sentence-sized lines are built from it. A video without a
   transcript is not represented in the prompt; planning needs at least one transcript line.
2. **Build the prompt.** MochiCut sends the model your request, source metadata, the
   numbered lines, the skill catalogue and the full text of active skills.
3. **Ask for JSON.** The model returns one JSON object: a title, summary, checklist,
   format choices (aspect/captions/fit and an optional colour preset), and `segments` that
   pick line ranges — optionally with a `speed` and a `transition_in` fade.
4. **Validate and repair.** Line numbers must exist and stay in one video; ranges under
   0.4 s are skipped; touching ranges merge; format values are checked; keyword hints are
   applied. Problems are sent back to the model for a corrected complete plan; if none is
   usable, the last partly valid plan (bad segments removed) is kept as a fallback. One run
   makes at most five model calls, including skill requests.
5. **Review, then Apply.** `last_plan` is saved and shown. Nothing on the timeline changes
   until you press **Apply to timeline**.
6. **Export** runs the same timeline through FFmpeg. Preview and export both come from
   the project JSON, so what you apply is what gets rendered.

### What the planner knows — and does not

| It sees | It does not see |
|---|---|
| Your prompt; source file names, duration, width/height, fps, whether audio exists | Any video frame or image (v0.1 is text-only) |
| Numbered transcript lines with line id, source name, start–end times and text | The actual sound, tone, music, faces, scenery or visual quality |
| The skill catalogue and the full text of active skills | Speaker names, unless the words happen to say them |
| The plan schema and your format words (hints) | Anything after the 18,000-character transcript budget |

So "pick the most beautiful shot" or "where he jumps" cannot be answered visually. The
model may still choose lines by what is said; you can trim to a finer moment by hand after
applying. Requests for caption text edits, translations or per-word cuts are also outside
v0.1: cuts are whole transcript lines only.

## Write a better prompt

A good edit request answers these questions. Copy the template and fill in what matters;
skip lines that do not apply.

```text
Make a [length]-second [vertical|square|landscape] video for [platform].
Goal: [what the video is about / what the viewer should get].
Keep: [the exact parts — e.g. all three tips and the explanation after each].
Remove: [intro, outro, sponsor reads, tangents, retakes, ...].
Order: [keep the original order | put the strongest moment first | ...].
Captions: [on | off].
Look: [warm | cool | cinematic | vivid | bright | black and white | faded | natural].
Speed: [e.g. play the intro at 2x; slow the last tip to 0.5x | leave normal].
Don't change: [e.g. keep every other line; no crop; no fade].
```

### Example prompts that work

- **Short-form reel:**
  > Make a 30-second vertical video for TikTok. Keep only the three tips and their
  > explanations. Remove the intro and outro. Add captions. No crop.
- **Clean talking head:**
  > Clean up this talking-head tutorial. Remove the intro, the false start and the repeated
  > take, but keep every step in order. No captions. Use the original shape.
- **Captions only:**
  > Add captions to this video and keep all the content in order. Don't change the shape or
  > the colour.
- **Look only:**
  > Give it a warm, cinematic look and keep everything else the same.
- **Highlight reel:**
  > Make a 45-second vertical highlight reel from all three clips. Pick the strongest
  > self-contained moments, open with the best one, and add captions.
- **Podcast quote:**
  > Pull a 60-second vertical clip from this podcast about remote work. Keep the
  > question and the full answer, cut the intro and the ad, and add captions.
- **Speed:**
  > Speed up the intro to 2x and slow down the last tip to 0.5x for emphasis. Everything
  > else at normal speed.
- **Colour:**
  > Make this black and white and keep every line in order.

### Prompt tips

- **Say "all" and name the parts.** "Keep only the three tips and their explanations"
  gives the model a checklist to satisfy. "Only the best parts" gives it nothing to count.
- **Beat the length limit in words, not math.** "About 30 seconds" is clear; "shorten to
  30 s by dropping the least important tip" is even clearer. MochiCut does **not** enforce
  a length — `total_duration` is computed and shown, and the model is told to aim within
  about 15%. Check it before applying.
- **Be explicit about captions and shape.** Words like *vertical*, *TikTok*, *no captions*,
  *no crop* and *warm* are also deterministic format hints (below), so they are a
  belt-and-braces way to get the setting you want.
- **"Keep everything else unchanged"** for look-only or caption-only edits, so the model
  does not start trimming content.
- **One request at a time when possible.** If a plan misses the point, reply with a
  narrower request ("keep all three tips, including the explanation after the third")
  rather than piling on more asks.
- **Mention the order only if you care.** By default the prompt asks the model to keep the
  original order unless you say to reorder. A highlight reel may benefit from "open with
  the strongest moment".
- **You cannot ask for** caption text edits, translations, word-level trims, zooms, B-roll,
  music, keyframes or a custom colour grade in v0.1. They are not in the plan schema.

## Deterministic format hints

Small models forget settings. After the model replies, MochiCut scans your prompt for
simple keywords and **overrides** the model's `aspect`, `captions`, `fit` and
`color_preset` when a hint matches. The rules live in `planner.infer_format()`. They do
not touch the segments, speed or transitions.

### Aspect

First match wins, top to bottom:

| Words in the prompt | Result |
|---|---|
| youtube short(s); shorts; short-form; shortform; reel; reels; tiktok; vertical; 9:16 or 9x16; story | `vertical` |
| square; 1:1 or 1x1 | `square` |
| landscape; 16:9 or 16x9; widescreen; horizontal | `landscape` |
| youtube (on its own) | `landscape` |
| none of the above | the model's choice (`original` recommended) |

* "YouTube" alone → landscape; "YouTube Shorts" → vertical (the Shorts rule is checked first).
* "story" makes the video vertical, even in "tell the story of my trip". Say "original"
  or "landscape" explicitly if you mean the shape, or avoid the word.

### Captions

| Words in the prompt | Result |
|---|---|
| `no` / `without` / `do not add` / `don't add` / `remove` / `skip`, then within about 15 characters `caption(s)` or `subtitle(s)` | `false` |
| caption(s), subtitle(s), srt, text on screen, text overlay | `true` |
| none of the above | the model's choice |

So "no captions" wins, "remove subtitles" wins, and "add captions" turns them on. The
caption **style** (plain/bold) is a project/UI setting and never comes from the prompt.

### Fit

| Words in the prompt | Result |
|---|---|
| no / without black bars, bars, letterbox(ing) | `cover` |
| no crop, do not crop, don't crop, full frame, whole frame, black bars, letterbox(ing) | `contain` |
| crop, cropped, fill the frame, fill frame | `cover` |
| none of the above | the model's choice (`auto` recommended) |

`contain` keeps the whole picture (and adds bars if the shapes differ); `cover` fills the
frame and crops the overflow. "No black bars" means `cover`; "black bars are fine" means
`contain`.

### Colour preset

First match wins:

| Words | `color_preset` |
|---|---|
| black and white, black-and-white, grayscale, greyscale, b&w | `bw` |
| cinematic | `cinematic` |
| warm | `warm` |
| cool, cold | `cool` |
| vivid, vibrant | `vivid` |
| bright (also matches "brighten") | `bright` |
| faded, vintage | `faded` |
| none of the above | the model's choice (`none` recommended) |

The preset applies to the whole video (all clips get the preset's brightness, contrast
and saturation values — see [DATA_MODEL.md](DATA_MODEL.md#colorgrade)). If you mention
both *warm* and *cinematic*, the order above picks `cinematic`. "No filter" or "natural"
does not match a hint, so the model is asked for `none`.

### Other plan fields

- `speed` (`0.25`–`4.0`) and `transition_in` (`none` or `fade`) come only from the model, per
  segment. There are no keyword hints for them; say them plainly ("play the intro at 2x",
  "start with a fade-in"). A fade is a fade-in on that clip, not a crossfade.
- The top-level `color_preset` is optional; missing means `none`. Per-segment `speed`
  defaults to 1.0 and `transition_in` to none / 0.4 s.
- If the model returns something invalid, MochiCut falls back safely: unknown aspect →
  `original`, unknown fit → `auto`, unknown preset → `none`, non-boolean captions → false.

## Skills make a difference

Skills are short playbooks that tell the model how to choose lines for a kind of edit.
Loading the right one is often the cheapest accuracy upgrade:

- The prompt's keywords auto-match skills (up to 6), or click **Load** on a skill card.
- The model can ask for another skill with a skill-only `use_skills` reply; MochiCut loads
  it and asks again.
- `last_plan.skills_used` shows what was actually active.

Try `short-form-reel` for TikTok/Reels/Shorts, `clean-talking-head` for removing filler,
`highlight-reel` for the best moments, `podcast-clip` for one quote, `speed-control` for
speed changes, `color-mood` for a look, and `captions` when captions matter. The
[SKILLS.md](SKILLS.md) guide explains matching and how to write your own.

## What the model is asked

The planner's user message has this structure (the system message says to reply with one
valid JSON object only):

```text
USER REQUEST:
<your prompt>

SOURCE VIDEOS:
<file name> | <duration>s | <width>x<height> | <fps> fps | audio: yes|no

TRANSCRIPT LINES (line-id | source | start-end seconds | spoken text):
L1 | clip.mp4 | 0.00-2.40 | ...
L2 | clip.mp4 | 2.40-6.10 | ...
NOTE: Only the first N of M transcript lines fit in the context window. Plan using ONLY
the lines shown above.          <- only when some lines were left out

AVAILABLE SKILLS (id: description — triggers):
- <id>: <description> (triggers: ...)

ACTIVE SKILLS — follow these instructions:
### SKILL: <title> (id: <id>)
<skill body>

HOW TO BUILD THE PLAN
1. Write a checklist of the user's requirements (topic, keep, remove, target length, format).
2. Keep only what was asked for. If the request says 'only the three tips', EVERY one of
   the three tips must be included, and intro/outro/unrelated talk left out.
3. A segment {from_line: X, to_line: Y} keeps every line from X to Y, in order. X and Y
   must be line ids from the SAME source video, with X <= Y.
4. Use as many ranges as you need (usually 1–6, at most 20). Do NOT stop after the first
   match — cover ALL parts of the request.
5. Each line is a complete sentence. Never invent line numbers or write times.
6. Keep the original order unless the request says to reorder.
7. Output length is the sum of (line end - line start) / speed. If a target length is
   given, get close (within about 15%).
8. aspect: original keeps the source shape; vertical = 9:16; square = 1:1; landscape = 16:9.
9. captions: true only when asked, or when a vertical short clearly benefits.
10. fit: contain keeps the whole frame; cover fills the frame by cropping.
11. Optional per-segment speed (0.25–4.0) only for an explicit slow-motion/speed-up ask.
12. Optional transition_in {"type": "fade"} when a fade is wanted; "none" otherwise.
13. Optional color_preset: none, warm, cool, cinematic, vivid, bright, bw, faded.
14. If a skill from the catalogue is clearly needed and not active, put its id in use_skills.
15. Re-read the request and check that every requirement is met.

Reply with ONE JSON object in exactly this shape (no markdown):
{
  "title": "short title for the edited video",
  "summary": "one sentence describing what you kept and why",
  "checklist": ["the requirements you found in the user request"],
  "use_skills": ["id of a skill from the catalog that you need and that is not active yet"],
  "aspect": "original",
  "captions": false,
  "fit": "contain",
  "color_preset": "none",
  "segments": [{"from_line": 3, "to_line": 8, "speed": 1.0, "transition_in": {"type": "none", "duration": 0.4}}]
}
```

`title`, `summary`, `checklist`, `use_skills`, `aspect`, `captions`, `fit`, optional
`color_preset`, and `segments` with `from_line`, `to_line`, optional `speed` and
`transition_in` are the only things the model writes. `start`, `end`, `media_id`,
`total_duration`, `skills_used`, `prompt`, `created_at`, `model` and `provider` are
computed by MochiCut when saving the plan.

## What validation does and does not catch

**It catches:** invalid JSON and fences (it extracts the JSON object); out-of-range or
cross-video line ranges (that segment is skipped with a note, and the model is asked for a
corrected complete plan); reversed line order (swapped); segments under 0.4 s; unknown
format values; out-of-range speed / transition values (clamped); duplicate or short ranges
(merged); a reply with no usable segments (retried; then a friendly error).

**It does not catch:** a valid range that keeps the wrong content, a missed tip, a wrong
total length, a dull opening, or content that does not make sense after a jump. Those are
judgement calls — that is why you review the plan.

Retries happen inside one **Ask Mochi** run: up to five model calls total (skill requests,
JSON corrections and plan repairs). If a plan has some usable segments but also skipped
ones, MochiCut asks for a corrected complete plan while calls remain; the last usable plan
(invalid segments removed) is kept as a fallback rather than failing the whole run.
Network/provider errors are not retried; they are shown to you. The last error is also in
the activity log. The raw reply of every call is saved as
`data/projects/<project_id>/plan_attempt_<n>.txt` — useful when you want to see exactly
what the model said.

## Review checklist

Before pressing **Apply to timeline**:

- [ ] **Title and summary** match what you wanted; the summary says what was removed.
- [ ] **Checklist** items are all actually addressed (count them: three tips = three
      complete tips, each with its explanation).
- [ ] **Total duration** is close to the target (within ~15% if you gave one).
- [ ] **Each cut** starts and ends on a complete thought; nothing important is missing,
      no intro/outro/filler you asked to remove is still there.
- [ ] **Skills used** makes sense; if the wrong skill fired, unload it and ask again.
- [ ] **Aspect, captions, fit, colour preset** are what you asked for (hints usually make
      this right; check anyway).
- [ ] For a speed or fade ask: the right segments have the `speed` / `transition_in`.

After applying:

- Scrub the timeline and watch the preview. Check the clip order and lengths.
- Export and check the result (size, captions, audio). The **activity** panel and export
  record show what happened.
- **Apply replaces all existing clips.** Hand edits you made before applying are lost.
  There is no undo-history stack in v0.1: if you might want the old timeline, export or
  save a copy of `project.json` first. The saved `last_plan` can be re-applied, but it
  does not restore clips you removed by hand afterwards.
- If the plan is wrong, do not apply it: adjust the prompt and ask again. Applying a
  stored plan later uses the saved media ids and seconds, not the current line numbers —
  so re-plan after adding videos or re-transcribing.

## When it goes wrong

| Symptom | Likely cause | What to try |
|---|---|---|
| A whole tip or required part is missing | Small model stopped early; vague "keep" wording | Say "all three tips **and the explanation after each**"; load `short-form-reel`; try `qwen3:4b` or a stronger cloud model; re-prompt if needed. |
| Kept the intro, outro or a tangent | Request was broad, or the model treated it as context | Name what to remove explicitly; load `clean-talking-head`; mention "cold open" / "remove intro and outro". |
| Length is off target | Whole-line cuts only; model arithmetic; no length enforcement | Give a number in seconds; let the model know the current result and ask to shorten/lengthen; or trim clips by hand after applying. |
| Cut feels abrupt or confusing | A range starts mid-thought or drops a lead-in | As a rule, keep complete sentences; ask to "keep the setup and the answer"; adjust the range by editing the timeline after apply (split/trim). |
| Captions/shape/colour not as asked | Keyword conflict (e.g. "story" → vertical) or the model forgot | Check the hint tables above; rephrase without accidental keywords; hints override the model. |
| Caption text is wrong | Whisper misheard; captions follow the transcript | Try a larger Whisper model or set the language; v0.1 cannot hand-edit captions. |
| A skill keeps adding unwanted settings | Loaded skill's playbook defaults | Unload it, or say "no captions" / "original shape" explicitly (hints win). |
| Plan says only the first lines were shown | More than 18,000 characters of transcript | Transcribe fewer/shorter clips, raise `limits.transcript_chars` and `ollama.num_ctx` (your model's context must allow it), or use a large-context cloud model. |
| Retries end with "did not return a usable plan" | Weak model, invalid line ids, timeout | Use a stronger model, fewer active skills, shorter transcript; read the last error in activity; try again. |
| Plan takes minutes | Local model on CPU, large context, first-run load | Wait for the first call; try `qwen2.5:3b`, lower `num_ctx`, fewer skills; use a cloud model for hard jobs. |
| A visual request ("prettiest shot", "where he jumps") fails | v0.1 cannot see or hear frames | Choose lines by text or trim by hand; visual understanding is on the [roadmap](ROADMAP.md). |
| The model made up a line number | Hallucination | Validation skips it and asks again; if it persists, try a stronger model. |

## What we have actually measured

Small, honest numbers from 2026-12-21 — one 38-second talking-head clip, the prompt
"Make a 30-second vertical video for TikTok. Keep only the three tips and their
explanations. Remove intro and outro. Add captions."

| Model | What it did |
|---|---|
| `qwen2.5:3b` | Missed **two of the three tips**. |
| `qwen3:4b` (default) | Kept **all three tips**, but **missed the final explanation sentence**. |

So `qwen3:4b` became the default, and plan review is not optional. This is a tiny sample,
not a benchmark; the [evaluation sheet](EVALUATION.md) is where we record more. If you
run a prompt on two models, add a row!

## More accuracy ideas

- Keep a note of prompts that worked for your footage (a prompt library).
- For a long recording, make a shorter take or transcribe a focused clip; the whole
  transcript has to fit the 18,000-character budget.
- Use a stronger model when it matters — local for privacy, cloud for hard reasoning. The
  same prompt, skills and validation apply to both ([MODELS.md](MODELS.md)).
- Re-plan after changing videos, transcripts or loaded skills; line numbers are tied to
  the current transcript set.
- Save your good plans: `last_plan` in `project.json` is plain JSON you can copy.
