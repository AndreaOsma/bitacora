import base64
import struct
import zlib
from datetime import date, datetime, timedelta, timezone

from app import models, scheduler
from app.database import SessionLocal
from app.go_nogo import ceiling_ft, evaluate, parse_runways, visibility_m
from app.schemas import Minimums


def _png_data_url() -> str:
    """PNG 1×1 válido, como el que genera el canvas de firma."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(b"\x00\x00\x00\x00\x00")) + chunk(b"IEND", b"")
    return "data:image/png;base64," + base64.b64encode(png).decode()


def _flight(client, **overrides):
    payload = {"date": date.today().isoformat(), "duration_min": 60, "role": "dual", "landings": 1}
    payload.update(overrides)
    return client.post("/api/flights", json=payload)


# ---------- Firma ----------

def test_signature_is_saved_and_kept_on_edit(client):
    sig = _png_data_url()
    flight = _flight(client, instructor="Instructora", instructor_signature=sig).json()
    assert flight["has_signature"] and flight["instructor_signed"] and flight["signed_at"]
    # Editar sin mandar la firma no la borra.
    payload = {k: flight[k] for k in ("date", "duration_min", "role", "landings", "instructor")}
    edited = client.put(f"/api/flights/{flight['id']}", json={**payload, "remarks": "editado"}).json()
    assert edited["has_signature"] and edited["instructor_signature"] == sig
    # La lista no arrastra el PNG salvo que se pida.
    listed = client.get("/api/flights").json()[0]
    assert listed["has_signature"] and listed["instructor_signature"] is None
    assert client.get("/api/flights?include_signatures=true").json()[0]["instructor_signature"] == sig
    # "" la borra.
    cleared = client.put(f"/api/flights/{flight['id']}", json={**payload, "instructor_signature": ""}).json()
    assert not cleared["has_signature"]


def test_signature_rejects_non_png(client):
    fake = "data:image/png;base64," + base64.b64encode(b"<svg onload=alert(1)>").decode()
    assert _flight(client, instructor_signature=fake).status_code == 422
    assert _flight(client, instructor_signature="javascript:alert(1)").status_code == 422


# ---------- Semáforo ----------

MIN = Minimums()  # 15 kt, rachas 20, dif 10, cruzado 10, cola 0, 5000 m, 1500 ft
NOW = datetime(2026, 10, 9, 10, 30, tzinfo=timezone.utc)


def _metar(**kw):
    base = {"wdir": 90, "wspd": 5, "wgst": None, "visib": "6+", "clouds": [], "reportTime": "2026-10-09T10:00:00.000Z"}
    base.update(kw)
    return base


def test_parse_runways():
    assert parse_runways("08/26 asfalto 1000 m, 18L/36R tierra") == [8, 26, 18, 36]
    assert parse_runways("sin pistas") == []


def test_visibility_and_ceiling():
    assert visibility_m("6+") > 9000
    assert round(visibility_m("1/2")) == 805
    assert visibility_m(None) is None
    assert ceiling_ft([{"cover": "FEW", "base": 800}, {"cover": "BKN", "base": 2500}, {"cover": "OVC", "base": 1800}]) == 1800
    assert ceiling_ft([{"cover": "SCT", "base": 800}]) is None


def test_go_with_calm_good_weather():
    result = evaluate(_metar(), [9, 27], MIN, NOW)
    assert result["status"] == "go"
    assert result["runway"] == 9


def test_crosswind_nogo_and_best_runway():
    # Viento 360/14: en pista 09/27 todo es cruzado.
    result = evaluate(_metar(wdir=360, wspd=14), [9, 27], MIN, NOW)
    checks = {c["key"]: c for c in result["checks"]}
    assert checks["crosswind"]["status"] == "nogo"
    assert result["status"] == "nogo"


def test_gusts_use_worst_case_crosswind_and_spread():
    result = evaluate(_metar(wdir=120, wspd=8, wgst=20), [9, 27], MIN, NOW)
    checks = {c["key"]: c for c in result["checks"]}
    assert checks["gust_spread"]["status"] == "nogo"  # 12 kt > 10
    assert checks["crosswind"]["status"] == "marginal"  # 20·sin(30°) = 10 kt: en el límite, no por encima
    assert result["status"] == "nogo"


def test_low_ceiling_and_stale_metar():
    old = "2026-10-09T07:00:00.000Z"
    result = evaluate(_metar(clouds=[{"cover": "BKN", "base": 1700}], reportTime=old), [9, 27], MIN, NOW)
    checks = {c["key"]: c for c in result["checks"]}
    assert checks["ceiling"]["status"] == "marginal"
    assert checks["age"]["status"] == "marginal"
    assert result["status"] == "marginal"


def test_variable_wind_is_full_crosswind():
    result = evaluate(_metar(wdir="VRB", wspd=12), [9, 27], MIN, NOW)
    checks = {c["key"]: c for c in result["checks"]}
    assert checks["crosswind"]["status"] == "nogo"


def test_no_runways_is_unknown_not_go():
    result = evaluate(_metar(wspd=8), [], MIN, NOW)
    assert result["status"] == "unknown"


def test_no_metar():
    assert evaluate(None, [9], MIN, NOW)["status"] == "unknown"


def test_go_nogo_endpoint_needs_home(client):
    assert client.get("/api/go-nogo").status_code == 404
    client.post("/api/aerodromes", json={"name": "Base sin METAR", "is_home": True})
    assert client.get("/api/go-nogo").status_code == 422


def test_minimums_round_trip_in_settings(client):
    settings = client.get("/api/settings").json()
    assert settings["minimums"]["max_crosswind_kt"] == 10
    settings["minimums"]["max_crosswind_kt"] = 8
    assert client.put("/api/settings", json=settings).json()["minimums"]["max_crosswind_kt"] == 8


# ---------- Gastos y previsión ----------

def test_expenses_summary(client):
    _flight(client, duration_min=120)
    client.post("/api/expenses", json={"date": date.today().isoformat(), "category": "block", "amount_eur": 1000, "minutes": 600})
    client.post("/api/expenses", json={"date": date.today().isoformat(), "category": "medical", "amount_eur": 90})
    summary = client.get("/api/expenses/summary").json()
    assert summary["total_eur"] == 1090
    assert summary["cost_per_hour_eur"] == 500  # 1000 € / 2 h voladas
    assert summary["prepaid_remaining_minutes"] == 480


def test_forecast(client):
    for i in range(6):
        _flight(client, date=(date.today() - timedelta(days=i * 10)).isoformat(), duration_min=100)
    fc = client.get("/api/stats").json()["forecast"]
    assert fc["remaining_minutes"] == 300
    assert fc["pace_minutes_per_week"] == 70.0  # 600 min en 60 días
    assert fc["eta_date"] == (date.today() + timedelta(days=30)).isoformat()


# ---------- Avisos y snapshot ----------

def test_digest(client):
    client.post("/api/documents", json={"kind": "medical", "title": "Médico", "expires_on": (date.today() + timedelta(days=7)).isoformat()})
    _flight(client, date=(date.today() - timedelta(days=14)).isoformat())
    client.post("/api/theory/questions/import", json=[{"subject": "MET", "text": "¿QNH?", "options": ["A", "B"], "correct_index": 0}])
    with SessionLocal() as db:
        lines = scheduler.build_digest(db, date.today())
    text = "\n".join(lines)
    assert "Médico: caduca en 7 días" in text
    assert "14 días sin volar" in text
    assert "1 pregunta de teoría" in text


def test_notifications_test_without_ntfy_config(client):
    assert client.get("/api/notifications/status").json() == {"configured": False, "server": None, "installation_default": False, "has_token": False}
    assert client.post("/api/notifications/test").status_code == 503


def test_snapshot_is_a_valid_sqlite_copy(client):
    _flight(client, remarks="en el snapshot")
    path = scheduler.snapshot_sqlite()
    assert path and path.is_file()
    import sqlite3

    with sqlite3.connect(path) as conn:
        assert conn.execute("select remarks from flights").fetchone()[0] == "en el snapshot"


def test_tick_runs_snapshot_once_per_day(client, monkeypatch):
    calls = []
    monkeypatch.setattr(scheduler, "snapshot_sqlite", lambda: calls.append(1))
    now = datetime(2026, 10, 9, 2, 30, tzinfo=scheduler.TZ)
    scheduler.tick(now)
    scheduler.tick(now)
    assert calls == [1]


def test_backup_includes_expenses(client):
    client.post("/api/expenses", json={"date": date.today().isoformat(), "amount_eur": 50})
    bundle = client.get("/api/backup").json()
    assert len(bundle["tables"]["expenses"]) == 1
    with SessionLocal() as db:
        assert db.query(models.Expense).count() == 1


def test_send_ntfy_with_token(monkeypatch):
    sent = {}

    class Resp:
        def raise_for_status(self):
            pass

    def fake_post(url, content, headers, auth, timeout):
        sent.update(url=url, body=content.decode(), headers=headers, auth=auth)
        return Resp()

    monkeypatch.setattr(scheduler.config, "NTFY_URL", "https://ntfy.example/")
    monkeypatch.setattr(scheduler.config, "NTFY_TOKEN", "tk_test")
    monkeypatch.setattr(scheduler.config, "PUBLIC_URL", "")
    monkeypatch.setattr(scheduler.httpx, "post", fake_post)
    with SessionLocal() as db:
        scheduler.send_ntfy(db, "mi-topic", "Bitácora", "hola")
    assert sent["url"] == "https://ntfy.example/mi-topic"
    assert sent["headers"]["Authorization"] == "Bearer tk_test"
    assert sent["headers"]["Title"].startswith("=?UTF-8?B?")  # tilde → RFC 2047
    assert "Click" not in sent["headers"] and sent["auth"] is None


def _capture_ntfy(monkeypatch) -> dict:
    sent = {}

    class Resp:
        def raise_for_status(self):
            pass

    def fake_post(url, content, headers, auth, timeout):
        sent.update(url=url, headers=headers, auth=auth)
        return Resp()

    monkeypatch.setattr(scheduler.httpx, "post", fake_post)
    monkeypatch.setattr(scheduler.config, "PUBLIC_URL", "")
    return sent


def test_ntfy_server_from_settings_wins_and_never_gets_installation_credentials(client, monkeypatch):
    sent = _capture_ntfy(monkeypatch)
    monkeypatch.setattr(scheduler.config, "NTFY_URL", "https://ntfy.instalacion.example")
    monkeypatch.setattr(scheduler.config, "NTFY_TOKEN", "tk_de_la_instalacion")
    # Sin nada en Ajustes: el de la instalación, que no se enseña.
    st = client.get("/api/notifications/status").json()
    assert st == {"configured": True, "server": None, "installation_default": True, "has_token": False}
    assert client.post("/api/notifications/test").status_code == 200
    assert sent["url"].startswith("https://ntfy.instalacion.example/") and sent["headers"]["Authorization"] == "Bearer tk_de_la_instalacion"
    # Con servidor propio: manda ese, sin las credenciales de la instalación…
    settings = client.get("/api/settings").json()
    settings["notifications"]["server"] = "https://ntfy.sh"
    assert client.put("/api/settings", json=settings).status_code == 200
    sent.clear()
    assert client.post("/api/notifications/test").status_code == 200
    assert sent["url"].startswith("https://ntfy.sh/") and "Authorization" not in sent["headers"] and sent["auth"] is None
    # …y con el token propio, que nunca se devuelve.
    assert client.put("/api/notifications/token", json={"token": "yo:secreto"}).status_code == 204
    assert client.get("/api/notifications/status").json()["has_token"] is True
    assert "secreto" not in str(client.get("/api/settings").json())
    sent.clear()
    client.post("/api/notifications/test")
    assert sent["auth"] == ("yo", "secreto")
    # Una URL que no es http(s) no se acepta.
    settings["notifications"]["server"] = "file:///etc/passwd"
    assert client.put("/api/settings", json=settings).status_code == 422


def test_ntfy_token_stays_out_of_backups(client):
    client.put("/api/notifications/token", json={"token": "tk_privado"})
    bundle = client.get("/api/backup").json()
    assert "tk_privado" not in str(bundle)
    import io
    import json as _json

    r = client.post("/api/backup/restore", files={"file": ("b.json", io.BytesIO(_json.dumps(bundle).encode()), "application/json")})
    assert r.status_code == 200, r.text
    assert client.get("/api/notifications/status").json()["has_token"] is True  # restaurar no borra el de aquí
