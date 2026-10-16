"""Juego de Teoría: XP, racha con días libres, misiones del día, chispas e insignias de materia.

La lógica común es la de `learn_game` (copia de dev/lib/learn-game, la misma que Campus Pilot);
aquí van las reglas de Bitácora y el guardado en `LearnDay` / `LearnProfile` / `LearnBlock`.

Qué puntúa (a propósito): estudiar. Un vuelo registrado mantiene la racha, pero **no da XP** ni
hay misiones de volar: el juego no debe empujar a volar más ni con peores condiciones.

- acierto: +2 XP
- lección (bloque de preguntas) completada: +10 la primera vez, +5 al repetirla, +5 si es perfecta
- simulacro: +20 si llega al 75 %, +5 si no
- checklist guardada: +5, como mucho 3 al día
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from . import models
from .learn_game import quests as lg_quests
from .learn_game import rewards
from .learn_game import streak as lg_streak

BLOCK_SIZE = 8
XP_CORRECT = 2
XP_LESSON, XP_LESSON_REPEAT = 10, 5
XP_EXAM_PASS, XP_EXAM_TRY = 20, 5
EXAM_PASS_RATIO = 0.75
XP_CHECKLIST, MAX_CHECKLISTS_A_DAY = 5, 3

PRICE_FREEZE = rewards.PRICE_FREEZE
MAX_FREEZES = rewards.MAX_FREEZES


def _today() -> date:
    return date.today()


def profile(db: Session) -> models.LearnProfile:
    p = db.get(models.LearnProfile, 1)
    if p is None:
        p = models.LearnProfile(id=1, gems=0, streak_freezes=0)
        db.add(p)
        db.flush()
    return p


def day(db: Session, d: Optional[date] = None) -> models.LearnDay:
    d = d or _today()
    row = db.get(models.LearnDay, d)
    if row is None:
        row = models.LearnDay(date=d, xp=0, questions=0, correct=0, best_combo=0, lessons=0, perfect_lessons=0, exams=0,
                              checklists=0, flown=False, claimed=[], frozen=False)
        db.add(row)
        db.flush()
    return row


def _active(db: Session):
    m = models.LearnDay
    return db.query(m).filter((m.xp > 0) | (m.flown.is_(True)) | (m.frozen.is_(True)))


def settle_streak(db: Session, today: Optional[date] = None) -> None:
    today = today or _today()
    p = profile(db)
    if p.last_settled == today:
        return
    last = _active(db).order_by(models.LearnDay.date.desc()).first()
    missing = lg_streak.days_to_freeze(today, last.date if last else None, p.streak_freezes)
    for d in missing:
        day(db, d).frozen = True
    p.streak_freezes -= len(missing)
    p.last_settled = today
    db.flush()


def streak(db: Session, today: Optional[date] = None) -> int:
    return lg_streak.streak(today or _today(), [r.date for r in _active(db)])


def week(db: Session, today: Optional[date] = None) -> list[dict]:
    today = today or _today()
    monday = today - timedelta(days=today.weekday())
    rows = db.query(models.LearnDay).filter(models.LearnDay.date.between(monday, monday + timedelta(days=6)))
    return lg_streak.week(today, {r.date: {"xp": r.xp, "frozen": r.frozen, "active": r.flown} for r in rows})


# ---------- Lo que suma ----------

def answered(db: Session, correct: bool, combo: int) -> int:
    d = day(db)
    d.questions += 1
    d.best_combo = max(d.best_combo, combo)
    if not correct:
        return 0
    d.correct += 1
    d.xp += XP_CORRECT
    return XP_CORRECT


def lesson_done(db: Session, subject_id: int, block: int, correct: int, total: int) -> dict:
    row = db.query(models.LearnBlock).filter_by(subject_id=subject_id, block=block).first()
    if row is None:
        row = models.LearnBlock(subject_id=subject_id, block=block, runs=0)
        db.add(row)
    ratio = correct / total if total else 0.0
    perfect = total > 0 and correct == total
    xp = XP_LESSON if row.runs == 0 else XP_LESSON_REPEAT
    if perfect:
        xp += rewards.PERFECT_BONUS_XP
    row.runs += 1
    row.best_ratio = max(row.best_ratio or 0.0, ratio)
    row.completed_at = row.completed_at or datetime.now(timezone.utc).replace(tzinfo=None)
    d = day(db)
    d.xp += xp
    d.lessons += 1
    d.perfect_lessons += int(perfect)
    db.flush()
    return {"xp": xp, "perfect": perfect, "level": min(5, row.runs)}


def exam_done(db: Session, correct: int, total: int) -> dict:
    passed = total > 0 and correct / total >= EXAM_PASS_RATIO
    xp = XP_EXAM_PASS if passed else XP_EXAM_TRY
    d = day(db)
    d.xp += xp
    d.exams += 1
    return {"xp": xp, "passed": passed}


def checklist_done(db: Session) -> int:
    d = day(db)
    d.checklists += 1
    if d.checklists > MAX_CHECKLISTS_A_DAY:
        return 0
    d.xp += XP_CHECKLIST
    return XP_CHECKLIST


def flew(db: Session, on: date) -> None:
    """Un vuelo mantiene la racha de ese día. No da XP."""
    day(db, on).flown = True


# ---------- Misiones ----------

def _defs(goal_xp: int):
    fixed = [
        lg_quests.QuestDef("xp", f"Gana {goal_xp} XP", "xp", goal_xp, 10),
        lg_quests.QuestDef("questions", "Responde 10 preguntas", "questions", 10, 10),
    ]
    rotating = [
        lg_quests.QuestDef("combo", "Consigue 5 aciertos seguidos", "combo", 5, 15),
        lg_quests.QuestDef("exam", "Haz un simulacro", "exams", 1, 15),
        lg_quests.QuestDef("checklist", "Pasa una checklist", "checklists", 1, 15),
        lg_quests.QuestDef("perfect", "Termina una lección sin fallos", "perfect", 1, 15),
    ]
    return fixed, rotating


def quests(db: Session, goal_xp: int, today: Optional[date] = None) -> list[dict]:
    today = today or _today()
    d = db.get(models.LearnDay, today)
    counters = (
        {"xp": d.xp, "questions": d.questions, "combo": d.best_combo, "exams": d.exams, "checklists": d.checklists, "perfect": d.perfect_lessons}
        if d else {}
    )
    fixed, rotating = _defs(goal_xp)
    return lg_quests.build(today, fixed, rotating, counters, set(d.claimed or []) if d else set())


def claim_quest(db: Session, quest_id: str, goal_xp: int) -> int:
    q = lg_quests.claimable(quests(db, goal_xp), quest_id)
    d = day(db)
    d.claimed = [*(d.claimed or []), quest_id]
    profile(db).gems += q["gems"]
    return q["gems"]


def claim_badge(db: Session, subject: models.TheorySubject, done: bool) -> int:
    gems = rewards.badge(subject.badge_claimed, done)
    subject.badge_claimed = True
    profile(db).gems += gems
    return gems


def buy_freeze(db: Session) -> None:
    p = profile(db)
    try:
        p.gems, p.streak_freezes = rewards.buy_freeze(p.gems, p.streak_freezes)
    except ValueError as exc:
        raise ValueError(str(exc).format(n=MAX_FREEZES))


def state(db: Session, goal_xp: int) -> dict:
    settle_streak(db)
    p = profile(db)
    today_row = db.get(models.LearnDay, _today())
    return {
        "gems": p.gems,
        "streak_freezes": p.streak_freezes,
        "streak": streak(db),
        "today_xp": today_row.xp if today_row else 0,
        "flown_today": bool(today_row and today_row.flown),
        "goal": goal_xp,
        "week": week(db),
        "quests": quests(db, goal_xp),
        "prices": {"freeze": PRICE_FREEZE},
        "max_freezes": MAX_FREEZES,
    }


# ---------- Camino ----------

def blocks_of(db: Session, subject_id: int) -> list[list[models.TheoryQuestion]]:
    qs = db.query(models.TheoryQuestion).filter_by(subject_id=subject_id).order_by(models.TheoryQuestion.id).all()
    return [qs[i:i + BLOCK_SIZE] for i in range(0, len(qs), BLOCK_SIZE)]


def path(db: Session) -> list[dict]:
    """Cada materia es una unidad; cada bloque de 8 preguntas, una lección. Dentro de una materia,
    las lecciones se abren en orden (la primera sin hacer es la actual)."""
    runs = {(b.subject_id, b.block): b for b in db.query(models.LearnBlock)}
    units = []
    for s in db.query(models.TheorySubject).order_by(models.TheorySubject.position):
        blocks = blocks_of(db, s.id)
        lessons = []
        first_pending = next((i for i in range(len(blocks)) if (s.id, i) not in runs), len(blocks))
        for i, qs in enumerate(blocks):
            r = runs.get((s.id, i))
            lessons.append({
                "id": f"{s.id}-{i}",
                "subject_id": s.id,
                "block": i,
                "title": f"Lección {i + 1}",
                "questions": len(qs),
                "done": r is not None,
                "locked": i > first_pending,
                "current": i == first_pending,
                "level": min(5, r.runs) if r else 0,
                "best_ratio": r.best_ratio if r else None,
            })
        units.append({
            "id": s.id, "code": s.code, "title": s.name, "badge_claimed": s.badge_claimed,
            "done": bool(lessons) and all(x["done"] for x in lessons), "lessons": lessons,
        })
    return units
