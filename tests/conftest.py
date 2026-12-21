from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from mochicut import config


@pytest.fixture()
def data_env(tmp_path, monkeypatch):
    """Point the whole app at a fresh temporary data folder."""
    monkeypatch.setattr(config, "DATA_DIR", tmp_path / "data")
    monkeypatch.setattr(config, "MODELS_DIR", tmp_path / "models")
    config.ensure_dirs()
    return tmp_path / "data"


@pytest.fixture(scope="session")
def make_video(tmp_path_factory):
    """Make a tiny local MP4 with ffmpeg (colour + sine tone)."""
    base = tmp_path_factory.mktemp("videos")

    def _make(name="tiny.mp4", seconds=2.0, color="red", tone=440, width=160, height=120, fps=10):
        p = base / name
        cmd = [
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", f"color=c={color}:s={width}x{height}:r={fps}:d={seconds}",
            "-f", "lavfi", "-i", f"sine=frequency={tone}:duration={seconds}",
            "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "64k", str(p),
        ]
        r = subprocess.run(cmd, capture_output=True, text=True)
        assert r.returncode == 0, "ffmpeg fixture failed: " + r.stderr[-1000:]
        return p

    return _make
