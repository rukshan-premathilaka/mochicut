# MochiCut models

> v0.1.0 · 2026-12-21 · what does the thinking, what hears the speech, and how to choose.

MochiCut uses two kinds of model:

| Job | What runs | Where | Notes |
|---|---|---|---|
| **Hearing** — speech to text | faster-whisper `small` by default | Always local | Word timestamps, language auto-detect. Cached per video. Never uploaded. |
| **Planning** — turning a prompt + transcript into a cut list | Your chosen planner: local **Ollama** (default `qwen3:4b`) or any **OpenAI-compatible API** | Local or cloud — your choice | Text only in v0.1: the prompt, source metadata and numbered transcript lines. No video frames. |

Whisper settings are in [Whisper](#whisper-speech-to-text) below. The rest of this page is
about choosing and configuring the planner. For how the prompt is built and how to get
better plans, see [ACCURACY.md](ACCURACY.md).

## Choose a planner

| Option | Cost | Your data | Speed | Good for |
|---|---|---|---|---|
| **Local Ollama** (default) | Free | Stays on your PC | Tens of seconds per plan on CPU | Privacy, offline, simple edits |
| **Paid API** | Pay per token | Prompt text goes to the provider | Usually seconds | Tricky instructions, long transcripts, the best reasoning |
| **Free API tier** | Free with limits | Prompt text goes to the provider | Usually seconds | Trying a stronger model without paying |

Any choice is fine. The same prompt, skills and validation are used for all of them; a
stronger model simply follows instructions more reliably. You can switch in **Settings**
and re-plan the same project.

**What is sent:** the system message, your prompt, source metadata (name, duration,
width, height, fps, has audio), the numbered transcript lines, the skill catalogue and the
text of active skills. **Video and audio files are not sent** by MochiCut. With a cloud
provider, that text leaves your PC — see [SECURITY.md](SECURITY.md). Automatic setup may
download model files; after that everything runs offline.

## Local planner with Ollama (default)

Ollama runs models on this PC and listens on `http://127.0.0.1:11434` by default.

### 1. Get Ollama and a model

- Install Ollama for Windows from <https://ollama.com/download>, **or** keep the portable
  `ollama.exe` in `tools/ollama/` inside the repo. MochiCut looks for the program in this
  order: `OLLAMA_EXE` (env var), `ollama` on PATH, `tools/ollama/ollama.exe`, then
  `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`.
- Pull a model. The default is `qwen3:4b`; `qwen2.5:3b` is the smaller alternative used in
  our tests:

  ```powershell
  ollama pull qwen3:4b
  ollama pull qwen2.5:3b
  ```

  If you do not have the `ollama` command, let MochiCut pull into its own model folder:

  ```powershell
  python -m mochicut setup --pull-model qwen3:4b
  ```

  That sets `OLLAMA_MODELS` to `models/ollama` for the pull.
- Reusing models you already have: `python -m mochicut setup --reuse-models "E:\path\models"`
  copies `whisper/` and `ollama/` from that folder into this repo's `models/`.

**Where models live.** When *you* start Ollama yourself (the desktop app or
`ollama serve`), MochiCut uses its running server and whatever models it already has. When
Ollama is **not running** and `auto_start` is on, MochiCut starts the Ollama program with
`OLLAMA_MODELS` pointing at `models/ollama` (unless you already set `OLLAMA_MODELS` in your
environment). In that case a model pulled into Ollama's default store may not appear —
either start Ollama before MochiCut, set `OLLAMA_MODELS` to your store, or copy the models
into `models/ollama` with `--reuse-models`. `python -m mochicut doctor` lists the models
the running server reports and whether your selected model is installed.

### 2. Choose the provider and model in Settings

Open **Settings** (top right), pick **Local Ollama**, and fill in **Ollama host** and
**Planner model**. Press **Test connection & list models** to see the installed models and
pick one. The defaults are already set for a local install:

| Setting | Default | What it does |
|---|---|---|
| `provider` | `ollama` | Use the local Ollama planner. |
| `ollama.host` | `http://127.0.0.1:11434` | Where the Ollama server listens. |
| `ollama.model` | `qwen3:4b` | Model name. A bare name matches the installed tag (e.g. `qwen3` → `qwen3:4b`). |
| `ollama.think` | `false` | Sent as `think` for qwen3 models only. `true` gives more deliberation but is slower. |
| `ollama.auto_start` | `true` | Start a local Ollama server automatically if it is not running. Never auto-starts a remote host. |
| `ollama.num_ctx` | `8192` | Context window in tokens. Raise it if the transcript + skills are long. |
| `ollama.temperature` | `0.2` | Low randomness for repeatable plans (`top_p` is fixed at 0.9). |
| `ollama.num_gpu` | `null` | `null`/omitted lets Ollama decide. Set `0` to force CPU. |
| `ollama.num_thread` | `null` | Optional CPU thread count. |

The Settings modal covers the provider, Ollama host/model and the cloud fields below. The
other Ollama keys in the table (`think`, `auto_start`, `num_ctx`, `temperature`, `num_gpu`,
`num_thread`) are advanced options edited in `data/config.json`, or via
`PATCH /api/settings`.

Settings are saved to `data/config.json` and used on the next plan — normally no restart
is needed. Model settings can also come from the API
(`GET /api/settings`, `PATCH /api/settings`, `GET /api/models?provider=ollama`); the
settings API never returns the API key (see [SECURITY.md](SECURITY.md)).

### 3. How MochiCut talks to Ollama

- On each plan it checks the server (`GET /api/tags`). If it is down, `auto_start` is on
  and the host is `127.0.0.1`/`localhost`, it launches the Ollama program with `serve` and
  waits up to about 70 seconds for it to answer.
- It calls `POST /api/chat` with `stream: false` and `format: "json"`; options are
  `temperature`, `num_ctx`, `top_p: 0.9` and, when set, `num_gpu` / `num_thread`. For qwen3
  models it also sends `think`. Each model call may take up to 25 minutes
  (`timeout=1500`); slow machines and first-run model loading can be slow.
- If the model is missing it lists the installed names and shows the exact `ollama pull`
  command to run.
- Only one sequential video track is planned at a time; the whole prompt may be sent in
  several calls during a retry/skill request within the same run (see [SKILLS.md](SKILLS.md)).

### CPU or GPU?

Ollama picks a GPU by default when it sees one. On the laptop this project was built on, a
small 4 GB GPU made Ollama much slower than CPU. If planning feels stuck, try
`ollama.num_gpu: 0` to force CPU (roughly 10 tokens/s in our runs, around 30–60 s to
re-plan a 38 s clip). It is a hint, not a promise: timings depend on your CPU, RAM, model
and context size. The first call also pays for loading the model. `qwen3:4b` is about
2.5 GB on disk; `qwen2.5:3b` is smaller.

Whisper (speech-to-text) separately uses a GPU when CUDA is usable and falls back to CPU —
see [Whisper](#whisper-speech-to-text).

## Cloud planner: any OpenAI-compatible API

If your provider speaks the OpenAI Chat Completions format, it can be the planner.

### Settings

Open **Settings** and pick **OpenAI-compatible API**, then fill in **API base URL**,
**Model name** and **API key**. Press **Test connection & list models** to fetch the model
ids your endpoint reports.

| Setting | Example | Notes |
|---|---|---|
| `openai.base_url` | `https://api.openai.com/v1` | The prefix **before** `/chat/completions`. Usually ends with `/v1`. Trailing slashes are trimmed. |
| `openai.model` | the exact id from your provider | E.g. `gpt-4o-mini`, `llama-3.3-70b-versatile`, `google/gemini-2.0-flash-001`, … — ids and availability change, so copy the current one from the provider's dashboard or the **Test connection & list models** picker. |
| `openai.api_key` | `sk-…` | Sent as `Authorization: Bearer <key>`. Stored in `data/config.json`. Leave blank after saving to keep the existing key. |

Examples of compatible providers and base URLs (check each provider's current docs and
model names — free tiers and ids change):

| Provider | Base URL | Cost |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | Paid |
| Groq | `https://api.groq.com/openai/v1` | Free tier / paid |
| OpenRouter | `https://openrouter.ai/api/v1` | Many models, some free tiers |
| Google AI Studio (Gemini) | `https://generativelanguage.googleapis.com/v1beta/openai/` | Free tier / paid |
| Claude | via a gateway/provider that exposes an OpenAI-compatible endpoint | Paid |

Any other OpenAI-compatible host works the same way. A local server that exposes such an
endpoint can be used too (with any key or none, depending on the server) — it is just a
different `base_url`.

### How MochiCut calls it

1. `GET {base_url}/models` — used by **Test connection & list models**; it may fail on some
   providers without blocking planning.
2. `POST {base_url}/chat/completions` with `model`, `messages`, `temperature: 0.2`,
   `stream: false`, and `response_format: {"type": "json_object"}`. If the provider
   rejects `response_format` (an HTTP 400 or a message mentioning it), MochiCut retries
   the same request once without it. The key is sent as a Bearer token when set.
3. The reply's `choices[0].message.content` is read as text (string content or a list of
   text parts) and parsed as JSON. `usage` is kept in the internal model metadata only.
   The per-call timeout is 10 minutes (`timeout=600`).

**Vision models:** a cloud model may be able to see images, but v0.1 only sends **text**
(prompt + transcript). Frame-level vision is planned for a later version
([ROADMAP.md](ROADMAP.md)).

**Privacy:** choosing this provider means your prompt, source metadata, transcript lines
and skill text go to that provider. Do not use it for material you cannot share. Video
and audio are still never uploaded by MochiCut. See [SECURITY.md](SECURITY.md).

### Common provider problems

| What you see | Likely cause and fix |
|---|---|
| HTTP 401 / 403 | Missing, wrong or expired API key. Re-enter it in Settings (the field is blank when a key exists; type a new one to replace it). |
| HTTP 404 | Wrong base URL or model id. The base URL usually ends in `/v1`; check the model id is exact and available to your key. |
| HTTP 429 | Rate limit or no credits. Wait, use another model/key, or switch to local Ollama. |
| HTTP 400 mentioning `response_format` | MochiCut already retries once without it. If it still fails, pick a model that supports JSON chat, or one that allows plain JSON replies. |
| "Could not reach …" | Check the internet connection, proxy/firewall and the URL. For a local server, check it is running and the host/port are right. |
| "The server returned something that is not JSON" | Usually a proxy/error page returned with HTTP 200. Check the base URL in a browser or with curl. |
| "The model did not return a usable plan …" | The model's answer was invalid even after retries. Use a stronger model, shorten the transcript, load the right skill or raise `num_ctx` for local models. |
| "Timed out waiting for …" | The provider took longer than 10 minutes (25 for Ollama). Retry or use a faster/smaller model. |

## Config file reference

`data/config.json` is optional; missing keys fall back to the defaults below. The UI's
Settings modal edits the same file. You can also edit it by hand while the server is
stopped:

```json
{
  "provider": "ollama",
  "ollama": {
    "host": "http://127.0.0.1:11434",
    "model": "qwen3:4b",
    "think": false,
    "auto_start": true,
    "num_ctx": 8192,
    "temperature": 0.2,
    "num_gpu": null,
    "num_thread": null
  },
  "openai": {
    "base_url": "",
    "model": "",
    "api_key": ""
  },
  "whisper": { "model": "small", "device": "auto", "language": "", "vad": true },
  "render": { "crf": 20, "preset": "medium" },
  "server": { "host": "127.0.0.1", "port": 8765 },
  "limits": { "transcript_chars": 18000, "max_upload_mb": 8000 }
}
```

`openai.api_key` is stored in plain text and is never returned by the API — a saved key is
shown only as `has_key: true`. See [SECURITY.md](SECURITY.md).

### Environment variables

Environment values are applied after `config.json`, so they win for the keys they set:

| Variable | Effect |
|---|---|
| `MOCHICUT_DATA_DIR` | Use a different `data/` folder (projects, media, exports, config, user skills). Read at startup. |
| `MOCHICUT_MODELS_DIR` | Use a different `models/` folder (Whisper cache and the ollama folder MochiCut uses). Read at startup. |
| `MOCHICUT_PORT` | Override `server.port`. |
| `MOCHICUT_FFMPEG` | Path to the `ffmpeg` render binary. `ffprobe` still needs to be on PATH for probing/import. |
| `OLLAMA_HOST` | Override `ollama.host`; a bare `host:port` gets `http://` added. |
| `OLLAMA_PLANNER_MODEL` | Override `ollama.model`. |
| `OLLAMA_EXE` | Path to the Ollama program used for auto-start. |
| `OLLAMA_MODELS` | If MochiCut starts Ollama itself, this model folder is used when the variable is not already set. |

`python -m mochicut serve --host … --port …` also overrides the bind host/port for that run.

## Whisper (speech-to-text)

Transcription is always local: no speech model is ever a cloud option in v0.1.

| Setting (`whisper.*`) | Default | Notes |
|---|---|---|
| `model` | `small` | A faster-whisper model name. `small` balances speed and accuracy on CPU. Other names (e.g. `base`, `medium`) can be used if you download/cache them. |
| `device` | `auto` | `auto` tries CUDA when usable and otherwise uses CPU. `cpu` or `cuda` force one; a failed CUDA attempt falls back to CPU int8. |
| `language` | `""` | Empty = auto-detect. Set a code like `en`, `si`, `hi` to force one. |
| `vad` | `true` | Voice-activity detection skips silence (500 ms minimum silence). |

- Models are cached under `models/whisper/` (Hugging Face cache layout). Download the
  default with `python -m mochicut setup --download-whisper` or by transcribing once with
  internet access. `--whisper-model medium` chooses another model when downloading.
- `python -m mochicut doctor` checks the model folder exists. If CUDA libraries are
  missing, MochiCut falls back to CPU and the transcript JSON records what ran.
- About speed: the `small` model on CPU took roughly a quarter of real time on the dev
  laptop (38 s of audio → about 9 s). Your PC will differ. Transcripts are cached, so
  re-planning does not re-transcribe.

## Picking a model: what we have measured

These are small local observations from 2026-12-21, not a benchmark. The same 38-second
talking-head clip and "three tips" prompt were tried with the two installed local models:

| Model | Result |
|---|---|
| `qwen2.5:3b` | Missed **two of the three tips**. |
| `qwen3:4b` (default) | Kept **all three tips**, but missed the final explanation sentence. |

That is why `qwen3:4b` is the default — and why the plan is always shown for review before
it changes the timeline. Neither small model is reliable one-shot. For more detail and how
to add your own results, see [EVALUATION.md](EVALUATION.md).

**Practical advice**

- Use a local model for private or simple edits; check the plan and re-ask if it missed a
  requirement. A second attempt with a more explicit prompt often helps.
- For tricky instructions ("keep all three tips and their explanations"), a stronger
  cloud model is worth trying. Load the matching skill and use a specific prompt first —
  it helps every model.
- Bigger is not automatically better at following playbooks. Test candidates on your own
  footage and record what you see.
- You can try any installed Ollama model or any model your API exposes; nothing in the app
  is tied to one name.

## Quick checks

```powershell
python -m mochicut doctor                 # environment, model files, provider, installed models
python -m mochicut setup --reuse-models "D:\mochicut-models"
python -m mochicut setup --download-whisper --pull-model qwen3:4b
```

For installation from scratch, see [SETUP.md](SETUP.md). For what the planner is asked
and how its answer is validated, see [ACCURACY.md](ACCURACY.md).
