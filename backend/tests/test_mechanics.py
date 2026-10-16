from datetime import date, timedelta

from app.routers.mechanics import _add_months


def _aircraft(client, **over):
    payload = {"registration": "EC-MEC", "hours_offset_min": 600}  # 10 h previas
    payload.update(over)
    return client.post("/api/aircraft", json=payload).json()


def _flight(client, aircraft_id, minutes=60, **over):
    payload = {"date": date.today().isoformat(), "duration_min": minutes, "aircraft_id": aircraft_id}
    payload.update(over)
    return client.post("/api/flights", json=payload)


def test_checklist_pack_creates_all_phases_once(client):
    created = client.post("/api/checklists/pack").json()
    phases = [c["phase"] for c in created]
    assert "before_takeoff" in phases and "emergency" in phases and len(phases) == len(set(phases))
    # Segunda vez no duplica.
    assert client.post("/api/checklists/pack").json() == []
    # Se devuelven en orden de cabina.
    listed = [c["phase"] for c in client.get("/api/checklists").json()]
    assert listed.index("preflight") < listed.index("before_takeoff") < listed.index("shutdown")


def test_checklist_pack_per_aircraft(client):
    ac = _aircraft(client)
    client.post("/api/checklists/pack")
    created = client.post(f"/api/checklists/pack?aircraft_id={ac['id']}").json()
    assert created and all(c["aircraft_id"] == ac["id"] for c in created)


def test_checklist_rejects_unknown_phase(client):
    resp = client.post("/api/checklists", json={"name": "X", "phase": "loop", "sections": []})
    assert resp.status_code == 422


def test_aircraft_hours_include_offset_and_flights(client):
    ac = _aircraft(client)
    _flight(client, ac["id"], 90)
    summary = client.get(f"/api/mechanics/summary/{ac['id']}").json()
    assert summary["minutes"] == 600 + 90


def test_maintenance_by_hours_and_months(client):
    ac = _aircraft(client)  # 10 h
    item = client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Aceite", "interval_hours": 12, "last_done_hours": 2,
    }).json()
    assert item["due_hours"] == 14 and item["hours_left"] == 4 and item["status"] == "soon"
    _flight(client, ac["id"], 300)  # +5 h → 15 h
    summary = client.get(f"/api/mechanics/summary/{ac['id']}").json()
    assert summary["maintenance"][0]["status"] == "overdue"

    old = (date.today() - timedelta(days=400)).isoformat()
    yearly = client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Anual", "interval_months": 12, "last_done_on": old,
    }).json()
    assert yearly["status"] == "overdue" and yearly["days_left"] < 0


def test_maintenance_without_interval_is_saved_as_unknown(client):
    # Las sugerencias "según manual" no traen intervalo: se guardan y quedan pendientes de completar.
    ac = _aircraft(client)
    resp = client.post("/api/mechanics/maintenance", json={"aircraft_id": ac["id"], "title": "Revisión de bujías"})
    assert resp.status_code == 201 and resp.json()["status"] == "unknown"


def test_mark_done_resets_counter(client):
    ac = _aircraft(client)
    item = client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Aceite", "interval_hours": 50, "interval_months": 12,
        "last_done_hours": 0, "last_done_on": (date.today() - timedelta(days=500)).isoformat(),
    }).json()
    assert item["status"] == "overdue"
    done = client.post(f"/api/mechanics/maintenance/{item['id']}/done").json()
    assert done["last_done_hours"] == 10 and done["status"] == "ok"


def test_squawks_and_go_nogo_aircraft_check(client):
    ac = _aircraft(client)
    _flight(client, ac["id"])
    sq = client.post("/api/mechanics/squawks", json={
        "aircraft_id": ac["id"], "reported_on": date.today().isoformat(),
        "description": "Neumático de morro con corte", "severity": "grounding",
    }).json()
    summary = client.get(f"/api/mechanics/summary/{ac['id']}").json()
    assert summary["check"]["status"] == "nogo" and "No apta" in summary["check"]["detail"]

    # Resolver la incidencia la deja en verde.
    client.put(f"/api/mechanics/squawks/{sq['id']}", json={**{k: sq[k] for k in ("aircraft_id", "reported_on", "description", "severity")}, "resolved_on": date.today().isoformat(), "resolution": "Cambiado"})
    assert client.get(f"/api/mechanics/summary/{ac['id']}").json()["check"]["status"] == "go"


def test_squawk_resolution_cannot_precede_report(client):
    ac = _aircraft(client)
    resp = client.post("/api/mechanics/squawks", json={
        "aircraft_id": ac["id"], "reported_on": date.today().isoformat(), "description": "Fuga",
        "resolved_on": (date.today() - timedelta(days=1)).isoformat(),
    })
    assert resp.status_code == 422


def test_add_months_clamps_day():
    assert _add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert _add_months(date(2026, 11, 15), 3) == date(2027, 2, 15)


def test_engine_limits_on_aircraft(client):
    ac = _aircraft(client, engine_limits=[{"name": "Temp. aceite", "value": "según manual"}])
    assert ac["engine_limits"][0]["name"] == "Temp. aceite"


def test_backup_includes_mechanics(client):
    ac = _aircraft(client)
    client.post("/api/mechanics/squawks", json={"aircraft_id": ac["id"], "reported_on": date.today().isoformat(), "description": "Ruido en frenos"})
    bundle = client.get("/api/backup").json()
    assert len(bundle["tables"]["squawks"]) == 1
    resp = client.post("/api/backup/restore", files={"file": ("b.json", client.get("/api/backup").content, "application/json")})
    assert resp.status_code == 200
    assert client.get(f"/api/mechanics/summary/{ac['id']}").json()["squawks"][0]["description"] == "Ruido en frenos"


def test_twin_maps_squawks_and_maintenance_to_parts(client):
    from app.twin import part_for

    assert part_for("Muesca en una pala de la hélice") == "propeller"
    assert part_for("Pérdida de aceite en el cárter") == "engine"
    assert part_for("Freno izquierdo esponjoso") == "gear"
    assert part_for("El anemómetro marca de menos") == "instruments"
    assert part_for("Algo raro") is None

    ac = _aircraft(client, hours_offset_min=6000)  # 100 h
    client.post("/api/mechanics/squawks", json={
        "aircraft_id": ac["id"], "reported_on": date.today().isoformat(),
        "description": "Muesca en una pala de la hélice", "severity": "grounding",
    })
    client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Cambio de aceite y filtro", "interval_hours": 50,
        "last_done_hours": 40, "interval_months": None, "last_done_on": None, "notes": "",
    })
    twin = client.get(f"/api/mechanics/twin/{ac['id']}").json()
    parts = {c["id"]: c for c in twin["components"]}
    assert parts["propeller"]["status"] == "danger" and parts["propeller"]["topic"] == "propeller"
    assert parts["engine"]["status"] == "warn" and "aceite" in parts["engine"]["items"][0]["text"]
    assert parts["gear"]["status"] == "ok"
    assert client.get("/api/mechanics/twin/999999").status_code == 404


def test_engine_twin_maps_to_rotax_parts(client):
    from app.twin import engine_part_for

    assert engine_part_for("Sincronización de carburadores") == "carbs"
    assert engine_part_for("Caída de rpm excesiva en la prueba de magnetos") == "ignition"
    assert engine_part_for("Revisar la reductora") == "gearbox"
    assert engine_part_for("Cambio de aceite y filtro") == "oil"
    ac = _aircraft(client, registration="EC-ROT")
    client.post("/api/mechanics/squawks", json={
        "aircraft_id": ac["id"], "reported_on": date.today().isoformat(),
        "description": "Ralentí irregular, revisar carburador izquierdo", "severity": "limiting",
    })
    eng = client.get(f"/api/mechanics/twin/{ac['id']}/engine").json()
    assert eng["kind"] == "rotax912" and eng["parts"]["carbs"]["status"] == "warn"



import pytest  # noqa: E402

from app.twin import engine_part_for, part_for  # noqa: E402

# Frases reales que el emparejamiento por subcadenas asignaba mal.
PLANE_CASES = [
    ("Palanca de gases dura", "engine"),            # no a la hélice por "pala"
    ("Repaso general de la cabina", "airframe"),    # no a la hélice por "paso"
    ("Borde de ataque abollado", "wings"),
    ("Freno hidráulico pierde líquido", "gear"),
    ("Cojinete de rueda con holgura", "gear"),
    ("Hielo en el parabrisas", "airframe"),
    ("Testigo de carga encendido", "electrical"),   # no al motor por "encendido"
    ("Motor de arranque lento", "electrical"),      # gana la frase más larga
    ("Fuga en un manguito del radiador", "engine"),
    ("Inspección periódica (100 h / anual)", None), # general: sin pieza
]


@pytest.mark.parametrize("text,expected", PLANE_CASES)
def test_part_for_whole_words(text, expected):
    assert part_for(text) == expected


ENGINE_CASES = [
    ("Borde de ataque abollado", None),             # "taque" no está en "ataque"
    ("Testigo de carga encendido", "electrical"),
    ("Pérdida de aceite en el cárter", "oil"),
    ("Grieta en el cárter", "crankcase"),
    ("Fuga en un manguito", "cooling"),
    ("Taqué hidráulico ruidoso", "valvetrain"),
]


@pytest.mark.parametrize("text,expected", ENGINE_CASES)
def test_engine_part_for_whole_words(text, expected):
    assert engine_part_for(text) == expected


def _squawk(client, ac_id, text, severity="limiting", component=None):
    payload = {"aircraft_id": ac_id, "reported_on": date.today().isoformat(), "description": text, "severity": severity}
    if component is not None:
        payload["component"] = component
    return client.post("/api/mechanics/squawks", json=payload)


def test_engine_twin_ignores_non_engine_squawks(client):
    ac = _aircraft(client, registration="EC-ENG")
    _squawk(client, ac["id"], "Freno hidráulico pierde líquido")
    _squawk(client, ac["id"], "Borde de ataque abollado")
    _squawk(client, ac["id"], "Cojinete de rueda con holgura")
    assert client.get(f"/api/mechanics/twin/{ac['id']}/engine").json()["parts"] == {}
    parts = {c["id"]: c["status"] for c in client.get(f"/api/mechanics/twin/{ac['id']}").json()["components"]}
    assert parts["gear"] == "warn" and parts["wings"] == "warn" and parts["engine"] == "ok"


def test_explicit_component_wins(client):
    ac = _aircraft(client, registration="EC-CMP")
    # El texto sugeriría hélice, pero el usuario dice que es del tren.
    assert _squawk(client, ac["id"], "Ruido raro al rodar", component="gear").status_code == 201
    # Pieza concreta del Rotax.
    _squawk(client, ac["id"], "Algo no va bien", severity="grounding", component="engine.ignition")
    twin = {c["id"]: c["status"] for c in client.get(f"/api/mechanics/twin/{ac['id']}").json()["components"]}
    assert twin["gear"] == "warn" and twin["engine"] == "danger"
    eng = client.get(f"/api/mechanics/twin/{ac['id']}/engine").json()["parts"]
    assert eng["ignition"]["status"] == "danger"
    assert _squawk(client, ac["id"], "x" * 5, component="nave.espacial").status_code == 422


def test_engine_twin_includes_starter_and_time_left(client):
    ac = _aircraft(client, registration="EC-STR")
    _squawk(client, ac["id"], "Motor de arranque lento")
    client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Cambio de aceite y filtro", "interval_hours": 12, "last_done_hours": 0,
    })
    eng = client.get(f"/api/mechanics/twin/{ac['id']}/engine").json()["parts"]
    assert eng["electrical"]["status"] == "warn"
    assert "restantes" in eng["oil"]["items"][0]["text"]


def test_component_options_endpoint(client):
    opts = client.get("/api/mechanics/components").json()
    ids = {o["id"] for o in opts}
    assert {"gear", "engine", "engine.oil", "engine.crankcase"} <= ids


# ---------- Fase 2: pasadas de checklist, intervenciones, plan por motor ----------

def _checklist(client, aircraft_id=None):
    return client.post("/api/checklists", json={
        "name": "Prevuelo", "phase": "preflight", "aircraft_id": aircraft_id,
        "sections": [{"title": "Exterior", "items": [{"label": "Neumático de morro", "check": "Presión"}, {"label": "Aceite", "check": "Nivel"}]}],
    }).json()


def test_checklist_run_failures_create_squawks(client):
    ac = _aircraft(client, registration="EC-RUN")
    cl = _checklist(client)
    run = client.post("/api/mechanics/checklist-runs", json={
        "checklist_id": cl["id"], "aircraft_id": ac["id"],
        "results": [
            {"section": "Exterior", "label": "Neumático de morro", "check": "Presión", "ok": False, "note": "Bajo de presión", "severity": "grounding"},
            {"section": "Exterior", "label": "Aceite", "check": "Nivel", "ok": True},
        ],
    }).json()
    assert run["failed"] == 1 and run["squawks_created"] == 1 and run["phase"] == "preflight"
    sq = client.get(f"/api/mechanics/summary/{ac['id']}").json()["squawks"][0]
    assert "Neumático de morro" in sq["description"] and sq["severity"] == "grounding" and sq["component"] == "gear"
    twin = {c["id"]: c["status"] for c in client.get(f"/api/mechanics/twin/{ac['id']}").json()["components"]}
    assert twin["gear"] == "danger"
    assert client.get(f"/api/mechanics/summary/{ac['id']}").json()["runs"][0]["id"] == run["id"]


def test_checklist_run_without_aircraft_creates_no_squawks(client):
    cl = _checklist(client)
    run = client.post("/api/mechanics/checklist-runs", json={
        "checklist_id": cl["id"], "results": [{"label": "Aceite", "ok": False}],
    }).json()
    assert run["failed"] == 1 and run["squawks_created"] == 0


def test_checklist_run_links_to_flight(client):
    ac = _aircraft(client, registration="EC-LNK")
    cl = _checklist(client, ac["id"])
    run = client.post("/api/mechanics/checklist-runs", json={"checklist_id": cl["id"], "results": [{"label": "Aceite", "ok": True}]}).json()
    assert run["aircraft_id"] == ac["id"]  # hereda el avión de la checklist
    flight = _flight(client, ac["id"]).json()
    assert client.patch(f"/api/mechanics/checklist-runs/{run['id']}", json={"flight_id": flight["id"]}).json()["flight_id"] == flight["id"]
    assert len(client.get(f"/api/mechanics/checklist-runs?flight_id={flight['id']}").json()) == 1


def test_service_record_resets_task_and_adds_expense(client):
    ac = _aircraft(client, registration="EC-SRV")  # 10 h
    item = client.post("/api/mechanics/maintenance", json={
        "aircraft_id": ac["id"], "title": "Cambio de aceite y filtro", "interval_hours": 8, "last_done_hours": 0,
    }).json()
    assert item["status"] == "overdue"
    rec = client.post("/api/mechanics/services", json={
        "aircraft_id": ac["id"], "date": date.today().isoformat(), "title": "Cambio de aceite", "parts": "Aceite 3 l, filtro",
        "performed_by": "Escuela", "cost_eur": 85.5, "maintenance_id": item["id"], "add_expense": True,
    }).json()
    assert rec["hours"] == 10 and rec["expense_id"]
    summary = client.get(f"/api/mechanics/summary/{ac['id']}").json()
    assert summary["maintenance"][0]["status"] == "ok" and summary["services"][0]["title"] == "Cambio de aceite"
    expenses = client.get("/api/expenses").json()
    assert any(e["amount_eur"] == 85.5 and "EC-SRV" in e["concept"] for e in expenses)
    # Editar no duplica el gasto.
    client.put(f"/api/mechanics/services/{rec['id']}", json={**{k: rec[k] for k in ("aircraft_id", "date", "title", "parts", "performed_by", "cost_eur", "maintenance_id")}, "add_expense": True})
    assert sum(1 for e in client.get("/api/expenses").json() if e["amount_eur"] == 85.5) == 1


def test_mark_done_with_record(client):
    ac = _aircraft(client, registration="EC-DON")
    item = client.post("/api/mechanics/maintenance", json={"aircraft_id": ac["id"], "title": "Revisión de bujías", "interval_hours": 100, "component": "engine.ignition"}).json()
    client.post(f"/api/mechanics/maintenance/{item['id']}/done", json={"record": True, "service": {"performed_by": "Mecánico", "cost_eur": 40}})
    rec = client.get(f"/api/mechanics/summary/{ac['id']}").json()["services"][0]
    assert rec["maintenance_id"] == item["id"] and rec["component"] == "engine.ignition" and rec["expense_id"] is None
    # Sin cuerpo sigue funcionando como antes.
    assert client.post(f"/api/mechanics/maintenance/{item['id']}/done").status_code == 200


def test_resolve_squawk_with_record(client):
    ac = _aircraft(client, registration="EC-RES")
    sq = client.post("/api/mechanics/squawks", json={"aircraft_id": ac["id"], "reported_on": date.today().isoformat(), "description": "Freno izquierdo esponjoso", "severity": "limiting"}).json()
    out = client.post(f"/api/mechanics/squawks/{sq['id']}/resolve", json={
        "resolved_on": date.today().isoformat(), "resolution": "Purgado", "record": True, "service": {"cost_eur": 30, "add_expense": True},
    }).json()
    assert out["resolved_on"] and out["service_id"]
    rec = client.get(f"/api/mechanics/summary/{ac['id']}").json()["services"][0]
    assert rec["component"] == "gear" and rec["description"] == "Purgado" and rec["expense_id"]


def test_suggestions_by_engine_and_apply(client):
    ac = _aircraft(client, registration="EC-914", engine="Rotax 914 UL")
    sug = client.get(f"/api/mechanics/suggestions?aircraft_id={ac['id']}").json()
    titles = [i["title"] for i in sug["items"]]
    assert sug["kind"] == "rotax914" and "Revisión del turbo y la wastegate" in titles
    added = client.post("/api/mechanics/maintenance/from-suggestions", json={"aircraft_id": ac["id"], "titles": titles}).json()
    assert len(added) == len(titles)
    oil = next(a for a in added if a["title"] == "Cambio de aceite y filtro")
    assert oil["component"] == "engine.oil" and oil["interval_hours"] == 100
    # Reaplicar no duplica y queda marcado como presente.
    assert client.post("/api/mechanics/maintenance/from-suggestions", json={"aircraft_id": ac["id"], "titles": titles}).json() == []
    assert all(i["present"] for i in client.get(f"/api/mechanics/suggestions?aircraft_id={ac['id']}").json()["items"])
    plain = _aircraft(client, registration="EC-GEN", engine="Jabiru 2200")
    assert client.get(f"/api/mechanics/suggestions?aircraft_id={plain['id']}").json()["kind"] == "generic"


def test_aircraft_documents_in_airworthiness(client):
    ac = _aircraft(client, registration="EC-DOC")
    old = (date.today() - timedelta(days=1)).isoformat()
    assert client.post("/api/documents", json={"kind": "insurance", "title": "Seguro EC-DOC", "expires_on": old, "aircraft_id": ac["id"]}).status_code == 201
    check = client.get(f"/api/mechanics/summary/{ac['id']}").json()["check"]
    assert check["status"] == "nogo" and "Seguro EC-DOC" in check["detail"]
    assert client.post("/api/documents", json={"kind": "insurance", "title": "X", "aircraft_id": 99999}).status_code == 404


# ---------- Fase 3: lecturas de motor, vida limitada, forma del avión ----------

from app import engine  # noqa: E402

LIMITS = [
    {"name": "Temp. aceite", "value": "50–130 °C", "param": "oil_temp", "min": 50, "max": 130},
    {"name": "Caída por circuito", "value": "máx. 300", "param": "drop_a", "max": 300},
    {"name": "Diferencia", "value": "máx. 115", "param": "drop_diff", "max": 115},
    {"name": "Solo texto", "value": "ver manual"},
]


def test_engine_validate_rejects_typos_and_unknown_keys():
    assert engine.validate({"oil_temp": "95", "cht": None}) == {"oil_temp": 95.0}
    assert engine.validate({}) is None
    with pytest.raises(ValueError):
        engine.validate({"oil_temp": 900})
    with pytest.raises(ValueError):
        engine.validate({"warp_drive": 1})


def test_engine_alerts_against_limits():
    assert engine.alerts({"oil_temp": 95, "drop_a": 120, "drop_b": 100}, LIMITS) == []
    texts = [a["text"] for a in engine.alerts({"oil_temp": 140, "drop_a": 350, "drop_b": 100}, LIMITS)]
    assert any("Temperatura de aceite" in t and "máximo" in t for t in texts)
    assert any("circuito A" in t for t in texts)
    assert any("Diferencia entre circuitos" in t for t in texts)
    # Caída cero en la prueba: aviso aunque el manual no lo diga.
    zero = engine.alerts({"runup_rpm": 4000, "drop_a": 0, "drop_b": 90}, [])
    assert len(zero) == 1 and zero[0]["param"] == "drop_a" and "corta de verdad" in zero[0]["text"]


def test_flight_engine_data_alerts_and_trends(client):
    ac = _aircraft(client, registration="EC-OIL", engine_limits=LIMITS)
    ok = _flight(client, ac["id"], engine_data={"oil_temp": 95, "oil_press": 3.5}).json()
    assert ok["engine_data"] == {"oil_temp": 95.0, "oil_press": 3.5} and ok["engine_alerts"] == []
    hot = _flight(client, ac["id"], engine_data={"oil_temp": 140}).json()
    assert hot["engine_alerts"] and hot["engine_alerts"][0]["param"] == "oil_temp"
    assert _flight(client, ac["id"], engine_data={"oil_temp": 999}).status_code == 422
    trends = client.get(f"/api/mechanics/engine-trends/{ac['id']}").json()
    oil = next(s for s in trends["series"] if s["param"] == "oil_temp")
    assert [p["value"] for p in oil["points"]] == [95, 140] and oil["max"] == 130
    assert trends["alerts"][0]["flight_id"] == hot["id"]


def test_engine_limit_validation(client):
    bad = {"registration": "EC-BAD", "engine_limits": [{"name": "X", "value": "y", "param": "oil_temp", "min": 10, "max": 5}]}
    assert client.post("/api/aircraft", json=bad).status_code == 422
    bad["engine_limits"][0] = {"name": "X", "value": "y", "param": "flux"}
    assert client.post("/api/aircraft", json=bad).status_code == 422


def test_life_limited_parts_from_plan_and_in_twin(client):
    ac = _aircraft(client, registration="EC-LIF", engine="Rotax 912 ULS", hours_offset_min=60 * 990)
    sug = client.get(f"/api/mechanics/suggestions?aircraft_id={ac['id']}").json()["items"]
    life = [i for i in sug if i["kind"] == "life"]
    assert any(i["title"] == "TBO del motor" for i in life) and all(i["interval_hours"] is None for i in life)
    added = client.post("/api/mechanics/maintenance/from-suggestions", json={"aircraft_id": ac["id"], "titles": ["TBO del motor"]}).json()
    assert added[0]["kind"] == "life"
    # Con su vida apuntada (dato del manual) y casi agotada, sale en el gemelo como fin de vida.
    item = added[0]
    client.put(f"/api/mechanics/maintenance/{item['id']}", json={**{k: item[k] for k in ("aircraft_id", "title", "kind", "component", "notes")},
               "interval_hours": 1000, "last_done_hours": 0, "interval_months": None, "last_done_on": None})
    engine_part = next(c for c in client.get(f"/api/mechanics/twin/{ac['id']}").json()["components"] if c["id"] == "engine")
    assert engine_part["status"] == "info" and "Fin de vida pronto: TBO del motor" in engine_part["items"][0]["text"]


def test_aircraft_shape(client):
    ac = _aircraft(client, registration="EC-LOW", wing_position="low", gear_type="taildragger")
    assert ac["wing_position"] == "low" and ac["gear_type"] == "taildragger"
    assert client.post("/api/aircraft", json={"registration": "EC-MID", "wing_position": "mid"}).status_code == 422



def test_drop_limit_applies_to_both_circuits():
    limits = [{"name": "Caída", "value": "máx 300", "param": "drop", "max": 300}]
    texts = [a["text"] for a in engine.alerts({"drop_a": 120, "drop_b": 320}, limits)]
    assert len(texts) == 1 and "circuito B" in texts[0]
