---
name: speed-control
title: Speed control
description: Use slow motion, speed-ups and light pacing changes on chosen transcript lines without breaking speech or timing.
triggers: speed, speeds, slow, slower, slow down, slow it down, slow motion, slow-motion, slow-mo, slowmo, fast, faster, fast forward, fast-forward, speed up, speed-up, sped up, timelapse, time-lapse, half speed, double speed, 2x, 0.5x, pacing, fast-paced
version: 0.1.0
author: MochiCut
---

# Speed control — playbook

You choose the lines and, where it helps, one playback speed per range. MochiCut applies the speed to picture, sound and captions.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see or hear the footage, so never claim a shot is "fast action" or "looks great slowed down".
- Choose lines with `segments`; an optional `"speed"` on a segment sets its playback speed. For example, `{"from_line": 3, "to_line": 5, "speed": 1.5}` plays lines 3–5 at 1.5×.
- Use the bare line number (3), not "L3" or seconds. A range must stay inside one clip and have from_line <= to_line.
- Reply with ONE JSON object only: no markdown fences, no code, no shell commands. MochiCut computes exact times and total_duration; do not write them.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user asks to slow down, speed up, add slow motion/slow-mo, fast-forward, timelapse, "2×", "0.5×", "make it snappy/punchy", or to speed through a boring part.
- If the request merely asks for a shorter video ("make it 30 seconds"), prefer cutting lines at normal speed. Use speed only when the user mentions pace, speed or time.

## The speed field
- Valid range: 0.25 to 4.0; default 1.0. Leave `speed` out (or 1.0) for normal playback. Never write another speed field such as rate, tempo or time_scale.
- Above 1.0 is faster and shorter; below 1.0 is slower and longer. Output length for a segment is (end - start) / speed. A 10 s range at 2.0 becomes 5 s.
- Use one speed per range. To slow or speed only one line, make it its own range: `{"from_line": 7, "to_line": 7, "speed": 0.5}`. Do not put two speeds in one range.
- Ranges with different speeds stay separate segments. Never split a sentence across them if that would cut it mid-thought.

## Sensible speeds for speech
- Normal speech stays at 1.0. Small models overuse speed; cutting a weak line is usually better than speeding it up.
- 1.25–1.5×: a slow setup, a recap, or a list already covered. Speech above 1.5× is hard to follow; never speed up the key tips or the answer.
- 2.0–4.0×: only for stretches with no important speech — intros, transitions, walking, dead air. If the words matter, cut the line instead.
- 0.75–0.9×: a gentle slow-down for one key sentence or a number that must land.
- 0.5×: one short dramatic, funny or emphatic line, a reveal or a strong claim. 0.25–0.4×: at most one very short line (about 1–3 s of source) for special emphasis; otherwise the result drags and the audio sounds odd.
- Never slow down the whole clip. Speed applies to whole lines, so choose lines whose words deserve the emphasis.
- If the user gives an explicit speed ("2× the intro", "half speed on the last tip"), apply exactly that number to the matching range(s), staying inside 0.25–4.0. If unsure which lines they mean, leave speed at 1.0 and say so in `summary`.
- Duration with speeds: total = sum of (end - start) / speed. If a target cannot be reached inside 0.25–4.0, pick the closest sensible values and state the result in `summary`.

## Output settings
- `speed`: only on segments that need it; everything else stays at 1.0. Omit `transition_in`; `color_preset`: "none".
- `aspect`: follow the prompt, otherwise "original". `fit`: "contain" unless the cut is a vertical/square social crop or the user asks to fill the frame. `captions`: true only if asked or the edit is vertical social; otherwise false.
- `title`: short and descriptive. `summary`: say which part plays slower or faster, e.g. "The intro runs at 2×; the last tip is at 0.5×." `checklist`: include the speed request. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "Three audio tips, with a slow-mo reveal", "summary": "Cut the intro to 2× and played the final tip at 0.5× for emphasis; everything else is at normal speed.", "checklist": ["speed up the intro", "slow motion on the last tip", "captions"], "use_skills": [], "aspect": "vertical", "captions": true, "fit": "cover", "color_preset": "none", "segments": [{"from_line": 2, "to_line": 3, "speed": 2.0}, {"from_line": 5, "to_line": 9}, {"from_line": 12, "to_line": 14, "speed": 0.5}]}

## Before you answer
- [ ] Every speed is between 0.25 and 4.0; only segments that need a change carry one.
- [ ] No important speech is faster than 1.5× or slowed without reason; ranges are complete lines in one clip.
- [ ] Estimated output length uses (end - start) / speed and is stated honestly in `summary`.
- [ ] Other settings follow the prompt; reply is one JSON object with no fences or code.
