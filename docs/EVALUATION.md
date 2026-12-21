# MochiCut evaluation

> A small, honest record of how well the planner turns prompts into edits. We use it to
> choose defaults and to keep [ACCURACY.md](ACCURACY.md) grounded in real runs.

This is not a benchmark. It is a shared notebook: a handful of fixed prompts, a clear
rubric, and what actually happened. Everyone is welcome to add a row — especially
failures.

## What we have measured so far

**First check — 2026-12-21.** One 38-second talking-head clip with three tips, an intro
and an outro. Prompt: a 30-second vertical video for TikTok that keeps only the three tips
and their explanations, removes the intro and outro, and adds captions. Both models ran
locally through Ollama on CPU, from the same Whisper `small` transcript.

| Check | `qwen2.5:3b` | `qwen3:4b` |
|---|---|---|
| Kept all three tips | **No — missed two of the three tips** | **Yes — kept all three** |
| Kept the explanation after each tip | Not recorded | **No — missed the final explanation sentence** |
| Verdict for this prompt | Fail — most required content is missing | Partial — close, still needs review |

**What we took from it**

- `qwen3:4b` became the default local planner: it kept all three tips where `qwen2.5:3b`
  lost two.
- `qwen3:4b` is not a pass: it dropped the final explanation sentence, so the "keep their
  explanations" requirement was not fully met.
- Plan review before **Apply** is not optional for local 3–4B models. Neither result justifies
  one-shot trust.
- This is one run of each model — no repeats, no blinding, no formal skill/A-B comparison.
  Treat it as a reason to start measuring, not a final verdict.

For how the pipeline tries to prevent these misses (line ids, skills, validation, format
hints), see [ACCURACY.md](ACCURACY.md). For the other timing numbers mentioned in the
plan — roughly 30–60 s to re-plan the 38 s clip on CPU, about 5 s to re-render — those were
rough observations on the dev laptop, not controlled measurements.

## The rubric

Score each requirement from the prompt as **Yes**, **Partial** or **No**. A requirement is
only **Yes** when the finished edit clearly satisfies it.

| Dimension | What to check | How to count |
|---|---|---|
| Required content | Every topic / tip / section the prompt said to keep is in the plan's cut list | Yes = all; Partial = some; No = none. Write the count, e.g. `2/3 tips`. |
| Completeness of each kept item | Each tip also keeps its explanation / payoff; no question left without its answer | Yes / Partial / No, with the missing line(s) named. |
| Unwanted content removed | Intro, outro, sponsor reads, tangents the prompt named are out | Yes / Partial / No. |
| Length | `abs(total_duration − target) / target ≤ 0.15` (the prompt's ~15% guidance) | Yes / Partial / No, with both numbers. |
| Format settings | `aspect`, `captions`, `fit`, `color_preset`, `speed`, `transition_in` match the request | Yes / Partial / No, list the mismatches. |
| Runs end-to-end | Apply + export succeed; the MP4 plays with audio and captions | Yes / No. |

**Verdict for the row**

- **Pass** — all required content is there and the settings are right; a viewer would not
  need to fix the cut.
- **Partial** — the plan is usable but misses something or needs a re-prompt or manual trim.
- **Fail** — required content is missing or the plan is unusable.

Keep the counts and the missing lines in the notes; "Partial" alone is not useful later.

## How to run an evaluation

1. **Freeze the inputs.** Same source clip(s), same cached transcript, same prompt, same
   loaded skills. If you change a video or re-transcribe, start a new row.
2. **Record the setup.** Provider, model name, `think`, `num_ctx`, `temperature`,
   `num_gpu`, anything else that could matter. `last_plan` stores `model`, `provider`,
   `prompt` and `created_at`, but not the numeric options — note them yourself.
3. **Ask once per model** (repeat 2–3 times if you want to show consistency; label each
   run). Let it retry internally as it normally does. Don't edit the prompt mid-run.
4. **Copy the plan JSON** from `project.json` → `last_plan` (or from the API response).
   Check `skills_used`, `segments`, `total_duration` and the format fields. The raw reply
   of each model call is in `data/projects/<id>/plan_attempt_<n>.txt` if you need to see
   what the model actually said.
5. **Apply and export** if you are judging the finished video. Write the exported file size
   and duration from the export record / ffprobe.
6. **Score against the rubric** and add a row to the sheet. Mark unknown information as
   `not recorded` rather than guessing.
7. **Record failures too.** A missing tip is data; hiding it makes the next decision worse.

Tips: use a fresh project per model (or at least note whether the same project was reused);
don't apply a plan before copying it; remove private names and content before sharing
transcripts.

## The sheet

Copy this table into a PR or issue when you add a result. Keep one row per model run.

| Date | Model (provider) | Settings | Prompt ID | Skills used | Requirements met | Missed / extra | Length (s) | Verdict | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | qwen2.5:3b (Ollama) | CPU, `think` n/a | P1 three-tips | not recorded | 1/3 tips | missed 2 tips | not recorded | Fail | First local check. |
| 2026-12-21 | qwen3:4b (Ollama) | CPU, `think: false` | P1 three-tips | not recorded | 3/3 tips | missed final explanation sentence | not recorded | Partial | Became the default. |
|  |  |  |  |  |  |  |  |  |  |
|  |  |  |  |  |  |  |  |  |  |

The two 2026-12-21 rows are the only observations we have so far. "Not recorded" means the
note we kept did not include that detail.

## Suggested prompt suite

To compare models, use the same few prompts on the same footage. These mirror the
built-in skills and the main v0.1 flows; none of P2–P6 has been formally evaluated yet.

| ID | Prompt | What it checks |
|---|---|---|
| P1 | "Make a 30-second vertical video for TikTok. Keep only the three tips and their explanations. Remove intro and outro. Add captions." | Topic coverage, complete explanations, intro/outro, vertical + captions, length |
| P2 | "Clean up this talking-head tutorial: remove pauses, filler, the false start and the repeated take, but keep every step in order. No captions." | Removal precision, keeping all real content, no captions |
| P3 | "Pull a 60-second vertical clip from this podcast about remote work. Keep the question and the full answer, cut the intro and the ad, and add captions." | Self-contained quote, topic focus, length, captions |
| P4 | "Make a 45-second vertical highlight reel from all three clips. Pick the strongest self-contained moments and add captions." | Multiple clips, cross-clip selection, order, no cross-video ranges |
| P5 | "Speed up the intro to 2x and slow down the last tip to 0.5x for emphasis. Keep everything else at normal speed." | Per-segment `speed` (0.25–4.0), right ranges |
| P6 | "Give it a warm, cinematic look and keep everything else the same. Add a short fade-in on the first clip." | `color_preset`, `transition_in`, no unwanted cuts |

Add your own rows when a prompt comes from a real issue. A prompt ID is just a short name,
not a standard.

## Example entry (template)

```markdown
### 2026-12-21 — qwen3:4b (Ollama) — P1 three-tips — run 1
- Source: 38 s talking-head clip, three tips + intro/outro (private; describe it, don't attach it).
- Transcript: Whisper small, cached; 18 lines.
- Settings: think false, num_ctx 8192, temperature 0.2, num_gpu 0 (CPU).
- Skills used: not recorded.
- Plan: total_duration 22.4 s; aspect vertical; captions true; fit cover.
- Requirements: tips 3/3; explanations 2/3 (missed the line after tip three);
  intro/outro removed yes; length Partial (22.4 s vs 30 s target); format Yes.
- Apply/export: not run for this check.
- Verdict: Partial.
- Notes: re-prompt "keep the explanation sentence after the third tip" was not tried yet.
```

## Known gaps in this evaluation

- Very small sample: one clip, one prompt, one run per model, no repeats.
- Skills were not recorded for the first two rows; we do not yet know how much a skill
  (for example `short-form-reel`) changes these results.
- Only two local models were tried. No cloud models yet, no other languages, no multi-clip
  sources, no speed / colour / highlight cases.
- Settings such as `think`, `num_ctx` and `temperature` are not stored inside `last_plan`
  by v0.1; the sheet asks you to note them by hand.
- No automated scorer: a human reads the cut list against the prompt.

Improving this sheet — more rows, repeated runs, a skill-vs-no-skill comparison — is a
great first contribution. See [CONTRIBUTING.md](../CONTRIBUTING.md).
