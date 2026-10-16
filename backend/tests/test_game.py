"""Juego de Teoría: estudiar puntúa; volar mantiene la racha pero no da XP."""
from datetime import date, timedelta

from app import game, models
from app.database import SessionLocal


def _questions(client, n=10):
    subject = client.get("/api/theory/subjects").json()[0]
    ids = []
    for i in range(n):
        q = client.post("/api/theory/questions", json={"subject_id": subject["id"], "text": f"Pregunta {i}", "options": ["A", "B"], "correct_index": 0}).json()
        ids.append(q["id"])
    return subject, ids


def _game(client):
    return client.get("/api/learn/game").json()


def test_flight_keeps_streak_without_xp(client):
    r = client.post("/api/flights", json={"date": date.today().isoformat(), "duration_min": 60, "role": "dual", "landings": 3})
    assert r.status_code == 201, r.text
    g = _game(client)
    assert g["streak"] == 1 and g["today_xp"] == 0 and g["flown_today"] is True
    assert all(q["id"] not in ("flight", "fly") for q in g["quests"])


def test_answers_give_xp_and_count_for_quests(client):
    _, ids = _questions(client, 3)
    out = client.post(f"/api/theory/questions/{ids[0]}/answer", json={"chosen_index": 0, "combo": 1}).json()
    assert out["correct"] is True and out["xp"] == game.XP_CORRECT
    assert client.post(f"/api/theory/questions/{ids[1]}/answer", json={"chosen_index": 1}).json()["xp"] == 0
    g = _game(client)
    assert g["today_xp"] == 2 and g["streak"] == 1
    assert next(q for q in g["quests"] if q["id"] == "questions")["progress"] == 2


def test_path_blocks_lock_in_order_and_badge(client):
    subject, ids = _questions(client, 10)  # 2 lecciones: 8 + 2
    unit = next(u for u in client.get("/api/learn/path").json() if u["id"] == subject["id"])
    assert [(l["questions"], l["locked"], l["current"]) for l in unit["lessons"]] == [(8, False, True), (2, True, False)]
    assert len(client.get("/api/learn/lesson", params={"subject_id": subject["id"], "block": 0}).json()) == 8
    r1 = client.post("/api/learn/lessons/complete", json={"subject_id": subject["id"], "block": 0, "correct": 8, "total": 8}).json()
    assert r1["xp"] == game.XP_LESSON + 5 and r1["perfect"] and r1["level"] == 1
    assert client.post(f"/api/learn/subjects/{subject['id']}/badge").status_code == 409  # aún falta una
    r2 = client.post("/api/learn/lessons/complete", json={"subject_id": subject["id"], "block": 1, "correct": 1, "total": 2}).json()
    assert r2["xp"] == game.XP_LESSON and r2["badge_available"]
    b = client.post(f"/api/learn/subjects/{subject['id']}/badge").json()
    assert b["gems"] == 20 and b["game"]["gems"] == 20
    assert client.post(f"/api/learn/subjects/{subject['id']}/badge").status_code == 409
    again = client.post("/api/learn/lessons/complete", json={"subject_id": subject["id"], "block": 0, "correct": 7, "total": 8}).json()
    assert again["xp"] == game.XP_LESSON_REPEAT and again["level"] == 2


def test_exam_bonus_and_checklist_cap(client):
    assert client.post("/api/learn/exams/complete", json={"correct": 15, "total": 20}).json()["xp"] == game.XP_EXAM_PASS
    assert client.post("/api/learn/exams/complete", json={"correct": 5, "total": 20}).json()["xp"] == game.XP_EXAM_TRY
    with SessionLocal() as db:
        got = [game.checklist_done(db) for _ in range(5)]
        db.commit()
    assert got == [5, 5, 5, 0, 0]


def test_claim_quest_and_buy_freeze(client):
    client.put("/api/settings", json={**client.get("/api/settings").json(), "learn_daily_xp": 5})
    _, ids = _questions(client, 3)
    for i in ids:
        client.post(f"/api/theory/questions/{i}/answer", json={"chosen_index": 0})
    assert client.post("/api/learn/quests/xp/claim").json()["gems"] == 10
    assert client.post("/api/learn/quests/xp/claim").status_code == 409
    assert client.post("/api/learn/shop/freeze").status_code == 409  # 10 chispas no llegan
    with SessionLocal() as db:
        game.profile(db).gems = 250
        db.commit()
    assert client.post("/api/learn/shop/freeze").json()["streak_freezes"] == 1


def test_day_off_covers_a_missed_day(client):
    with SessionLocal() as db:
        today = date.today()
        game.day(db, today - timedelta(days=2)).xp = 10
        game.profile(db).streak_freezes = 1
        db.commit()
    g = _game(client)
    assert g["streak"] == 2 and g["streak_freezes"] == 0
