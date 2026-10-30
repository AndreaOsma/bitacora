"""Tareas periódicas dentro del propio proceso (una sola réplica, no hace falta más):

- Resumen diario por ntfy: caducidades, días sin volar, teoría pendiente, vigencia.
- Snapshot consistente de SQLite (`VACUUM INTO`) antes de la copia nocturna de tu servidor (restic, borg…)
  (03:00): copiar el .db en caliente puede pillar una escritura a medias.

El estado (qué se envió/copió hoy) vive en la tabla settings bajo una clave interna.
"""
from __future__ import annotations

import asyncio
import base64
import logging
import os
from datetime import date, datetime
from pathlib import Path
from typing import Optional
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy.orm import Session

from . import config, models
from .database import DATABASE_URL, SessionLocal, engine
from .settings_store import load_settings

logger = logging.getLogger("bitacora.scheduler")

TZ = ZoneInfo(os.getenv("BITACORA_TZ", "Europe/Madrid"))
TICK_SECONDS = 300
SNAPSHOT_HOUR = 2  # antes del restic de las 03:00
STATE_KEY = "_scheduler_state"


# ---------- Estado ----------

def _get_state(db: Session) -> dict:
    row = db.get(models.Setting, STATE_KEY)
    return dict(row.value or {}) if row else {}


def _set_state(db: Session, **values) -> None:
    row = db.get(models.Setting, STATE_KEY)
    state = dict(row.value or {}) if row else {}
    state.update(values)
    if row is None:
        db.add(models.Setting(key=STATE_KEY, value=state))
    else:
        row.value = state
    db.commit()


# ---------- ntfy ----------

# El token de Ajustes va en su propia clave, fuera de los ajustes: no lo devuelve la API ni viaja
# en las copias ni en la sincronización.
NTFY_TOKEN_KEY = "ntfy_token"
SECRET_KEYS = {NTFY_TOKEN_KEY}


def ntfy_token(db: Session) -> str:
    row = db.get(models.Setting, NTFY_TOKEN_KEY)
    return str(row.value or "") if row else ""


def set_ntfy_token(db: Session, token: str) -> None:
    row = db.get(models.Setting, NTFY_TOKEN_KEY)
    if not token:
        if row is not None:
            db.delete(row)
    elif row is None:
        db.add(models.Setting(key=NTFY_TOKEN_KEY, value=token))
    else:
        row.value = token
    db.commit()


def _auth_from(secret: str) -> dict:
    """Un token de acceso ("tk_…") o "usuario:contraseña"; sin nada, anónimo."""
    if not secret:
        return {}
    if ":" in secret and not secret.startswith("tk_"):
        user, _, password = secret.partition(":")
        return {"auth": (user, password)}
    return {"headers": {"Authorization": f"Bearer {secret}"}}


def _installation_auth() -> dict:
    if config.NTFY_TOKEN:
        return _auth_from(config.NTFY_TOKEN)
    if config.NTFY_AUTH_FILE and Path(config.NTFY_AUTH_FILE).is_file():
        return _auth_from(Path(config.NTFY_AUTH_FILE).read_text(encoding="utf-8").strip())
    return {}


def ntfy_target(db: Session) -> tuple[str, dict]:
    """(servidor, credenciales). Manda el de Ajustes; si está vacío, el de la instalación. Las
    credenciales de la instalación nunca se mandan a un servidor puesto en Ajustes."""
    own = load_settings(db).notifications.server.strip()
    if own:
        return own, _auth_from(ntfy_token(db))
    return config.NTFY_URL, _installation_auth()


def ntfy_configured(db: Session) -> bool:
    return bool(ntfy_target(db)[0])


def send_ntfy(db: Session, topic: str, title: str, message: str, tags: str = "airplane", priority: str = "default") -> None:
    server, auth = ntfy_target(db)
    if not server:
        raise RuntimeError("Pon tu servidor de ntfy en Ajustes → Avisos")
    headers = {"Title": _header_safe(title), "Tags": tags, "Priority": priority, **auth.get("headers", {})}
    if config.PUBLIC_URL:
        headers["Click"] = config.PUBLIC_URL
    resp = httpx.post(
        f"{server.rstrip('/')}/{topic}",
        content=message.encode("utf-8"),
        headers=headers,
        auth=auth.get("auth"),
        timeout=config.EXTERNAL_TIMEOUT_S,
    )
    resp.raise_for_status()


def _header_safe(value: str) -> str:
    # Solo ASCII viaja seguro en una cabecera HTTP; cualquier tilde va en RFC 2047, que ntfy decodifica.
    if value.isascii():
        return value
    return "=?UTF-8?B?" + base64.b64encode(value.encode("utf-8")).decode("ascii") + "?="


# ---------- Resumen ----------

def build_digest(db: Session, today: date) -> list[str]:
    """Líneas del resumen diario; lista vacía = nada que contar hoy."""
    from .routers.progress import compute_metrics

    settings = load_settings(db)
    lines: list[str] = []

    for doc in db.query(models.Document).filter(models.Document.expires_on.isnot(None)).all():
        days = (doc.expires_on - today).days
        if days < 0:
            lines.append(f"⛔ {doc.title}: caducado desde {doc.expires_on:%d/%m/%Y}")
        elif days <= settings.expiry_warning_days and days in (settings.expiry_warning_days, 30, 14, 7, 3, 1, 0):
            # Solo en hitos para no repetir el mismo aviso cada día.
            lines.append(f"⏳ {doc.title}: caduca en {days} días ({doc.expires_on:%d/%m/%Y})")

    last = db.query(models.Flight).order_by(models.Flight.date.desc()).first()
    if last:
        idle = (today - last.date).days
        n = settings.notifications.inactivity_days
        if idle >= n and (idle - n) % 7 == 0:
            lines.append(f"🛩️ Llevas {idle} días sin volar. Reserva avión: la continuidad se nota en el curso.")

    due = db.query(models.TheoryQuestion).filter(models.TheoryQuestion.due_on <= today).count()
    if due:
        lines.append(f"📚 {due} pregunta{'s' if due != 1 else ''} de teoría para repasar hoy.")

    if settings.license_issued_on:
        metrics = compute_metrics(db, today)
        for req in db.query(models.Requirement).filter_by(group="recency").all():
            if req.metric != "manual" and metrics.get(req.metric, 0) < req.target and today.weekday() == 0:
                lines.append(f"🎯 Vigencia: {req.label} — vas por {metrics.get(req.metric, 0):.0f} de {req.target:.0f}.")
    return lines


# ---------- Snapshot ----------

def _sqlite_path() -> Optional[Path]:
    prefix = "sqlite:///"
    if not DATABASE_URL.startswith(prefix) or DATABASE_URL.endswith(":memory:"):
        return None
    return Path(DATABASE_URL[len(prefix):])


def snapshot_sqlite() -> Optional[Path]:
    db_path = _sqlite_path()
    if db_path is None:
        return None
    target_dir = config.DATA_DIR / "snapshots"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{db_path.stem}.snapshot.db"
    tmp = target.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    with engine.connect() as conn:
        # VACUUM INTO no admite parámetros enlazados; la ruta la construimos nosotros.
        conn.exec_driver_sql(f"VACUUM INTO '{tmp.as_posix()}'")
    os.replace(tmp, target)
    return target


# ---------- Bucle ----------

def tick(now: Optional[datetime] = None) -> None:
    now = now or datetime.now(TZ)
    today = now.date()
    with SessionLocal() as db:
        state = _get_state(db)

        if now.hour >= SNAPSHOT_HOUR and state.get("last_snapshot") != today.isoformat():
            try:
                path = snapshot_sqlite()
                if path:
                    logger.info("SQLite snapshot written to %s", path)
                _set_state(db, last_snapshot=today.isoformat())
            except Exception:  # noqa: BLE001 — un fallo aquí no debe tumbar la app
                logger.exception("SQLite snapshot failed")

        settings = load_settings(db)
        notif = settings.notifications
        if notif.enabled and now.hour >= notif.hour and state.get("last_digest") != today.isoformat():
            lines = build_digest(db, today)
            try:
                if lines and ntfy_configured(db):
                    send_ntfy(db, notif.topic, "Bitácora", "\n".join(lines))
                _set_state(db, last_digest=today.isoformat())
            except Exception:  # noqa: BLE001
                logger.exception("ntfy digest failed")


async def run_forever() -> None:
    while True:
        try:
            await asyncio.to_thread(tick)
        except Exception:  # noqa: BLE001
            logger.exception("scheduler tick failed")
        await asyncio.sleep(TICK_SECONDS)


def enabled() -> bool:
    return os.getenv("BITACORA_SCHEDULER", "1").strip() not in ("0", "false", "no")

