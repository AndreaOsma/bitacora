"""Antes de volar: checklists por aeronave y meteo (METAR/TAF de aviationweather.gov)."""
from __future__ import annotations

import logging
import re
import time
from datetime import date
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import config, models
from ..database import get_db
from ..schemas import ChecklistIn, ChecklistOut
from ..go_nogo import evaluate, parse_runways
from ..seed import CHECKLIST_PACK, CHECKLIST_TEMPLATE
from ..settings_store import load_settings
from .fleet import get_or_404
from .mechanics import aircraft_check

logger = logging.getLogger("bitacora.preflight")

router = APIRouter(prefix="/api", tags=["preflight"])


# ---------- Checklists ----------

_PHASE_ORDER = {phase: i for i, phase in enumerate(models.CHECKLIST_PHASES)}


@router.get("/checklists", response_model=list[ChecklistOut])
def list_checklists(db: Session = Depends(get_db)):
    rows = db.query(models.Checklist).all()
    return sorted(rows, key=lambda c: (_PHASE_ORDER.get(c.phase, 99), c.position, c.id))


def _save_checklist(db: Session, obj: models.Checklist, payload: ChecklistIn) -> models.Checklist:
    if payload.aircraft_id is not None:
        get_or_404(db, models.Aircraft, payload.aircraft_id)
    data = payload.model_dump()
    for key, value in data.items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/checklists", response_model=ChecklistOut, status_code=201)
def create_checklist(payload: ChecklistIn, db: Session = Depends(get_db)):
    last = db.query(models.Checklist).order_by(models.Checklist.position.desc()).first()
    obj = models.Checklist(position=(last.position + 1) if last else 0)
    db.add(obj)
    return _save_checklist(db, obj, payload)


@router.post("/checklists/template", response_model=ChecklistOut, status_code=201)
def create_checklist_from_template(db: Session = Depends(get_db)):
    payload = ChecklistIn(name="Prevuelo (plantilla genérica — adaptar al manual)", phase="preflight", sections=CHECKLIST_TEMPLATE)
    return create_checklist(payload, db)


@router.post("/checklists/pack", response_model=list[ChecklistOut], status_code=201)
def create_checklist_pack(aircraft_id: Optional[int] = None, db: Session = Depends(get_db)):
    """Pack completo por fases (multieje Rotax 912). No duplica fases que ya tengan
    checklist para esa aeronave (o genérica, si no se indica aeronave)."""
    if aircraft_id is not None:
        get_or_404(db, models.Aircraft, aircraft_id)
    existing = {c.phase for c in db.query(models.Checklist).filter(models.Checklist.aircraft_id == aircraft_id).all()}
    created = []
    for tpl in CHECKLIST_PACK:
        if tpl["phase"] in existing:
            continue
        created.append(
            create_checklist(ChecklistIn(aircraft_id=aircraft_id, name=tpl["name"], phase=tpl["phase"], sections=tpl["sections"]), db)
        )
    return created


@router.put("/checklists/{checklist_id}", response_model=ChecklistOut)
def update_checklist(checklist_id: int, payload: ChecklistIn, db: Session = Depends(get_db)):
    return _save_checklist(db, get_or_404(db, models.Checklist, checklist_id), payload)


@router.delete("/checklists/{checklist_id}", status_code=204)
def delete_checklist(checklist_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Checklist, checklist_id))
    db.commit()


# ---------- Meteo ----------
# Caché en memoria de 5 min por estación: el METAR se emite cada 30 min y así no
# se martillea la API pública al refrescar la pantalla.

_ICAO = re.compile(r"^[A-Z]{4}$")
_WX_CACHE: dict[str, tuple[float, dict, Optional[dict]]] = {}
_WX_TTL_S = 300


def _fetch(kind: str, station: str) -> list[dict]:
    """Un reintento: la API pública de aviationweather.gov da fallos sueltos."""
    last_exc: Exception | None = None
    for _ in range(2):
        try:
            resp = httpx.get(
                f"{config.AVIATION_WEATHER_URL}/{kind}",
                params={"ids": station, "format": "json"},
                timeout=config.EXTERNAL_TIMEOUT_S,
                headers={"User-Agent": "Bitacora-ULM/0.1 (self-hosted logbook)"},
            )
            resp.raise_for_status()
            if not resp.content.strip():
                return []
            data = resp.json()
            return data if isinstance(data, list) else []
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
    assert last_exc is not None
    raise last_exc


def fetch_weather(station: str) -> tuple[dict, Optional[dict]]:
    """(resumen para la UI, registro METAR crudo para el semáforo). Cacheado 5 min."""
    station = station.strip().upper()
    if not _ICAO.match(station):
        raise HTTPException(status_code=422, detail="Código OACI de 4 letras")
    cached = _WX_CACHE.get(station)
    if cached and time.monotonic() - cached[0] < _WX_TTL_S:
        return cached[1], cached[2]
    try:
        metars = _fetch("metar", station)
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("METAR fetch failed for %s: %s", station, exc)
        raise HTTPException(status_code=502, detail="No se pudo consultar la meteo ahora mismo")
    try:
        tafs = _fetch("taf", station)
    except (httpx.HTTPError, ValueError) as exc:
        # Sin TAF se sigue mostrando el METAR (muchas estaciones pequeñas ni lo emiten).
        logger.warning("TAF fetch failed for %s: %s", station, exc)
        tafs = []
    metar = metars[0] if metars else None
    taf = tafs[0] if tafs else None
    result = {
        "station": station,
        "name": (metar or taf or {}).get("name"),
        "metar": metar.get("rawOb") if metar else None,
        "metar_time": metar.get("reportTime") if metar else None,
        "flight_category": metar.get("fltCat") if metar else None,
        "wind_dir": metar.get("wdir") if metar else None,
        "wind_kt": metar.get("wspd") if metar else None,
        "gust_kt": metar.get("wgst") if metar else None,
        "temp_c": metar.get("temp") if metar else None,
        "dewpoint_c": metar.get("dewp") if metar else None,
        "qnh_hpa": metar.get("altim") if metar else None,
        "taf": taf.get("rawTAF") if taf else None,
    }
    _WX_CACHE[station] = (time.monotonic(), result, metar)
    return result, metar


@router.get("/weather/{station}")
def weather(station: str):
    return fetch_weather(station)[0]


def _station_for(aerodrome: models.Aerodrome) -> Optional[str]:
    if aerodrome.metar_station:
        return aerodrome.metar_station
    if aerodrome.code and _ICAO.match(aerodrome.code):
        return aerodrome.code
    return None


_STATUS_RANK = {"go": 0, "unknown": 1, "marginal": 2, "nogo": 3}

# Documentos sin los que no se vuela (caducados = rojo en el semáforo).
_BLOCKING_DOCS = ("medical", "license", "radio", "insurance")


@router.get("/go-nogo")
def go_nogo(aerodrome_id: Optional[int] = None, aircraft_id: Optional[int] = None, db: Session = Depends(get_db)):
    if aerodrome_id is not None:
        aerodrome = get_or_404(db, models.Aerodrome, aerodrome_id)
    else:
        aerodrome = db.query(models.Aerodrome).filter_by(is_home=True).first()
    if aerodrome is None:
        raise HTTPException(status_code=404, detail="Marca tu aeródromo base en Flota")
    station = _station_for(aerodrome)
    if station is None:
        raise HTTPException(status_code=422, detail="El aeródromo no tiene estación METAR: indícala en Flota")

    summary, metar = fetch_weather(station)
    result = evaluate(metar, parse_runways(aerodrome.runways), load_settings(db).minimums)

    today = date.today()
    expired = [
        d.title
        for d in db.query(models.Document).filter(models.Document.kind.in_(_BLOCKING_DOCS)).all()
        if d.expires_on and d.expires_on < today
    ]
    if expired:
        result["checks"].insert(0, {"key": "documents", "label": "Documentación", "status": "nogo", "detail": "Caducado: " + ", ".join(expired)})
        result["status"] = "nogo"

    # Aeronave: la indicada o la del último vuelo.
    if aircraft_id is None:
        last = db.query(models.Flight).filter(models.Flight.aircraft_id.isnot(None)).order_by(models.Flight.date.desc(), models.Flight.id.desc()).first()
        aircraft_id = last.aircraft_id if last else None
    if aircraft_id is not None:
        check = aircraft_check(db, aircraft_id, today)
        if check:
            result["checks"].insert(0, check)
            if _STATUS_RANK[check["status"]] > _STATUS_RANK[result["status"]]:
                result["status"] = check["status"]

    return {
        **result,
        "aerodrome": {"id": aerodrome.id, "name": aerodrome.name, "code": aerodrome.code},
        "weather": summary,
    }
