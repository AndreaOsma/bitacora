"""API para asistentes (ágora)."""
import pytest

TOKEN = "b" * 40
H = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture()
def on(monkeypatch):
    monkeypatch.setenv("BITACORA_AGENT_TOKEN", TOKEN)


def call(client, tool, args=None):
    return client.post(f"/agent/v1/call/{tool}", json=args or {}, headers=H)


def test_closed_without_token(client, monkeypatch):
    monkeypatch.delenv("BITACORA_AGENT_TOKEN", raising=False)
    assert client.get("/agent/v1/manifest", headers=H).status_code == 404


def test_log_flight_and_summary(client, on):
    r = call(client, "registrar_vuelo", {"minutos": 75, "rol": "solo", "aterrizajes": 3, "observaciones": "Tomas y despegues"})
    assert r.status_code == 200, r.text
    assert r.json()["result"]["duracion"] == "1h 15min"
    assert call(client, "anadir_gasto", {"concepto": "Vuelo suelto", "importe_eur": 120, "minutos": 60}).status_code == 200
    res = call(client, "resumen").json()["result"]
    assert res["horas"]["solo_minutes"].startswith("1h 15") and res["aterrizajes"] >= 3
    assert res["gastos"]["total_eur"] >= 120
    assert call(client, "vuelos", {"limite": 1}).json()["result"][0]["rol"] == "solo"
    assert call(client, "registrar_vuelo", {"minutos": 30, "avion": "EC-NADA"}).status_code == 404
    assert call(client, "registrar_vuelo", {"minutos": 0}).status_code == 422

def test_avisos(client, on):
    from datetime import date, timedelta
    from app import models
    from app.database import SessionLocal
    with SessionLocal() as db:
        db.add(models.Document(kind="medical", title="Certificado médico", expires_on=date.today() + timedelta(days=10)))
        db.commit()
    av = call(client, "avisos").json()["result"]
    assert any(a["texto"].startswith("Certificado médico caduca en 10") and a["nivel"] == "urgente" for a in av)


def test_write_previews(client, on):
    def preview(tool, args):
        r = client.post(f"/agent/v1/validate/{tool}", json=args, headers=H)
        assert r.status_code == 200, r.text
        return r.json()["preview"]
    assert preview("registrar_vuelo", {"minutos": 75, "rol": "solo", "aterrizajes": 3, "fecha": "2026-10-30"}) == "Vuelo del 30/10: 75 min solo (sin aeródromo), 3 aterrizajes"
    assert preview("anadir_gasto", {"concepto": "Bono 5 h", "importe_eur": 650, "minutos": 300, "fecha": "2026-10-30"}) == "Gasto del 30/10: Bono 5 h (flight), 650,00 €, 300 min"
    assert client.post("/agent/v1/validate/registrar_vuelo", json={"minutos": 30, "avion": "EC-NADA"}, headers=H).status_code == 404
