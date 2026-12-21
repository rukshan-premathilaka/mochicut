import pytest

from mochicut import media, render, store, timeline, transcript
from mochicut.models import ColorGrade, Transition


def test_render_vertical_with_captions_speed_color_fade(data_env, make_video):
    p = store.create_project("Render test")
    a = media.import_file(p, make_video("render_a.mp4", seconds=2.0, color="red", tone=440))
    b = media.import_file(p, make_video("render_b.mp4", seconds=2.0, color="blue", tone=660))

    c1 = timeline.add_clip(p, a.id, 0, 2)
    c2 = timeline.add_clip(p, b.id, 0, 2)
    c2.speed = 2.0
    c2.color = ColorGrade(preset="warm", brightness=0.02, contrast=1.04, saturation=1.12)
    c2.transition_in = Transition(type="fade", duration=0.3)

    p.aspect = "vertical"
    p.width, p.height, p.fps = 270, 480, 10
    p.captions.enabled = True

    tr = {"segments": [{"start": 0.1, "end": 1.2, "text": "Hello world", "words": [
        {"text": "Hello", "start": 0.1, "end": 0.5},
        {"text": "world", "start": 0.6, "end": 1.2},
    ]}]}
    transcript.save_transcript(p.id, a.id, tr)
    store.save_project(p)

    rec = render.render_project(p)
    out = store.export_dir(p.id) / rec.filename
    assert out.is_file()
    assert rec.width == 270 and rec.height == 480
    assert abs(rec.duration - 3.0) < 0.3
    info = media.probe(out)
    assert info["has_audio"] is True
    assert info["width"] == 270 and info["height"] == 480
    assert (store.project_dir(p.id) / "last_captions.srt").is_file()
    assert "Hello" in (store.project_dir(p.id) / "last_captions.srt").read_text(encoding="utf-8")
    assert p.exports and p.exports[-1].filename == rec.filename


def test_render_empty_timeline_raises(data_env):
    p = store.create_project("Empty")
    with pytest.raises(render.RenderError):
        render.render_project(p)
