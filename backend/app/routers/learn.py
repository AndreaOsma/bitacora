"""Juego de Teoría (ver game.py): estado, camino de lecciones, misiones, insignias y canje."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import game, models
from ..database import get_db
from ..schemas import QuestionOut
from ..settings_store import load_settings
from .fleet import get_or_404

router = APIRouter(prefix="/api/learn", tags=["learn"])


class LessonDoneIn(BaseModel):
    subject_id: int
    block: int = Field(ge=0, le=10_000)
    correct: int = Field(ge=0, le=1000)
    total: int = Field(ge=1, le=1000)
    seconds: int = Field(default=0, ge=0, le=86_400)


class ExamDoneIn(BaseModel):
    correct: int = Field(ge=0, le=1000)
    total: int = Field(ge=1, le=1000)


def _goal(db: Session) -> int:
    return load_settings(db).learn_daily_xp


@router.get("/game")
def get_game(db: Session = Depends(get_db)):
    out = game.state(db, _goal(db))
    db.commit()
    return out


@router.get("/path")
def get_path(db: Session = Depends(get_db)):
    return game.path(db)


@router.get("/lesson", response_model=list[QuestionOut])
def get_lesson(subject_id: int, block: int, db: Session = Depends(get_db)):
    get_or_404(db, models.TheorySubject, subject_id)
    blocks = game.blocks_of(db, subject_id)
    if not 0 <= block < len(blocks):
        raise HTTPException(status_code=404, detail="Esa lección no existe")
    return blocks[block]


@router.post("/lessons/complete")
def complete_lesson(payload: LessonDoneIn, db: Session = Depends(get_db)):
    get_or_404(db, models.TheorySubject, payload.subject_id)
    if payload.correct > payload.total:
        raise HTTPException(status_code=422, detail="Más aciertos que preguntas")
    if not 0 <= payload.block < len(game.blocks_of(db, payload.subject_id)):
        raise HTTPException(status_code=404, detail="Esa lección no existe")
    res = game.lesson_done(db, payload.subject_id, payload.block, payload.correct, payload.total)
    unit = next(u for u in game.path(db) if u["id"] == payload.subject_id)
    out = {**res, "unit_done": unit["done"], "badge_available": unit["done"] and not unit["badge_claimed"], "game": game.state(db, _goal(db))}
    db.commit()
    return out


@router.post("/exams/complete")
def complete_exam(payload: ExamDoneIn, db: Session = Depends(get_db)):
    if payload.correct > payload.total:
        raise HTTPException(status_code=422, detail="Más aciertos que preguntas")
    res = game.exam_done(db, payload.correct, payload.total)
    out = {**res, "game": game.state(db, _goal(db))}
    db.commit()
    return out


@router.post("/quests/{quest_id}/claim")
def claim_quest(quest_id: str, db: Session = Depends(get_db)):
    try:
        gems = game.claim_quest(db, quest_id, _goal(db))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    out = {"gems": gems, "game": game.state(db, _goal(db))}
    db.commit()
    return out


@router.post("/subjects/{subject_id}/badge")
def claim_badge(subject_id: int, db: Session = Depends(get_db)):
    subject = get_or_404(db, models.TheorySubject, subject_id)
    unit = next((u for u in game.path(db) if u["id"] == subject_id), None)
    try:
        gems = game.claim_badge(db, subject, bool(unit and unit["done"]))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    out = {"gems": gems, "game": game.state(db, _goal(db))}
    db.commit()
    return out


@router.post("/shop/freeze")
def buy_freeze(db: Session = Depends(get_db)):
    try:
        game.buy_freeze(db)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    out = game.state(db, _goal(db))
    db.commit()
    return out
