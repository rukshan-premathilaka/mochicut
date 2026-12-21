from mochicut import timeline
from mochicut.models import Clip, MediaAsset, Project, Transition


def _project(duration=20.0, w=1920, h=1080):
    p = Project(name="t")
    m = MediaAsset(name="a.mp4", path="media/x/a.mp4", kind="video", duration=duration,
                   width=w, height=h, fps=30, has_audio=True)
    p.media.append(m)
    return p, m


def test_add_clip_defaults_to_full_media():
    p, m = _project()
    c = timeline.add_clip(p, m.id)
    assert c.start == 0 and c.end == 20.0
    assert timeline.total_duration(p) == 20.0


def test_add_clip_rejects_audio_asset():
    p = Project(name="t")
    p.media.append(MediaAsset(name="song.mp3", path="media/x/song.mp3", kind="audio", duration=30))
    try:
        timeline.add_clip(p, p.media[0].id)
        assert False, "should raise"
    except ValueError as e:
        assert "video" in str(e)


def test_clip_speed_changes_output_duration():
    p, m = _project()
    p.clips = [Clip(media_id=m.id, start=10, end=20, speed=2.0),
               Clip(media_id=m.id, start=0, end=10, speed=0.5)]
    assert timeline.clip_duration(p.clips[0]) == 5.0
    assert timeline.clip_duration(p.clips[1]) == 20.0
    assert timeline.total_duration(p) == 25.0
    assert timeline.timeline_ranges(p) == [(0.0, 5.0), (5.0, 25.0)]


def test_locate_uses_output_timeline():
    p, m = _project()
    p.clips = [Clip(media_id=m.id, start=0, end=10), Clip(media_id=m.id, start=10, end=20, speed=2.0)]
    idx, local = timeline.locate(p, 3.0)
    assert idx == 0 and local == 3.0
    idx, local = timeline.locate(p, 5.0)   # second clip starts at 10s... 5 < 10 -> wait
    assert idx == 0  # still in first clip because first = 10s output


def test_locate_second_clip_and_split_with_speed():
    p, m = _project()
    p.clips = [Clip(media_id=m.id, start=0, end=10), Clip(media_id=m.id, start=10, end=20, speed=2.0)]
    assert timeline.locate(p, 12.5)[0] == 1
    _, local = timeline.locate(p, 12.5)
    assert abs(local - 2.5) < 1e-6   # 12.5 - 10s
    a, b = timeline.split_at_timeline(p, 12.5)
    assert len(p.clips) == 3
    assert a.start == 10 and a.end == 15 and b.start == 15 and b.end == 20
    assert timeline.total_duration(p) == 15.0


def test_split_too_close_raises():
    p, m = _project()
    timeline.add_clip(p, m.id, 0, 5)
    try:
        timeline.split_at_timeline(p, 0.001)
        assert False
    except ValueError:
        pass


def test_move_duplicate_reorder_remove():
    p, m = _project()
    c1 = timeline.add_clip(p, m.id, 0, 2)
    c2 = timeline.add_clip(p, m.id, 2, 4)
    timeline.move_clip(p, c2.id, -1)
    assert [c.id for c in p.clips] == [c2.id, c1.id]
    d = timeline.duplicate_clip(p, c1.id)
    assert len(p.clips) == 3 and d.id != c1.id
    timeline.reorder_clips(p, [d.id, c2.id])
    assert [c.id for c in p.clips] == [d.id, c2.id]
    timeline.remove_clip(p, c2.id)
    assert len(p.clips) == 1


def test_resolve_output_original_and_aspects():
    p, m = _project(w=3840, h=2160)
    assert timeline.resolve_output(p)[:2] == (1920, 1080)
    p.aspect = "vertical"
    assert timeline.resolve_output(p)[:2] == (1080, 1920)
    p.aspect = "square"
    assert timeline.resolve_output(p)[:2] == (1080, 1080)
    p.width, p.height = 270, 480
    assert timeline.resolve_output(p)[:2] == (270, 480)


def test_clip_validation():
    try:
        Clip(media_id="m", start=5, end=5)
        assert False
    except Exception:
        pass
    c = Clip(media_id="m", start=0, end=10, speed=99.0)
    assert c.speed == 4.0
    t = Transition(type="weird", duration=100)
    assert t.type == "none" and t.duration == 3.0
