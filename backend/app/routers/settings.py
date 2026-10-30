"""Ajustes del piloto y copia de seguridad completa (export/import JSON).

El bundle JSON es también el formato pensado para `native-sync` cuando llegue la
app nativa (export_bundle_bytes / import_bundle_replace).
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import Date, DateTime
from sqlalchemy.orm import Session

from .. import config, models, scheduler
from ..database import get_db
from ..schemas import SettingsModel
from ..settings_store import load_settings, save_settings

router = APIRouter(prefix="/api", tags=["settings"])

BUNDLE_VERSION = 1
# Orden de inserción respetando claves foráneas (y el inverso para borrar).
BUNDLE_TABLES = [
    models.Setting,
    models.Aircraft,
    models.Aerodrome,
    models.SyllabusItem,
    models.Flight,
    models.FlightExercise,
    models.Requirement,
    models.Document,
    models.TheorySubject,
    models.TheoryQuestion,
    models.TheoryTopic,
    models.Checklist,
    models.Expense,
    models.FlightDay,
    models.MaintenanceItem,
    models.ServiceRecord,
    models.Squawk,
    models.ChecklistRun,
    models.LearnDay,
    models.LearnProfile,
    models.LearnBlock,
]
MAX_BUNDLE_BYTES = 50 * 1024 * 1024


@router.get("/settings", response_model=SettingsModel)
def get_settings(db: Session = Depends(get_db)):
    return load_settings(db)


@router.put("/settings", response_model=SettingsModel)
def put_settings(payload: SettingsModel, db: Session = Depends(get_db)):
    return save_settings(db, payload)


def _row_to_dict(row) -> dict:
    out = {}
    for col in row.__table__.columns:
        value = getattr(row, col.name)
        if isinstance(value, (date, datetime)):
            value = value.isoformat()
        out[col.name] = value
    return out


def _bundle_rows(db: Session, model):
    """Las filas que viajan en la copia: todas menos los secretos (el token de ntfy)."""
    q = db.query(model)
    if model is models.Setting:
        q = q.filter(models.Setting.key.notin_(scheduler.SECRET_KEYS))
    return q.all()


def export_bundle(db: Session) -> dict:
    return {
        "app": "bitacora",
        "version": BUNDLE_VERSION,
        "exported_at": datetime.now(timezone.utc).replace(tzinfo=None).isoformat() + "Z",
        "tables": {m.__tablename__: [_row_to_dict(r) for r in _bundle_rows(db, m)] for m in BUNDLE_TABLES},
    }


def import_bundle_replace(db: Session, bundle: dict) -> None:
    if bundle.get("app") != "bitacora" or bundle.get("version") != BUNDLE_VERSION:
        raise HTTPException(status_code=422, detail="El archivo no es una copia de Bitácora compatible")
    tables = bundle.get("tables")
    if not isinstance(tables, dict):
        raise HTTPException(status_code=422, detail="Copia sin tablas")
    try:
        for model in reversed(BUNDLE_TABLES):
            # Los secretos no van en la copia: se quedan los de esta instalación.
            q = db.query(model).filter(models.Setting.key.notin_(scheduler.SECRET_KEYS)) if model is models.Setting else db.query(model)
            q.delete(synchronize_session=False)
        for model in BUNDLE_TABLES:
            columns = {c.name: c for c in model.__table__.columns}
            for raw in tables.get(model.__tablename__, []):
                if not isinstance(raw, dict):
                    continue
                values = {}
                for key, value in raw.items():
                    col = columns.get(key)
                    if col is None:
                        continue
                    if value is not None and isinstance(col.type, DateTime):
                        value = datetime.fromisoformat(value)
                    elif value is not None and isinstance(col.type, Date):
                        value = date.fromisoformat(value)
                    values[key] = value
                db.add(model(**values))
            db.flush()
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=422, detail=f"No se pudo restaurar la copia: {exc.__class__.__name__}")


@router.get("/backup")
def download_backup(db: Session = Depends(get_db)):
    body = json.dumps(export_bundle(db), ensure_ascii=False, indent=1)
    stamp = date.today().isoformat()
    return Response(
        body,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="bitacora-{stamp}.json"'},
    )


@router.post("/backup/restore")
async def restore_backup(file: UploadFile = File(...), db: Session = Depends(get_db)):
    data = await file.read(MAX_BUNDLE_BYTES + 1)
    if len(data) > MAX_BUNDLE_BYTES:
        raise HTTPException(status_code=413, detail="La copia supera los 50 MB")
    try:
        bundle = json.loads(data)
    except ValueError:
        raise HTTPException(status_code=422, detail="JSON no válido")
    import_bundle_replace(db, bundle)
    return {"status": "ok"}


# ---------- Avisos ----------

@router.get("/notifications/status")
def notifications_status(db: Session = Depends(get_db)):
    """Qué servidor se usa. El de la instalación no se enseña: solo se dice que lo hay."""
    own = load_settings(db).notifications.server.strip()
    return {"configured": scheduler.ntfy_configured(db), "server": own or None, "installation_default": bool(config.NTFY_URL),
            "has_token": bool(scheduler.ntfy_token(db))}


class NtfyTokenIn(BaseModel):
    token: str = Field(default="", max_length=500)


@router.put("/notifications/token", status_code=204)
def notifications_token(payload: NtfyTokenIn, db: Session = Depends(get_db)):
    """Guarda (o borra, si va vacío) el token de tu servidor ntfy. Nunca se devuelve."""
    scheduler.set_ntfy_token(db, payload.token.strip())


@router.get("/notifications/preview")
def notifications_preview(db: Session = Depends(get_db)):
    return {"lines": scheduler.build_digest(db, date.today())}


@router.post("/notifications/test")
def notifications_test(db: Session = Depends(get_db)):
    topic = load_settings(db).notifications.topic
    lines = scheduler.build_digest(db, date.today()) or ["Todo en orden: nada pendiente hoy."]
    try:
        scheduler.send_ntfy(db, topic, "Bitácora · prueba", "\n".join(lines))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception:
        raise HTTPException(status_code=502, detail="ntfy no respondió; revisa el topic y la conexión")
    return {"status": "sent", "topic": topic}
