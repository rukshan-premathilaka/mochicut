import json

from mochicut import config, planner, store, transcript
from mochicut.models import MediaAsset


def _lines():
    return [
        {"id": 1, "media_id": "m1", "start": 0.0, "end": 2.0, "text": "Intro."},
        {"id": 2, "media_id": "m1", "start": 2.0, "end": 4.0, "text": "First tip."},
        {"id": 3, "media_id": "m1", "start": 4.0, "end": 6.0, "text": "More first tip."},
        {"id": 4, "media_id": "m1", "start": 6.0, "end": 8.0, "text": "Second tip."},
    ]


def test_extract_json_handles_fences():
    fence = chr(96) * 3
    raw = "definitely json:\n" + fence + "json\n{\"a\": 1}\n" + fence
    assert planner.extract_json(raw) == {"a": 1}
    assert planner.extract_json("prefix {\"b\": 2} suffix") == {"b": 2}


def test_infer_format():
    x = planner.infer_format("Make a vertical TikTok with captions and warm colour")
    assert x["aspect"] == "vertical" and x["captions"] is True and x["color_preset"] == "warm"
    y = planner.infer_format("Turn this into a YouTube Short with subtitles")
    assert y["aspect"] == "vertical" and y["captions"] is True
    z = planner.infer_format("A 60-second YouTube video, no captions, do not crop")
    assert z["aspect"] == "landscape" and z["captions"] is False and z["fit"] == "contain"


def test_normalize_plan_basic_and_speed():
    raw = {"title": "Test", "summary": "s", "checklist": ["x"], "aspect": "vertical",
           "captions": True, "fit": "cover", "color_preset": "warm",
           "segments": [{"from_line": 2, "to_line": 3, "speed": 2.0,
                         "transition_in": {"type": "fade", "duration": 0.3}},
                        {"from_line": 4, "to_line": 4}]}
    plan, issues = planner.normalize_plan(raw, _lines(), "Make it.")
    assert plan
    assert plan["aspect"] == "vertical" and plan["captions"] is True
    assert plan["color_preset"] == "warm"
    assert len(plan["segments"]) == 2
    assert plan["segments"][0]["speed"] == 2.0
    assert plan["segments"][0]["transition_in"]["type"] == "fade"
    assert abs(plan["total_duration"] - 4.0) < 0.01


def test_normalize_plan_merges_touching_ranges():
    raw = {"segments": [{"from_line": 1, "to_line": 2}, {"from_line": 3, "to_line": 3}]}
    plan, issues = planner.normalize_plan(raw, _lines(), "Make it.")
    assert plan and len(plan["segments"]) == 1
    assert plan["segments"][0]["to_line"] == 3
    assert plan["total_duration"] == 6.0


def test_normalize_plan_rejects_bad_lines():
    plan, issues = planner.normalize_plan({"segments": [{"from_line": 99, "to_line": 100}]},
                                            _lines(), "Make it.")
    assert plan is None
    assert any("range" in i for i in issues)


def test_keyword_hints_override_llm_booleans():
    raw = {"aspect": "original", "captions": False,
           "segments": [{"from_line": 2, "to_line": 2}]}
    plan, _ = planner.normalize_plan(raw, _lines(), "Make a vertical TikTok with captions.")
    assert plan["aspect"] == "vertical" and plan["captions"] is True


def test_color_presets_and_clamp():
    raw = {"color_preset": "nonsense", "segments": [{"from_line": 1, "to_line": 1, "speed": 99}]}
    plan, _ = planner.normalize_plan(raw, _lines(), "Make it.")
    assert plan["color_preset"] == "none"
    assert plan["segments"][0]["speed"] == 4.0
    g = planner.color_for_preset("bw")
    assert g.saturation == 0.0 and g.contrast == 1.1


def test_plan_edit_model_asks_for_skill_then_applies(data_env, monkeypatch):
    p = store.create_project("Demo")
    p.media.append(MediaAsset(name="a.mp4", path="media/x/a.mp4", kind="video", duration=30,
                              width=1280, height=720, fps=30, has_audio=True))
    store.save_project(p)

    lines = [dict(l, media_id=p.media[0].id) for l in _lines()]
    monkeypatch.setattr(transcript, "project_lines", lambda project: (lines, []))
    monkeypatch.setattr(planner.skills, "match_skills", lambda q: [])

    calls = []

    class FakeProvider:
        name = "fake"
        model = "fake-model"

        def chat(self, messages, timeout=1500):
            calls.append(messages)
            if len(calls) == 1:
                return json.dumps({"use_skills": ["captions"]}), {"provider": "fake", "model": "fake-model"}
            return json.dumps({"title": "T", "summary": "S", "checklist": [],
                               "use_skills": [], "aspect": "vertical", "captions": True,
                               "fit": "contain", "color_preset": "warm",
                               "segments": [{"from_line": 2, "to_line": 3}]}), {"provider": "fake", "model": "fake-model"}

    monkeypatch.setattr(planner.llm, "get_provider", lambda cfg=None: FakeProvider())
    plan = planner.plan_edit(p, "Make it lovely.", cfg=config.get_config())
    assert len(calls) == 2
    assert "captions" in plan["skills_used"]
    assert "SKILL" in calls[1][-1]["content"]
    assert p.last_plan is not None

    res = planner.apply_plan(p, plan)
    assert p.aspect == "vertical" and p.captions.enabled is True
    assert len(p.clips) == 1 and p.clips[0].speed == 1.0
    assert p.clips[0].color.preset == "warm"
    assert res["clips"] == 1