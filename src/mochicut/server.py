"""FastAPI server for MochiCut — localhost API + static UI."""
from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import __version__, captions, config, llm, media, planner, render, skills, store, timeline, transcript
from .models import CaptionSettings, Clip, Project

app = FastAPI(title="MochiCut", version=__version__,
              description="Local-first AI video editing pet — API docs",
              docs_url="/api/docs", openapi_url="/api/openapi.json")


# --------------------------------------------------------------- helpers ----

def get_project(project_id: str) -> Project:
    try:
        return store.load_project(project_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Project not found")


def project_payload(project: Project) -> dict:
    """Project JSON plus a few computed fields for the UI."""
    data = project.model_dump(mode="json")
    for m in data.get("media", []):
        m["has_transcript"] = transcript.load_transcript(project.id, m["id"]) is not None
    data["duration"] = project.total_duration()
    data["timeline_ranges"] = timeline.timeline_ranges(project)
    w, h, fps = timeline.resolve_output(project)
    data["resolved_output"] = {"width": w, "height": h, "fps": fps}
    for ex in data.get("exports", []):
        ex["url"] = f"/api/projects/{project.id}/exports/{ex['filename']}"
    return data


class CreateProjectBody(BaseModel):
    name: str = "My first video"


class PlanBody(BaseModel):
    prompt: str


class ApplyBody(BaseModel):
    plan: dict | None = None


class LoadSkillBody(BaseModel):
    skill_id: str
    load: bool = True


class ImportSkillBody(BaseModel):
    markdown: str
    filename: str | None = None


class TranscribeBody(BaseModel):
    force: bool = False


class LocalMediaBody(BaseModel):
    path: str


# ---------------------------------------------------------------- meta ----

@app.get("/api/health")
def health():
    ff = shutil.which("ffmpeg")
    return {"ok": True, "name": "MochiCut", "version": __version__,
            "ffmpeg": ff, "data_dir": str(config.DATA_DIR),
            "models_dir": str(config.MODELS_DIR)}


@app.get("/api/meta")
def meta():
    return {
        "version": __version__,
        "aspects": ["original", "vertical", "landscape", "square"],
        "caption_styles": ["plain", "bold"],
        "fits": ["auto", "contain", "cover"],
        "color_presets": [
            {"id": k, "brightness": v[0], "contrast": v[1], "saturation": v[2]}
            for k, v in planner.COLOR_PRESETS.items()
        ],
    }


# ------------------------------------------------------------ projects ----

@app.get("/api/projects")
def list_projects():
    return {"projects": store.list_projects()}


@app.post("/api/projects")
def create_project(body: CreateProjectBody):
    p = store.create_project(body.name)
    return project_payload(p)


@app.get("/api/projects/{project_id}")
def read_project(project_id: str):
    return project_payload(get_project(project_id))


@app.patch("/api/projects/{project_id}")
def update_project(project_id: str, body: dict):
    project = get_project(project_id)
    allowed = {"name", "aspect", "fit", "captions", "clips", "loaded_skills", "width", "height", "fps"}
    unknown = set(body) - allowed
    if unknown:
        raise HTTPException(400, detail="Unknown field(s): " + ", ".join(sorted(unknown)))

    if "name" in body:
        project.name = str(body["name"] or "Untitled")[:80] or "Untitled"
    if "aspect" in body:
        if body["aspect"] not in ("original", "vertical", "landscape", "square"):
            raise HTTPException(400, detail="aspect must be original, vertical, landscape or square")
        project.aspect = body["aspect"]
    if "fit" in body:
        if body["fit"] not in ("auto", "contain", "cover"):
            raise HTTPException(400, detail="fit must be auto, contain or cover")
        project.fit = body["fit"]
    if "captions" in body:
        c = body["captions"]
        if not isinstance(c, dict):
            raise HTTPException(400, detail="captions must be an object")
        if "enabled" in c:
            project.captions.enabled = bool(c["enabled"])
        if "style" in c and c["style"] in ("plain", "bold"):
            project.captions.style = c["style"]
    if "loaded_skills" in body:
        if not isinstance(body["loaded_skills"], list):
            raise HTTPException(400, detail="loaded_skills must be a list")
        project.loaded_skills = [str(x) for x in body["loaded_skills"]]
    if "width" in body:
        project.width = int(body["width"]) if body["width"] else None
    if "height" in body:
        project.height = int(body["height"]) if body["height"] else None
    if "fps" in body:
        project.fps = float(body["fps"]) if body["fps"] else None
    if "clips" in body:
        raw_clips = body["clips"]
        if not isinstance(raw_clips, list):
            raise HTTPException(400, detail="clips must be a list")
        seen = set()
        new_clips: list[Clip] = []
        for i, raw in enumerate(raw_clips):
            try:
                c = Clip.model_validate(raw)
            except Exception as e:
                raise HTTPException(400, detail=f"Clip {i+1} is invalid: {e}")
            if c.id in seen:
                raise HTTPException(400, detail=f"Duplicate clip id: {c.id}")
            seen.add(c.id)
            m = project.media_by_id(c.media_id)
            if m is None:
                raise HTTPException(400, detail=f"Clip {i+1} refers to unknown media.")
            if m.kind != "video":
                raise HTTPException(400, detail=f"Clip {i+1}: only video assets can be on the timeline in v0.1.")
            if c.end > m.duration + 0.08:
                raise HTTPException(400, detail=f"Clip {i+1} ends after its source video ({c.end:.2f}s > {m.duration:.2f}s).")
            c.end = min(c.end, m.duration)
            if c.end - c.start < 0.05:
                raise HTTPException(400, detail=f"Clip {i+1}: start must be before end.")
            new_clips.append(c)
        project.clips = new_clips

    store.save_project(project)
    return project_payload(project)


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str):
    get_project(project_id)
    store.delete_project(project_id)
    return {"ok": True}


# ------------------------------------------------------- media import ----

@app.post("/api/projects/{project_id}/media")
async def upload_media(project_id: str, file: UploadFile = File(...)):
    project = get_project(project_id)
    max_bytes = int(config.get_config().get("limits", {}).get("max_upload_mb", 8000)) * 1024 * 1024
    suffix = Path(file.filename or "upload.mp4").suffix or ".bin"
    tmp = Path(tempfile.gettempdir()) / ("mochicut_upload_" + next(tempfile._get_candidate_names()) + suffix)
    total = 0
    try:
        with tmp.open("wb") as fh:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(413, detail="File is larger than the configured upload limit.")
                fh.write(chunk)
        asset = media.import_file(project, tmp, name=file.filename or "upload" + suffix)
        store.add_activity(project, "media", f"Imported {asset.name} ({asset.kind}, {asset.duration:.1f}s)")
        store.save_project(project)
        return {"project": project_payload(project), "asset": asset.model_dump(mode="json")}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, detail=str(e))
    finally:
        try:
            tmp.unlink(missing_ok=True)
        except Exception:
            pass


@app.post("/api/projects/{project_id}/media/local")
def upload_local_media(project_id: str, body: LocalMediaBody):
    project = get_project(project_id)
    p = Path(body.path).expanduser()
    if not p.is_absolute():
        p = Path.cwd() / p
    try:
        asset = media.import_file(project, p)
    except Exception as e:
        raise HTTPException(400, detail=str(e))
    store.add_activity(project, "media", f"Imported {asset.name} ({asset.kind})")
    store.save_project(project)
    return {"project": project_payload(project), "asset": asset.model_dump(mode="json")}


@app.delete("/api/projects/{project_id}/media/{media_id}")
def delete_media(project_id: str, media_id: str):
    project = get_project(project_id)
    try:
        media.remove_media(project, media_id)
    except Exception as e:
        raise HTTPException(400, detail=str(e))
    store.add_activity(project, "media", "Removed a media asset and its clips")
    store.save_project(project)
    return project_payload(project)


@app.get("/api/projects/{project_id}/media/{media_id}/file")
def media_file(project_id: str, media_id: str, request: Request):
    project = get_project(project_id)
    m = project.media_by_id(media_id)
    if m is None:
        raise HTTPException(404, detail="Media not found")
    p = media.abs_path(m)
    if not p.is_file():
        raise HTTPException(404, detail="Media file is missing on disk")
    return FileResponse(p, media_type="video/mp4" if m.kind == "video" else None)


# ----------------------------------------------------- transcript / plan ----

@app.post("/api/projects/{project_id}/transcribe")
def transcribe_project(project_id: str, body: TranscribeBody | None = None):
    project = get_project(project_id)
    force = bool(body.force) if body else False
    try:
        res = transcript.transcribe_missing(project, force=force)
    except Exception as e:
        raise HTTPException(400, detail=str(e))
    if res["done"]:
        store.add_activity(project, "transcribe",
                           f"Transcribed {len(res['done'])} video(s) locally with Whisper",
                           done=len(res["done"]))
    for err in res["errors"]:
        store.add_activity(project, "error", f"Transcription failed for {err['name']}: {err['error']}")
    store.save_project(project)
    return {"project": project_payload(project), "result": res}


@app.get("/api/projects/{project_id}/transcript")
def get_transcript_lines(project_id: str):
    project = get_project(project_id)
    lines, missing = transcript.project_lines(project)
    return {"lines": lines, "missing": missing, "count": len(lines)}


@app.post("/api/projects/{project_id}/plan")
def make_plan(project_id: str, body: PlanBody):
    project = get_project(project_id)
    try:
        plan = planner.plan_edit(project, body.prompt)
    except planner.PlannerError as e:
        store.add_activity(project, "error", "Planning failed: " + str(e)[:300])
        store.save_project(project)
        raise HTTPException(400, detail=str(e))
    return {"project": project_payload(project), "plan": plan}


@app.post("/api/projects/{project_id}/plan/apply")
def apply_plan(project_id: str, body: ApplyBody | None = None):
    project = get_project(project_id)
    use_plan = (body.plan if body and body.plan else project.last_plan)
    try:
        result = planner.apply_plan(project, use_plan)
    except planner.PlannerError as e:
        raise HTTPException(400, detail=str(e))
    return {"project": project_payload(project), "applied": result}


# ----------------------------------------------------------- export ----

@app.post("/api/projects/{project_id}/export")
def export_project(project_id: str):
    project = get_project(project_id)
    try:
        rec = render.render_project(project)
    except render.RenderError as e:
        store.add_activity(project, "error", "Export failed: " + str(e)[:400])
        store.save_project(project)
        raise HTTPException(400, detail=str(e))
    store.add_activity(project, "export",
                       f"Exported {rec.filename} — {rec.width}x{rec.height}, {rec.duration:.1f}s")
    store.save_project(project)
    return {"project": project_payload(project), "export": rec.model_dump(mode="json")}


@app.get("/api/projects/{project_id}/exports/{filename}")
def export_file(project_id: str, filename: str):
    p = (store.export_dir(project_id) / Path(filename).name)
    if not p.is_file():
        raise HTTPException(404, detail="Export not found")
    return FileResponse(p, media_type="video/mp4")


# ------------------------------------------------------ skills / settings ----

@app.get("/api/skills")
def list_skills():
    return {"skills": skills.list_skills()}


@app.post("/api/skills/import")
def import_skill(body: ImportSkillBody):
    try:
        sk = skills.import_skill(body.markdown, body.filename)
    except Exception as e:
        raise HTTPException(400, detail=str(e))
    return {"skill": sk}


@app.delete("/api/skills/{skill_id}")
def remove_skill(skill_id: str):
    if not skills.delete_user_skill(skill_id):
        raise HTTPException(404, detail="User skill not found (built-in skills can not be deleted).")
    return {"ok": True}


@app.post("/api/projects/{project_id}/skills/load")
def load_skill(project_id: str, body: LoadSkillBody):
    project = get_project(project_id)
    sk = skills.get_skill(body.skill_id)
    if sk is None:
        raise HTTPException(404, detail="Skill not found")
    ids = list(dict.fromkeys(project.loaded_skills))
    if body.load:
        if sk["id"] not in ids:
            ids.append(sk["id"])
            store.add_activity(project, "skill", f"Loaded skill: {sk['title']} ({sk['id']})", skill=sk["id"])
    else:
        ids = [i for i in ids if i != sk["id"]]
        store.add_activity(project, "skill", f"Unloaded skill: {sk['title']}", skill=sk["id"])
    project.loaded_skills = ids
    store.save_project(project)
    return project_payload(project)


@app.get("/api/settings")
def get_settings():
    return config.public_config()


@app.patch("/api/settings")
def patch_settings(body: dict):
    cfg = config.get_config()
    # Do not overwrite an existing api key with an empty value.
    if isinstance(body.get("openai"), dict) and body["openai"].get("api_key") in (None, ""):
        body["openai"] = {k: v for k, v in body["openai"].items() if k != "api_key"}
    merged = config.save_config(body)
    return config.public_config(merged)


@app.get("/api/models")
def list_models(provider: str | None = None):
    cfg = config.get_config()
    if provider in ("ollama", "openai"):
        cfg = dict(cfg)
        cfg["provider"] = provider
    try:
        p = llm.get_provider(cfg)
        models = p.list_models()
        return {"provider": p.name, "models": models, "error": None}
    except Exception as e:
        return {"provider": cfg.get("provider"), "models": [], "error": str(e)}


# ------------------------------------------------------------ static UI ----

if config.WEB_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(config.WEB_DIR)), name="static")


@app.get("/")
def index():
    p = config.WEB_DIR / "index.html"
    if p.is_file():
        return FileResponse(p)
    return JSONResponse({"ok": True, "message": "MochiCut API is running. UI files missing in web/."})
