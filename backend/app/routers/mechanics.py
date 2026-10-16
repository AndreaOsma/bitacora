"""Mecánica de la aeronave: horas, mantenimiento periódico e incidencias."""
from __future__ import annotations

import calendar
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import game, models
from ..database import get_db
from ..schemas import (
    ChecklistRunIn,
    ChecklistRunOut,
    ChecklistRunPatch,
    MaintenanceDoneIn,
    MaintenanceIn,
    MaintenanceOut,
    ServiceExtra,
    ServiceIn,
    ServiceOut,
    SquawkIn,
    SquawkOut,
    SquawkResolveIn,
    SuggestionsApplyIn,
)
from ..seed import LIFE_PLAN, MAINTENANCE_PLANS, PLAN_LABEL, engine_kind
from .fleet import get_or_404

router = APIRouter(prefix="/api/mechanics", tags=["mechanics"])

# Avisar con este margen antes del vencimiento.
SOON_HOURS = 5
SOON_DAYS = 15
# Un componente con vida limitada (TBO, paracaídas…) hay que planificarlo antes:
# avisar con el 5 % de su vida en horas (mínimo SOON_HOURS) o 60 días.
LIFE_SOON_FRACTION = 0.05
LIFE_SOON_DAYS = 60


def aircraft_minutes(db: Session, aircraft_id: int) -> int:
    """Horas de la aeronave: las previas a la app más todo lo volado aquí con ella."""
    aircraft = get_or_404(db, models.Aircraft, aircraft_id)
    flown = db.query(func.sum(models.Flight.duration_min)).filter(models.Flight.aircraft_id == aircraft_id).scalar() or 0
    return (aircraft.hours_offset_min or 0) + flown


def _add_months(d: date, months: int) -> date:
    month = d.month - 1 + months
    year = d.year + month // 12
    month = month % 12 + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def maintenance_status(item: models.MaintenanceItem, hours: float, today: date) -> MaintenanceOut:
    out = MaintenanceOut.model_validate(item)
    life = item.kind == "life"
    states = []
    if item.interval_hours and item.last_done_hours is not None:
        out.due_hours = round(item.last_done_hours + item.interval_hours, 1)
        out.hours_left = round(out.due_hours - hours, 1)
        soon_h = max(SOON_HOURS, item.interval_hours * LIFE_SOON_FRACTION) if life else SOON_HOURS
        states.append("overdue" if out.hours_left < 0 else "soon" if out.hours_left <= soon_h else "ok")
    if item.interval_months and item.last_done_on:
        out.due_on = _add_months(item.last_done_on, item.interval_months)
        out.days_left = (out.due_on - today).days
        soon_d = LIFE_SOON_DAYS if life else SOON_DAYS
        states.append("overdue" if out.days_left < 0 else "soon" if out.days_left <= soon_d else "ok")
    # Lo que venza antes manda.
    for state in ("overdue", "soon", "ok"):
        if state in states:
            out.status = state
            break
    return out


def aircraft_check(db: Session, aircraft_id: int, today: date) -> Optional[dict]:
    """Check para el semáforo: incidencias abiertas y mantenimiento vencido."""
    aircraft = db.get(models.Aircraft, aircraft_id)
    if aircraft is None:
        return None
    open_squawks = (
        db.query(models.Squawk).filter(models.Squawk.aircraft_id == aircraft_id, models.Squawk.resolved_on.is_(None)).all()
    )
    hours = aircraft_minutes(db, aircraft_id) / 60
    items = [maintenance_status(i, hours, today) for i in db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft_id).all()]
    label = f"Aeronave {aircraft.registration}"
    docs = db.query(models.Document).filter(models.Document.aircraft_id == aircraft_id, models.Document.expires_on.isnot(None)).all()
    expired_docs = [d.title for d in docs if d.expires_on < today]
    expiring_docs = [d.title for d in docs if today <= d.expires_on <= date.fromordinal(today.toordinal() + SOON_DAYS)]
    grounding = [s.description for s in open_squawks if s.severity == "grounding"]
    overdue = [i.title for i in items if i.status == "overdue"]
    if grounding or overdue or expired_docs:
        detail = "; ".join([
            *(f"No apta: {d[:60]}" for d in grounding),
            *(f"Vencido: {t}" for t in overdue),
            *(f"Documento caducado: {t}" for t in expired_docs),
        ])
        return {"key": "aircraft", "label": label, "status": "nogo", "detail": detail}
    limiting = [s.description for s in open_squawks if s.severity == "limiting"]
    soon = [i.title for i in items if i.status == "soon"]
    if limiting or soon or expiring_docs:
        detail = "; ".join([
            *(f"Limitación: {d[:60]}" for d in limiting),
            *(f"Vence pronto: {t}" for t in soon),
            *(f"Documento caduca pronto: {t}" for t in expiring_docs),
        ])
        return {"key": "aircraft", "label": label, "status": "marginal", "detail": detail}
    return {"key": "aircraft", "label": label, "status": "go", "detail": "Sin incidencias abiertas, mantenimiento vencido ni documentos caducados"}


# ---------- Resumen ----------

@router.get("/summary/{aircraft_id}")
def summary(aircraft_id: int, db: Session = Depends(get_db)):
    today = date.today()
    minutes = aircraft_minutes(db, aircraft_id)
    items = db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft_id).order_by(models.MaintenanceItem.id).all()
    squawks = (
        db.query(models.Squawk)
        .filter_by(aircraft_id=aircraft_id)
        .order_by(models.Squawk.resolved_on.isnot(None), models.Squawk.reported_on.desc())
        .all()
    )
    return {
        "aircraft_id": aircraft_id,
        "minutes": minutes,
        "maintenance": [maintenance_status(i, minutes / 60, today) for i in items],
        "squawks": [SquawkOut.model_validate(s) for s in squawks],
        "services": [
            ServiceOut.model_validate(r)
            for r in db.query(models.ServiceRecord)
            .filter_by(aircraft_id=aircraft_id)
            .order_by(models.ServiceRecord.date.desc(), models.ServiceRecord.id.desc())
            .limit(100)
        ],
        "runs": [
            ChecklistRunOut.model_validate(r)
            for r in db.query(models.ChecklistRun)
            .filter_by(aircraft_id=aircraft_id)
            .order_by(models.ChecklistRun.run_at.desc())
            .limit(20)
        ],
        "check": aircraft_check(db, aircraft_id, today),
    }


@router.get("/twin/{aircraft_id}")
def twin(aircraft_id: int, db: Session = Depends(get_db)):
    """Estado por pieza para el modelo 3D (gemelo digital) de la aeronave."""
    from ..twin import build_twin

    get_or_404(db, models.Aircraft, aircraft_id)
    today = date.today()
    hours = aircraft_minutes(db, aircraft_id) / 60
    items = db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft_id).all()
    return build_twin(db, aircraft_id, [maintenance_status(i, hours, today) for i in items], today)


@router.get("/twin/{aircraft_id}/engine")
def engine_twin(aircraft_id: int, db: Session = Depends(get_db)):
    """Estado de cada subpieza del Rotax para el visor «Motor por dentro»."""
    from ..twin import build_engine_twin

    get_or_404(db, models.Aircraft, aircraft_id)
    today = date.today()
    hours = aircraft_minutes(db, aircraft_id) / 60
    items = db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft_id).all()
    return build_engine_twin(db, aircraft_id, [maintenance_status(i, hours, today) for i in items])


@router.get("/components")
def components():
    """Piezas a las que se puede asignar una incidencia o tarea (selector del formulario)."""
    from ..twin import component_options

    return component_options()


@router.get("/suggestions")
def suggestions(aircraft_id: Optional[int] = None, db: Session = Depends(get_db)):
    """Plan sugerido según el motor del avión, marcando lo que ya tiene."""
    kind = "rotax912"
    present: set[str] = set()
    if aircraft_id is not None:
        aircraft = get_or_404(db, models.Aircraft, aircraft_id)
        kind = engine_kind(aircraft.engine)
        present = {m.title.strip().lower() for m in db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft_id)}
    return {
        "kind": kind,
        "label": PLAN_LABEL[kind],
        "items": [
            {"title": t, "interval_hours": h, "interval_months": m, "component": c, "note": n, "kind": item_kind, "present": t.lower() in present}
            for item_kind, t, h, m, c, n in _plan(kind)
        ],
    }


def _plan(kind: str):
    """(tipo de tarea, título, horas, meses, pieza, nota) del plan de ese motor."""
    yield from (("recurring", *row) for row in MAINTENANCE_PLANS[kind])
    yield from (("life", *row) for row in LIFE_PLAN)


@router.post("/maintenance/from-suggestions", response_model=list[MaintenanceOut], status_code=201)
def apply_suggestions(payload: SuggestionsApplyIn, db: Session = Depends(get_db)):
    aircraft = get_or_404(db, models.Aircraft, payload.aircraft_id)
    wanted = {t.strip().lower() for t in payload.titles}
    present = {m.title.strip().lower() for m in db.query(models.MaintenanceItem).filter_by(aircraft_id=aircraft.id)}
    added = []
    for kind, title, hours, months, component, note in _plan(engine_kind(aircraft.engine)):
        if title.lower() in wanted and title.lower() not in present:
            item = models.MaintenanceItem(
                aircraft_id=aircraft.id, title=title, kind=kind, interval_hours=hours, interval_months=months,
                component=component, notes=note,
            )
            db.add(item)
            added.append(item)
    db.commit()
    hours_now = aircraft_minutes(db, aircraft.id) / 60
    return [maintenance_status(i, hours_now, date.today()) for i in added]


# ---------- Mantenimiento ----------

def _save_item(db: Session, obj: models.MaintenanceItem, payload: MaintenanceIn) -> MaintenanceOut:
    get_or_404(db, models.Aircraft, payload.aircraft_id)
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return maintenance_status(obj, aircraft_minutes(db, obj.aircraft_id) / 60, date.today())


@router.post("/maintenance", response_model=MaintenanceOut, status_code=201)
def create_item(payload: MaintenanceIn, db: Session = Depends(get_db)):
    obj = models.MaintenanceItem()
    db.add(obj)
    return _save_item(db, obj, payload)


@router.put("/maintenance/{item_id}", response_model=MaintenanceOut)
def update_item(item_id: int, payload: MaintenanceIn, db: Session = Depends(get_db)):
    return _save_item(db, get_or_404(db, models.MaintenanceItem, item_id), payload)


@router.post("/maintenance/{item_id}/done", response_model=MaintenanceOut)
def mark_done(item_id: int, payload: Optional[MaintenanceDoneIn] = None, db: Session = Depends(get_db)):
    """Registra que se ha hecho hoy, con las horas actuales de la aeronave. Con
    `record`, deja además la intervención en el historial (y el coste en Gastos si se pide)."""
    item = get_or_404(db, models.MaintenanceItem, item_id)
    hours = aircraft_minutes(db, item.aircraft_id) / 60
    item.last_done_hours = round(hours, 1)
    item.last_done_on = date.today()
    if payload and payload.record:
        _create_service(db, item.aircraft_id, date.today(), round(hours, 1), item.title, item.component, payload.service, maintenance_id=item.id)
    db.commit()
    db.refresh(item)
    return maintenance_status(item, hours, date.today())


@router.delete("/maintenance/{item_id}", status_code=204)
def delete_item(item_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.MaintenanceItem, item_id))
    db.commit()


# ---------- Incidencias ----------

def _save_squawk(db: Session, obj: models.Squawk, payload: SquawkIn) -> models.Squawk:
    get_or_404(db, models.Aircraft, payload.aircraft_id)
    if payload.resolved_on and payload.resolved_on < payload.reported_on:
        raise HTTPException(status_code=422, detail="La resolución no puede ser anterior a la incidencia")
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/squawks", response_model=SquawkOut, status_code=201)
def create_squawk(payload: SquawkIn, db: Session = Depends(get_db)):
    obj = models.Squawk()
    db.add(obj)
    return _save_squawk(db, obj, payload)


@router.put("/squawks/{squawk_id}", response_model=SquawkOut)
def update_squawk(squawk_id: int, payload: SquawkIn, db: Session = Depends(get_db)):
    return _save_squawk(db, get_or_404(db, models.Squawk, squawk_id), payload)


@router.delete("/squawks/{squawk_id}", status_code=204)
def delete_squawk(squawk_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Squawk, squawk_id))
    db.commit()


@router.post("/squawks/{squawk_id}/resolve", response_model=SquawkOut)
def resolve_squawk(squawk_id: int, payload: SquawkResolveIn, db: Session = Depends(get_db)):
    from ..twin import plane_part

    sq = get_or_404(db, models.Squawk, squawk_id)
    if payload.resolved_on < sq.reported_on:
        raise HTTPException(status_code=422, detail="La resolución no puede ser anterior a la incidencia")
    if payload.resolved_on > date.today():
        raise HTTPException(status_code=422, detail="La fecha no puede ser futura")
    sq.resolved_on = payload.resolved_on
    sq.resolution = payload.resolution
    if payload.record:
        record = _create_service(
            db, sq.aircraft_id, payload.resolved_on, round(aircraft_minutes(db, sq.aircraft_id) / 60, 1),
            f"Reparación: {sq.description[:120]}", sq.component or plane_part(sq.description), payload.service,
            description=payload.resolution,
        )
        sq.service_id = record.id
    db.commit()
    db.refresh(sq)
    return sq


# ---------- Intervenciones ----------

def _create_service(
    db: Session, aircraft_id: int, on: date, hours: Optional[float], title: str, component: Optional[str],
    extra: ServiceExtra, maintenance_id: Optional[int] = None, description: str = "",
) -> models.ServiceRecord:
    record = models.ServiceRecord(
        aircraft_id=aircraft_id, maintenance_id=maintenance_id, date=on, hours=hours, component=component,
        title=title[:160], description=(description or extra.notes)[:4000], parts=extra.parts,
        performed_by=extra.performed_by, cost_eur=extra.cost_eur,
    )
    db.add(record)
    db.flush()
    _maybe_expense(db, record, extra.add_expense)
    return record


def _maybe_expense(db: Session, record: models.ServiceRecord, add: bool) -> None:
    """Apunta el coste de la intervención en Gastos (una sola vez)."""
    if not add or not record.cost_eur or record.expense_id:
        return
    aircraft = db.get(models.Aircraft, record.aircraft_id)
    expense = models.Expense(
        date=record.date, category="other", amount_eur=record.cost_eur,
        concept=f"Mantenimiento {aircraft.registration if aircraft else ''}: {record.title}"[:160],
        notes=record.parts[:4000],
    )
    db.add(expense)
    db.flush()
    record.expense_id = expense.id


def _apply_service(db: Session, record: models.ServiceRecord, payload: ServiceIn) -> None:
    get_or_404(db, models.Aircraft, payload.aircraft_id)
    data = payload.model_dump(exclude={"add_expense"})
    if data["maintenance_id"] is not None:
        item = get_or_404(db, models.MaintenanceItem, data["maintenance_id"])
        if item.aircraft_id != payload.aircraft_id:
            raise HTTPException(status_code=422, detail="La tarea es de otra aeronave")
    for key, value in data.items():
        setattr(record, key, value)


@router.post("/services", response_model=ServiceOut, status_code=201)
def create_service(payload: ServiceIn, db: Session = Depends(get_db)):
    record = models.ServiceRecord()
    _apply_service(db, record, payload)
    if record.hours is None:
        record.hours = round(aircraft_minutes(db, payload.aircraft_id) / 60, 1)
    db.add(record)
    db.flush()
    # Una intervención ligada a una tarea la deja hecha en esa fecha y horas.
    if record.maintenance_id:
        item = db.get(models.MaintenanceItem, record.maintenance_id)
        if item and (item.last_done_on is None or record.date >= item.last_done_on):
            item.last_done_on = record.date
            item.last_done_hours = record.hours
    _maybe_expense(db, record, payload.add_expense)
    db.commit()
    db.refresh(record)
    return record


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(service_id: int, payload: ServiceIn, db: Session = Depends(get_db)):
    record = get_or_404(db, models.ServiceRecord, service_id)
    _apply_service(db, record, payload)
    _maybe_expense(db, record, payload.add_expense)
    db.commit()
    db.refresh(record)
    return record


@router.delete("/services/{service_id}", status_code=204)
def delete_service(service_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.ServiceRecord, service_id))
    db.commit()


# ---------- Ejecuciones de checklist ----------

@router.post("/checklist-runs", response_model=ChecklistRunOut, status_code=201)
def create_run(payload: ChecklistRunIn, db: Session = Depends(get_db)):
    """Guarda una pasada de checklist. Cada punto que falla crea una incidencia en el
    avión (si la pasada es de un avión concreto), asignada a su pieza."""
    from ..twin import plane_part

    checklist = get_or_404(db, models.Checklist, payload.checklist_id)
    aircraft_id = payload.aircraft_id or checklist.aircraft_id
    if aircraft_id is not None:
        get_or_404(db, models.Aircraft, aircraft_id)
    if payload.flight_id is not None:
        get_or_404(db, models.Flight, payload.flight_id)
    results = [r.model_dump() for r in payload.results]
    failed = [r for r in results if r["ok"] is False]
    run = models.ChecklistRun(
        aircraft_id=aircraft_id, checklist_id=checklist.id, flight_id=payload.flight_id,
        checklist_name=checklist.name, phase=checklist.phase, results=results, failed=len(failed),
    )
    db.add(run)
    game.checklist_done(db)
    created = 0
    if aircraft_id is not None:
        for r in failed:
            text = f"{checklist.name}: {r['label']}" + (f" — {r['note']}" if r["note"] else "")
            db.add(models.Squawk(
                aircraft_id=aircraft_id, reported_on=date.today(), description=text[:4000],
                severity=r["severity"], component=plane_part(f"{r['label']} {r['note']}"),
            ))
            created += 1
    db.commit()
    db.refresh(run)
    out = ChecklistRunOut.model_validate(run)
    out.squawks_created = created
    return out


@router.get("/checklist-runs", response_model=list[ChecklistRunOut])
def list_runs(aircraft_id: Optional[int] = None, flight_id: Optional[int] = None, limit: int = 20, db: Session = Depends(get_db)):
    q = db.query(models.ChecklistRun)
    if aircraft_id is not None:
        q = q.filter(models.ChecklistRun.aircraft_id == aircraft_id)
    if flight_id is not None:
        q = q.filter(models.ChecklistRun.flight_id == flight_id)
    return q.order_by(models.ChecklistRun.run_at.desc()).limit(max(1, min(limit, 100))).all()


@router.patch("/checklist-runs/{run_id}", response_model=ChecklistRunOut)
def link_run(run_id: int, payload: ChecklistRunPatch, db: Session = Depends(get_db)):
    run = get_or_404(db, models.ChecklistRun, run_id)
    if payload.flight_id is not None:
        get_or_404(db, models.Flight, payload.flight_id)
    run.flight_id = payload.flight_id
    db.commit()
    db.refresh(run)
    return run


@router.delete("/checklist-runs/{run_id}", status_code=204)
def delete_run(run_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.ChecklistRun, run_id))
    db.commit()



# ---------- Tendencias del motor ----------

@router.get("/engine-trends/{aircraft_id}")
def engine_trends(aircraft_id: int, db: Session = Depends(get_db)):
    """Serie por parámetro de las lecturas de motor de cada vuelo, con los límites del
    manual y las lecturas fuera de límites."""
    from ..engine import DERIVED, PARAMS, alerts, numeric_limits, with_derived

    aircraft = get_or_404(db, models.Aircraft, aircraft_id)
    flights = (
        db.query(models.Flight)
        .filter(models.Flight.aircraft_id == aircraft_id, models.Flight.engine_data.isnot(None))
        .order_by(models.Flight.date, models.Flight.id)
        .all()
    )
    limits = numeric_limits(aircraft.engine_limits)
    series = []
    for key, label, unit, *_ in [*PARAMS, *[(k, l, u) for k, l, u in DERIVED]]:
        points = []
        for f in flights:
            values = with_derived(f.engine_data)
            if key in values:
                points.append({"flight_id": f.id, "date": f.date.isoformat(), "value": values[key]})
        if points:
            lo, hi = limits.get(key, (None, None))
            series.append({"param": key, "label": label, "unit": unit, "min": lo, "max": hi, "points": points})
    out_of_limits = [
        {"flight_id": f.id, "date": f.date.isoformat(), **a}
        for f in flights
        for a in alerts(f.engine_data, aircraft.engine_limits)
    ]
    return {"series": series, "alerts": out_of_limits[-20:], "flights": len(flights)}
