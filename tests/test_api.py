from fastapi.testclient import TestClient

from mochicut.server import app

client = TestClient(app)


def test_health_meta_and_skill_list(data_env):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True
    meta = client.get("/api/meta").json()
    assert "vertical" in meta["aspects"]
    assert any(c["id"] == "warm" for c in meta["color_presets"])
    sk = client.get("/api/skills").json()["skills"]
    assert any(s["id"] == "captions" for s in sk)


def test_project_lifecycle_and_clip_update(data_env, make_video):
    r = client.post("/api/projects", json={"name": "API Demo"})
    assert r.status_code == 200
    pid = r.json()["id"]
    assert client.get(f"/api/projects/{pid}").json()["name"] == "API Demo"

    with open(make_video("api_test.mp4", seconds=1.5), "rb") as fh:
        r = client.post(f"/api/projects/{pid}/media",
                        files={"file": ("api_test.mp4", fh, "video/mp4")})
    assert r.status_code == 200, r.text
    payload = r.json()["project"]
    assert len(payload["media"]) == 1
    mid = payload["media"][0]["id"]
    assert payload["media"][0]["has_transcript"] is False

    clip = {"id": "c_test1", "media_id": mid, "start": 0.0, "end": 1.0, "speed": 1.0,
            "volume": 1.0, "color": {"preset": "none", "brightness": 0.0, "contrast": 1.0, "saturation": 1.0},
            "transition_in": {"type": "none", "duration": 0.4}}
    r = client.patch(f"/api/projects/{pid}", json={"clips": [clip], "aspect": "vertical"})
    assert r.status_code == 200, r.text
    assert len(r.json()["clips"]) == 1
    assert r.json()["aspect"] == "vertical"
    assert r.json()["duration"] == 1.0

    lines = client.get(f"/api/projects/{pid}/transcript").json()
    assert lines["count"] == 0 and mid in lines["missing"]

    # Planning without a transcript must give a friendly 400.
    r = client.post(f"/api/projects/{pid}/plan", json={"prompt": "make it short"})
    assert r.status_code == 400
    assert "transcript" in r.json()["detail"].lower()

    # Load a skill on the project
    r = client.post(f"/api/projects/{pid}/skills/load", json={"skill_id": "captions", "load": True})
    assert r.status_code == 200 and "captions" in r.json()["loaded_skills"]


def test_settings_never_return_api_key(data_env):
    r = client.patch("/api/settings", json={"openai": {"api_key": "sk-secret-1234",
                                                        "base_url": "https://example.com/v1",
                                                        "model": "demo-model"}})
    assert r.status_code == 200
    assert "sk-secret-1234" not in r.text
    assert r.json()["openai"]["has_key"] is True
    s = client.get("/api/settings")
    assert "sk-secret-1234" not in s.text

    # Empty api_key on update must not erase the stored one
    client.patch("/api/settings", json={"openai": {"api_key": "", "model": "demo-model-2"}})
    assert client.get("/api/settings").json()["openai"]["has_key"] is True
