"""Aeronaves y aeródromos (CRUD) + búsqueda de aeródromos en OurAirports."""
from __future__ import annotations

import csv
import io
import json
import logging
import threading

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config, models
from ..database import get_db
from ..schemas import AerodromeIn, AerodromeLookup, AerodromeOut, AircraftIn, AircraftOut

logger = logging.getLogger("bitacora.fleet")

router = APIRouter(prefix="/api", tags=["fleet"])


def get_or_404(db: Session, model, obj_id: int):
    obj = db.get(model, obj_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="No encontrado")
    return obj


# ---------- Aeronaves ----------

@router.get("/aircraft", response_model=list[AircraftOut])
def list_aircraft(db: Session = Depends(get_db)):
    return db.query(models.Aircraft).order_by(models.Aircraft.active.desc(), models.Aircraft.registration).all()


def _save_aircraft(db: Session, obj: models.Aircraft, payload: AircraftIn) -> models.Aircraft:
    for key, value in payload.model_dump(mode="json").items():
        setattr(obj, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ya existe una aeronave con esa matrícula")
    db.refresh(obj)
    return obj


@router.post("/aircraft", response_model=AircraftOut, status_code=201)
def create_aircraft(payload: AircraftIn, db: Session = Depends(get_db)):
    obj = models.Aircraft()
    db.add(obj)
    return _save_aircraft(db, obj, payload)


@router.put("/aircraft/{aircraft_id}", response_model=AircraftOut)
def update_aircraft(aircraft_id: int, payload: AircraftIn, db: Session = Depends(get_db)):
    return _save_aircraft(db, get_or_404(db, models.Aircraft, aircraft_id), payload)


@router.delete("/aircraft/{aircraft_id}", status_code=204)
def delete_aircraft(aircraft_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Aircraft, aircraft_id))
    db.commit()


# ---------- Aeródromos ----------

@router.get("/aerodromes", response_model=list[AerodromeOut])
def list_aerodromes(db: Session = Depends(get_db)):
    return db.query(models.Aerodrome).order_by(models.Aerodrome.is_home.desc(), models.Aerodrome.name).all()


def _save_aerodrome(db: Session, obj: models.Aerodrome, payload: AerodromeIn) -> models.Aerodrome:
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.flush()
    if obj.is_home:
        db.query(models.Aerodrome).filter(models.Aerodrome.id != obj.id).update({"is_home": False})
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/aerodromes", response_model=AerodromeOut, status_code=201)
def create_aerodrome(payload: AerodromeIn, db: Session = Depends(get_db)):
    obj = models.Aerodrome()
    db.add(obj)
    return _save_aerodrome(db, obj, payload)


@router.put("/aerodromes/{aerodrome_id}", response_model=AerodromeOut)
def update_aerodrome(aerodrome_id: int, payload: AerodromeIn, db: Session = Depends(get_db)):
    return _save_aerodrome(db, get_or_404(db, models.Aerodrome, aerodrome_id), payload)


@router.delete("/aerodromes/{aerodrome_id}", status_code=204)
def delete_aerodrome(aerodrome_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Aerodrome, aerodrome_id))
    db.commit()


# ---------- OurAirports ----------
# El CSV completo pesa ~12 MB; se descarga una vez, se filtra a los países de
# OURAIRPORTS_COUNTRIES y se cachea como JSON en DATA_DIR.

_LOOKUP_CACHE: list[dict] | None = None
_LOOKUP_LOCK = threading.Lock()
_CACHE_FILE = config.DATA_DIR / "ourairports.json"


def _load_ourairports() -> list[dict]:
    global _LOOKUP_CACHE
    with _LOOKUP_LOCK:
        if _LOOKUP_CACHE is not None:
            return _LOOKUP_CACHE
        if _CACHE_FILE.is_file():
            _LOOKUP_CACHE = json.loads(_CACHE_FILE.read_text(encoding="utf-8"))
            return _LOOKUP_CACHE
        try:
            resp = httpx.get(config.OURAIRPORTS_CSV_URL, timeout=60, follow_redirects=True)
            resp.raise_for_status()
        except httpx.HTTPError as exc:
            logger.warning("OurAirports download failed: %s", exc)
            raise HTTPException(status_code=503, detail="No se pudo descargar la base de OurAirports")
        rows = []
        for row in csv.DictReader(io.StringIO(resp.text)):
            if row.get("iso_country", "").upper() not in config.OURAIRPORTS_COUNTRIES:
                continue
            if row.get("type") in ("closed", "balloonport", "seaplane_base"):
                continue
            try:
                lat, lon = float(row["latitude_deg"]), float(row["longitude_deg"])
            except (KeyError, ValueError):
                continue
            elev = row.get("elevation_ft") or ""
            rows.append({
                "code": row.get("ident", ""),
                "name": row.get("name", ""),
                "lat": lat,
                "lon": lon,
                "elevation_ft": int(float(elev)) if elev else None,
                "country": row.get("iso_country", ""),
                "type": row.get("type", ""),
                "municipality": row.get("municipality", ""),
            })
        _CACHE_FILE.write_text(json.dumps(rows), encoding="utf-8")
        _LOOKUP_CACHE = rows
        return rows


@router.get("/aerodromes/lookup", response_model=list[AerodromeLookup])
def lookup_aerodromes(q: str = Query(min_length=2, max_length=60)):
    needle = q.strip().lower()
    results = []
    for row in _load_ourairports():
        haystack = f"{row['code']} {row['name']} {row['municipality']}".lower()
        if needle in haystack:
            results.append(row)
            if len(results) >= 20:
                break
    return results
