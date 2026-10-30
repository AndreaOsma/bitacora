"""Temario: temas para leer de cada materia, que cada piloto escribe o importa."""


def _subject(client, code="MET"):
    return next(s for s in client.get("/api/theory/subjects").json() if s["code"] == code)


def test_create_read_and_counts(client):
    met = _subject(client)
    assert met["topic_count"] == 0 and met["topics_read"] == 0
    t = client.post("/api/theory/topics", json={"subject_id": met["id"], "title": "La atmósfera", "body": "# Capas\n\nTexto **largo**."}).json()
    t2 = client.post("/api/theory/topics", json={"subject_id": met["id"], "title": "Presión", "body": "QNH y QFE"}).json()
    assert (t["position"], t2["position"]) == (0, 1)
    assert [x["title"] for x in client.get(f"/api/theory/subjects/{met['id']}/topics").json()] == ["La atmósfera", "Presión"]
    full = client.get(f"/api/theory/topics/{t['id']}").json()
    assert full["body"].startswith("# Capas") and full["words"] == 4
    assert client.post(f"/api/theory/topics/{t['id']}/read", json={"read": True}).json()["read_on"]
    met = _subject(client)
    assert met["topic_count"] == 2 and met["topics_read"] == 1
    assert client.post(f"/api/theory/topics/{t['id']}/read", json={"read": False}).json()["read_on"] is None


def test_update_and_delete(client):
    met = _subject(client)
    t = client.post("/api/theory/topics", json={"subject_id": met["id"], "title": "Nubes", "body": "a"}).json()
    up = client.put(f"/api/theory/topics/{t['id']}", json={"subject_id": met["id"], "title": "Nubes y nieblas", "body": "b"}).json()
    assert up["title"] == "Nubes y nieblas" and up["position"] == t["position"]
    assert client.delete(f"/api/theory/topics/{t['id']}").status_code == 204
    assert client.get(f"/api/theory/topics/{t['id']}").status_code == 404


def test_import_export_and_validation(client):
    r = client.post("/api/theory/topics/import", json=[
        {"subject": "met", "title": "Frentes", "body": "Frío y cálido"},
        {"subject": "LAW", "title": "Espacio aéreo", "body": "Clases A–G"},
        {"subject": "XXX", "title": "No existe", "body": "x"},
    ])
    assert r.json() == {"created": 2, "skipped": [2]}
    exported = client.get("/api/theory/topics/export").json()
    assert {(e["subject"], e["title"]) for e in exported} == {("MET", "Frentes"), ("LAW", "Espacio aéreo")}
    assert client.post("/api/theory/topics", json={"subject_id": 99999, "title": "x"}).status_code == 404
    assert client.post("/api/theory/topics", json={"subject_id": _subject(client)["id"], "title": ""}).status_code == 422
    assert client.post("/api/theory/topics", json={"subject_id": _subject(client)["id"], "title": "x", "body": "a" * 60_001}).status_code == 422


def test_topics_travel_in_backup(client):
    client.post("/api/theory/topics/import", json=[{"subject": "NAV", "title": "Cartas", "body": "Escala 1:500.000"}])
    bundle = client.get("/api/backup").json()
    assert any(t["title"] == "Cartas" for t in bundle["tables"]["theory_topics"])
