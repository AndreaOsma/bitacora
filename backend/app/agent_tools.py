"""Herramientas para asistentes (ágora): horas y requisitos de la licencia, vuelos, gastos y
documentos que caducan, previsión para volar; registrar vuelos y gastos y marcar días de vuelo. Ver dev/lib/agent-api; token en
BITACORA_AGENT_TOKEN."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Optional

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import models
from .agent_api import AgentError, AgentRegistry
from .routers.expenses import expense_summary
from .routers.flights import _apply as apply_flight
from .routers.forecast import DAYS, home_forecast, mark_flight_day
from .routers.progress import _requirement_out, compute_metrics
from .schemas import ExpenseCategory, ExpenseIn, FlightIn, Role

agent = AgentRegistry("bitacora", "Bitácora", "Cuaderno de vuelo y curso de piloto ULM: horas, requisitos de la licencia, gastos y documentos.",
                      token_env="BITACORA_AGENT_TOKEN")


def _hm(minutes: float) -> str:
    m = int(round(minutes or 0))
    return f"{m // 60}h {m % 60:02d}min"


def _flight(f: models.Flight) -> dict:
    return {"id": f.id, "fecha": f.date, "duracion": _hm(f.duration_min), "rol": f.role, "aterrizajes": f.landings,
            "avion": f.aircraft.registration if f.aircraft else None,
            "ruta": "{} → {}".format(f.departure.code or f.departure.name if f.departure else "?", f.arrival.code or f.arrival.name if f.arrival else "?"),
            "travesia": f.cross_country, "instructor": f.instructor or None, "observaciones": f.remarks or None}


@agent.tool("resumen", "Horas por tipo, aterrizajes, requisitos de la licencia (hechos y pendientes), gastos y documentos a punto de caducar")
def resumen(db: Session):
    metrics = compute_metrics(db)
    reqs = [_requirement_out(r, metrics) for r in db.query(models.Requirement).order_by(models.Requirement.position)]
    today = date.today()
    docs = [{"documento": d.title, "caduca": d.expires_on, "dias": (d.expires_on - today).days}
            for d in db.query(models.Document).filter(models.Document.expires_on.isnot(None)) if (d.expires_on - today).days <= 90]
    return {
        "horas": {k: _hm(metrics.get(k, 0)) for k in ("total_minutes", "dual_minutes", "solo_minutes", "pic_minutes", "xc_minutes")},
        "aterrizajes": int(metrics.get("landings", 0)),
        "requisitos": [{"requisito": r.label, "hecho": r.done,
                        "llevas": _hm(r.current) if "minutes" in r.metric else r.current,
                        "objetivo": _hm(r.target) if "minutes" in r.metric else r.target} for r in reqs],
        "gastos": expense_summary(db),
        "documentos_que_caducan_en_90_dias": sorted(docs, key=lambda d: d["dias"]),
    }


class Ultimos(BaseModel):
    limite: int = Field(10, ge=1, le=100)


@agent.tool("vuelos", "Últimos vuelos")
def vuelos(db: Session, p: Ultimos):
    return [_flight(f) for f in db.query(models.Flight).order_by(models.Flight.date.desc(), models.Flight.id.desc()).limit(p.limite)]


@agent.tool("documentos", "Licencias, certificado médico, seguros… con su caducidad")
def documentos(db: Session):
    today = date.today()
    return [{"documento": d.title, "tipo": d.kind, "numero": d.number or None, "caduca": d.expires_on,
             "dias": (d.expires_on - today).days if d.expires_on else None} for d in db.query(models.Document).order_by(models.Document.expires_on)]


def _aircraft(db: Session, reg: Optional[str]) -> Optional[int]:
    if not reg:
        return None
    n = reg.strip().upper().replace("-", "")
    for a in db.query(models.Aircraft):
        if a.registration.upper().replace("-", "") == n:
            return a.id
    raise AgentError("No conozco el avión «{}». Hay: {}".format(reg, ", ".join(a.registration for a in db.query(models.Aircraft))), 404)


def _aerodrome(db: Session, text: Optional[str]) -> Optional[int]:
    if not text:
        return None
    n = text.strip().lower()
    rows = db.query(models.Aerodrome).all()
    hits = [a for a in rows if (a.code or "").lower() == n] or [a for a in rows if n in a.name.lower()]
    if len(hits) != 1:
        raise AgentError("No sé qué aeródromo es «{}». Hay: {}".format(text, ", ".join(a.code or a.name for a in rows)), 404)
    return hits[0].id


class Vuelo(BaseModel):
    minutos: int = Field(gt=0, le=24 * 60, description="Duración del vuelo")
    rol: Role = Field("dual", description="dual = doble mando con instructor, solo, pic = al mando")
    fecha: date = Field(default_factory=date.today)
    aterrizajes: int = Field(1, ge=0, le=200)
    avion: Optional[str] = Field(None, max_length=16, description="Matrícula")
    salida: Optional[str] = Field(None, max_length=120, description="Código o nombre del aeródromo")
    llegada: Optional[str] = Field(None, max_length=120)
    travesia: bool = False
    instructor: str = Field("", max_length=120)
    observaciones: str = Field("", max_length=4000)


ROL = {"dual": "doble mando", "solo": "solo", "pic": "al mando"}


def _vuelo_preview(db: Session, p: Vuelo) -> str:
    _aircraft(db, p.avion), _aerodrome(db, p.salida), _aerodrome(db, p.llegada or p.salida)  # falla aquí si no existen
    ruta = f"{p.salida} → {p.llegada or p.salida}" if p.salida else "sin aeródromo"
    return "Vuelo del {}: {} min {} ({}), {}{}{}".format(
        p.fecha.strftime("%d/%m"), p.minutos, ROL.get(p.rol, p.rol), ruta,
        f"{p.aterrizajes} aterrizaje{'s' if p.aterrizajes != 1 else ''}", f", {p.avion}" if p.avion else "",
        ", travesía" if p.travesia else "")


@agent.tool("registrar_vuelo", "Apunta un vuelo en el cuaderno (sin firma del instructor: esa se pone en la app)", write=True, preview=_vuelo_preview)
def registrar_vuelo(db: Session, p: Vuelo):
    payload = FlightIn(date=p.fecha, duration_min=p.minutos, role=p.rol, landings=p.aterrizajes, aircraft_id=_aircraft(db, p.avion),
                       departure_id=_aerodrome(db, p.salida), arrival_id=_aerodrome(db, p.llegada or p.salida),
                       cross_country=p.travesia, instructor=p.instructor, remarks=p.observaciones)
    f = models.Flight()
    db.add(f)
    return _flight(apply_flight(db, f, payload))


class Gasto(BaseModel):
    concepto: str = Field(min_length=1, max_length=160)
    importe_eur: float = Field(ge=-100_000, le=100_000)
    categoria: ExpenseCategory = "flight"
    minutos: Optional[int] = Field(None, ge=0, le=100_000, description="Minutos pagados (vuelo suelto o bono)")
    fecha: date = Field(default_factory=date.today)


def _gasto_preview(db: Session, p: Gasto) -> str:
    return "Gasto del {}: {} ({}), {:.2f} €{}".format(p.fecha.strftime("%d/%m"), p.concepto, p.categoria, p.importe_eur,
                                                      f", {p.minutos} min" if p.minutos else "").replace(".", ",", 1)


@agent.tool("anadir_gasto", "Apunta un gasto del curso (vuelo, bono de horas, teoría, examen, material…)", write=True, preview=_gasto_preview)
def anadir_gasto(db: Session, p: Gasto):
    data = ExpenseIn(date=p.fecha, category=p.categoria, concept=p.concepto, amount_eur=p.importe_eur, minutes=p.minutos)
    e = models.Expense(**data.model_dump())
    db.add(e)
    db.commit()
    return {"fecha": e.date, "concepto": e.concept, "importe_eur": e.amount_eur, "categoria": e.category}

# ---------- Previsión para volar ----------

def _forecast(db: Session, days: int = DAYS) -> list[dict]:
    try:
        return home_forecast(db, days)["days"]
    except HTTPException as e:
        raise AgentError(str(e.detail), e.status_code) from None


def _slot(day: dict, slot: dict) -> dict:
    return {"fecha": day["date"], "franja": slot["label"], "desde": slot["from"], "hasta": slot["to"],
            "estado": slot["status"], "motivo": slot["reason"]}


class ParteFecha(BaseModel):
    fecha: date = Field(default_factory=date.today, description="Hoy o uno de los próximos 6 días")


@agent.tool("parte_vuelo", "Previsión para volar un día (aeródromo base, tus mínimos): estado y motivo de cada franja entre orto y ocaso")
def parte_vuelo(db: Session, p: ParteFecha):
    day = next((d for d in _forecast(db) if d["date"] == p.fecha.isoformat()), None)
    if day is None:
        raise AgentError("Solo hay previsión de hoy y los 6 días siguientes", 422)
    return {"fecha": day["date"], "orto": day["sunrise"], "ocaso": day["sunset"], "estado": day["status"],
            "franjas": [_slot(day, s) for s in day["slots"]],
            "aviso": "La decisión es del instructor y del piloto."}


class MejoresDias(BaseModel):
    dias: int = Field(7, ge=1, le=7, description="Cuántos días mirar, empezando hoy")


@agent.tool("mejores_franjas", "Las mejores franjas para volar en los próximos días (verde y ámbar), de mejor a peor")
def mejores_franjas(db: Session, p: MejoresDias):
    slots = [(d, s) for d in _forecast(db, p.dias) for s in d["slots"] if s["status"] in ("go", "marginal")]
    slots.sort(key=lambda ds: (ds[1]["status"] != "go", ds[0]["date"]))
    return [_slot(d, s) for d, s in slots]


class DiaVuelo(BaseModel):
    fecha: date = Field(description="Día de vuelo previsto (desde hoy)")


def _preview_dia_vuelo(db: Session, p: DiaVuelo) -> str:
    marked = db.query(models.FlightDay).filter_by(date=p.fecha).first()
    return "El {:%d/%m/%Y} ya está marcado como vuelo previsto".format(p.fecha) if marked else \
        "Marcará el {:%d/%m/%Y} como vuelo previsto y avisará la víspera si el tiempo pinta mal".format(p.fecha)


@agent.tool("marcar_dia_vuelo", "Marca un día como «vuelo previsto»", write=True, preview=_preview_dia_vuelo)
def marcar_dia_vuelo(db: Session, p: DiaVuelo):
    try:
        return {"fecha": mark_flight_day(db, p.fecha).date}
    except HTTPException as e:
        raise AgentError(str(e.detail), e.status_code) from None


# ---------- Avisos (para el parte de la mañana y los avisos por umbral de ágora) ----------
# Formato común: {"nivel": "urgente" | "pronto", "clave": id estable (para no repetir), "texto", "ver"?}


@agent.tool("avisos", "Documentos (licencia, médico, seguro…) que caducan en 60 días o ya caducados; la víspera de un día de vuelo, si el tiempo pinta mal")
def avisos(db: Session):
    today, out = date.today(), []
    for d in db.query(models.Document).filter(models.Document.expires_on.isnot(None)):
        days = (d.expires_on - today).days
        if days <= 60:
            out.append({"nivel": "urgente" if days <= 14 else "pronto", "clave": f"doc-{d.id}-{d.expires_on}",
                        "texto": "{} {}".format(d.title, f"caducó hace {-days} días" if days < 0 else f"caduca en {days} días ({d.expires_on:%d/%m/%Y})"),
                        "ver": "/documentos"})
    tomorrow = date.today() + timedelta(days=1)
    if db.query(models.FlightDay).filter_by(date=tomorrow).first():
        try:
            day = next((d for d in home_forecast(db)["days"] if d["date"] == tomorrow.isoformat()), None)
        except HTTPException:
            day = None  # sin previsión no se avisa: nunca se inventa
        if day and day["slots"] and all(s["status"] == "nogo" for s in day["slots"]):
            reasons = list(dict.fromkeys(s["reason"] for s in day["slots"]))[:2]
            out.append({"nivel": "urgente", "clave": f"vuelo-{tomorrow}", "texto": "Mañana pinta mal para volar: " + "; ".join(reasons),
                        "ver": "/prevuelo"})
    return out
