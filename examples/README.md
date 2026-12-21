# Demo files

`demo_input.mp4` and `demo_result.mp4` come from a **synthetic test video** (a text-to-speech
voice over a solid background) made only to test MochiCut. They contain no real user footage.

- `demo_input.mp4` — 38 s, 1280×720, English speech (Whisper `small` transcript: 10 lines).
- `demo_result.mp4` — the honest end-to-end run of v0.1 with qwen3:4b: 1080×1920,
  burned-in captions, 25.5 s. The plan kept lines L3–L9 (the three tips, their explanations
  and the closing summary line); the model's extra invalid segment was dropped.

Try it yourself after cloning: import `demo_input.mp4`, transcribe it, then prompt:

> Make a short vertical video for TikTok with only the three tips and their explanations.
> Remove the intro and the ending. Add captions.

The demo output is a real result of the small local model, not a pixel-perfect promo.
