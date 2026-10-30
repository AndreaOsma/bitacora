"""Coste de la hora: cada vuelo crea (y mantiene) su gasto según el precio por hora del avión."""


def _aircraft(client, rate=None, reg="EC-COS"):
    body = {"registration": reg, "model": "Tecnam P92"}
    if rate is not None:
        body["hourly_rate_eur"] = rate
    return client.post("/api/aircraft", json=body).json()


def _flight(client, aircraft_id, minutes=90, **extra):
    return client.post("/api/flights", json={"date": "2026-10-19", "aircraft_id": aircraft_id, "duration_min": minutes, **extra})


def _expenses(client):
    return client.get("/api/expenses").json()


def test_flight_creates_expense_from_hourly_rate(client):
    ac = _aircraft(client, rate=120)
    f = _flight(client, ac["id"], 90).json()
    assert f["charged_eur"] == 180 and f["expense_id"]
    [e] = [x for x in _expenses(client) if x["flight_id"] == f["id"]]
    assert e["amount_eur"] == 180 and e["minutes"] == 90 and e["category"] == "flight" and "EC-COS" in e["concept"]


def test_editing_flight_updates_its_expense_and_deleting_removes_it(client):
    ac = _aircraft(client, rate=100)
    f = _flight(client, ac["id"], 60).json()
    body = {"date": "2026-10-20", "aircraft_id": ac["id"], "duration_min": 30}
    up = client.put(f"/api/flights/{f['id']}", json=body).json()
    assert up["charged_eur"] == 50
    [e] = [x for x in _expenses(client) if x["flight_id"] == f["id"]]
    assert e["date"] == "2026-10-20" and e["amount_eur"] == 50
    assert client.delete(f"/api/flights/{f['id']}").status_code == 204
    assert not [x for x in _expenses(client) if x["flight_id"] == f["id"]]


def test_manual_cost_and_zero_cost(client):
    ac = _aircraft(client, rate=100)
    f = _flight(client, ac["id"], 60, cost_eur=75.5).json()
    assert f["cost_eur"] == 75.5 and f["charged_eur"] == 75.5
    free = _flight(client, ac["id"], 60, cost_eur=0).json()  # bono: sin gasto
    assert free["charged_eur"] is None and not [x for x in _expenses(client) if x["flight_id"] == free["id"]]


def test_no_rate_no_expense(client):
    ac = _aircraft(client)
    f = _flight(client, ac["id"], 60).json()
    assert f["charged_eur"] is None
    assert not [x for x in _expenses(client) if x["flight_id"] == f["id"]]


def test_cost_validation(client):
    ac = _aircraft(client, rate=100)
    assert _flight(client, ac["id"], 60, cost_eur=-1).status_code == 422
    assert client.post("/api/aircraft", json={"registration": "EC-NEG", "hourly_rate_eur": -5}).status_code == 422
