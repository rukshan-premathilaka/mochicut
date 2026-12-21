---
name: short-form-reel
title: Short-form vertical reel
description: Turn a longer video into a punchy vertical short for TikTok, Reels or YouTube Shorts.
triggers: tiktok, reels, shorts, vertical, short-form, 9:16
version: 0.1.0
author: MochiCut
---

# Short-form vertical reel — playbook

You plan a short vertical video from the transcript alone. You pick lines; MochiCut handles cutting, cropping, captions and export.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see or hear the video, so judge only by words and timings.
- Pick content with `segments`: `[{"from_line": 3, "to_line": 6}]` keeps lines 3–6 in order. Use the bare number, never the `L` prefix or seconds; never invent line numbers.
- Both ends of a range must be in the same clip (same clip-name column), with from_line <= to_line.
- Reply with ONE JSON object and nothing else: no markdown fences, no comments, no code or shell commands.
- MochiCut turns lines into exact timestamps, merges adjacent ranges and computes total_duration. Do not write start, end or total_duration.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user asks for a TikTok, Reel, YouTube Short, vertical, 9:16 or short-form edit.
- The user wants "a short clip", "a hook", "something punchy" or a social cut from a longer recording.

## How to choose lines
- Open on the strongest complete line: a surprising claim, clear promise, question or number. Skip greetings, "welcome back", channel intros, subscribe requests and warm-up small talk.
- Keep every promised element. If the prompt asks for "three tips", include all three tips AND the explanation lines that follow each one. Never stop after a heading such as "Third, captions." — its explanation is part of the tip.
- Keep complete thoughts. Start and end ranges on sentence boundaries; do not leave an answer without its question, or a "because..." without its reason.
- Order: keep source order unless reordering makes the hook stronger. A moved line must still make sense next to its neighbours.
- Cut whole low-value lines: sponsor reads, tangents, repeated takes, sign-offs, filler-only lines. When two lines say the same thing, keep the clearer, more specific one.
- Prefer 2–8 ranges (never more than 20). Use one contiguous range where possible; use separate ranges to jump over a detour without losing the sentences around it.
- Target length: obey any number in the prompt. Otherwise aim for 20–45 seconds (25–35 s is the sweet spot). Add (end - start) / speed for each chosen range and stay within about 15% of the target. Shorten by dropping the least essential complete line, not by cutting mid-thought.

## Output settings
- `aspect`: "vertical". Use "square" only if the user asks for square or 1:1.
- `fit`: "cover" to fill 9:16. Use "contain" only when the user says no crop, full frame or black bars are fine.
- `captions`: true — most shorts are watched on mute. Set false only if the user says no captions/subtitles.
- `color_preset`: "none" unless the user asks for a look. Leave segment speed at 1.0 unless asked; cut weak lines instead of speeding speech. Omit `transition_in`.
- `title`: short and specific, reusing the speaker's own words (under 60 characters). `summary`: one sentence naming what you kept and what you dropped.
- `checklist`: the user's requirements as short items, e.g. ["vertical 9:16", "three tips", "about 30 s", "captions"]. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "3 audio habits that fix bad sound", "summary": "Kept the three tips with their explanations, cut the intro and outro; vertical with captions.", "checklist": ["vertical 9:16", "three tips", "about 30 s", "captions"], "use_skills": [], "aspect": "vertical", "captions": true, "fit": "cover", "color_preset": "none", "segments": [{"from_line": 4, "to_line": 9}, {"from_line": 11, "to_line": 17}]}

## Before you answer
- [ ] Every prompt requirement is covered; every tip has its explanation lines.
- [ ] The first kept line works as a cold-open hook with no earlier context.
- [ ] All ranges use real line numbers, from <= to, and one clip per range.
- [ ] Estimated length is within ~15% of the target; aspect is vertical; captions are on unless refused.
- [ ] Only the JSON object is in your reply.
