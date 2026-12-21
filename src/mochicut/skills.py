"""Markdown skills: parse, list, match, load, import."""
from __future__ import annotations

import re
from pathlib import Path

from . import config

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")


def _split_list(value: str) -> list[str]:
    v = (value or "").strip()
    if v.startswith("[") and v.endswith("]"):
        v = v[1:-1]
    return [x.strip().strip("\"'") for x in v.split(",") if x.strip()]


def parse_skill_text(text: str, fallback_id: str = "my-skill", builtin: bool = False) -> dict | None:
    """Parse a SKILL.md style document. Returns None if it has no usable front matter."""
    text = text.replace("\r\n", "\n").strip()
    meta: dict[str, str] = {}
    body = text
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            header = text[3:end].strip("\n")
            body = text[end + 4:].lstrip("\n")
            for line in header.splitlines():
                if ":" in line and not line.startswith((" ", "\t", "-")):
                    k, v = line.split(":", 1)
                    meta[k.strip().lower()] = v.strip()
    name = (meta.get("name") or fallback_id).strip().lower()
    if not _ID_RE.match(name):
        name = re.sub(r"[^a-z0-9-]+", "-", name).strip("-") or "my-skill"
    desc = meta.get("description", "").strip()
    title = meta.get("title", "").strip() or name.replace("-", " ").title()
    if not desc:
        desc = "Custom skill: " + title
    return {
        "id": name,
        "title": title,
        "description": desc,
        "triggers": _split_list(meta.get("triggers", "")),
        "version": meta.get("version", "0.1.0"),
        "author": meta.get("author", "custom"),
        "content": body.strip(),
        "builtin": builtin,
    }


def _load_dir(root: Path, builtin: bool) -> list[dict]:
    out = []
    if root.is_dir():
        for d in sorted(root.iterdir(), key=lambda x: x.name.lower()):
            f = d / "SKILL.md"
            if not f.is_file():
                continue
            try:
                sk = parse_skill_text(f.read_text(encoding="utf-8"), fallback_id=d.name, builtin=builtin)
                if sk:
                    out.append(sk)
            except Exception:
                continue
    return out


def list_skills() -> list[dict]:
    """Built-in skills first, then user skills from data/skills."""
    builtins = _load_dir(Path(config.BUILTIN_SKILLS_DIR), True)
    users = _load_dir(Path(config.DATA_DIR) / "skills", False)
    seen = {s["id"] for s in builtins}
    return builtins + [s for s in users if s["id"] not in seen]


def get_skill(skill_id: str) -> dict | None:
    return next((s for s in list_skills() if s["id"] == skill_id), None)


def public_skill(s: dict) -> dict:
    return {k: v for k, v in s.items()}


def match_skills(text: str, limit: int = 6) -> list[str]:
    """Keyword auto-matcher (used before the model is called)."""
    low = (text or "").lower()
    scored = []
    for sk in list_skills():
        hits = 0
        for trig in sk.get("triggers") or []:
            t = trig.lower().strip()
            if not t:
                continue
            if re.search(r"(?<![a-z0-9])" + re.escape(t) + r"(?![a-z0-9])", low):
                hits += 1
        if hits:
            scored.append((hits, sk["id"]))
    scored.sort(reverse=True)
    return [i for _, i in scored[:limit]]


def catalog_for_prompt(skills_list: list[dict] | None = None) -> str:
    items = list_skills() if skills_list is None else skills_list
    rows = []
    for s in items:
        trig = ", ".join(s.get("triggers") or [])
        rows.append(f"- {s['id']}: {s['description']}" + (f" (triggers: {trig})" if trig else ""))
    return "\n".join(rows)


def active_instructions(skill_ids: list[str]) -> str:
    blocks = []
    for sid in skill_ids:
        s = get_skill(sid)
        if s:
            blocks.append(f"### SKILL: {s['title']} (id: {s['id']})\n{s['content']}")
    return "\n\n".join(blocks)


def import_skill(markdown: str, filename: str | None = None) -> dict:
    """Save a user SKILL.md (front matter optional) under data/skills/<id>/SKILL.md."""
    fallback = Path(filename or "my-skill.md").stem
    sk = parse_skill_text(markdown, fallback_id=fallback, builtin=False)
    if sk is None:
        raise ValueError("That file does not look like a SKILL.md document.")
    if get_skill(sk["id"]) and (get_skill(sk["id"]) or {}).get("builtin"):
        raise ValueError("A built-in skill already uses that id. Change the 'name:' in the front matter.")
    target = Path(config.DATA_DIR) / "skills" / sk["id"]
    target.mkdir(parents=True, exist_ok=True)
    text = markdown.replace("\r\n", "\n").strip() + "\n"
    (target / "SKILL.md").write_text(text, encoding="utf-8")
    return sk


def delete_user_skill(skill_id: str) -> bool:
    if not _ID_RE.match(skill_id):
        return False
    d = Path(config.DATA_DIR) / "skills" / skill_id
    f = d / "SKILL.md"
    if f.is_file():
        f.unlink()
        try:
            d.rmdir()
        except OSError:
            pass
        return True
    return False
