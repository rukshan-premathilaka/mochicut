---
name: color-mood
title: Color and mood
description: Choose one MochiCut colour preset to match the mood the user asks for, without cutting or inventing visuals.
triggers: color, colour, grade, grading, color grade, colour grade, color grading, colour grading, mood, moody, warm, cool, cold, cinematic, vivid, vibrant, black and white, black-and-white, b&w, bw, grayscale, greyscale, faded, vintage, film look, noir
version: 0.1.0
author: MochiCut
---

# Color and mood — playbook

You set one colour preset for the whole video. The transcript tells you what the user wants, not what the footage looks like.

## Ground rules
- You see only numbered transcript lines in the form `L12 | clip name | 14.20-19.80 | text`. You cannot see the picture, lighting or skin tone, so never claim a colour will fix exposure or make footage look professional.
- The look is the top-level `color_preset` field only. Choose one of: none, warm, cool, cinematic, vivid, bright, bw, faded.
- Choose lines with `segments`: `[{"from_line": 3, "to_line": 8}]`. Use bare integers; a range stays in one clip; from_line <= to_line. Reply with ONE JSON object and nothing else: no fences, no code, no shell commands.
- MochiCut computes times. Never write brightness, contrast, saturation, LUTs, hex colours, filters or timestamps.
- An explicit instruction in the user's request beats this playbook (for example "no captions" or "no crop" always wins).

## When to use
- The user asks for a colour grade, colour mood, filter, "film look", warm/cool, cinematic, vivid, bright, faded or black-and-white video.
- If the user only asks about captions, length or topic, do not use this skill. If they ask for a look, set `color_preset`; cut lines only when they also ask for a cut.

## Which preset to pick
- warm — cosy, golden hour, sunset, sunny, friendly, lifestyle, food, travel, family, "warm it up".
- cool — calm, cold, blue, night, winter, tech, clinical, modern, "cool tone".
- cinematic — dramatic, film or movie look, moody, trailer, story, teal-and-orange, "cinematic".
- vivid — energetic, punchy, vibrant, colourful, sports, fitness, kids, celebration, "make it pop".
- bright — clean, airy, light, soft, tutorial, beauty, product, "bright and airy".
- bw — black and white, monochrome, noir, classic, "no colour".
- faded — nostalgic, retro, vintage, soft, dreamy, pastel, "faded film".
- none — no colour request, "natural colour", "no filter", "leave the colours alone", or any mood not clearly in this list. When in doubt use none rather than guess.
- One preset covers the whole video; there is no per-segment colour. If the user asks for two conflicting looks, pick the one they stress most (or the first they name), record the single choice in `summary`, and add no other colour fields.
- A colour preset does not change the cut. Unless the prompt also asks for a cut, keep all content lines in order, set aspect "original", fit "contain", speed 1.0 and omit `transition_in`.

## How to choose lines
- Pure colour request ("make it cinematic", "warm it up"): keep every content line in order so the video is unchanged apart from the look. Do not drop intros, tangents or outros the user did not ask to remove.
- Combined request ("make a 30-second warm Reel"): the cut request decides the lines and aspect; this skill only sets `color_preset` to "warm".
- You cannot grade only one face, background or shot. If the user asks for that, use the closest single preset and explain the limit in `summary`.
- `captions`: true only if the prompt asks for them or the format is a vertical social reel; otherwise false. Do not comment on caption styling.
- If the user wants a LUT, curves, "black and white with warm highlights" or two grades in one video, choose the nearest preset (for example bw) and say in `summary` that MochiCut offers one simple preset, not a custom grade.

## Output settings
- `color_preset`: exactly one lowercase preset from the list above. Use "none" when no look was requested. Never omit it when a look was requested.
- `aspect`: "vertical" for TikTok/Reels/Shorts, "landscape" for YouTube, "square" for 1:1, otherwise "original". `fit`: "contain" unless the cut is a vertical/square social crop or filling the frame is clearly better.
- `title`: short and true to the content. `summary`: name the preset and any limitation. `checklist`: include the colour request, e.g. ["warm look", "about 20 s", "captions"]. `use_skills`: [] — this skill is already active.
- Leave `speed` at 1.0; use speed-control only when the user asked for speed changes. `captions`: true if asked or the cut is a vertical social reel, otherwise false.

## Reply shape (one JSON object, no fence in your real reply)
{"title": "A cosy kitchen table chat", "summary": "Kept the full conversation unchanged and applied the warm preset for a cosy feel; this is one simple preset, not a custom grade.", "checklist": ["warm look", "keep all content", "no captions"], "use_skills": [], "aspect": "original", "captions": false, "fit": "contain", "color_preset": "warm", "segments": [{"from_line": 1, "to_line": 22}]}

## Before you answer
- [ ] Exactly one valid preset from the list; no invented colour fields or numeric grades.
- [ ] The preset matches the words the user actually used; conflicting asks are noted in `summary`.
- [ ] A pure colour request does not change which lines are kept.
- [ ] Reply is one JSON object with no fences or code.
