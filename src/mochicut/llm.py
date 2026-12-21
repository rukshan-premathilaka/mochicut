"""Model connectors: local Ollama and any OpenAI-compatible HTTP API."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from . import config


class LLMError(RuntimeError):
    pass


def _request_json(url: str, payload=None, headers: dict | None = None, timeout: int = 60):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    h = {"Content-Type": "application/json", "Accept": "application/json"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, method="POST" if payload is not None else "GET", headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            try:
                return json.loads(raw)
            except Exception:
                raise LLMError("The server returned something that is not JSON: " + raw[:200])
    except urllib.error.HTTPError as e:
        try:
            detail = e.read().decode("utf-8", "replace")[:600]
        except Exception:
            detail = ""
        raise LLMError(f"HTTP {e.code} from {url}: {detail}") from None
    except urllib.error.URLError as e:
        raise LLMError(f"Could not reach {url}: {e.reason}") from None
    except TimeoutError:
        raise LLMError(f"Timed out waiting for {url}") from None


# ----------------------------------------------------------------- Ollama ----

def find_ollama_exe() -> Path | None:
    candidates: list[Path] = []
    if os.environ.get("OLLAMA_EXE"):
        candidates.append(Path(os.environ["OLLAMA_EXE"]))
    w = shutil.which("ollama")
    if w:
        candidates.append(Path(w))
    candidates.append(Path(config.ROOT) / "tools" / "ollama" / "ollama.exe")
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidates.append(Path(local) / "Programs" / "Ollama" / "ollama.exe")
    for c in candidates:
        try:
            if c and c.is_file():
                return c
        except Exception:
            pass
    return None


def _ollama_host(cfg: dict) -> str:
    return str(cfg.get("ollama", {}).get("host") or "http://127.0.0.1:11434").rstrip("/")


def ollama_tags(cfg: dict, timeout: int = 5) -> dict | None:
    try:
        return _request_json(_ollama_host(cfg) + "/api/tags", timeout=timeout)
    except Exception:
        return None


def ensure_ollama_server(cfg: dict, timeout: int = 70) -> dict:
    """Return /api/tags; if the server is down and allowed, start the local binary."""
    tags = ollama_tags(cfg)
    if tags is not None:
        return tags
    oc = cfg.get("ollama", {})
    host = _ollama_host(cfg)
    if not oc.get("auto_start", True):
        raise LLMError("Ollama is not running. Start it, or enable auto_start in Settings.")
    parsed = urllib.parse.urlparse(host)
    if parsed.hostname not in ("127.0.0.1", "localhost"):
        raise LLMError(f"Can not auto-start a remote Ollama at {host}. Start it yourself.")
    exe = find_ollama_exe()
    if exe is None:
        raise LLMError("Ollama is not running and the Ollama program was not found. "
                       "Install it from https://ollama.com/download or put the portable Ollama in tools/ollama/.")
    env = os.environ.copy()
    env.setdefault("OLLAMA_MODELS", str(Path(config.MODELS_DIR) / "ollama"))
    if parsed.port:
        env.setdefault("OLLAMA_HOST", f"127.0.0.1:{parsed.port}")
    print(f"[mochicut] starting Ollama: {exe}", flush=True)
    kwargs = {}
    if os.name == "nt":
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    try:
        subprocess.Popen([str(exe), "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         env=env, **kwargs)
    except Exception as e:
        raise LLMError(f"Could not start Ollama: {e}") from None
    t0 = time.time()
    while time.time() - t0 < timeout:
        time.sleep(1.5)
        tags = ollama_tags(cfg, 3)
        if tags is not None:
            return tags
    raise LLMError("Ollama did not start in time. Try running 'ollama serve' in a terminal and see its messages.")


def _ollama_names(tags: dict) -> list[str]:
    return [m.get("name") or m.get("model") or "" for m in (tags or {}).get("models", [])]


def _match_model(wanted: str, names: list[str]) -> str | None:
    for n in names:
        if n == wanted:
            return n
    for n in names:
        if n.split(":")[0] == wanted.split(":")[0]:
            return n
    return None


class OllamaProvider:
    name = "ollama"

    def __init__(self, cfg: dict):
        oc = cfg.get("ollama", {})
        self.cfg = cfg
        self.host = _ollama_host(cfg)
        self.model = oc.get("model") or "qwen3:4b"
        self.oc = oc

    def list_models(self) -> list[str]:
        tags = ensure_ollama_server(self.cfg)
        return _ollama_names(tags)

    def chat(self, messages: list[dict], timeout: int = 1500) -> tuple[str, dict]:
        tags = ensure_ollama_server(self.cfg)
        names = _ollama_names(tags)
        actual = _match_model(self.model, names)
        if actual is None:
            exe = find_ollama_exe()
            hint = f'"{exe}" pull {self.model}' if exe else f"ollama pull {self.model}"
            raise LLMError(
                f"Local model '{self.model}' is not installed. Installed: {', '.join(names) or '(none)'}.\n"
                f"Open Settings → Models and pick an installed model, or run: {hint}"
            )
        oc = self.oc
        options = {"temperature": float(oc.get("temperature", 0.2)),
                   "num_ctx": int(oc.get("num_ctx", 8192)), "top_p": 0.9}
        if oc.get("num_gpu") is not None:
            options["num_gpu"] = int(oc["num_gpu"])
        if oc.get("num_thread"):
            options["num_thread"] = int(oc["num_thread"])
        payload = {"model": actual, "messages": messages, "stream": False,
                   "format": "json", "options": options}
        if "qwen3" in actual.lower():
            payload["think"] = bool(oc.get("think", False))
        r = _request_json(self.host + "/api/chat", payload, timeout=timeout)
        content = (r.get("message") or {}).get("content") or ""
        meta = {"provider": "ollama", "model": actual,
                "total_duration_s": round(float(r.get("total_duration", 0)) / 1e9, 1),
                "eval_count": r.get("eval_count")}
        return content, meta


# ------------------------------------------- OpenAI-compatible (paid/free) ----

class OpenAICompatProvider:
    name = "openai"

    def __init__(self, cfg: dict):
        oc = cfg.get("openai", {})
        self.cfg = cfg
        self.base_url = str(oc.get("base_url") or "").strip().rstrip("/")
        self.model = str(oc.get("model") or "").strip()
        self.api_key = str(oc.get("api_key") or "").strip()

    def _headers(self) -> dict:
        h = {}
        if self.api_key:
            h["Authorization"] = "Bearer " + self.api_key
        return h

    def list_models(self) -> list[str]:
        if not self.base_url:
            raise LLMError("No API base URL configured. Open Settings → Models.")
        r = _request_json(self.base_url + "/models", headers=self._headers(), timeout=30)
        items = r.get("data") if isinstance(r, dict) else []
        return [str(i.get("id") or "") for i in (items or []) if i.get("id")]

    def chat(self, messages: list[dict], timeout: int = 600) -> tuple[str, dict]:
        if not self.base_url or not self.model:
            raise LLMError("The cloud model is not configured. Open Settings → Models and fill "
                           "base URL + model name (and API key for most providers).")
        url = self.base_url + "/chat/completions"
        body = {"model": self.model, "messages": messages, "temperature": 0.2, "stream": False}
        body_with_fmt = dict(body, response_format={"type": "json_object"})
        try:
            r = _request_json(url, body_with_fmt, headers=self._headers(), timeout=timeout)
        except LLMError as e:
            # Some providers do not support response_format — retry once without it.
            if "response_format" in str(e).lower() or "400" in str(e)[:30]:
                r = _request_json(url, body, headers=self._headers(), timeout=timeout)
            else:
                raise
        try:
            msg = r["choices"][0]["message"]
            content = msg.get("content")
            if isinstance(content, list):
                content = "".join(p.get("text", "") if isinstance(p, dict) else str(p) for p in content)
            content = content or ""
        except Exception:
            raise LLMError("Unexpected reply shape from the OpenAI-compatible API: " + str(r)[:300])
        meta = {"provider": "openai", "model": self.model, "usage": r.get("usage")}
        return content, meta


def get_provider(cfg: dict | None = None):
    cfg = cfg or config.get_config()
    p = (cfg.get("provider") or "ollama").lower()
    if p == "ollama":
        return OllamaProvider(cfg)
    if p == "openai":
        return OpenAICompatProvider(cfg)
    raise LLMError(f"Unknown provider '{p}' (use 'ollama' or 'openai').")
