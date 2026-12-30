import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

PASSENGER_ID = "dd7dfe72-6c7e-494c-9a21-bafa069b1cf0"
DRIVER_EMAIL = "chofer@lolo.mx"
DRIVER_PW = "1234"
ADMIN_EMAIL = "admin@lolo.mx"
ADMIN_PW = "admin123"


def test_quote():
    r = client.post("/api/rides/quote", json={
        "origin": {"lat": 20.5887, "lng": -100.3899},
        "destination": {"lat": 20.60, "lng": -100.38},
    })
    assert r.status_code == 200
    data = r.json()
    assert data["express_fare"] > 0
    assert data["economico_fare"] < data["express_fare"]


def test_driver_login():
    r = client.post("/api/drivers/login", json={
        "email": DRIVER_EMAIL, "password": DRIVER_PW
    })
    assert r.status_code == 200
    d = r.json()
    assert "driver_id" in d and "token" in d


def test_full_cycle():
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
    })
    assert r.status_code == 200
    ride_id = r.json()["ride_id"]
    ride_pin = r.json()["ride_pin"]

    d = client.post("/api/drivers/login", json={
        "email": DRIVER_EMAIL, "password": DRIVER_PW
    }).json()
    driver_id = d["driver_id"]

    # 1. Chauffeur accepte -> driver_proposed
    r = client.post(f"/api/rides/driver/{ride_id}/accept", json={"driver_id": driver_id})
    assert r.status_code == 200, f"accept failed: {r.text}"
    assert r.json()["status"] == "driver_proposed"

    # 2. Passager accepte le chauffeur -> conductor_asignado
    r = client.post(f"/api/rides/{ride_id}/accept-driver")
    assert r.status_code == 200, f"accept-driver failed: {r.text}"
    assert r.json()["status"] == "conductor_asignado"

    # 3. Workflow chauffeur
    steps = [
        ("en_route", "en_camino"),
        ("arrived", "llegado"),
        ("board", "pasajero_abordo"),
        ("start_trip", "viaje_iniciado"),
        ("finish_trip", "finalizado"),
        ("confirm_payment", "pagado"),
    ]
    for step, expected in steps:
        payload = {"driver_id": driver_id}
        if step == "board":
            payload["pin"] = ride_pin
        r = client.post(f"/api/rides/driver/{ride_id}/{step}", json=payload)
        assert r.status_code == 200, f"{step} failed: {r.text}"
        assert r.json()["status"] == expected

    state = client.get(f"/api/rides/{ride_id}/state").json()
    assert state["status"] == "pagado"


def test_double_accept_blocked():
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
    })
    ride_id = r.json()["ride_id"]
    d = client.post("/api/drivers/login", json={
        "email": DRIVER_EMAIL, "password": DRIVER_PW
    }).json()
    driver_id = d["driver_id"]

    r1 = client.post(f"/api/rides/driver/{ride_id}/accept", json={"driver_id": driver_id})
    assert r1.status_code == 200

    r2 = client.post(f"/api/rides/driver/{ride_id}/accept", json={"driver_id": driver_id})
    assert r2.status_code in (400, 409), f"devrait bloquer, recu {r2.status_code}"


def test_admin_login_and_protection():
    r = client.post("/api/admin/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    assert r.status_code == 200
    token = r.json()["token"]

    r_noauth = client.get("/api/admin/kpis")
    assert r_noauth.status_code == 401

    r_auth = client.get("/api/admin/kpis", headers={"Authorization": f"Bearer {token}"})
    assert r_auth.status_code == 200
    assert r_auth.json()["total_rides"] >= 0