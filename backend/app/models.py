"""Modelo de datos de Bitácora: vuelos, aeronaves, aeródromos, programa de instrucción,
requisitos de licencia, documentos, teoría (repaso espaciado) y checklists.

Todas las duraciones se guardan en minutos enteros; las horas solo existen en la UI.
"""
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base

# Categorías ULM del RD 123/2015: multiejes de ala fija, desplazamiento del centro de
# gravedad (pendular), autogiro, helicóptero e hidroaeronave.
AIRCRAFT_CATEGORIES = ("MAF", "DCG", "AG", "H", "HD")
# Función a bordo: instrucción en doble mando, solo supervisado por instructor, o piloto al mando.
FLIGHT_ROLES = ("dual", "solo", "pic")
EXPENSE_CATEGORIES = ("flight", "block", "aesa", "medical", "exam", "school", "material", "other")
# Fases de vuelo de una checklist (orden = orden en la cabina).
CHECKLIST_PHASES = (
    "preflight", "before_start", "start", "taxi", "before_takeoff", "takeoff",
    "cruise", "approach", "after_landing", "shutdown", "emergency", "other",
)
SQUAWK_SEVERITIES = ("info", "limiting", "grounding")
DOCUMENT_KINDS = ("medical", "license", "radio", "theory_exam", "insurance", "aircraft", "school", "other")


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Setting(Base):
    __tablename__ = "settings"

    key = Column(String(64), primary_key=True)
    value = Column(JSON, nullable=True)


class Aircraft(Base):
    __tablename__ = "aircraft"

    id = Column(Integer, primary_key=True)
    registration = Column(String(16), nullable=False, unique=True)
    model = Column(String(80), nullable=False, default="")
    category = Column(String(4), nullable=False, default="MAF")
    engine = Column(String(80), nullable=False, default="")
    notes = Column(Text, nullable=False, default="")
    active = Column(Boolean, nullable=False, default=True)
    # Performance y masa/centrado (todo opcional: se rellena desde el manual del avión).
    cruise_kt = Column(Float, nullable=True)
    fuel_burn_lph = Column(Float, nullable=True)
    fuel_capacity_l = Column(Float, nullable=True)
    mtow_kg = Column(Float, nullable=True)
    empty_weight_kg = Column(Float, nullable=True)
    empty_arm_m = Column(Float, nullable=True)
    cg_min_m = Column(Float, nullable=True)
    cg_max_m = Column(Float, nullable=True)
    # [{"name": "Piloto", "arm_m": 0.5, "max_kg": 110, "kind": "seat"|"baggage"|"fuel"}]
    wb_stations = Column(JSON, nullable=False, default=list)
    # Horas de motor/célula anteriores a la app (minutos): se suman a lo volado aquí.
    hours_offset_min = Column(Integer, nullable=False, default=0)
    # Límites del manual a la vista: [{"name": "Temp. aceite", "value": "50–130 °C",
    #   "param": "oil_temp", "min": 50, "max": 130}] — param/min/max opcionales: si están,
    #   las lecturas de motor de cada vuelo se comparan con ellos.
    engine_limits = Column(JSON, nullable=False, default=list)
    # Forma del avión para el modelo 3D.
    wing_position = Column(String(8), nullable=False, default="high")  # high | low
    gear_type = Column(String(12), nullable=False, default="tricycle")  # tricycle | taildragger
    # Lo que cobra la escuela/club por hora de este avión: cada vuelo crea su gasto solo.
    hourly_rate_eur = Column(Float, nullable=True)
    created_at = Column(DateTime, nullable=False, default=_now)


class Aerodrome(Base):
    __tablename__ = "aerodromes"

    id = Column(Integer, primary_key=True)
    code = Column(String(12), nullable=True, index=True)  # ICAO o código local (OurAirports ident)
    name = Column(String(120), nullable=False)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    elevation_ft = Column(Integer, nullable=True)
    runways = Column(String(120), nullable=False, default="")  # p.ej. "09/27 asfalto 600 m"
    frequency = Column(String(40), nullable=False, default="")
    metar_station = Column(String(4), nullable=True)  # estación METAR más cercana si el campo no tiene
    is_home = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=False, default="")


class Flight(Base):
    __tablename__ = "flights"

    id = Column(Integer, primary_key=True)
    date = Column(Date, nullable=False, index=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="SET NULL"), nullable=True)
    departure_id = Column(Integer, ForeignKey("aerodromes.id", ondelete="SET NULL"), nullable=True)
    arrival_id = Column(Integer, ForeignKey("aerodromes.id", ondelete="SET NULL"), nullable=True)
    # Horas locales "HH:MM" tal cual las anota la escuela; opcionales.
    off_block = Column(String(5), nullable=True)
    takeoff = Column(String(5), nullable=True)
    landing = Column(String(5), nullable=True)
    on_block = Column(String(5), nullable=True)
    duration_min = Column(Integer, nullable=False)
    role = Column(String(8), nullable=False, default="dual")
    cross_country = Column(Boolean, nullable=False, default=False)
    landings = Column(Integer, nullable=False, default=1)
    instructor = Column(String(120), nullable=False, default="")
    instructor_signed = Column(Boolean, nullable=False, default=False)
    # Firma manuscrita del instructor (PNG en data URL, capturada en el móvil).
    instructor_signature = Column(Text, nullable=True)
    signed_at = Column(DateTime, nullable=True)
    remarks = Column(Text, nullable=False, default="")
    lesson_notes = Column(Text, nullable=False, default="")
    # Track submuestreado: [[lat, lon, alt_m|null], ...]
    track = Column(JSON, nullable=True)
    track_distance_km = Column(Float, nullable=True)
    track_max_alt_m = Column(Float, nullable=True)
    # Lecturas de motor opcionales ({"drop_a": 80, "oil_temp": 95, …}; ver engine.PARAMS).
    engine_data = Column(JSON, nullable=True)
    # Coste del vuelo: None = precio/hora del avión × duración; un importe fijo; 0 = sin gasto (bono…).
    cost_eur = Column(Float, nullable=True)
    created_at = Column(DateTime, nullable=False, default=_now)

    aircraft = relationship("Aircraft")
    departure = relationship("Aerodrome", foreign_keys=[departure_id])
    arrival = relationship("Aerodrome", foreign_keys=[arrival_id])
    exercises = relationship(
        "FlightExercise", cascade="all, delete-orphan", back_populates="flight", lazy="selectin"
    )


class SyllabusItem(Base):
    __tablename__ = "syllabus_items"

    id = Column(Integer, primary_key=True)
    code = Column(String(16), nullable=False, unique=True)
    phase = Column(String(80), nullable=False)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False, default="")
    position = Column(Integer, nullable=False, default=0)


class FlightExercise(Base):
    __tablename__ = "flight_exercises"
    __table_args__ = (UniqueConstraint("flight_id", "item_id"),)

    id = Column(Integer, primary_key=True)
    flight_id = Column(Integer, ForeignKey("flights.id", ondelete="CASCADE"), nullable=False)
    item_id = Column(Integer, ForeignKey("syllabus_items.id", ondelete="CASCADE"), nullable=False)
    # 1 = visto/demostrado, 2 = practicado, 3 = dominado (criterio del instructor).
    level = Column(Integer, nullable=False, default=1)

    flight = relationship("Flight", back_populates="exercises")


class Requirement(Base):
    __tablename__ = "requirements"

    id = Column(Integer, primary_key=True)
    # "license" = requisitos para obtener la licencia; "recency" = mantener atribuciones (art. 9.2).
    group = Column(String(16), nullable=False, default="license")
    label = Column(String(160), nullable=False)
    # Métrica calculada sobre la bitácora (ver progress.METRICS) o "manual" (casilla).
    metric = Column(String(32), nullable=False)
    target = Column(Float, nullable=False, default=0)
    done_manual = Column(Boolean, nullable=False, default=False)
    source = Column(String(160), nullable=False, default="")
    position = Column(Integer, nullable=False, default=0)


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True)
    kind = Column(String(16), nullable=False, default="other")
    title = Column(String(160), nullable=False)
    number = Column(String(80), nullable=False, default="")
    issued_on = Column(Date, nullable=True)
    expires_on = Column(Date, nullable=True)
    notes = Column(Text, nullable=False, default="")
    # Documento de un avión concreto (seguro, certificado, revisión…); null = del piloto.
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="SET NULL"), nullable=True)


class FlightDay(Base):
    """Día marcado como "vuelo previsto" (para avisar la víspera si el tiempo pinta mal)."""
    __tablename__ = "flight_days"

    id = Column(Integer, primary_key=True)
    date = Column(Date, nullable=False, unique=True)


class TheorySubject(Base):
    __tablename__ = "theory_subjects"

    id = Column(Integer, primary_key=True)
    code = Column(String(16), nullable=False, unique=True)
    name = Column(String(120), nullable=False)
    position = Column(Integer, nullable=False, default=0)
    exam_passed_on = Column(Date, nullable=True)
    # Insignia de la materia en el camino de Teoría (todas sus lecciones hechas).
    badge_claimed = Column(Boolean, nullable=False, default=False)


class TheoryQuestion(Base):
    __tablename__ = "theory_questions"

    id = Column(Integer, primary_key=True)
    subject_id = Column(Integer, ForeignKey("theory_subjects.id", ondelete="CASCADE"), nullable=False)
    text = Column(Text, nullable=False)
    options = Column(JSON, nullable=False)  # lista de 2..6 strings
    correct_index = Column(Integer, nullable=False)
    explanation = Column(Text, nullable=False, default="")
    source = Column(String(160), nullable=False, default="")
    # Estado SM-2 para el repaso espaciado.
    ease = Column(Float, nullable=False, default=2.5)
    interval_days = Column(Integer, nullable=False, default=0)
    repetitions = Column(Integer, nullable=False, default=0)
    due_on = Column(Date, nullable=False, default=date.today)
    times_seen = Column(Integer, nullable=False, default=0)
    times_correct = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=_now)


class TheoryTopic(Base):
    """Un tema del temario de una materia, para leer antes de su test (Markdown). Lo escribe o
    importa cada piloto: la app no trae temario propio."""

    __tablename__ = "theory_topics"

    id = Column(Integer, primary_key=True)
    subject_id = Column(Integer, ForeignKey("theory_subjects.id", ondelete="CASCADE"), nullable=False)
    position = Column(Integer, nullable=False, default=0)
    title = Column(String(160), nullable=False)
    body = Column(Text, nullable=False, default="")
    source = Column(String(160), nullable=False, default="")
    read_on = Column(Date, nullable=True)
    created_at = Column(DateTime, nullable=False, default=_now)


class Checklist(Base):
    __tablename__ = "checklists"

    id = Column(Integer, primary_key=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="CASCADE"), nullable=True)
    name = Column(String(120), nullable=False)
    phase = Column(String(20), nullable=False, default="preflight")
    # [{"title": "Exterior", "items": [{"label": "Combustible", "check": "Cantidad y drenaje"}]}]
    sections = Column(JSON, nullable=False, default=list)
    position = Column(Integer, nullable=False, default=0)


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True)
    date = Column(Date, nullable=False, index=True)
    category = Column(String(16), nullable=False, default="flight")
    concept = Column(String(160), nullable=False, default="")
    amount_eur = Column(Float, nullable=False)
    # Horas compradas (bonos) o voladas que cubre el gasto, para el coste por hora.
    minutes = Column(Integer, nullable=True)
    notes = Column(Text, nullable=False, default="")
    # Gasto creado por un vuelo (coste de la hora): se actualiza y se borra con él.
    flight_id = Column(Integer, ForeignKey("flights.id", ondelete="CASCADE"), nullable=True, index=True)


class MaintenanceItem(Base):
    """Tarea de mantenimiento periódica de una aeronave (por horas, por meses o ambas)."""

    __tablename__ = "maintenance_items"

    id = Column(Integer, primary_key=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(160), nullable=False)
    # recurring = tarea periódica; life = componente con vida limitada (TBO, paracaídas…):
    # last_done_* son entonces la instalación y el intervalo su vida.
    kind = Column(String(12), nullable=False, default="recurring")
    interval_hours = Column(Float, nullable=True)
    interval_months = Column(Integer, nullable=True)
    last_done_hours = Column(Float, nullable=True)
    last_done_on = Column(Date, nullable=True)
    notes = Column(Text, nullable=False, default="")
    # Pieza elegida a mano (gana a las palabras clave del gemelo): "gear", "engine.oil"…
    component = Column(String(40), nullable=True)


class Squawk(Base):
    """Incidencia o defecto detectado (en el prevuelo, en vuelo…) y su resolución."""

    __tablename__ = "squawks"

    id = Column(Integer, primary_key=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="CASCADE"), nullable=False)
    reported_on = Column(Date, nullable=False)
    description = Column(Text, nullable=False)
    severity = Column(String(12), nullable=False, default="info")
    resolved_on = Column(Date, nullable=True)
    resolution = Column(Text, nullable=False, default="")
    component = Column(String(40), nullable=True)
    # Intervención con la que se resolvió (si se registró).
    service_id = Column(Integer, ForeignKey("service_records.id", ondelete="SET NULL"), nullable=True)


class ServiceRecord(Base):
    """Intervención real en la aeronave (escuela, taller o mecánico). Si apunta a una tarea
    de mantenimiento, la deja hecha en esa fecha y horas."""

    __tablename__ = "service_records"

    id = Column(Integer, primary_key=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="CASCADE"), nullable=False, index=True)
    maintenance_id = Column(Integer, ForeignKey("maintenance_items.id", ondelete="SET NULL"), nullable=True)
    date = Column(Date, nullable=False)
    hours = Column(Float, nullable=True)
    component = Column(String(40), nullable=True)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False, default="")
    parts = Column(Text, nullable=False, default="")
    performed_by = Column(String(120), nullable=False, default="")
    cost_eur = Column(Float, nullable=True)
    expense_id = Column(Integer, ForeignKey("expenses.id", ondelete="SET NULL"), nullable=True)


class ChecklistRun(Base):
    """Una pasada real de una checklist: qué salió bien y qué falló (los fallos crean
    incidencias). Se enlaza con el vuelo cuando se hace desde Volar."""

    __tablename__ = "checklist_runs"

    id = Column(Integer, primary_key=True)
    aircraft_id = Column(Integer, ForeignKey("aircraft.id", ondelete="CASCADE"), nullable=True, index=True)
    checklist_id = Column(Integer, ForeignKey("checklists.id", ondelete="SET NULL"), nullable=True)
    flight_id = Column(Integer, ForeignKey("flights.id", ondelete="SET NULL"), nullable=True)
    checklist_name = Column(String(120), nullable=False)
    phase = Column(String(20), nullable=False, default="other")
    run_at = Column(DateTime, nullable=False, default=_now)
    # [{"section", "label", "check", "ok": true|false|null, "note", "severity"}]
    results = Column(JSON, nullable=False, default=list)
    failed = Column(Integer, nullable=False, default=0)


# ---------- Juego de Teoría (racha, XP, misiones; ver game.py) ----------

class LearnDay(Base):
    """Actividad de un día. La racha cuenta los días con XP, con vuelo (que no da XP) o cubiertos
    con un día libre."""

    __tablename__ = "learn_days"

    date = Column(Date, primary_key=True)
    xp = Column(Integer, nullable=False, default=0)
    questions = Column(Integer, nullable=False, default=0)
    correct = Column(Integer, nullable=False, default=0)
    best_combo = Column(Integer, nullable=False, default=0)
    lessons = Column(Integer, nullable=False, default=0)
    perfect_lessons = Column(Integer, nullable=False, default=0)
    exams = Column(Integer, nullable=False, default=0)
    checklists = Column(Integer, nullable=False, default=0)
    flown = Column(Boolean, nullable=False, default=False)
    claimed = Column(JSON, nullable=False, default=list)
    frozen = Column(Boolean, nullable=False, default=False)


class LearnProfile(Base):
    __tablename__ = "learn_profile"

    id = Column(Integer, primary_key=True)
    gems = Column(Integer, nullable=False, default=0)
    streak_freezes = Column(Integer, nullable=False, default=0)
    last_settled = Column(Date, nullable=True)


class LearnBlock(Base):
    """Una lección del camino = un bloque de preguntas de una materia (por orden de alta)."""

    __tablename__ = "learn_blocks"
    __table_args__ = (UniqueConstraint("subject_id", "block"),)

    id = Column(Integer, primary_key=True)
    subject_id = Column(Integer, ForeignKey("theory_subjects.id", ondelete="CASCADE"), nullable=False)
    block = Column(Integer, nullable=False)
    runs = Column(Integer, nullable=False, default=0)
    best_ratio = Column(Float, nullable=True)
    completed_at = Column(DateTime, nullable=True)
