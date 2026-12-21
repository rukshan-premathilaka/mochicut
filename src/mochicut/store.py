"""Filesystem store for MochiCut projects (JSON files, atomic writes)."""
from __future__ import annotations

import json
import os
import shutil
from datetime import datetime
from pathlib import Path

from . import config
from .models import Activity, Project, now_iso


def _projects_root() -> Path:
    return Path(config.DATA_DIR) / "projects"


def project_dir(project_id: str) -> Path:
    return _projects_root() / project_id


def project_file(project_id: str) -> Path:
    return project_dir(project_id) / "project.json"


def transcript_path(project_id: str, media_id: str) -> Path:
    return project_dir(project_id) / "transcripts" / f"{media_id}.json"


def export_dir(project_id: str) -> Path:
    return Path(config.DATA_DIR) / "exports" / project_id


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if isinstance(data, str):
        tmp.write_text(data, encoding="utf-8")
    else:
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def create_project(name: str = "Untitled") -> Project:
    p = Project(name=(name or "Untitled").strip()[:80] or "Untitled")
    (project_dir(p.id) / "transcripts").mkdir(parents=True, exist_ok=True)
    save_project(p)
    return p


def save_project(project: Project) -> Project:
    project.updated_at = now_iso()
    data = project.model_dump(mode="json")
    _write_json(project_file(project.id), data)
    return project


def load_project(project_id: str) -> Project:
    path = project_file(project_id)
    if not path.is_file():
        raise FileNotFoundError(f"Project not found: {project_id}")
    return Project.model_validate_json(path.read_text(encoding="utf-8"))


def list_projects() -> list[dict]:
    root = _projects_root()
    out = []
    if root.is_dir():
        for d in root.iterdir():
            f = d / "project.json"
            if not f.is_file():
                continue
            try:
                p = Project.model_validate_json(f.read_text(encoding="utf-8"))
                out.append({
                    "id": p.id, "name": p.name, "updated_at": p.updated_at,
                    "created_at": p.created_at, "clip_count": len(p.clips),
                    "media_count": len(p.media), "duration": p.total_duration(),
                    "aspect": p.aspect,
                })
            except Exception:
                continue
    out.sort(key=lambda x: x.get("updated_at") or "", reverse=True)
    return out


def delete_project(project_id: str) -> None:
    d = project_dir(project_id)
    if not str(d.resolve()).startswith(str(_projects_root().resolve())):
        raise ValueError("Invalid project path")
    if d.is_dir():
        shutil.rmtree(d)
    ex = export_dir(project_id)
    if ex.is_dir():
        shutil.rmtree(ex)


def add_activity(project: Project, kind: str, message: str, **data) -> Activity:
    ev = Activity(kind=kind, message=message, data=data)
    project.activity.append(ev)
    if len(project.activity) > 300:
        project.activity = project.activity[-300:]
    return ev
