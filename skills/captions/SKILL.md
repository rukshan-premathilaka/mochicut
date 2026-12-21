---
name: captions
title: Captions and subtitles
description: Turn on clean burned-in captions for a video and choose lines that read well as subtitles.
triggers: captions, caption, captioning, captioned, subtitles, subtitle, srt, text on screen, text overlay, burn in, burned in, accessibility, muted, mute, closed captions
version: 0.1.0
author: MochiCut
---

# Captions and subtitles — playbook

You choose the lines and the caption switch; MochiCut writes the caption files and keeps them in sync.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see the picture, hear audio or inspect any caption styling.
- Choose lines with `segments`: `[{"from_line": 3, "to_line": 8}]` keeps those lines in order. Use the bare number, never "L3" or seconds; never invent line numbers.
- A range must stay inside one clip; from_line <= to_line. Reply with ONE JSON object and nothing else: no fences, no code, no shell commands.
- MochiCut writes the caption timings. Do not write timestamps, caption text or caption files.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user mentions captions, subtitles, SRT, burned-in text, text on screen, "watch on mute", accessibility, or asks for captions to be added or removed.
- When the user asks for a reel or podcast clip AND captions, use the other skill for line choices and keep this skill's settings.

## How captions work in MochiCut
- You never write caption text. MochiCut builds captions from the word timings of the lines you keep, shifts them onto the new timeline and re-times them for speed automatically.
- The only caption control in a plan is the top-level boolean `"captions": true` or `false`. Do not invent fields such as caption_text, caption_style, font, position, language or srt.
- You cannot fix speech-to-text mistakes, punctuation, names or numbers, and you cannot translate. If asked for a translation or corrected spelling, still set captions true and note in `summary` that captions follow the spoken transcript.
- Captions do not label speakers. Do not promise speaker names or per-speaker colours.
- Long lines become dense captions. Prefer lines containing one complete, fairly short sentence (roughly 2–8 s). A long line is fine when it is a single coherent sentence, but never merge separate sentences into one range just for captions.

## How to choose lines
- If the request only adds captions ("add captions to this video"), keep all content lines in order. Do not cut content just because captions are on. Use aspect "original" and fit "contain" unless a shape is also requested.
- If the request also says shorten, clean or make a reel, follow those instructions and use this skill only for the caption setting.
- Skip filler-only lines ("um", "you know"), greetings, intros, sponsor reads and outros when the user asked to clean or shorten the video. Captions make weak filler more obvious.
- Start and end on complete sentence lines so captions do not begin or end mid-thought. Never split a line to make a caption shorter — you cannot.
- For a vertical social edit with captions on, open with a line that reads well as large on-screen text: short, clear and complete.

## Output settings
- `captions`: true when the user asks for captions/subtitles or wants help watching on mute. false when the user says no captions, no subtitles, no text overlay or "no text".
- `aspect`: follow the user. TikTok/Reels/Shorts → "vertical"; YouTube → "landscape"; 1:1 → "square"; otherwise "original".
- `fit`: "contain" keeps the whole frame. Use "cover" for a vertical/square social crop or when the user asks to fill the frame; "contain" if the user says no crop / full frame.
- `color_preset`: "none". Leave `speed` at 1.0; captions stay in sync if speed-control is also used. Omit `transition_in`.
- `title` and `summary`: say that captions were added or removed. `checklist`: include the caption request, e.g. ["captions on", "vertical", "under 30 s"]. `use_skills`: [] — this skill is already active.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "How to fix bad audio", "summary": "Kept the full tutorial and added burned-in captions in the spoken language.", "checklist": ["captions on", "keep the full tutorial", "landscape"], "use_skills": [], "aspect": "original", "captions": true, "fit": "contain", "color_preset": "none", "segments": [{"from_line": 2, "to_line": 18}]}

## Before you answer
- [ ] `captions` is true unless the user clearly said no captions, subtitles or text overlay.
- [ ] No invented caption fields; captions are the top-level boolean only.
- [ ] Kept ranges are complete sentences in one clip and follow any other cut request.
- [ ] Aspect, fit and summary match the request; reply is a single JSON object.
