import pytest

from mochicut import config, skills


def test_parse_front_matter_and_triggers():
    md = ("---\nname: my-skill\ntitle: My Skill\n"
          "description: Does a thing\ntriggers: alpha, beta, gamma\nversion: 1.2.3\n---\n\n# Body\nDo this.\n")
    s = skills.parse_skill_text(md)
    assert s["id"] == "my-skill" and s["title"] == "My Skill"
    assert s["triggers"] == ["alpha", "beta", "gamma"]
    assert "Do this." in s["content"]


def test_parse_without_front_matter_uses_fallback():
    s = skills.parse_skill_text("Just some instructions.", fallback_id="My Skill!")
    assert s["id"] == "my-skill"
    assert s["content"] == "Just some instructions."


def test_builtin_skills_are_present():
    all_skills = skills.list_skills()
    ids = {s["id"] for s in all_skills}
    assert len(all_skills) >= 5
    assert "short-form-reel" in ids
    for s in all_skills:
        assert s["description"] and s["content"].strip()


def test_match_skills_keywords():
    ids = skills.match_skills("Make a TikTok vertical short with captions please")
    assert "short-form-reel" in ids
    assert "captions" in ids


def test_import_and_delete_user_skill(data_env):
    md = "---\nname: my-custom-skill\ndescription: My own workflow\ntriggers: unicorn\n---\nDo the unicorn thing."
    sk = skills.import_skill(md)
    assert sk["id"] == "my-custom-skill"
    assert any(s["id"] == "my-custom-skill" for s in skills.list_skills())
    assert "my-custom-skill" in skills.match_skills("do my unicorn edit")
    assert skills.delete_user_skill("my-custom-skill")
    assert skills.get_skill("my-custom-skill") is None


def test_cannot_overwrite_builtin():
    md = "---\nname: captions\ndescription: x\n---\nbody"
    with pytest.raises(ValueError):
        skills.import_skill(md)


def test_active_instructions_contains_content():
    text = skills.active_instructions(["captions"])
    assert "captions" in text.lower()
    assert len(text) > 50