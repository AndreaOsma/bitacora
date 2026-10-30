"""Teórico: materias, banco de preguntas y repaso espaciado (SM-2 simplificado)."""
from __future__ import annotations

import random
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import game, models
from ..database import get_db
from ..learn_game import mixed as lg_mixed
from ..schemas import (AnswerIn, QuestionImportItem, QuestionIn, QuestionOut, TheorySubjectOut, TheorySubjectPatch,
                       TopicImportItem, TopicIn, TopicOut, TopicReadIn, TopicSummary)
from .fleet import get_or_404

router = APIRouter(prefix="/api/theory", tags=["theory"])


@router.get("/subjects", response_model=list[TheorySubjectOut])
def list_subjects(db: Session = Depends(get_db)):
    today = date.today()
    counts = dict(
        db.query(models.TheoryQuestion.subject_id, func.count()).group_by(models.TheoryQuestion.subject_id).all()
    )
    due = dict(
        db.query(models.TheoryQuestion.subject_id, func.count())
        .filter(models.TheoryQuestion.due_on <= today)
        .group_by(models.TheoryQuestion.subject_id)
        .all()
    )
    seen = dict(
        db.query(
            models.TheoryQuestion.subject_id,
            func.sum(models.TheoryQuestion.times_seen),
        ).group_by(models.TheoryQuestion.subject_id).all()
    )
    correct = dict(
        db.query(
            models.TheoryQuestion.subject_id,
            func.sum(models.TheoryQuestion.times_correct),
        ).group_by(models.TheoryQuestion.subject_id).all()
    )
    topics = dict(db.query(models.TheoryTopic.subject_id, func.count()).group_by(models.TheoryTopic.subject_id).all())
    read = dict(
        db.query(models.TheoryTopic.subject_id, func.count())
        .filter(models.TheoryTopic.read_on.isnot(None))
        .group_by(models.TheoryTopic.subject_id)
        .all()
    )
    result = []
    for s in db.query(models.TheorySubject).order_by(models.TheorySubject.position).all():
        out = TheorySubjectOut.model_validate(s)
        out.topic_count = topics.get(s.id, 0)
        out.topics_read = read.get(s.id, 0)
        out.question_count = counts.get(s.id, 0)
        out.due_count = due.get(s.id, 0)
        total_seen = seen.get(s.id) or 0
        out.accuracy = round((correct.get(s.id) or 0) / total_seen, 3) if total_seen else None
        result.append(out)
    return result


@router.patch("/subjects/{subject_id}", response_model=TheorySubjectOut)
def patch_subject(subject_id: int, payload: TheorySubjectPatch, db: Session = Depends(get_db)):
    subject = get_or_404(db, models.TheorySubject, subject_id)
    subject.exam_passed_on = payload.exam_passed_on
    db.commit()
    db.refresh(subject)
    return TheorySubjectOut.model_validate(subject)


@router.get("/questions", response_model=list[QuestionOut])
def list_questions(subject_id: Optional[int] = None, db: Session = Depends(get_db)):
    q = db.query(models.TheoryQuestion)
    if subject_id:
        q = q.filter(models.TheoryQuestion.subject_id == subject_id)
    return q.order_by(models.TheoryQuestion.id.desc()).all()


def _save_question(db: Session, obj: models.TheoryQuestion, payload: QuestionIn) -> models.TheoryQuestion:
    get_or_404(db, models.TheorySubject, payload.subject_id)
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/questions", response_model=QuestionOut, status_code=201)
def create_question(payload: QuestionIn, db: Session = Depends(get_db)):
    obj = models.TheoryQuestion(due_on=date.today())
    db.add(obj)
    return _save_question(db, obj, payload)


@router.put("/questions/{question_id}", response_model=QuestionOut)
def update_question(question_id: int, payload: QuestionIn, db: Session = Depends(get_db)):
    return _save_question(db, get_or_404(db, models.TheoryQuestion, question_id), payload)


@router.delete("/questions/{question_id}", status_code=204)
def delete_question(question_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.TheoryQuestion, question_id))
    db.commit()


@router.post("/questions/import")
def import_questions(items: list[QuestionImportItem], db: Session = Depends(get_db)):
    if len(items) > 2000:
        raise HTTPException(status_code=413, detail="Máximo 2000 preguntas por importación")
    subjects = {s.code: s.id for s in db.query(models.TheorySubject).all()}
    created, skipped = 0, []
    for idx, item in enumerate(items):
        subject_id = subjects.get(item.subject.upper())
        if subject_id is None or item.correct_index >= len(item.options):
            skipped.append(idx)
            continue
        db.add(models.TheoryQuestion(
            subject_id=subject_id,
            text=item.text,
            options=[o.strip() for o in item.options],
            correct_index=item.correct_index,
            explanation=item.explanation,
            source=item.source,
            due_on=date.today(),
        ))
        created += 1
    db.commit()
    return {"created": created, "skipped": skipped}


@router.get("/questions/export")
def export_questions(db: Session = Depends(get_db)):
    codes = {s.id: s.code for s in db.query(models.TheorySubject).all()}
    return [
        {
            "subject": codes.get(q.subject_id, ""),
            "text": q.text,
            "options": q.options,
            "correct_index": q.correct_index,
            "explanation": q.explanation,
            "source": q.source,
        }
        for q in db.query(models.TheoryQuestion).order_by(models.TheoryQuestion.id).all()
    ]


@router.get("/mixed/groups")
def mixed_groups(db: Session = Depends(get_db)):
    """Materias que pueden entrar en el repaso mixto, con cuántas preguntas ya vistas tiene cada una."""
    seen = dict(
        db.query(models.TheoryQuestion.subject_id, func.count())
        .filter(models.TheoryQuestion.times_seen > 0)
        .group_by(models.TheoryQuestion.subject_id)
        .all()
    )
    return [
        {"id": s.id, "title": f"{s.code} · {s.name}", "count": seen[s.id]}
        for s in db.query(models.TheorySubject).order_by(models.TheorySubject.position) if seen.get(s.id)
    ]


@router.get("/review", response_model=list[QuestionOut])
def review_queue(
    subject_id: Optional[int] = None,
    limit: int = Query(default=20, ge=1, le=100),
    mode: str = Query(default="due", pattern="^(due|exam|mixed)$"),
    subjects: str = "",
    db: Session = Depends(get_db),
):
    """`due`: preguntas pendientes de repaso (las más atrasadas primero).
    `exam`: simulacro con preguntas al azar, toque o no repasarlas.
    `mixed`: repaso mixto — al azar de materias al azar, solo lo ya visto y con más peso para lo flojo
    (`subjects`: ids separados por comas; vacío = todas)."""
    q = db.query(models.TheoryQuestion)
    if mode == "mixed":
        wanted = {int(x) for x in subjects.split(",") if x.strip().isdigit()}
        today = date.today()
        seen = {x.id: x for x in q.filter(models.TheoryQuestion.times_seen > 0).all() if not wanted or x.subject_id in wanted}
        cands = [
            lg_mixed.Candidate(x.id, x.subject_id, x.times_correct, x.times_seen - x.times_correct, 0, x.due_on <= today)
            for x in seen.values()
        ]
        return [seen[c.id] for c in lg_mixed.pick(cands, min(limit, lg_mixed.MAX_N))]
    if subject_id:
        q = q.filter(models.TheoryQuestion.subject_id == subject_id)
    if mode == "due":
        return q.filter(models.TheoryQuestion.due_on <= date.today()).order_by(models.TheoryQuestion.due_on).limit(limit).all()
    pool = q.all()
    random.shuffle(pool)
    return pool[:limit]


def schedule(question: models.TheoryQuestion, correct: bool, today: date) -> None:
    """SM-2 con dos notas: acierto (q=4) o fallo (q=1)."""
    quality = 4 if correct else 1
    if correct:
        question.repetitions += 1
        if question.repetitions == 1:
            question.interval_days = 1
        elif question.repetitions == 2:
            question.interval_days = 4
        else:
            question.interval_days = max(1, round(question.interval_days * question.ease))
    else:
        question.repetitions = 0
        question.interval_days = 0
    question.ease = max(1.3, question.ease + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    question.due_on = today + timedelta(days=question.interval_days)


@router.post("/questions/{question_id}/answer")
def answer_question(question_id: int, payload: AnswerIn, db: Session = Depends(get_db)):
    question = get_or_404(db, models.TheoryQuestion, question_id)
    correct = payload.chosen_index == question.correct_index
    question.times_seen += 1
    if correct:
        question.times_correct += 1
    schedule(question, correct, date.today())
    xp = game.answered(db, correct, payload.combo)
    db.commit()
    return {
        "xp": xp,
        "correct": correct,
        "correct_index": question.correct_index,
        "explanation": question.explanation,
        "next_due_on": question.due_on.isoformat(),
    }


# ---------- Temario: temas para leer antes del test (cada piloto sube el suyo) ----------

def _summary(t: models.TheoryTopic) -> TopicSummary:
    out = TopicSummary.model_validate(t)
    out.words = len((t.body or "").split())
    return out


def _full(t: models.TheoryTopic) -> TopicOut:
    return TopicOut(**_summary(t).model_dump(), body=t.body)


@router.get("/subjects/{subject_id}/topics", response_model=list[TopicSummary])
def list_topics(subject_id: int, db: Session = Depends(get_db)):
    get_or_404(db, models.TheorySubject, subject_id)
    rows = (db.query(models.TheoryTopic).filter(models.TheoryTopic.subject_id == subject_id)
            .order_by(models.TheoryTopic.position, models.TheoryTopic.id).all())
    return [_summary(t) for t in rows]


@router.get("/topics/export")
def export_topics(db: Session = Depends(get_db)):
    codes = {s.id: s.code for s in db.query(models.TheorySubject).all()}
    rows = db.query(models.TheoryTopic).order_by(models.TheoryTopic.subject_id, models.TheoryTopic.position).all()
    return [{"subject": codes.get(t.subject_id, ""), "title": t.title, "body": t.body, "source": t.source} for t in rows]


@router.get("/topics/{topic_id}", response_model=TopicOut)
def get_topic(topic_id: int, db: Session = Depends(get_db)):
    return _full(get_or_404(db, models.TheoryTopic, topic_id))


def _next_position(db: Session, subject_id: int) -> int:
    last = db.query(func.max(models.TheoryTopic.position)).filter(models.TheoryTopic.subject_id == subject_id).scalar()
    return 0 if last is None else last + 1


@router.post("/topics", response_model=TopicOut, status_code=201)
def create_topic(payload: TopicIn, db: Session = Depends(get_db)):
    get_or_404(db, models.TheorySubject, payload.subject_id)
    data = payload.model_dump()
    if data["position"] is None:
        data["position"] = _next_position(db, payload.subject_id)
    t = models.TheoryTopic(**data)
    db.add(t)
    db.commit()
    db.refresh(t)
    return _full(t)


@router.put("/topics/{topic_id}", response_model=TopicOut)
def update_topic(topic_id: int, payload: TopicIn, db: Session = Depends(get_db)):
    t = get_or_404(db, models.TheoryTopic, topic_id)
    get_or_404(db, models.TheorySubject, payload.subject_id)
    for k, v in payload.model_dump().items():
        if k == "position" and v is None:
            continue
        setattr(t, k, v)
    db.commit()
    db.refresh(t)
    return _full(t)


@router.delete("/topics/{topic_id}", status_code=204)
def delete_topic(topic_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.TheoryTopic, topic_id))
    db.commit()


@router.post("/topics/{topic_id}/read", response_model=TopicSummary)
def mark_topic_read(topic_id: int, payload: TopicReadIn, db: Session = Depends(get_db)):
    t = get_or_404(db, models.TheoryTopic, topic_id)
    t.read_on = date.today() if payload.read else None
    db.commit()
    db.refresh(t)
    return _summary(t)


@router.post("/topics/import")
def import_topics(items: list[TopicImportItem], db: Session = Depends(get_db)):
    if len(items) > 500:
        raise HTTPException(status_code=413, detail="Máximo 500 temas por importación")
    subjects = {s.code: s.id for s in db.query(models.TheorySubject).all()}
    created, skipped = 0, []
    positions: dict[int, int] = {}
    for idx, item in enumerate(items):
        subject_id = subjects.get(item.subject.upper())
        if subject_id is None:
            skipped.append(idx)
            continue
        if subject_id not in positions:
            positions[subject_id] = _next_position(db, subject_id)
        db.add(models.TheoryTopic(subject_id=subject_id, title=item.title.strip(), body=item.body,
                                  source=item.source, position=positions[subject_id]))
        positions[subject_id] += 1
        created += 1
    db.commit()
    return {"created": created, "skipped": skipped}
