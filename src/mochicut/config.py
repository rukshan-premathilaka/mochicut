"""Configuration and filesystem paths for MochiCut."""
from __future__ import annotations

import copy
import json
import os
from pathlib import Path
from typing import Any

# src/mochicut/config.py -> repo root is three levels up
ROOT = Path(__file__).resolve().parents[2]
WEB_DIR = ROOT / "web"
BUILTIN_SKILLS_DIR = ROOT / "skills"

DATA_DIR = Path(os.environ.get("MOCHICUT_DATA_DIR") or (ROOT / "data")).resolve()
MODELS_DIR = Path(os.environ.get("MOCHICUT_MODELS_DIR") or (ROOT / "models")).resolve()
TOOLS_DIR = ROOT / "tools"

DEFAULTS: dict[str, Any] = {
    "provider": "ollama",  # "ollama" (local) or "openai" (any OpenAI-compatible API)
    "ollama": {
        "host": "http://127.0.0.1:11434",
        "model": "qwen3:4b",
        "think": False,
        "auto_start": True,
        "num_ctx": 8192,
        "temperature": 0.2,
        "num_gpu": None,
        "num_thread": None,
    },
    "openai": {
        "base_url": "",
        "model": "",
        "api_key": "",
    },
    "whisper": {
        "model": "small",
        "device": "auto",
        "language": "",
        "vad": True,
    },
    "render": {"crf": 20, "preset": "medium"},
    "server": {"host": "127.0.0.1", "port": 8765},
    "limits": {
        "transcript_chars": 18000,
        "max_upload_mb": 8000,
    },
}


def _deep_merge(base: dict, extra: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (extra or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def config_path() -> Path:
    return DATA_DIR / "config.json"


def ensure_dirs() -> None:
    for p in (DATA_DIR, DATA_DIR / "projects", DATA_DIR / "media", DATA_DIR / "exports",
              DATA_DIR / "skills", MODELS_DIR):
        p.mkdir(parents=True, exist_ok=True)


def get_config() -> dict[str, Any]:
    """Return the merged config (defaults <- config.json <- selected env vars)."""
    cfg = copy.deepcopy(DEFAULTS)
    path = config_path()
    if path.is_file():
        try:
            stored = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(stored, dict):
                cfg = _deep_merge(cfg, stored)
        except Exception:
            pass
    if os.environ.get("OLLAMA_HOST"):
        host = os.environ["OLLAMA_HOST"].strip()
        if not host.startswith(("http://", "https://")):
            host = "http://" + host
        cfg["ollama"]["host"] = host
    if os.environ.get("OLLAMA_PLANNER_MODEL"):
        cfg["ollama"]["model"] = os.environ["OLLAMA_PLANNER_MODEL"]
    if os.environ.get("MOCHICUT_PORT"):
        try:
            cfg["server"]["port"] = int(os.environ["MOCHICUT_PORT"])
        except ValueError:
            pass
    return cfg


def save_config(cfg: dict[str, Any]) -> dict[str, Any]:
    """Persist a partial config and return the merged result."""
    ensure_dirs()
    current = get_config()
    merged = _deep_merge(current, cfg)
    # Never store obvious accidental whitespace in keys
    if isinstance(merged.get("openai"), dict):
        merged["openai"]["api_key"] = str(merged["openai"].get("api_key", "")).strip()
    temp = config_path().with_suffix(".tmp")
    temp.write_text(json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp, config_path())
    return merged


def public_config(cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """Config that is safe to send to the browser (no API key value)."""
    c = get_config() if cfg is None else cfg
    c = copy.deepcopy(c)
    oa = c.get("openai", {})
    key = str(oa.get("api_key") or "")
    oa["api_key"] = ""
    oa["has_key"] = bool(key)
    return c