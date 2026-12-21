from mochicut import captions
from mochicut.models import Clip, MediaAsset, Project


def _project():
    p = Project(name="cap")
    m = MediaAsset(name="a.mp4", path="media/x/a.mp4", kind="video", duration=12,
                   width=1080, height=1920, fps=30, has_audio=True)
    p.media.append(m)
    return p, m


def test_chunks_follow_cut_and_speed():
    p, m = _project()
    p.clips = [Clip(media_id=m.id, start=2.0, end=6.0, speed=2.0)]
    tr = {"segments": [{"start": 2.1, "end": 2.5, "text": "Hello there", "words": [
        {"text": "Hello", "start": 2.1, "end": 2.3},
        {"text": "there", "start": 2.3, "end": 2.5},
    ]}, {"start": 6.5, "end": 7.0, "text": "after the cut", "words": [
        {"text": "after", "start": 6.5, "end": 6.7}, {"text": "the", "start": 6.7, "end": 6.8},
        {"text": "cut", "start": 6.8, "end": 7.0}]}]}
    chunks = captions.build_caption_chunks(p, {m.id: tr}, 1080, 1920)
    assert chunks
    first = chunks[0]
    assert first["text"] == "Hello there"
    assert abs(first["start"] - 0.05) < 0.01
    assert abs(first["end"] - 0.25) < 0.01
    # the text after the cut must not appear
    assert all("after" not in c["text"] for c in chunks)


def test_ass_and_srt_escape_and_format():
    chunks = [{"start": 0.0, "end": 1.25, "text": "Hello {world}\nagain"}]
    ass = captions.make_ass(chunks, 1080, 1920, "bold")
    srt = captions.make_srt(chunks)
    assert "[Events]" in ass and "Dialogue: 0" in ass
    assert "{world}" not in ass and "(world)" in ass
    assert "00:00:00,000 --> 00:00:01,250" in srt


def test_write_captions(tmp_path):
    chunks = [{"start": 0.0, "end": 1.0, "text": "Hi there"}]
    a, s = captions.write_captions(chunks, 1280, 720, tmp_path)
    assert a.is_file() and s.is_file()
    assert "Hi there" in s.read_text(encoding="utf-8")
    assert "PlayResX: 1280" in a.read_text(encoding="utf-8-sig")
