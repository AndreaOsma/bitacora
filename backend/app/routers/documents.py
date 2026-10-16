"""Documentos con caducidad (médico, radiofonista, seguro…) y exportación .ics.

El .ics se descarga e importa a mano en el calendario: un feed suscribible
necesitaría una ruta fuera de Authelia con token propio (como el iCal de
Soberan), y eso queda para cuando haga falta.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..schemas import DocumentIn, DocumentOut
from ..settings_store import load_settings
from .fleet import get_or_404

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _out(doc: models.Document, warn_days: int, today: date) -> DocumentOut:
    out = DocumentOut.model_validate(doc)
    if doc.expires_on:
        out.days_left = (doc.expires_on - today).days
        out.status = "expired" if out.days_left < 0 else "warning" if out.days_left <= warn_days else "ok"
    return out


@router.get("", response_model=list[DocumentOut])
def list_documents(db: Session = Depends(get_db)):
    warn = load_settings(db).expiry_warning_days
    today = date.today()
    docs = db.query(models.Document).all()
    # Primero lo que caduca antes; los que no caducan al final.
    docs.sort(key=lambda d: (d.expires_on is None, d.expires_on or date.max, d.title))
    return [_out(d, warn, today) for d in docs]


def _save(db: Session, obj: models.Document, payload: DocumentIn) -> DocumentOut:
    if payload.aircraft_id is not None:
        get_or_404(db, models.Aircraft, payload.aircraft_id)
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return _out(obj, load_settings(db).expiry_warning_days, date.today())


@router.post("", response_model=DocumentOut, status_code=201)
def create_document(payload: DocumentIn, db: Session = Depends(get_db)):
    obj = models.Document()
    db.add(obj)
    return _save(db, obj, payload)


@router.put("/{doc_id}", response_model=DocumentOut)
def update_document(doc_id: int, payload: DocumentIn, db: Session = Depends(get_db)):
    return _save(db, get_or_404(db, models.Document, doc_id), payload)


@router.delete("/{doc_id}", status_code=204)
def delete_document(doc_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Document, doc_id))
    db.commit()


def _ics_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


@router.get("/calendar.ics")
def calendar(db: Session = Depends(get_db)):
    warn = load_settings(db).expiry_warning_days
    stamp = datetime.now(timezone.utc).replace(tzinfo=None).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Bitacora//ULM//ES",
        "CALSCALE:GREGORIAN",
        "X-WR-CALNAME:Bitácora — caducidades",
    ]
    for doc in db.query(models.Document).filter(models.Document.expires_on.isnot(None)).all():
        start = doc.expires_on
        lines += [
            "BEGIN:VEVENT",
            f"UID:bitacora-doc-{doc.id}@bitacora",
            f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{start:%Y%m%d}",
            f"DTEND;VALUE=DATE:{start + timedelta(days=1):%Y%m%d}",
            f"SUMMARY:{_ics_escape('Caduca: ' + doc.title)}",
            f"DESCRIPTION:{_ics_escape(doc.number or '')}",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            f"DESCRIPTION:{_ics_escape(doc.title + ' caduca pronto')}",
            f"TRIGGER:-P{warn}D",
            "END:VALARM",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return Response(
        "\r\n".join(lines) + "\r\n",
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="bitacora-caducidades.ics"'},
    )
