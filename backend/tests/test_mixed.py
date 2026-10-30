"""Repaso mixto de Teoría: solo preguntas ya vistas, de varias materias, con su materia."""


def test_mixed_review_only_seen_and_by_subject(client):
    client.post("/api/theory/questions/import", json=[
        {"subject": "MET", "text": "¿QNH?", "options": ["A", "B"], "correct_index": 0},
        {"subject": "MET", "text": "¿QFE?", "options": ["A", "B"], "correct_index": 0},
        {"subject": "NAV", "text": "¿VOR?", "options": ["A", "B"], "correct_index": 1},
    ])
    assert client.get("/api/theory/mixed/groups").json() == []
    assert client.get("/api/theory/review", params={"mode": "mixed"}).json() == []

    questions = {q["text"]: q for q in client.get("/api/theory/questions").json()}
    for text in ("¿QNH?", "¿VOR?"):
        client.post(f"/api/theory/questions/{questions[text]['id']}/answer", json={"chosen_index": 0})

    groups = {g["title"].split(" · ")[0]: g for g in client.get("/api/theory/mixed/groups").json()}
    assert set(groups) == {"MET", "NAV"} and groups["MET"]["count"] == 1
    mixed = client.get("/api/theory/review", params={"mode": "mixed"}).json()
    assert sorted(q["text"] for q in mixed) == ["¿QNH?", "¿VOR?"]  # ¿QFE? aún no se ha visto
    only = client.get("/api/theory/review", params={"mode": "mixed", "subjects": str(groups["NAV"]["id"])}).json()
    assert [q["text"] for q in only] == ["¿VOR?"]
