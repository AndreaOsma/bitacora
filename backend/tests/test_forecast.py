"""Previsión para volar: reglas por hora y franja, "sin datos", API y herramientas de ágora."""
from datetime import date, datetime, timedelta

import pytest

from app import models
from app.database import SessionLocal
from app.forecast import build_days, evaluate_hour, parse_forecast
from app.routers import forecast as forecast_router
from app.schemas import Minimums

TOKEN = "b" * 40
H = {"Authorization": f"Bearer {TOKEN}"}
MIN = Minimums()  # viento 15, rachas 20, cruzado 10, vis 5000 m, techo 1500 ft

GOOD = {"temperature_2m": 18, "dew_point_2m": 5, "precipitation": 0, "precipitation_probability": 0, "weather_code": 1, "cape": 0,
        "visibility": 24000, "cloud_cover_low": 10, "wind_speed_10m": 6, "wind_direction_10m": 90, "wind_gusts_10m": 9,
        "wind_speed_975hPa": 8, "wind_direction_975hPa": 100, "wind_speed_925hPa": 12, "wind_direction_925hPa": 110}


def payload(day: date, per_hour=None, days=1, drop=()):
    """Respuesta simulada de Open-Meteo: `days` días desde `day`; per_hour(fecha, hora) → cambios sobre GOOD."""
    times, cols = [], {k: [] for k in GOOD if k not in drop}
    for i in range(days):
        d = day + timedelta(days=i)
        for h in range(24):
            times.append(f"{d.isoformat()}T{h:02d}:00")
            vals = {**GOOD, **(per_hour(d, h) if per_hour else {})}
            for k in cols:
                cols[k].append(vals[k])
    dates = [(day + timedelta(days=i)).isoformat() for i in range(days)]
    return {"utc_offset_seconds": 0, "hourly": {"time": times, **cols},
            "daily": {"time": dates, "sunrise": [f"{d}T07:30" for d in dates], "sunset": [f"{d}T19:00" for d in dates]}}


TODAY = date(2030, 6, 10)
NOW = datetime(2030, 6, 10, 0, 0)


def days_of(raw, now=NOW, runways=(9, 27), minimums=MIN, days=7):
    return build_days(parse_forecast(raw), list(runways), minimums, now, days)


def hour_of(**changes):
    parsed = parse_forecast(payload(TODAY))
    h = {**parsed["hours"][12], **changes}
    return evaluate_hour(h, [9, 27], MIN)


# ---------- Reglas por hora ----------

def test_good_hour_is_go():
    r = hour_of()
    assert r["status"] == "go" and r["reason"] == "dentro de tus mínimos"


def test_gusts_over_limit_in_words():
    r = hour_of(gust_kt=24.0)
    assert r["status"] == "nogo" and "rachas de 24 kt" in r["reason"]


def test_crosswind_names_runway():
    r = hour_of(wind_kt=14.0, gust_kt=14.0, wind_dir=180.0)  # 14 kt de 180° sobre 09/27 → 14 kt cruzado
    assert r["status"] == "nogo" and r["reason"] == "cruzado 14 kt en pista 09"


def test_estimated_ceiling_from_dewpoint_spread():
    r = hour_of(cloud_low=80.0, temp_c=10.0, dew_c=8.0)  # ≈ 820 ft < 1500
    assert r["status"] == "nogo" and "techo estimado" in r["reason"]
    assert hour_of(cloud_low=20.0, temp_c=10.0, dew_c=8.0)["status"] == "go"  # poca nube: sin techo


def test_visibility_and_storm_and_rain():
    assert "visibilidad de 3000 m" in hour_of(visibility_m=3000.0)["reason"]
    assert hour_of(weather_code=95.0)["status"] == "nogo"
    assert hour_of(cape=1200.0)["status"] == "nogo"
    assert hour_of(cape=600.0)["status"] == "marginal"
    assert hour_of(precip_mm=3.0)["status"] == "nogo"


def test_missing_value_is_amber_never_green():
    r = hour_of(gust_kt=None)
    assert r["status"] == "marginal" and "rachas" in r["reason"] and "faltan" in r["reason"]
    assert hour_of(wind_2500_kt=None)["status"] == "marginal"
    assert hour_of(wind_kt=None)["status"] == "marginal"


def test_hour_without_any_data_is_unknown():
    empty = {k: None for k in parse_forecast(payload(TODAY))["hours"][0] if k != "time"}
    assert evaluate_hour({"time": NOW, **empty}, [9], MIN)["status"] == "unknown"


# ---------- Franjas y días ----------

def test_slots_only_between_sunrise_and_sunset_with_worst_hour():
    day = days_of(payload(TODAY, lambda d, h: {"wind_gusts_10m": 24} if h == 13 else {}))[0]
    assert [s["key"] for s in day["slots"]] == ["morning", "noon", "afternoon"]
    assert day["slots"][0]["from"] == "07:00" and day["slots"][2]["to"] == "19:00"
    morning, noon, afternoon = day["slots"]
    assert (morning["status"], noon["status"], afternoon["status"]) == ("go", "nogo", "go")
    assert noon["reason"].startswith("rachas de 24 kt") and noon["reason"].endswith("a las 13h")
    assert day["status"] == "go" and all(h["time"] >= "07:00" and h["time"] < "19:00" for h in day["hours"])


def test_today_skips_hours_already_gone():
    day = days_of(payload(TODAY), now=datetime(2030, 6, 10, 14, 30))[0]
    assert [s["key"] for s in day["slots"]] == ["noon", "afternoon"] and day["slots"][0]["from"] == "14:00"


def test_day_status_is_best_slot_and_seven_days():
    days = days_of(payload(TODAY, lambda d, h: {"wind_gusts_10m": 30} if d == TODAY + timedelta(days=2) else {}, days=7))
    assert len(days) == 7 and [d["status"] for d in days] == ["go", "go", "nogo", "go", "go", "go", "go"]
    assert days[2]["reason"].startswith("rachas de 30 kt")


def test_missing_columns_make_slots_amber():
    day = days_of(payload(TODAY, drop=("cloud_cover_low",)))[0]
    assert {s["status"] for s in day["slots"]} == {"marginal"}


def test_parse_rejects_garbage():
    for raw in (None, [], {}, {"hourly": {}}, {"hourly": {"time": "x"}}):
        with pytest.raises(ValueError):
            parse_forecast(raw)
    parsed = parse_forecast({"hourly": {"time": ["2030-06-10T07:00", "mal"], "wind_speed_10m": [float("nan")]}})
    assert len(parsed["hours"]) == 1 and parsed["hours"][0]["wind_kt"] is None


# ---------- API y herramientas, con la fuente simulada ----------

@pytest.fixture()
def home(client, monkeypatch):
    forecast_router._CACHE.clear()
    client.post("/api/aerodromes", json={"name": "Base", "code": "LEXX", "lat": 40.5, "lon": -3.5, "runways": "09/27", "is_home": True})
    return client


def fake_source(monkeypatch, per_hour=None, **kw):
    monkeypatch.setattr(forecast_router, "_fetch", lambda lat, lon: (parse_forecast(payload(date.today(), per_hour, days=7, **kw)), 0))


def call(client, tool, args=None):
    return client.post(f"/agent/v1/call/{tool}", json=args or {}, headers=H)


@pytest.fixture()
def on(monkeypatch):
    monkeypatch.setenv("BITACORA_AGENT_TOKEN", TOKEN)


def test_forecast_endpoint_and_errors(client, home, monkeypatch):
    fake_source(monkeypatch)
    body = home.get("/api/forecast").json()
    assert len(body["days"]) == 7 and body["aerodrome"]["code"] == "LEXX" and body["flight_days"] == []

    def boom(*a, **k):
        raise forecast_router.HTTPException(status_code=502, detail="Sin datos de previsión ahora mismo")
    monkeypatch.setattr(forecast_router, "_fetch", boom)
    r = home.get("/api/forecast")
    assert r.status_code == 502 and "Sin datos" in r.json()["detail"]


def test_forecast_needs_home_with_coordinates(client):
    assert client.get("/api/forecast").status_code == 404
    client.post("/api/aerodromes", json={"name": "Sin coordenadas", "is_home": True})
    assert client.get("/api/forecast").status_code == 422


def test_source_failure_is_502_and_cached_otherwise(home, monkeypatch):
    import httpx
    calls = []

    def get(url, **kw):
        calls.append(kw["params"])
        raise httpx.ConnectError("sin red")
    monkeypatch.setattr(forecast_router.httpx, "get", get)
    assert home.get("/api/forecast").status_code == 502
    assert calls[0]["wind_speed_unit"] == "kn" and calls[0]["latitude"] == 40.5


def test_flight_days_mark_list_unmark(home, monkeypatch):
    fake_source(monkeypatch)
    d = (date.today() + timedelta(days=3)).isoformat()
    assert home.put(f"/api/flight-days/{d}").status_code == 200
    assert home.put(f"/api/flight-days/{d}").status_code == 200  # idempotente
    assert home.get("/api/forecast").json()["flight_days"] == [d]
    assert home.put("/api/flight-days/2001-01-01").status_code == 422
    assert home.put("/api/flight-days/no-es-fecha").status_code == 422
    assert home.delete(f"/api/flight-days/{d}").status_code == 204
    assert home.get("/api/forecast").json()["flight_days"] == []


def test_tools_parte_y_mejores_franjas(home, on, monkeypatch):
    today = date.today()
    fake_source(monkeypatch, lambda d, h: {"wind_gusts_10m": 30} if d == today else {})
    r = call(home, "parte_vuelo", {"fecha": (today + timedelta(days=1)).isoformat()}).json()["result"]
    assert r["estado"] == "go" and r["franjas"][0]["franja"] == "Mañana" and "decisión" in r["aviso"]
    assert call(home, "parte_vuelo", {"fecha": (today + timedelta(days=9)).isoformat()}).status_code == 422
    best = call(home, "mejores_franjas", {"dias": 3}).json()["result"]
    assert best and all(f["estado"] == "go" for f in best) and best[0]["fecha"] == (today + timedelta(days=1)).isoformat()
    assert call(home, "mejores_franjas", {"dias": 8}).status_code == 422


def test_tool_marcar_dia_vuelo_with_preview(home, on):
    d = (date.today() + timedelta(days=2)).isoformat()
    v = home.post("/agent/v1/validate/marcar_dia_vuelo", json={"fecha": d}, headers=H).json()
    assert v["write"] and "Marcará" in v["preview"]
    assert call(home, "marcar_dia_vuelo", {"fecha": d}).json()["result"]["fecha"] == d
    assert "ya está marcado" in home.post("/agent/v1/validate/marcar_dia_vuelo", json={"fecha": d}, headers=H).json()["preview"]
    assert call(home, "marcar_dia_vuelo", {"fecha": "2001-01-01"}).status_code == 422


def _mark_tomorrow():
    with SessionLocal() as db:
        db.add(models.FlightDay(date=date.today() + timedelta(days=1)))
        db.commit()


def test_aviso_victor_when_all_slots_red(home, on, monkeypatch):
    tomorrow = date.today() + timedelta(days=1)
    fake_source(monkeypatch, lambda d, h: {"wind_gusts_10m": 28} if d == tomorrow else {})
    _mark_tomorrow()
    av = [a for a in call(home, "avisos").json()["result"] if a["clave"].startswith("vuelo-")]
    assert len(av) == 1 and av[0]["nivel"] == "urgente" and av[0]["texto"].startswith("Mañana pinta mal para volar: rachas de 28 kt")


def test_no_aviso_if_some_slot_ok_unmarked_or_no_data(home, on, monkeypatch):
    tomorrow = date.today() + timedelta(days=1)
    fake_source(monkeypatch, lambda d, h: {"wind_gusts_10m": 28} if d == tomorrow and h < 12 else {})
    assert not [a for a in call(home, "avisos").json()["result"] if a["clave"].startswith("vuelo-")]  # sin marcar
    _mark_tomorrow()
    assert not [a for a in call(home, "avisos").json()["result"] if a["clave"].startswith("vuelo-")]  # queda una franja buena

    def boom(*a, **k):
        raise forecast_router.HTTPException(status_code=502, detail="x")
    monkeypatch.setattr(forecast_router, "_fetch", boom)
    r = call(home, "avisos")
    assert r.status_code == 200 and not [a for a in r.json()["result"] if a["clave"].startswith("vuelo-")]
