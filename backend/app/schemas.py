"""Esquemas Pydantic de entrada/salida. La validación de negocio vive aquí (rangos,
formatos de hora, categorías) para que los routers se queden finos."""
from __future__ import annotations

import base64
import binascii
import re
from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .models import AIRCRAFT_CATEGORIES, CHECKLIST_PHASES, DOCUMENT_KINDS, EXPENSE_CATEGORIES, FLIGHT_ROLES, SQUAWK_SEVERITIES

_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_CODE = re.compile(r"^[A-Z0-9-]{2,12}$")

Role = Literal[FLIGHT_ROLES]  # type: ignore[valid-type]
Category = Literal[AIRCRAFT_CATEGORIES]  # type: ignore[valid-type]
DocKind = Literal[DOCUMENT_KINDS]  # type: ignore[valid-type]
ExpenseCategory = Literal[EXPENSE_CATEGORIES]  # type: ignore[valid-type]
ChecklistPhase = Literal[CHECKLIST_PHASES]  # type: ignore[valid-type]
SquawkSeverity = Literal[SQUAWK_SEVERITIES]  # type: ignore[valid-type]

_SIGNATURE_PREFIX = "data:image/png;base64,"
# Una firma a dedo en PNG ronda 10–40 KB; 300 KB deja margen sin aceptar fotos.
MAX_SIGNATURE_CHARS = 300_000


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Aeronaves ----------

class WBStation(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    arm_m: float = Field(ge=-10, le=20)
    max_kg: Optional[float] = Field(default=None, ge=0, le=2000)
    kind: Literal["seat", "baggage", "fuel"] = "seat"


class EngineLimit(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    value: str = Field(min_length=1, max_length=80)
    # Opcional: parámetro medido y límites numéricos para comparar las lecturas de cada vuelo.
    param: Optional[str] = None
    min: Optional[float] = None
    max: Optional[float] = None

    @model_validator(mode="after")
    def _numeric(self) -> "EngineLimit":
        from .engine import ALL_KEYS

        if self.param is not None and self.param not in ALL_KEYS:
            raise ValueError("Parámetro de motor desconocido")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError(f"{self.name}: el mínimo es mayor que el máximo")
        return self


class AircraftIn(BaseModel):
    registration: str = Field(min_length=2, max_length=16)
    model: str = Field(default="", max_length=80)
    category: Category = "MAF"
    engine: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=4000)
    active: bool = True
    cruise_kt: Optional[float] = Field(default=None, gt=0, le=300)
    fuel_burn_lph: Optional[float] = Field(default=None, gt=0, le=200)
    fuel_capacity_l: Optional[float] = Field(default=None, gt=0, le=1000)
    mtow_kg: Optional[float] = Field(default=None, gt=0, le=2000)
    empty_weight_kg: Optional[float] = Field(default=None, gt=0, le=2000)
    empty_arm_m: Optional[float] = Field(default=None, ge=-10, le=20)
    cg_min_m: Optional[float] = Field(default=None, ge=-10, le=20)
    cg_max_m: Optional[float] = Field(default=None, ge=-10, le=20)
    wb_stations: list[WBStation] = Field(default_factory=list, max_length=12)
    hours_offset_min: int = Field(default=0, ge=0, le=10_000_000)
    engine_limits: list[EngineLimit] = Field(default_factory=list, max_length=30)
    wing_position: Literal["high", "low"] = "high"
    gear_type: Literal["tricycle", "taildragger"] = "tricycle"
    hourly_rate_eur: Optional[float] = Field(default=None, ge=0, le=10_000)

    @field_validator("registration")
    @classmethod
    def _upper(cls, v: str) -> str:
        return v.strip().upper()


class AircraftOut(AircraftIn, ORM):
    id: int


# ---------- Aeródromos ----------

class AerodromeIn(BaseModel):
    code: Optional[str] = Field(default=None, max_length=12)
    name: str = Field(min_length=1, max_length=120)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    elevation_ft: Optional[int] = Field(default=None, ge=-1500, le=20000)
    runways: str = Field(default="", max_length=120)
    frequency: str = Field(default="", max_length=40)
    metar_station: Optional[str] = Field(default=None, max_length=4)
    is_home: bool = False
    notes: str = Field(default="", max_length=4000)

    @field_validator("code")
    @classmethod
    def _code(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        v = v.strip().upper()
        if not _CODE.match(v):
            raise ValueError("Código: 2–12 letras, números o guiones")
        return v

    @field_validator("metar_station")
    @classmethod
    def _metar(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z]{4}", v):
            raise ValueError("Estación METAR: código OACI de 4 letras")
        return v


class AerodromeOut(AerodromeIn, ORM):
    id: int


class AerodromeLookup(BaseModel):
    code: str
    name: str
    lat: float
    lon: float
    elevation_ft: Optional[int]
    country: str
    type: str


# ---------- Vuelos ----------

class FlightExerciseIn(BaseModel):
    item_id: int
    level: int = Field(default=1, ge=1, le=3)


class FlightIn(BaseModel):
    date: date
    aircraft_id: Optional[int] = None
    departure_id: Optional[int] = None
    arrival_id: Optional[int] = None
    off_block: Optional[str] = None
    takeoff: Optional[str] = None
    landing: Optional[str] = None
    on_block: Optional[str] = None
    duration_min: int = Field(gt=0, le=24 * 60)
    role: Role = "dual"
    cross_country: bool = False
    landings: int = Field(default=1, ge=0, le=200)
    instructor: str = Field(default="", max_length=120)
    instructor_signed: bool = False
    remarks: str = Field(default="", max_length=4000)
    lesson_notes: str = Field(default="", max_length=8000)
    exercises: list[FlightExerciseIn] = Field(default_factory=list, max_length=100)
    # None = no tocar la firma guardada; "" = borrarla; data URL PNG = firmar.
    instructor_signature: Optional[str] = None
    # Lecturas de motor opcionales (ver engine.PARAMS).
    engine_data: Optional[dict[str, Optional[float]]] = None
    # None = precio/hora del avión × duración; un importe = ese; 0 = sin gasto.
    cost_eur: Optional[float] = Field(default=None, ge=0, le=100_000)

    @field_validator("engine_data")
    @classmethod
    def _engine(cls, v: Optional[dict]) -> Optional[dict]:
        from .engine import validate

        return validate(v)

    @field_validator("instructor_signature")
    @classmethod
    def _signature(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return v
        if not v.startswith(_SIGNATURE_PREFIX) or len(v) > MAX_SIGNATURE_CHARS:
            raise ValueError("Firma no válida (PNG, máx. 300 KB)")
        try:
            raw = base64.b64decode(v[len(_SIGNATURE_PREFIX):], validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Firma no válida") from exc
        if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("La firma debe ser un PNG")
        return v

    @field_validator("off_block", "takeoff", "landing", "on_block")
    @classmethod
    def _hhmm(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        if not _HHMM.match(v):
            raise ValueError("Hora en formato HH:MM")
        return v

    @model_validator(mode="after")
    def _date_not_future(self) -> "FlightIn":
        if self.date > date.today():
            raise ValueError("La fecha del vuelo no puede ser futura")
        return self


class FlightExerciseOut(ORM):
    item_id: int
    level: int


class FlightOut(ORM):
    id: int
    date: date
    aircraft_id: Optional[int]
    departure_id: Optional[int]
    arrival_id: Optional[int]
    off_block: Optional[str]
    takeoff: Optional[str]
    landing: Optional[str]
    on_block: Optional[str]
    duration_min: int
    role: str
    cross_country: bool
    landings: int
    instructor: str
    instructor_signed: bool
    remarks: str
    lesson_notes: str
    exercises: list[FlightExerciseOut]
    has_track: bool = False
    engine_data: Optional[dict[str, float]] = None
    engine_alerts: list[dict] = Field(default_factory=list)
    has_signature: bool = False
    signed_at: Optional[datetime] = None
    instructor_signature: Optional[str] = None
    track_distance_km: Optional[float] = None
    track_max_alt_m: Optional[float] = None
    cost_eur: Optional[float] = None
    charged_eur: Optional[float] = None  # lo apuntado en Gastos por este vuelo
    expense_id: Optional[int] = None


# ---------- Progreso ----------

class RequirementIn(BaseModel):
    group: Literal["license", "recency"] = "license"
    label: str = Field(min_length=1, max_length=160)
    metric: str = Field(min_length=1, max_length=32)
    target: float = Field(default=0, ge=0, le=100000)
    done_manual: bool = False
    source: str = Field(default="", max_length=160)


class RequirementOut(RequirementIn, ORM):
    id: int
    position: int
    current: float = 0
    done: bool = False


class SyllabusItemIn(BaseModel):
    code: str = Field(min_length=1, max_length=16)
    phase: str = Field(min_length=1, max_length=80)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)


class SyllabusItemOut(SyllabusItemIn, ORM):
    id: int
    position: int
    best_level: int = 0
    times: int = 0
    last_date: Optional[date] = None


# ---------- Documentos ----------

class DocumentIn(BaseModel):
    kind: DocKind = "other"
    title: str = Field(min_length=1, max_length=160)
    number: str = Field(default="", max_length=80)
    issued_on: Optional[date] = None
    expires_on: Optional[date] = None
    notes: str = Field(default="", max_length=4000)
    aircraft_id: Optional[int] = None


class DocumentOut(DocumentIn, ORM):
    id: int
    days_left: Optional[int] = None
    status: Literal["ok", "warning", "expired", "none"] = "none"


# ---------- Teoría ----------

class TheorySubjectOut(ORM):
    id: int
    code: str
    name: str
    exam_passed_on: Optional[date]
    question_count: int = 0
    due_count: int = 0
    accuracy: Optional[float] = None
    badge_claimed: bool = False
    topic_count: int = 0
    topics_read: int = 0


class TheorySubjectPatch(BaseModel):
    exam_passed_on: Optional[date] = None


class QuestionIn(BaseModel):
    subject_id: int
    text: str = Field(min_length=3, max_length=2000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0)
    explanation: str = Field(default="", max_length=4000)
    source: str = Field(default="", max_length=160)

    @field_validator("options")
    @classmethod
    def _options(cls, v: list[str]) -> list[str]:
        cleaned = [o.strip() for o in v]
        if any(not o or len(o) > 500 for o in cleaned):
            raise ValueError("Cada opción debe tener entre 1 y 500 caracteres")
        return cleaned

    @model_validator(mode="after")
    def _index(self) -> "QuestionIn":
        if self.correct_index >= len(self.options):
            raise ValueError("correct_index fuera de rango")
        return self


class QuestionOut(QuestionIn, ORM):
    id: int
    due_on: date
    interval_days: int
    times_seen: int
    times_correct: int


class AnswerIn(BaseModel):
    chosen_index: int = Field(ge=0, le=5)
    # Aciertos seguidos en la sesión (para la misión de racha de aciertos).
    combo: int = Field(default=0, ge=0, le=1000)


# ---------- Temario ----------

class TopicIn(BaseModel):
    subject_id: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(default="", max_length=60_000)  # Markdown
    source: str = Field(default="", max_length=160)
    position: Optional[int] = Field(default=None, ge=0, le=10_000)


class TopicSummary(ORM):
    id: int
    subject_id: int
    position: int
    title: str
    source: str
    read_on: Optional[date]
    words: int = 0


class TopicOut(TopicSummary):
    body: str


class TopicReadIn(BaseModel):
    read: bool = True


class TopicImportItem(BaseModel):
    subject: str = Field(min_length=1, max_length=16)  # código de materia (LAW, MET…)
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=60_000)
    source: str = Field(default="", max_length=160)


class QuestionImportItem(BaseModel):
    subject: str = Field(min_length=1, max_length=16)  # código de materia (LAW, MET…)
    text: str = Field(min_length=3, max_length=2000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0)
    explanation: str = Field(default="", max_length=4000)
    source: str = Field(default="", max_length=160)


# ---------- Checklists ----------

class ChecklistItem(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    check: str = Field(default="", max_length=160)


class ChecklistSection(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    items: list[ChecklistItem] = Field(default_factory=list, max_length=60)


class ChecklistIn(BaseModel):
    aircraft_id: Optional[int] = None
    name: str = Field(min_length=1, max_length=120)
    phase: ChecklistPhase = "preflight"
    sections: list[ChecklistSection] = Field(default_factory=list, max_length=20)


class ChecklistOut(ChecklistIn, ORM):
    id: int
    position: int


# ---------- Ajustes ----------

class CarryOver(BaseModel):
    dual_minutes: int = Field(default=0, ge=0, le=1_000_000)
    solo_minutes: int = Field(default=0, ge=0, le=1_000_000)
    pic_minutes: int = Field(default=0, ge=0, le=1_000_000)
    landings: int = Field(default=0, ge=0, le=1_000_000)


class Minimums(BaseModel):
    """Mínimos personales para el semáforo de "¿vuelo hoy?". None = sin límite."""
    max_wind_kt: Optional[int] = Field(default=15, ge=0, le=60)
    max_gust_kt: Optional[int] = Field(default=20, ge=0, le=80)
    max_gust_spread_kt: Optional[int] = Field(default=10, ge=0, le=40)
    max_crosswind_kt: Optional[int] = Field(default=10, ge=0, le=40)
    max_tailwind_kt: Optional[int] = Field(default=0, ge=0, le=20)
    min_visibility_m: Optional[int] = Field(default=5000, ge=0, le=10000)
    min_ceiling_ft: Optional[int] = Field(default=1500, ge=0, le=10000)


class NotificationSettings(BaseModel):
    enabled: bool = False
    # Servidor ntfy propio (p. ej. https://ntfy.sh). Vacío = el de la instalación (BITACORA_NTFY_URL).
    server: str = Field(default="", max_length=300, pattern=r"^(https?://[^\s/?#]+(/[^\s?#]*)?)?$")
    topic: str = Field(default="bitacora", pattern=r"^[A-Za-z0-9_-]{1,64}$")
    hour: int = Field(default=9, ge=0, le=23)
    inactivity_days: int = Field(default=14, ge=1, le=365)


class SettingsModel(BaseModel):
    pilot_name: str = Field(default="", max_length=120)
    category: Category = "MAF"
    carry_over: CarryOver = Field(default_factory=CarryOver)
    license_issued_on: Optional[date] = None
    expiry_warning_days: int = Field(default=45, ge=1, le=365)
    minimums: Minimums = Field(default_factory=Minimums)
    notifications: NotificationSettings = Field(default_factory=NotificationSettings)
    # Teoría: meta diaria de XP y sonidos de acierto/fallo.
    learn_daily_xp: int = Field(default=30, ge=5, le=1000)
    learn_sounds: bool = True


# ---------- Gastos ----------

class ExpenseIn(BaseModel):
    date: date
    category: ExpenseCategory = "flight"
    concept: str = Field(default="", max_length=160)
    amount_eur: float = Field(ge=-100_000, le=100_000)
    minutes: Optional[int] = Field(default=None, ge=0, le=100_000)
    notes: str = Field(default="", max_length=4000)


class ExpenseOut(ExpenseIn, ORM):
    id: int
    flight_id: Optional[int] = None


# ---------- Mecánica ----------

def _check_component(v: Optional[str]) -> Optional[str]:
    if v is None or v == "":
        return None
    from .twin import component_options

    if v not in {o["id"] for o in component_options()}:
        raise ValueError("Pieza desconocida")
    return v


class MaintenanceIn(BaseModel):
    aircraft_id: int
    title: str = Field(min_length=1, max_length=160)
    kind: Literal["recurring", "life"] = "recurring"
    interval_hours: Optional[float] = Field(default=None, gt=0, le=10_000)
    interval_months: Optional[int] = Field(default=None, gt=0, le=240)
    last_done_hours: Optional[float] = Field(default=None, ge=0, le=100_000)
    last_done_on: Optional[date] = None
    notes: str = Field(default="", max_length=4000)
    component: Optional[str] = Field(default=None, max_length=40)

    @field_validator("component")
    @classmethod
    def _component(cls, v: Optional[str]) -> Optional[str]:
        return _check_component(v)


class MaintenanceOut(MaintenanceIn, ORM):
    id: int
    due_hours: Optional[float] = None
    due_on: Optional[date] = None
    hours_left: Optional[float] = None
    days_left: Optional[int] = None
    status: Literal["ok", "soon", "overdue", "unknown"] = "unknown"


class SquawkIn(BaseModel):
    aircraft_id: int
    reported_on: date
    description: str = Field(min_length=3, max_length=4000)
    severity: SquawkSeverity = "info"
    resolved_on: Optional[date] = None
    resolution: str = Field(default="", max_length=4000)
    component: Optional[str] = Field(default=None, max_length=40)

    @field_validator("component")
    @classmethod
    def _component(cls, v: Optional[str]) -> Optional[str]:
        return _check_component(v)


class SquawkOut(SquawkIn, ORM):
    id: int
    service_id: Optional[int] = None


# ---------- Intervenciones ----------

class ServiceIn(BaseModel):
    aircraft_id: int
    date: date
    hours: Optional[float] = Field(default=None, ge=0, le=100_000)
    component: Optional[str] = Field(default=None, max_length=40)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)
    parts: str = Field(default="", max_length=2000)
    performed_by: str = Field(default="", max_length=120)
    cost_eur: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    maintenance_id: Optional[int] = None
    # Solo al crear: apuntar también el coste en Gastos.
    add_expense: bool = False

    @field_validator("component")
    @classmethod
    def _component(cls, v: Optional[str]) -> Optional[str]:
        return _check_component(v)

    @model_validator(mode="after")
    def _not_future(self) -> "ServiceIn":
        if self.date > date.today():
            raise ValueError("La fecha no puede ser futura")
        return self


class ServiceOut(ORM):
    id: int
    aircraft_id: int
    date: date
    hours: Optional[float]
    component: Optional[str]
    title: str
    description: str
    parts: str
    performed_by: str
    cost_eur: Optional[float]
    maintenance_id: Optional[int]
    expense_id: Optional[int]


class ServiceExtra(BaseModel):
    """Datos opcionales de la intervención al marcar una tarea hecha o resolver una incidencia."""
    parts: str = Field(default="", max_length=2000)
    performed_by: str = Field(default="", max_length=120)
    cost_eur: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    notes: str = Field(default="", max_length=4000)
    add_expense: bool = False


class MaintenanceDoneIn(BaseModel):
    record: bool = False
    service: ServiceExtra = Field(default_factory=ServiceExtra)


class SquawkResolveIn(BaseModel):
    resolved_on: date
    resolution: str = Field(default="", max_length=4000)
    record: bool = False
    service: ServiceExtra = Field(default_factory=ServiceExtra)


class SuggestionsApplyIn(BaseModel):
    aircraft_id: int
    titles: list[str] = Field(min_length=1, max_length=50)


# ---------- Ejecuciones de checklist ----------

class RunResult(BaseModel):
    section: str = Field(default="", max_length=80)
    label: str = Field(min_length=1, max_length=120)
    check: str = Field(default="", max_length=160)
    ok: Optional[bool] = None  # None = sin marcar
    note: str = Field(default="", max_length=500)
    severity: SquawkSeverity = "limiting"


class ChecklistRunIn(BaseModel):
    checklist_id: int
    aircraft_id: Optional[int] = None
    flight_id: Optional[int] = None
    results: list[RunResult] = Field(default_factory=list, max_length=300)


class ChecklistRunPatch(BaseModel):
    flight_id: Optional[int] = None


class ChecklistRunOut(ORM):
    id: int
    aircraft_id: Optional[int]
    checklist_id: Optional[int]
    flight_id: Optional[int]
    checklist_name: str
    phase: str
    run_at: datetime
    results: list[RunResult]
    failed: int
    squawks_created: int = 0
