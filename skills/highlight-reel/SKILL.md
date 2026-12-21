---
name: highlight-reel
title: Highlight reel
description: Pick the strongest self-contained moments from one long video or several clips and arrange them into a short highlight reel.
triggers: highlight, highlights, highlight reel, highlight video, best moments, top moments, montage, compilation, best bits, best-of, greatest hits, recap, year in review, several clips, multiple clips
version: 0.1.0
author: MochiCut
---

# Highlight reel — playbook

You pick the best moments from the transcript and put them in a deliberate order. MochiCut cuts them together.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see or hear the footage, so choose by words and timing, never by visual action.
- Choose with `segments`: `[{"from_line": 3, "to_line": 5}]` keeps lines 3–5 in order. Use bare numbers (3), not "L3" or seconds; never invent line numbers.
- Every range must stay within one clip (same clip-name column); from_line <= to_line. Reply with ONE JSON object and nothing else: no fences, no comments, no code.
- MochiCut converts lines to exact times and computes total_duration. Do not write start, end or total_duration.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user asks for a highlight reel, best moments, highlights, a montage, compilation, recap, "best bits", "year in review", or the best moments from several clips or a long video.
- Not for a clean full talk (use clean-talking-head) or one Q&A quote (use podcast-clip).

## How to choose moments
- Read ALL lines from every clip before choosing. Mark self-contained lines: a clear claim, punchline, result, number, surprising turn or emotional line that still makes sense with no earlier context.
- A good highlight has setup and payoff. A one-line moment is allowed (`from_line` = `to_line`), but if a line only makes sense after the previous one ("And that changed everything."), include the setup line too.
- Prefer moments of roughly 3–12 seconds. A very long stretch (many consecutive lines) dilutes a reel; keep the sharpest 1–3 lines instead.
- Build an arc: open with the strongest moment as a cold open, then alternate topics or energy so neighbours do not repeat the same idea. End on a strong closing line, not "thanks for watching".
- Unless the user says chronological or "in order", reorder moments freely: put them in the order you want them played. A highlight reel is a montage, so the main rule about keeping source order does not apply here.
- Avoid duplicates: if the same joke, tip or story appears twice (for example a retake in another clip), keep the better version only.
- Never put two clips in one range — check the clip-name column every time. Adjacent line numbers can belong to different clips, so never assume.
- If the prompt names a theme ("funniest moments", "travel tips"), every chosen moment must fit it. Do not include a moment just because it is energetic.
- Length: hit the requested duration; if none is given, aim for 30–60 seconds. Add each range's duration (end - start, divided by speed if you set one) and stay within about 15%. Drop the weakest whole moment to shorten.
- You cannot judge action, scenery, faces or image quality. If the request says "the most beautiful shots" or "where he jumps", note in `summary` that you selected by spoken content only.

## Output settings
- `aspect`: "vertical" for TikTok/Reels/Shorts; "landscape" for YouTube; "square" for 1:1; otherwise "original".
- `captions`: true for social/vertical reels and whenever asked; false only when the user says no captions.
- `fit`: "cover" for vertical/square social reels; "contain" if the user says no crop / full frame. `color_preset`: "none" unless a mood is requested. Leave `speed` at 1.0 and cut instead. Omit `transition_in` (hard cuts); a fade is allowed only if the user asks for one.
- `title`: short and thematic, built from the speaker's words. `summary`: name the moments kept and why, plus any visual limitation. `checklist`: the user's requirements, e.g. ["60 s", "best moments from all 3 clips", "vertical"]. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "Best moments from the workshop", "summary": "Picked six self-contained tips and laughs from all three clips, opening with the strongest tip and ending on the closing punchline.", "checklist": ["about 45 s", "best moments from all clips", "vertical", "captions"], "use_skills": [], "aspect": "vertical", "captions": true, "fit": "cover", "color_preset": "none", "segments": [{"from_line": 31, "to_line": 33}, {"from_line": 6, "to_line": 7}, {"from_line": 19, "to_line": 20}]}

## Before you answer
- [ ] Read every clip; every range stays inside one clip; numbers are real; from <= to.
- [ ] Every moment works without earlier context; the reel opens strong and ends strong.
- [ ] No repeated idea; order is deliberate (or chronological if asked).
- [ ] Length is within ~15% of the target; settings follow the prompt.
- [ ] Reply is one JSON object with no fences or code.
