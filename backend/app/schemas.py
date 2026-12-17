"""Pydantic request/response models."""
from __future__ import annotations

from typing import Annotated, Literal, Optional

from pydantic import BaseModel, BeforeValidator, Field

Source = Literal["radar", "camera", "ground", "credential"]


def _epoch_ms(v):
    """Browser clocks can produce fractional milliseconds; store whole ms."""
    return round(v) if isinstance(v, float) else v


EpochMs = Annotated[int, BeforeValidator(_epoch_ms)]


class Telemetry(BaseModel):
    signal_strength: float = Field(ge=0, le=1)
    noise_level: float = Field(ge=0, le=1)
    duration_s: float = Field(ge=0, le=300)
    speed_mps: float = Field(ge=0, le=35)
    size_m: float = Field(ge=0, le=12)
    track_continuity: float = Field(ge=0, le=1)
    sensor_health: float = Field(ge=0, le=1)
    dropout_rate: float = Field(ge=0, le=1)
    weather_index: float = Field(ge=0, le=1)
    perimeter_proximity: float = Field(ge=0, le=1)


class ClassifyItem(BaseModel):
    id: str
    source: Source
    features: Telemetry
    credential_failed: bool = False


class ClassifyRequest(BaseModel):
    items: list[ClassifyItem] = Field(max_length=500)
    algorithm: Literal["random_forest", "logistic_regression"] = "random_forest"


class PredictionOut(BaseModel):
    id: str
    category: str
    confidence: float
    probabilities: dict[str, float]
    anomaly_score: float
    is_anomaly: bool
    engine: str
    model_version: str


class ClassifyResponse(BaseModel):
    results: list[PredictionOut]


class RetrainRequest(BaseModel):
    seed: int = 20261217
    samples_per_source: int = Field(default=1500, ge=200, le=20000)


class EventRecord(BaseModel):
    id: str
    ts: EpochMs
    source: Source
    subtype: Optional[str] = None
    sensor_id: Optional[str] = None
    scenario: Optional[str] = None
    truth: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
    features: Optional[dict] = None
    predicted: Optional[str] = None
    confidence: Optional[float] = None
    engine: Optional[str] = None
    anomaly_score: Optional[float] = None
    is_anomaly: Optional[bool] = None
    quality: Optional[float] = None
    cluster_id: Optional[str] = None
    status: Optional[str] = None


class IncidentRecord(BaseModel):
    id: str
    created_ts: EpochMs
    updated_ts: EpochMs
    title: Optional[str] = None
    category: Optional[str] = None
    severity: Optional[str] = None
    status: Optional[str] = None
    source: Optional[str] = None
    cluster_id: Optional[str] = None
    event_ids: list[str] = []
    notes: list[dict] = []
    history: list[dict] = []
    resolution: Optional[str] = None


class PersonnelRecord(BaseModel):
    id: str
    name: str
    service: Literal["officer", "enlisted"]
    department: str
    credential_ref: str
    fingerprint: Optional[str] = None
    status: Literal["active", "expired", "revoked", "suspended"]
    issued_ts: Optional[EpochMs] = None
    expires_ts: Optional[EpochMs] = None
    revoked_ts: Optional[EpochMs] = None
    revoke_reason: Optional[str] = None
    zones: list[str] = []
    updated_ts: Optional[EpochMs] = None


class VerificationRecord(BaseModel):
    id: str
    ts: EpochMs
    checkpoint_id: str
    presented_ref: str
    personnel_id: Optional[str] = None
    result: Literal["granted", "denied", "error"]
    reason: str
    initiated_by: Literal["operator", "simulation"]


class AuditRecord(BaseModel):
    id: str
    ts: EpochMs
    actor: Optional[str] = None
    action: str
    target: Optional[str] = None
    detail: Optional[str] = None


class SyncBatch(BaseModel):
    events: list[EventRecord] = Field(default_factory=list, max_length=2000)
    incidents: list[IncidentRecord] = Field(default_factory=list, max_length=2000)
    personnel: list[PersonnelRecord] = Field(default_factory=list, max_length=2000)
    verifications: list[VerificationRecord] = Field(default_factory=list, max_length=2000)
    audit: list[AuditRecord] = Field(default_factory=list, max_length=2000)
