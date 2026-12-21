"""Pydantic data models for MochiCut projects and timelines."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from pydantic import BaseModel, Field, field_validator, model_validator


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return prefix + "_" + uuid.uuid4().hex[:10]


ASPECTS = ("original", "vertical", "landscape", "square")
TRANSITION_TYPES = ("none", "fade")
CAPTION_STYLES = ("plain", "bold")


class ColorGrade(BaseModel):
    """Simple, honest colour controls (all map to ffmpeg eq)."""

    preset: str = "none"
    brightness: float = 0.0      # -0.5 .. 0.5
    contrast: float = 1.0        # 0.5 .. 2.0
    saturation: float = 1.0      # 0.0 .. 2.0

    @field_validator("brightness")
    @classmethod
    def _v_brightness(cls, v: float) -> float:
        return max(-0.5, min(0.5, float(v)))

    @field_validator("contrast")
    @classmethod
    def _v_contrast(cls, v: float) -> float:
        return max(0.5, min(2.0, float(v)))

    @field_validator("saturation")
    @classmethod
    def _v_sat(cls, v: float) -> float:
        return max(0.0, min(2.0, float(v)))

    def is_default(self) -> bool:
        return (abs(self.brightness) < 1e-6 and abs(self.contrast - 1.0) < 1e-6
                and abs(self.saturation - 1.0) < 1e-6 and self.preset in ("none", ""))


class Transition(BaseModel):
    type: str = "none"
    duration: float = 0.4

    @field_validator("type")
    @classmethod
    def _v_type(cls, v: str) -> str:
        v = (v or "none").lower()
        return v if v in TRANSITION_TYPES else "none"

    @field_validator("duration")
    @classmethod
    def _v_dur(cls, v: float) -> float:
        return max(0.05, min(3.0, float(v)))


class Clip(BaseModel):
    id: str = Field(default_factory=lambda: new_id("c"))
    media_id: str
    start: float = 0.0          # seconds in the source media
    end: float = 1.0            # seconds in the source media (exclusive)
    speed: float = 1.0
    volume: float = 1.0
    color: ColorGrade = Field(default_factory=ColorGrade)
    transition_in: Transition = Field(default_factory=Transition)

    @field_validator("start")
    @classmethod
    def _v_start(cls, v: float) -> float:
        return max(0.0, float(v))

    @field_validator("speed")
    @classmethod
    def _v_speed(cls, v: float) -> float:
        return max(0.25, min(4.0, float(v)))

    @field_validator("volume")
    @classmethod
    def _v_vol(cls, v: float) -> float:
        return max(0.0, min(2.0, float(v)))

    @model_validator(mode="after")
    def _v_range(self) -> "Clip":
        if self.end <= self.start:
            raise ValueError("clip end must be greater than clip start")
        return self

    @property
    def out_duration(self) -> float:
        """Length this clip occupies in the output timeline (seconds)."""
        return (self.end - self.start) / self.speed


class MediaAsset(BaseModel):
    id: str = Field(default_factory=lambda: new_id("m"))
    name: str
    path: str                   # path relative to the data directory
    kind: str = "video"         # video | audio | image | subtitle | other
    duration: float = 0.0
    width: int = 0
    height: int = 0
    fps: float = 0.0
    has_audio: bool = False
    bytes: int = 0
    created_at: str = Field(default_factory=now_iso)


class CaptionSettings(BaseModel):
    enabled: bool = False
    style: str = "plain"


class Activity(BaseModel):
    ts: str = Field(default_factory=now_iso)
    kind: str = "info"          # info | media | transcribe | skill | plan | apply | export | error
    message: str
    data: dict = Field(default_factory=dict)


class ExportRecord(BaseModel):
    filename: str
    created_at: str = Field(default_factory=now_iso)
    duration: float = 0.0
    width: int = 0
    height: int = 0
    bytes: int = 0


class Project(BaseModel):
    id: str = Field(default_factory=lambda: new_id("p"))
    name: str = "Untitled"
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)
    aspect: str = "original"
    fit: str = "auto"
    width: int | None = None
    height: int | None = None
    fps: float | None = None
    captions: CaptionSettings = Field(default_factory=CaptionSettings)
    media: list[MediaAsset] = Field(default_factory=list)
    clips: list[Clip] = Field(default_factory=list)
    loaded_skills: list[str] = Field(default_factory=list)
    last_plan: dict | None = None
    activity: list[Activity] = Field(default_factory=list)
    exports: list[ExportRecord] = Field(default_factory=list)

    @field_validator("aspect")
    @classmethod
    def _v_aspect(cls, v: str) -> str:
        v = (v or "original").lower()
        return v if v in ASPECTS else "original"

    @field_validator("fit")
    @classmethod
    def _v_fit(cls, v: str) -> str:
        v = (v or "auto").lower()
        return v if v in ("auto", "contain", "cover") else "auto"

    def media_by_id(self, media_id: str) -> MediaAsset | None:
        return next((m for m in self.media if m.id == media_id), None)

    def clip_by_id(self, clip_id: str) -> Clip | None:
        return next((c for c in self.clips if c.id == clip_id), None)

    def total_duration(self) -> float:
        return round(sum(c.out_duration for c in self.clips), 3)