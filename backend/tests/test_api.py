from datetime import date, timedelta

from app import models
from app.routers.theory import schedule
from app.tracks import TrackError, parse_track

import pytest


def _setup_fleet(client):
    ac = client.post("/api/aircraft", json={"registration": "ec-abc", "model": "Tecnam P92"}).json()
    home = client.post("/api/aerodromes", json={"name": "Base", "code": "LEXX", "is_home": True}).json()
    away = client.post("/api/aerodromes", json={"name": "Otro", "code": "LEYY"}).json()
    return ac, home, away


def _flight(client, **overrides):
    payload = {"date": date.today().isoformat(), "duration_min": 60, "role": "dual", "landings": 1}
    payload.update(overrides)
    return client.post("/api/flights", json=payload)


def test_health(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_seed_loads_requirements_syllabus_and_subjects(client):
    reqs = client.get("/api/requirements").json()
    assert any(r["metric"] == "instruction_minutes" and r["target"] == 900 for r in reqs)
    assert len(client.get("/api/theory/subjects").json()) == 9
    assert any(i["code"] == "S1" for i in client.get("/api/syllabus").json())


def test_aircraft_registration_is_uppercased_and_unique(client):
    ac, _, _ = _setup_fleet(client)
    assert ac["registration"] == "EC-ABC"
    assert client.post("/api/aircraft", json={"registration": "EC-ABC"}).status_code == 409


def test_only_one_home_aerodrome(client):
    _, home, away = _setup_fleet(client)
    client.put(f"/api/aerodromes/{away['id']}", json={**away, "is_home": True})
    homes = [a for a in client.get("/api/aerodromes").json() if a["is_home"]]
    assert [a["id"] for a in homes] == [away["id"]]


def test_flight_validation(client):
    assert _flight(client, takeoff="25:00").status_code == 422
    future = (date.today() + timedelta(days=1)).isoformat()
    assert _flight(client, date=future).status_code == 422
    assert _flight(client, duration_min=0).status_code == 422
    assert _flight(client, aircraft_id=9999).status_code == 422


def test_flight_with_exercises_updates_syllabus(client):
    s1 = next(i for i in client.get("/api/syllabus").json() if i["code"] == "S1")
    resp = _flight(client, role="solo", exercises=[{"item_id": s1["id"], "level": 2}])
    assert resp.status_code == 201
    item = next(i for i in client.get("/api/syllabus").json() if i["code"] == "S1")
    assert item["best_level"] == 2 and item["times"] == 1


def test_editing_flight_keeps_and_changes_exercises(client):
    items = {i["code"]: i["id"] for i in client.get("/api/syllabus").json()}
    flight = _flight(client, exercises=[{"item_id": items["F1"], "level": 1}, {"item_id": items["F2"], "level": 2}]).json()
    payload = {"date": flight["date"], "duration_min": 60, "role": "dual", "landings": 1}
    # Misma lista de ejercicios: antes daba 500 por el UNIQUE(flight_id, item_id).
    same = client.put(f"/api/flights/{flight['id']}", json={**payload, "exercises": flight["exercises"]})
    assert same.status_code == 200
    changed = client.put(
        f"/api/flights/{flight['id']}",
        json={**payload, "exercises": [{"item_id": items["F2"], "level": 3}, {"item_id": items["F3"], "level": 1}]},
    ).json()
    assert sorted((e["item_id"], e["level"]) for e in changed["exercises"]) == sorted([(items["F2"], 3), (items["F3"], 1)])


def test_license_metrics(client):
    _, home, away = _setup_fleet(client)
    _flight(client, duration_min=600, landings=30)  # doble mando
    _flight(client, role="solo", duration_min=40, landings=12)
    # Travesía solo de un día: ida 35 min + vuelta 30 min, con parada fuera.
    day = (date.today() - timedelta(days=3)).isoformat()
    _flight(client, date=day, role="solo", cross_country=True, duration_min=35,
            departure_id=home["id"], arrival_id=away["id"])
    _flight(client, date=day, role="solo", cross_country=True, duration_min=30,
            departure_id=away["id"], arrival_id=home["id"])

    reqs = {r["metric"]: r for r in client.get("/api/requirements").json()}
    assert reqs["instruction_minutes"]["current"] == 600 + 40 + 35 + 30
    assert reqs["solo_minutes"]["current"] == 105
    assert reqs["solo_landings"]["current"] == 14
    assert reqs["solo_xc_trip_minutes"]["current"] == 65
    assert reqs["solo_xc_trip_minutes"]["done"] is True
    assert reqs["instruction_minutes"]["done"] is False


def test_solo_xc_without_landing_away_does_not_count(client):
    _, home, _ = _setup_fleet(client)
    _flight(client, role="solo", cross_country=True, duration_min=90,
            departure_id=home["id"], arrival_id=home["id"])
    reqs = {r["metric"]: r for r in client.get("/api/requirements").json()}
    assert reqs["solo_xc_trip_minutes"]["current"] == 0


def test_carry_over_counts_in_metrics(client):
    settings = client.get("/api/settings").json()
    settings["carry_over"] = {"dual_minutes": 120, "solo_minutes": 30, "pic_minutes": 0, "landings": 10}
    assert client.put("/api/settings", json=settings).status_code == 200
    reqs = {r["metric"]: r for r in client.get("/api/requirements").json()}
    assert reqs["instruction_minutes"]["current"] == 150


def test_recency_window_only_counts_last_24_months(client):
    old = (date.today() - timedelta(days=800)).isoformat()
    _flight(client, date=old, role="pic", duration_min=300, landings=5)
    _flight(client, role="pic", duration_min=60, landings=3)
    reqs = {r["metric"]: r for r in client.get("/api/requirements").json()}
    assert reqs["pic_minutes_24m"]["current"] == 60
    assert reqs["landings_24m"]["current"] == 3


def test_deleting_aircraft_keeps_flight(client):
    ac, _, _ = _setup_fleet(client)
    flight = _flight(client, aircraft_id=ac["id"]).json()
    assert client.delete(f"/api/aircraft/{ac['id']}").status_code == 204
    assert client.get(f"/api/flights/{flight['id']}").json()["aircraft_id"] is None


def test_csv_export(client):
    _flight(client, remarks="Primer vuelo")
    resp = client.get("/api/flights/export.csv")
    assert resp.status_code == 200
    assert "Primer vuelo" in resp.text


GPX = b"""<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
<trk><trkseg>
<trkpt lat="40.0" lon="-3.0"><ele>600</ele></trkpt>
<trkpt lat="40.1" lon="-3.0"><ele>900</ele></trkpt>
</trkseg></trk></gpx>"""


def test_track_upload_gpx(client):
    flight = _flight(client).json()
    resp = client.post(f"/api/flights/{flight['id']}/track", files={"file": ("v.gpx", GPX, "application/gpx+xml")})
    assert resp.status_code == 200
    body = resp.json()
    assert body["has_track"] is True
    assert 10.5 < body["track_distance_km"] < 11.6
    assert body["track_max_alt_m"] == 900


def test_track_rejects_xml_entities():
    bomb = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><gpx>&a;</gpx>'
    with pytest.raises(TrackError):
        parse_track("x.gpx", bomb)


def test_track_parses_igc():
    igc = "\n".join([
        "AXXX",
        "B1200004000000N00300000WA0060000600",
        "B1201004006000N00300000WA0090000900",
    ]).encode()
    parsed = parse_track("v.igc", igc)
    assert parsed.points[0][:2] == [40.0, -3.0]
    assert parsed.points[1][0] == 40.1
    assert parsed.max_alt_m == 900


def test_documents_status(client):
    soon = (date.today() + timedelta(days=10)).isoformat()
    past = (date.today() - timedelta(days=1)).isoformat()
    client.post("/api/documents", json={"kind": "medical", "title": "Médico", "expires_on": soon})
    client.post("/api/documents", json={"kind": "insurance", "title": "Seguro", "expires_on": past})
    docs = {d["title"]: d for d in client.get("/api/documents").json()}
    assert docs["Médico"]["status"] == "warning"
    assert docs["Seguro"]["status"] == "expired"
    ics = client.get("/api/documents/calendar.ics")
    assert "BEGIN:VEVENT" in ics.text and "Caduca: Médico" in ics.text


def test_theory_import_review_and_answer(client):
    resp = client.post("/api/theory/questions/import", json=[
        {"subject": "met", "text": "¿Qué es el QNH?", "options": ["A", "B", "C"], "correct_index": 1},
        {"subject": "XXX", "text": "Materia inexistente", "options": ["A", "B"], "correct_index": 0},
    ])
    assert resp.json() == {"created": 1, "skipped": [1]}
    queue = client.get("/api/theory/review").json()
    assert len(queue) == 1
    answer = client.post(f"/api/theory/questions/{queue[0]['id']}/answer", json={"chosen_index": 1}).json()
    assert answer["correct"] is True
    assert client.get("/api/theory/review").json() == []
    met = next(s for s in client.get("/api/theory/subjects").json() if s["code"] == "MET")
    assert met["accuracy"] == 1.0


def test_question_rejects_bad_correct_index(client):
    subject = client.get("/api/theory/subjects").json()[0]
    resp = client.post("/api/theory/questions", json={
        "subject_id": subject["id"], "text": "Pregunta", "options": ["A", "B"], "correct_index": 5,
    })
    assert resp.status_code == 422


def test_sm2_schedule():
    q = models.TheoryQuestion(ease=2.5, interval_days=0, repetitions=0)
    today = date(2026, 1, 1)
    schedule(q, True, today)
    assert q.interval_days == 1
    schedule(q, True, today)
    assert q.interval_days == 4
    schedule(q, False, today)
    assert q.interval_days == 0 and q.due_on == today and q.ease < 2.5


def test_checklist_template(client):
    resp = client.post("/api/checklists/template")
    assert resp.status_code == 201
    assert "plantilla" in resp.json()["name"]


def test_weather_rejects_bad_station(client):
    assert client.get("/api/weather/12").status_code == 422


def test_backup_roundtrip(client):
    ac, _, _ = _setup_fleet(client)
    _flight(client, aircraft_id=ac["id"], remarks="antes del backup")
    bundle = client.get("/api/backup").content
    client.delete(f"/api/aircraft/{ac['id']}")
    assert client.get("/api/aircraft").json() == []
    resp = client.post("/api/backup/restore", files={"file": ("b.json", bundle, "application/json")})
    assert resp.status_code == 200
    assert [a["registration"] for a in client.get("/api/aircraft").json()] == ["EC-ABC"]
    flights = client.get("/api/flights").json()
    assert flights[0]["remarks"] == "antes del backup" and flights[0]["aircraft_id"] == ac["id"]


def test_backup_rejects_foreign_file(client):
    resp = client.post("/api/backup/restore", files={"file": ("b.json", b'{"app": "otra"}', "application/json")})
    assert resp.status_code == 422


def test_security_headers(client):
    from fastapi.responses import HTMLResponse

    from app.main import app
    from app.security_headers import CSP

    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" not in r.headers

    @app.get("/__csp_probe", include_in_schema=False)
    def probe():
        return HTMLResponse("<p>x</p>")

    assert client.get("/__csp_probe").headers["content-security-policy"] == CSP
    assert "https://tile.openstreetmap.org" in CSP and "frame-ancestors 'none'" in CSP
