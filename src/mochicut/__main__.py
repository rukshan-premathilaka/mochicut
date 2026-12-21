"""Command line entry: python -m mochicut serve | doctor | setup | version."""
from __future__ import annotations

import argparse
import os
import shutil
import sys
import threading
import webbrowser
from pathlib import Path

from . import __version__, config, llm


def _cmd_doctor(args) -> int:
    print("MochiCut doctor — checking this PC...\n")
    problems = 0

    print("Python", sys.version.split()[0], "at", sys.executable)

    ff = shutil.which("ffmpeg")
    fpf = shutil.which("ffprobe")
    if ff and fpf:
        print("[ok] ffmpeg:", ff)
    else:
        problems += 1
        print("[!!] ffmpeg/ffprobe not found on PATH. Install FFmpeg, or set MOCHICUT_FFMPEG.")

    try:
        import faster_whisper  # noqa
        print("[ok] faster-whisper is importable")
    except Exception as e:
        problems += 1
        print("[!!] faster-whisper missing:", e)
        print("     Run: pip install -r requirements.txt")

    wdir = Path(config.MODELS_DIR) / "whisper"
    has_whisper_cache = wdir.is_dir() and any(wdir.glob("models--*"))
    if has_whisper_cache:
        print("[ok] Whisper model cache:", wdir)
    else:
        problems += 1
        print("[!!] Whisper model is not downloaded. Run: python -m mochicut setup --download-whisper")
        print("     (or copy your existing models/whisper folder into:", wdir, ")")

    print("data dir:", config.DATA_DIR)
    print("models dir:", config.MODELS_DIR)

    cfg = config.get_config()
    print("provider:", cfg.get("provider"))

    exe = llm.find_ollama_exe()
    if exe:
        print("[ok] Ollama program:", exe)
    else:
        print("[--] Ollama program not found (needed only for local models).")

    tags = llm.ollama_tags(cfg)
    if tags is None:
        print("[--] Ollama server not running right now; it will be auto-started when needed (if auto_start is on).")
    else:
        names = llm._ollama_names(tags)
        print("[ok] Ollama models:", ", ".join(names) or "(none)")
        if cfg.get("provider") == "ollama":
            if llm._match_model(cfg["ollama"].get("model", ""), names):
                print("[ok] Selected local model is installed:", cfg["ollama"].get("model"))
            else:
                problems += 1
                print("[!!] Selected local model is not installed:", cfg["ollama"].get("model"))
                print("     Run: ollama pull", cfg["ollama"].get("model"))

    if cfg.get("provider") == "openai":
        oa = cfg.get("openai", {})
        if oa.get("base_url") and oa.get("model"):
            print("[ok] OpenAI-compatible provider configured:", oa.get("model"), "@", oa.get("base_url"))
        else:
            problems += 1
            print("[!!] provider=openai but base_url/model is missing. Open Settings → Models.")
        print("[--] API key saved:", "yes" if oa.get("api_key") else "no")

    print()
    if problems:
        print(f"{problems} item(s) need attention. You can still try: python -m mochicut serve")
        return 1
    print("Everything looks ready. Start with: python -m mochicut serve")
    return 0


def _cmd_setup(args) -> int:
    config.ensure_dirs()
    reuse = args.reuse_models

    if reuse is None:
        # Convenience: if a sibling ../models exists with our expected folders, use it.
        for cand in (Path.cwd() / "models", Path.cwd().parent / "models"):
            if (cand / "whisper").is_dir() or (cand / "ollama").is_dir():
                reuse = str(cand)
                break

    if reuse:
        src = Path(reuse).expanduser().resolve()
        print("Reusing models from:", src)
        for sub in ("whisper", "ollama"):
            s = src / sub
            if s.is_dir():
                d = Path(config.MODELS_DIR) / sub
                d.parent.mkdir(parents=True, exist_ok=True)
                print(f"  copying {sub} -> {d} ...")
                shutil.copytree(s, d, dirs_exist_ok=True)
                print("  done")
            else:
                print(f"  (no {sub} folder found in {src})")
    else:
        print("No existing models folder given (use --reuse-models PATH if you have one).")

    if args.download_whisper:
        print("Downloading Whisper model:", args.whisper_model)
        from faster_whisper import WhisperModel
        WhisperModel(args.whisper_model, device="cpu", compute_type="int8",
                     download_root=str(Path(config.MODELS_DIR) / "whisper"))
        print("Whisper model ready.")

    if args.pull_model:
        exe = llm.find_ollama_exe()
        if not exe:
            print("Ollama not found. Install Ollama or put it in tools/ollama first.")
            return 1
        try:
            llm.ensure_ollama_server(config.get_config())
        except Exception as e:
            print("Could not start Ollama:", e)
            return 1
        env = os.environ.copy()
        env["OLLAMA_MODELS"] = str(Path(config.MODELS_DIR) / "ollama")
        print("Pulling model with Ollama:", args.pull_model)
        r = __import__("subprocess").run([str(exe), "pull", args.pull_model], env=env)
        if r.returncode != 0:
            print("Ollama pull failed.")
            return r.returncode

    print("Setup step finished. Run: python -m mochicut doctor")
    return 0


def _cmd_serve(args) -> int:
    cfg = config.get_config()
    host = args.host or cfg["server"].get("host", "127.0.0.1")
    port = args.port or int(cfg["server"].get("port", 8765))
    config.ensure_dirs()
    url = f"http://{host}:{port}"
    print(f"🍡 MochiCut is starting at {url}")
    print("   API docs:", url + "/api/docs")
    print("   Press Ctrl+C to stop.")
    if host not in ("127.0.0.1", "localhost"):
        print("WARNING: you are binding to a non-local interface. Other devices on your network may reach it.")
    if not args.no_browser:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    import uvicorn
    uvicorn.run("mochicut.server:app", host=host, port=port, log_level="info")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="mochicut", description="MochiCut — local-first AI video editing pet")
    ap.add_argument("--version", action="version", version="MochiCut " + __version__)
    sub = ap.add_subparsers(dest="command")

    s = sub.add_parser("serve", help="start the local web app")
    s.add_argument("--host", default=None)
    s.add_argument("--port", type=int, default=None)
    s.add_argument("--no-browser", action="store_true")
    s.set_defaults(func=_cmd_serve)

    d = sub.add_parser("doctor", help="check the environment")
    d.set_defaults(func=_cmd_doctor)

    su = sub.add_parser("setup", help="copy/download models and check the setup")
    su.add_argument("--reuse-models", default=None, help="folder that contains whisper/ and ollama/ model folders")
    su.add_argument("--download-whisper", action="store_true")
    su.add_argument("--whisper-model", default="small")
    su.add_argument("--pull-model", default=None, help="e.g. qwen3:4b (uses Ollama)")
    su.set_defaults(func=_cmd_setup)

    if not argv:
        argv = sys.argv[1:]
    args = ap.parse_args(argv)
    if not getattr(args, "func", None):
        ap.print_help()
        return 0
    return args.func(args) or 0


if __name__ == "__main__":
    raise SystemExit(main())