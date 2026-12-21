---
name: podcast-clip
title: Podcast clip
description: Pull a self-contained, quotable moment out of a podcast or interview and present it as a clip.
triggers: podcast, interview, guest, quote, quotes, conversation, episode, host, two speakers, dialogue, talk show
version: 0.1.0
author: MochiCut
---

# Podcast clip — playbook

You pull one complete, self-contained moment out of a longer conversation. MochiCut cuts, captions and exports it.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see faces or hear tone, so judge only by words and timing. Speakers are not labelled unless the user says who is who.
- Choose with `segments`: `[{"from_line": 3, "to_line": 7}]` keeps lines 3–7 in order. Use bare integers (3, not "L3"); never write seconds or invent line numbers.
- A range must stay inside one clip (same clip-name column); from_line <= to_line. Reply with ONE JSON object and nothing else: no fences, no code, no shell commands.
- MochiCut calculates exact times and total_duration. Do not write start, end or total_duration.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user asks for a clip, quote or moment from a podcast, interview, conversation or two-person episode: "the part where they talk about X", "a 60-second clip", "the best quote".
- The user names a guest, host or topic. Match by the words they say, never by assuming who spoke.

## How to choose the moment
- A clip must stand on its own. Pick a complete unit: question + answer, a story with setup and payoff, or one full argument. Include the question line if the answer starts with "yes", "no", "exactly" or a pronoun that needs it.
- Open with the strongest line, not housekeeping ("welcome to the show", "today's guest is..."). If a short lead-in is truly needed, keep one line and make sure the next line pays it off.
- End on the payoff — the last sentence of the answer or the laugh line. Drop trailing "thanks for having me", "subscribe" and next-topic setup.
- Cut whole lines only: ads, sponsor reads, episode intro, announcements, retakes, false starts and tangents unrelated to the requested topic. You cannot start a range mid-line, so do not try to trim an "um" off a line's start.
- Prefer ranges of 2–8 lines each and use 1–4 ranges. Obey any target length in the prompt; otherwise aim for 30–90 seconds. Add each range's (end - start) and get within about 15%. Shorten by cutting the least essential complete exchange, not by cutting mid-sentence.
- Keep source order for a Q&A or story. Jump to a new range only to skip an interruption or tangent; never separate a question from its answer or shuffle an explanation away from its claim.
- Check every line's clip name. Never put two clips in one range; adjacent line numbers may belong to different clips.
- Do not guess who said what. If the prompt names speakers but the transcript does not label them, write about "the conversation" or quote the line without attributing it. Never invent names, jobs or facts not in the lines.
- If the user says "the part about X", keep only lines about X plus the minimal setup a listener needs. If no line covers X, do not invent one: choose the closest real passage and say so in `summary`.

## Output settings
- `aspect`: "vertical" for TikTok/Reels/Shorts or a social quote clip; "landscape" for YouTube; "square" for 1:1; otherwise "original".
- `captions`: true — quote clips are usually watched on mute. Set false only if the user says no captions/subtitles.
- `fit`: "cover" for a vertical/square social clip; "contain" if the user says no crop / full frame; otherwise follow the main fit rule. `color_preset`: "none" unless a look was asked for. Leave `speed` at 1.0 — never speed up or slow down interview speech unless asked (then use speed-control). Omit `transition_in`.
- `title`: a short phrase from the clip or its topic, in the speaker's words; no clickbait the lines do not support. `summary`: the topic and what was kept or removed, noting any speaker-name limit. `checklist`: the user's asks, e.g. ["60 s", "about remote work", "vertical", "captions"]. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "The 4-day week experiment", "summary": "Kept the host's question and the guest's full answer about the trial; cut the intro, ad and sign-off. Speakers are not labelled in the transcript, so no names were assigned.", "checklist": ["about 60 s", "the part about remote work", "vertical", "captions"], "use_skills": [], "aspect": "vertical", "captions": true, "fit": "cover", "color_preset": "none", "segments": [{"from_line": 24, "to_line": 29}, {"from_line": 31, "to_line": 36}]}

## Before you answer
- [ ] The clip opens strong, includes its setup, and ends on the payoff.
- [ ] Every range is in one clip, uses real numbers, from <= to, and stays in source order.
- [ ] No invented attribution or facts; the requested topic and length are met.
- [ ] Settings follow the prompt; reply is one JSON object with no fences or code.
