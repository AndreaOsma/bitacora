"""Previsión para volar en los próximos 7 días (Open-Meteo) y días de vuelo previsto."""
from __future__ import annotations

import logging
import time
from datetime import date, datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import config, models
from ..database import get_db
from ..forecast import DAILY, HOURLY, build_days, parse_forecast
from ..go_nogo import parse_runways
from ..settings_store import load_settings

logger = logging.getLogger("bitacora.forecast")

router = APIRouter(prefix="/api", tags=["forecast"])

DAYS = 7
MAX_AHEAD_DAYS = 365  # hasta dónde se puede marcar un día de vuelo

# Caché en memoria de 30 min por posición (la previsión cambia despacio).
_CACHE: dict[tuple[float, float], tuple[float, dict, int]] = {}
_TTL_S = 1800


def _fetch(lat: float, lon: float) -> tuple[dict, int]:
    """(previsión ya interpretada, desfase UTC en segundos). Lanza HTTPException 502 si no hay fuente."""
    key = (round(lat, 2), round(lon, 2))
    cached = _CACHE.get(key)
    if cached and time.monotonic() - cached[0] < _TTL_S:
        return cached[1], cached[2]
    try:
        resp = httpx.get(
            config.OPEN_METEO_URL,
            params={"latitude": key[0], "longitude": key[1], "hourly": ",".join(HOURLY), "daily": ",".join(DAILY),
                    "wind_speed_unit": "kn", "timezone": "auto", "forecast_days": DAYS},
            timeout=config.EXTERNAL_TIMEOUT_S,
            headers={"User-Agent": "Bitacora-ULM/0.1 (self-hosted logbook)"},
        )
        resp.raise_for_status()
        raw = resp.json()
        parsed = parse_forecast(raw)
        offset = raw.get("utc_offset_seconds")
        offset = offset if isinstance(offset, int) and not isinstance(offset, bool) else 0
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Forecast fetch failed: %s", exc)
        raise HTTPException(status_code=502, detail="Sin datos de previsión ahora mismo")
    _CACHE[key] = (time.monotonic(), parsed, offset)
    return parsed, offset


def home_forecast(db: Session, days: int = DAYS) -> dict:
    aerodrome = db.query(models.Aerodrome).filter_by(is_home=True).first()
    if aerodrome is None:
        raise HTTPException(status_code=404, detail="Marca tu aeródromo base en Flota")
    if aerodrome.lat is None or aerodrome.lon is None:
        raise HTTPException(status_code=422, detail="El aeródromo base no tiene coordenadas: indícalas en Flota")
    parsed, offset = _fetch(aerodrome.lat, aerodrome.lon)
    now = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(seconds=offset)
    return {
        "aerodrome": {"id": aerodrome.id, "name": aerodrome.name, "code": aerodrome.code},
        "days": build_days(parsed, parse_runways(aerodrome.runways), load_settings(db).minimums, now, days),
    }


@router.get("/forecast")
def forecast(db: Session = Depends(get_db)):
    return {**home_forecast(db), "flight_days": [d.date.isoformat() for d in _flight_days(db)]}


# ---------- Días de vuelo previsto ----------

def _flight_days(db: Session) -> list[models.FlightDay]:
    return db.query(models.FlightDay).filter(models.FlightDay.date >= date.today()).order_by(models.FlightDay.date).all()


def mark_flight_day(db: Session, day: date) -> models.FlightDay:
    """Idempotente: marcar dos veces el mismo día deja una sola marca."""
    today = date.today()
    if day < today or day > today + timedelta(days=MAX_AHEAD_DAYS):
        raise HTTPException(status_code=422, detail="Elige un día desde hoy y dentro del próximo año")
    row = db.query(models.FlightDay).filter_by(date=day).first()
    if row is None:
        row = models.FlightDay(date=day)
        db.add(row)
        db.commit()
    return row


@router.put("/flight-days/{day}")
def put_flight_day(day: date, db: Session = Depends(get_db)):
    return {"date": mark_flight_day(db, day).date}


@router.delete("/flight-days/{day}", status_code=204)
def delete_flight_day(day: date, db: Session = Depends(get_db)):
    db.query(models.FlightDay).filter_by(date=day).delete()
    db.commit()
