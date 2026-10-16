"""Vuelos: CRUD, track GPX/IGC y exportación CSV."""
from __future__ import annotations

import csv
import io
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from .. import config, game, models
from ..database import get_db
from ..schemas import FlightIn, FlightOut
from ..tracks import TrackError, parse_track
from .fleet import get_or_404

router = APIRouter(prefix="/api/flights", tags=["flights"])


def _out(flight: models.Flight, with_signature: bool = True) -> FlightOut:
    out = FlightOut.model_validate(flight)
    out.has_track = bool(flight.track)
    out.has_signature = bool(flight.instructor_signature)
    if flight.engine_data:
        from ..engine import alerts

        out.engine_alerts = alerts(flight.engine_data, flight.aircraft.engine_limits if flight.aircraft else [])
    if not with_signature:
        # La lista no arrastra los PNG de firma salvo que se pidan (vista de impresión).
        out.instructor_signature = None
    return out


def _check_refs(db: Session, payload: FlightIn) -> None:
    for model, ref_id in (
        (models.Aircraft, payload.aircraft_id),
        (models.Aerodrome, payload.departure_id),
        (models.Aerodrome, payload.arrival_id),
    ):
        if ref_id is not None and db.get(model, ref_id) is None:
            raise HTTPException(status_code=422, detail="Aeronave o aeródromo inexistente")
    known = {row.id for row in db.query(models.SyllabusItem.id).all()}
    if any(ex.item_id not in known for ex in payload.exercises):
        raise HTTPException(status_code=422, detail="Ejercicio del programa inexistente")


def _apply(db: Session, flight: models.Flight, payload: FlightIn) -> models.Flight:
    _check_refs(db, payload)
    data = payload.model_dump(exclude={"exercises", "instructor_signature"})
    for key, value in data.items():
        setattr(flight, key, value)
    # El día del vuelo cuenta para la racha de Teoría (sin XP: el juego no empuja a volar).
    game.flew(db, payload.date)
    if payload.instructor_signature == "":
        flight.instructor_signature = None
        flight.signed_at = None
    elif payload.instructor_signature:
        flight.instructor_signature = payload.instructor_signature
        flight.signed_at = datetime.now(timezone.utc).replace(tzinfo=None)
        flight.instructor_signed = True
    wanted: dict[int, int] = {}
    for ex in payload.exercises:
        wanted[ex.item_id] = max(wanted.get(ex.item_id, 0), ex.level)
    # Actualizar en el sitio: reemplazar la colección entera haría que SQLAlchemy
    # insertase las filas nuevas antes de borrar las viejas y chocase con el
    # UNIQUE(flight_id, item_id) al editar un vuelo sin cambiar sus ejercicios.
    for ex in list(flight.exercises):
        if ex.item_id in wanted:
            ex.level = wanted.pop(ex.item_id)
        else:
            flight.exercises.remove(ex)
    for item_id, level in wanted.items():
        flight.exercises.append(models.FlightExercise(item_id=item_id, level=level))
    db.commit()
    db.refresh(flight)
    return flight


@router.get("", response_model=list[FlightOut])
def list_flights(
    year: Optional[int] = Query(default=None, ge=1990, le=2100),
    aircraft_id: Optional[int] = None,
    role: Optional[str] = Query(default=None, pattern="^(dual|solo|pic)$"),
    include_signatures: bool = False,
    db: Session = Depends(get_db),
):
    q = db.query(models.Flight)
    if year:
        q = q.filter(models.Flight.date >= date(year, 1, 1), models.Flight.date <= date(year, 12, 31))
    if aircraft_id:
        q = q.filter(models.Flight.aircraft_id == aircraft_id)
    if role:
        q = q.filter(models.Flight.role == role)
    return [_out(f, include_signatures) for f in q.order_by(models.Flight.date.desc(), models.Flight.id.desc()).all()]


@router.get("/export.csv")
def export_csv(db: Session = Depends(get_db)):
    flights = db.query(models.Flight).order_by(models.Flight.date, models.Flight.id).all()
    items = {i.id: i.code for i in db.query(models.SyllabusItem).all()}
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "fecha", "aeronave", "modelo", "salida", "llegada", "calzos_fuera", "despegue", "aterrizaje",
        "calzos_dentro", "minutos", "funcion", "travesia", "aterrizajes", "instructor", "firmado",
        "ejercicios", "observaciones",
    ])
    for f in flights:
        writer.writerow([
            f.date.isoformat(),
            f.aircraft.registration if f.aircraft else "",
            f.aircraft.model if f.aircraft else "",
            (f.departure.code or f.departure.name) if f.departure else "",
            (f.arrival.code or f.arrival.name) if f.arrival else "",
            f.off_block or "", f.takeoff or "", f.landing or "", f.on_block or "",
            f.duration_min, f.role, "sí" if f.cross_country else "no", f.landings,
            f.instructor, "sí" if f.instructor_signed else "no",
            " ".join(items.get(e.item_id, "?") for e in f.exercises),
            f.remarks,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="bitacora-vuelos.csv"'},
    )


@router.get("/tracks")
def all_tracks(db: Session = Depends(get_db)):
    """Tracks de todos los vuelos para el mapa (ya submuestreados al guardar)."""
    rows = db.query(models.Flight).filter(models.Flight.track.isnot(None)).all()
    return [{"flight_id": f.id, "date": f.date.isoformat(), "role": f.role, "points": f.track} for f in rows]


@router.get("/{flight_id}", response_model=FlightOut)
def get_flight(flight_id: int, db: Session = Depends(get_db)):
    return _out(get_or_404(db, models.Flight, flight_id))


@router.post("", response_model=FlightOut, status_code=201)
def create_flight(payload: FlightIn, db: Session = Depends(get_db)):
    flight = models.Flight()
    db.add(flight)
    return _out(_apply(db, flight, payload))


@router.put("/{flight_id}", response_model=FlightOut)
def update_flight(flight_id: int, payload: FlightIn, db: Session = Depends(get_db)):
    return _out(_apply(db, get_or_404(db, models.Flight, flight_id), payload))


@router.delete("/{flight_id}", status_code=204)
def delete_flight(flight_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Flight, flight_id))
    db.commit()


@router.get("/{flight_id}/track")
def get_track(flight_id: int, db: Session = Depends(get_db)):
    flight = get_or_404(db, models.Flight, flight_id)
    if not flight.track:
        raise HTTPException(status_code=404, detail="Este vuelo no tiene track")
    return {"points": flight.track, "distance_km": flight.track_distance_km, "max_alt_m": flight.track_max_alt_m}


@router.post("/{flight_id}/track", response_model=FlightOut)
async def upload_track(flight_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    flight = get_or_404(db, models.Flight, flight_id)
    data = await file.read(config.MAX_TRACK_UPLOAD_BYTES + 1)
    if len(data) > config.MAX_TRACK_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="El track supera los 10 MB")
    try:
        parsed = parse_track(file.filename or "", data)
    except TrackError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    flight.track = parsed.points
    flight.track_distance_km = parsed.distance_km
    flight.track_max_alt_m = parsed.max_alt_m
    db.commit()
    db.refresh(flight)
    return _out(flight, with_signature=False)


@router.delete("/{flight_id}/track", response_model=FlightOut)
def delete_track(flight_id: int, db: Session = Depends(get_db)):
    flight = get_or_404(db, models.Flight, flight_id)
    flight.track = None
    flight.track_distance_km = None
    flight.track_max_alt_m = None
    db.commit()
    db.refresh(flight)
    return _out(flight, with_signature=False)
