"""Progreso hacia la licencia (requisitos calculados sobre la bitácora), programa de
instrucción y estadísticas para el panel."""
from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..schemas import RequirementIn, RequirementOut, SyllabusItemIn, SyllabusItemOut
from ..settings_store import load_settings
from .fleet import get_or_404

router = APIRouter(prefix="/api", tags=["progress"])

METRICS = {
    "instruction_minutes": "Minutos de instrucción (doble mando + solo)",
    "solo_minutes": "Minutos en solo",
    "solo_landings": "Aterrizajes en solo",
    "solo_xc_trip_minutes": "Mejor travesía solo en un día (min) con parada en otro aeródromo",
    "dual_minutes": "Minutos en doble mando",
    "pic_minutes": "Minutos como piloto al mando",
    "total_minutes": "Minutos totales",
    "landings": "Aterrizajes totales",
    "xc_minutes": "Minutos de travesía",
    "pic_minutes_24m": "Minutos al mando en los últimos 24 meses",
    "landings_24m": "Aterrizajes al mando en los últimos 24 meses",
    "manual": "Casilla manual",
}


def compute_metrics(db: Session, today: date | None = None) -> dict[str, float]:
    today = today or date.today()
    carry = load_settings(db).carry_over
    flights = db.query(models.Flight).all()
    since_24m = today - timedelta(days=730)

    m = defaultdict(float)
    m["dual_minutes"] = carry.dual_minutes
    m["solo_minutes"] = carry.solo_minutes
    m["pic_minutes"] = carry.pic_minutes
    m["landings"] = carry.landings
    solo_xc_by_day: dict[date, dict] = {}

    for f in flights:
        m[f"{f.role}_minutes"] += f.duration_min
        m["landings"] += f.landings
        if f.cross_country:
            m["xc_minutes"] += f.duration_min
        if f.role == "solo":
            m["solo_landings"] += f.landings
            if f.cross_country:
                day = solo_xc_by_day.setdefault(f.date, {"minutes": 0, "away": False})
                day["minutes"] += f.duration_min
                if f.arrival_id is not None and f.arrival_id != f.departure_id:
                    day["away"] = True
        if f.role == "pic" and f.date >= since_24m:
            m["pic_minutes_24m"] += f.duration_min
            m["landings_24m"] += f.landings

    m["instruction_minutes"] = m["dual_minutes"] + m["solo_minutes"]
    m["total_minutes"] = m["dual_minutes"] + m["solo_minutes"] + m["pic_minutes"]
    m["solo_xc_trip_minutes"] = max((d["minutes"] for d in solo_xc_by_day.values() if d["away"]), default=0)
    return dict(m)


def _requirement_out(req: models.Requirement, metrics: dict[str, float]) -> RequirementOut:
    out = RequirementOut.model_validate(req)
    if req.metric == "manual":
        out.current = 1 if req.done_manual else 0
        out.done = req.done_manual
    else:
        out.current = metrics.get(req.metric, 0)
        out.done = out.current >= req.target
    return out


@router.get("/metrics")
def list_metrics():
    return [{"id": k, "label": v} for k, v in METRICS.items()]


@router.get("/requirements", response_model=list[RequirementOut])
def list_requirements(db: Session = Depends(get_db)):
    metrics = compute_metrics(db)
    reqs = db.query(models.Requirement).order_by(models.Requirement.position, models.Requirement.id).all()
    return [_requirement_out(r, metrics) for r in reqs]


def _save_requirement(db: Session, obj: models.Requirement, payload: RequirementIn) -> RequirementOut:
    if payload.metric not in METRICS:
        raise HTTPException(status_code=422, detail="Métrica desconocida")
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return _requirement_out(obj, compute_metrics(db))


@router.post("/requirements", response_model=RequirementOut, status_code=201)
def create_requirement(payload: RequirementIn, db: Session = Depends(get_db)):
    last = db.query(models.Requirement).order_by(models.Requirement.position.desc()).first()
    obj = models.Requirement(position=(last.position + 1) if last else 0)
    db.add(obj)
    return _save_requirement(db, obj, payload)


@router.put("/requirements/{req_id}", response_model=RequirementOut)
def update_requirement(req_id: int, payload: RequirementIn, db: Session = Depends(get_db)):
    return _save_requirement(db, get_or_404(db, models.Requirement, req_id), payload)


@router.delete("/requirements/{req_id}", status_code=204)
def delete_requirement(req_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Requirement, req_id))
    db.commit()


# ---------- Programa de instrucción ----------

@router.get("/syllabus", response_model=list[SyllabusItemOut])
def list_syllabus(db: Session = Depends(get_db)):
    stats: dict[int, dict] = defaultdict(lambda: {"best_level": 0, "times": 0, "last_date": None})
    rows = (
        db.query(models.FlightExercise.item_id, models.FlightExercise.level, models.Flight.date)
        .join(models.Flight, models.Flight.id == models.FlightExercise.flight_id)
        .all()
    )
    for item_id, level, flight_date in rows:
        s = stats[item_id]
        s["best_level"] = max(s["best_level"], level)
        s["times"] += 1
        if s["last_date"] is None or flight_date > s["last_date"]:
            s["last_date"] = flight_date
    items = db.query(models.SyllabusItem).order_by(models.SyllabusItem.position, models.SyllabusItem.id).all()
    result = []
    for item in items:
        out = SyllabusItemOut.model_validate(item)
        s = stats.get(item.id)
        if s:
            out.best_level, out.times, out.last_date = s["best_level"], s["times"], s["last_date"]
        result.append(out)
    return result


@router.post("/syllabus", response_model=SyllabusItemOut, status_code=201)
def create_syllabus_item(payload: SyllabusItemIn, db: Session = Depends(get_db)):
    if db.query(models.SyllabusItem).filter_by(code=payload.code).first():
        raise HTTPException(status_code=409, detail="Ya existe un ejercicio con ese código")
    last = db.query(models.SyllabusItem).order_by(models.SyllabusItem.position.desc()).first()
    obj = models.SyllabusItem(**payload.model_dump(), position=(last.position + 1) if last else 0)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return SyllabusItemOut.model_validate(obj)


@router.put("/syllabus/{item_id}", response_model=SyllabusItemOut)
def update_syllabus_item(item_id: int, payload: SyllabusItemIn, db: Session = Depends(get_db)):
    obj = get_or_404(db, models.SyllabusItem, item_id)
    clash = db.query(models.SyllabusItem).filter_by(code=payload.code).first()
    if clash and clash.id != item_id:
        raise HTTPException(status_code=409, detail="Ya existe un ejercicio con ese código")
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return SyllabusItemOut.model_validate(obj)


@router.delete("/syllabus/{item_id}", status_code=204)
def delete_syllabus_item(item_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.SyllabusItem, item_id))
    db.commit()


# ---------- Estadísticas ----------

FORECAST_WINDOW_DAYS = 60


def forecast(db: Session, metrics: dict[str, float], flights: list, today: date) -> dict | None:
    """Fecha estimada para completar las horas de instrucción al ritmo de los últimos 60 días."""
    req = (
        db.query(models.Requirement)
        .filter_by(group="license", metric="instruction_minutes")
        .order_by(models.Requirement.position)
        .first()
    )
    if req is None or req.target <= 0:
        return None
    remaining = max(0.0, req.target - metrics.get("instruction_minutes", 0))
    since = today - timedelta(days=FORECAST_WINDOW_DAYS)
    recent = sum(f.duration_min for f in flights if f.role in ("dual", "solo") and f.date > since)
    per_week = recent / FORECAST_WINDOW_DAYS * 7
    eta = None
    if remaining == 0:
        eta = today
    elif per_week > 0:
        eta = today + timedelta(days=math.ceil(remaining / per_week * 7))
    return {
        "target_minutes": req.target,
        "remaining_minutes": remaining,
        "pace_minutes_per_week": round(per_week, 1),
        "eta_date": eta.isoformat() if eta else None,
    }

@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    today = date.today()
    metrics = compute_metrics(db, today)
    flights = db.query(models.Flight).order_by(models.Flight.date).all()

    # Últimos 12 meses, incluido el actual.
    months: list[str] = []
    y, mth = today.year, today.month
    for _ in range(12):
        months.insert(0, f"{y:04d}-{mth:02d}")
        mth -= 1
        if mth == 0:
            y, mth = y - 1, 12
    by_month = {k: {"dual": 0, "solo": 0, "pic": 0} for k in months}
    by_aircraft: dict[str, int] = defaultdict(int)
    aerodromes: set[int] = set()
    longest = None
    for f in flights:
        key = f"{f.date.year:04d}-{f.date.month:02d}"
        if key in by_month:
            by_month[key][f.role] += f.duration_min
        by_aircraft[f.aircraft.registration if f.aircraft else "—"] += f.duration_min
        for ad in (f.departure_id, f.arrival_id):
            if ad:
                aerodromes.add(ad)
        if longest is None or f.duration_min > longest.duration_min:
            longest = f

    last = flights[-1] if flights else None
    return {
        "metrics": metrics,
        "flight_count": len(flights),
        "last_flight_date": last.date.isoformat() if last else None,
        "days_since_last_flight": (today - last.date).days if last else None,
        "by_month": [{"month": k, **v} for k, v in by_month.items()],
        "by_aircraft": [{"registration": k, "minutes": v} for k, v in sorted(by_aircraft.items(), key=lambda kv: -kv[1])],
        "aerodromes_visited": len(aerodromes),
        "longest_flight": {"id": longest.id, "date": longest.date.isoformat(), "minutes": longest.duration_min}
        if longest
        else None,
        "forecast": forecast(db, metrics, flights, today),
    }
