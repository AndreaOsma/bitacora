"""Gastos del curso (horas, bonos, tasas, médico…) y coste por hora de vuelo."""
from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..schemas import ExpenseIn, ExpenseOut
from .fleet import get_or_404

router = APIRouter(prefix="/api/expenses", tags=["expenses"])

# Categorías que pagan horas de vuelo (para el coste por hora).
FLIGHT_COST_CATEGORIES = ("flight", "block")


@router.get("", response_model=list[ExpenseOut])
def list_expenses(db: Session = Depends(get_db)):
    return db.query(models.Expense).order_by(models.Expense.date.desc(), models.Expense.id.desc()).all()


def _save(db: Session, obj: models.Expense, payload: ExpenseIn) -> models.Expense:
    for key, value in payload.model_dump().items():
        setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("", response_model=ExpenseOut, status_code=201)
def create_expense(payload: ExpenseIn, db: Session = Depends(get_db)):
    obj = models.Expense()
    db.add(obj)
    return _save(db, obj, payload)


@router.put("/{expense_id}", response_model=ExpenseOut)
def update_expense(expense_id: int, payload: ExpenseIn, db: Session = Depends(get_db)):
    return _save(db, get_or_404(db, models.Expense, expense_id), payload)


@router.delete("/{expense_id}", status_code=204)
def delete_expense(expense_id: int, db: Session = Depends(get_db)):
    db.delete(get_or_404(db, models.Expense, expense_id))
    db.commit()


def expense_summary(db: Session) -> dict:
    by_category: dict[str, float] = defaultdict(float)
    for category, total in db.query(models.Expense.category, func.sum(models.Expense.amount_eur)).group_by(models.Expense.category):
        by_category[category] = round(total or 0, 2)
    total = round(sum(by_category.values()), 2)
    flight_cost = sum(by_category.get(c, 0) for c in FLIGHT_COST_CATEGORIES)
    flown = db.query(func.sum(models.Flight.duration_min)).scalar() or 0
    # Saldo de bonos: horas compradas por adelantado menos lo volado que no se pagó
    # suelto (gastos "flight" con minutos).
    prepaid = db.query(func.sum(models.Expense.minutes)).filter(models.Expense.category == "block").scalar() or 0
    paid_loose = db.query(func.sum(models.Expense.minutes)).filter(models.Expense.category == "flight").scalar() or 0
    return {
        "total_eur": total,
        "by_category": dict(by_category),
        "flight_cost_eur": round(flight_cost, 2),
        "cost_per_hour_eur": round(flight_cost / (flown / 60), 2) if flown else None,
        "prepaid_minutes": prepaid,
        "prepaid_remaining_minutes": prepaid - max(0, flown - paid_loose) if prepaid else None,
    }


@router.get("/summary")
def summary(db: Session = Depends(get_db)):
    return expense_summary(db)
