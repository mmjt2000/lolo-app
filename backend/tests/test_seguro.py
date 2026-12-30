import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

PASSENGER_ID = "dd7dfe72-6c7e-494c-9a21-bafa069b1cf0"
INES_EMAIL = "ines@gmail.com"
PEDRO_EMAIL = "chofer@lolo.mx"
DRIVER_PW = "1234"


def test_ride_pin_generated():
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
    })
    assert r.status_code == 200
    data = r.json()
    assert "ride_pin" in data
    assert len(data["ride_pin"]) == 4
    assert data["ride_pin"].isdigit()
    print(f"PIN genere: {data['ride_pin']}")


def test_female_only_filter():
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
        "driver_gender_required": "F",
    })
    assert r.status_code == 200
    ride_id = r.json()["ride_id"]

    ines = client.post("/api/drivers/login", json={"email": INES_EMAIL, "password": DRIVER_PW}).json()
    r_ines = client.get(f"/api/rides/pending?driver_id={ines['driver_id']}")
    assert r_ines.status_code == 200
    ines_rides = [x["ride_id"] for x in r_ines.json()]
    assert ride_id in ines_rides, "Ines (F) doit voir la course"

    pedro = client.post("/api/drivers/login", json={"email": PEDRO_EMAIL, "password": DRIVER_PW}).json()
    r_pedro = client.get(f"/api/rides/pending?driver_id={pedro['driver_id']}")
    assert r_pedro.status_code == 200
    pedro_rides = [x["ride_id"] for x in r_pedro.json()]
    assert ride_id not in pedro_rides, "Pedro (M) ne doit PAS voir la course"


def test_sos_accepts_audio():
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
    })
    ride_id = r.json()["ride_id"]

    r_sos = client.post(f"/api/rides/{ride_id}/sos", json={
        "lat": 20.59, "lng": -100.39,
        "message": "Test SOS audio",
        "audio_base64": "dGVzdA=="
    })
    assert r_sos.status_code == 200
    assert r_sos.json()["ok"] is True

def test_board_requires_correct_pin():
    # Creer une course
    r = client.post("/api/rides/", json={
        "passenger_id": PASSENGER_ID,
        "origin": {"lat": 20.59, "lng": -100.39},
        "destination": {"lat": 20.60, "lng": -100.38},
        "trip_type": "express",
    })
    ride_id = r.json()["ride_id"]
    pin = r.json()["ride_pin"]

    # Login chauffeur
    driver = client.post("/api/drivers/login", json={"email": "ines@gmail.com", "password": "1234"}).json()
    driver_id = driver["driver_id"]

    # Accepter + passager accepte + rouler jusqu'a llegado
    client.post(f"/api/rides/driver/{ride_id}/accept", json={"driver_id": driver_id})
    client.post(f"/api/rides/{ride_id}/accept-driver")
    client.post(f"/api/rides/driver/{ride_id}/en_route", json={"driver_id": driver_id})
    client.post(f"/api/rides/driver/{ride_id}/arrived", json={"driver_id": driver_id})

    # Board avec mauvais PIN -> 403
    r_bad = client.post(f"/api/rides/driver/{ride_id}/board", json={"driver_id": driver_id, "pin": "0000"})
    assert r_bad.status_code == 403, f"Attendu 403, recu {r_bad.status_code}"

    # Board sans PIN -> 400
    r_nopin = client.post(f"/api/rides/driver/{ride_id}/board", json={"driver_id": driver_id})
    assert r_nopin.status_code == 400

    # Board avec bon PIN -> 200
    r_ok = client.post(f"/api/rides/driver/{ride_id}/board", json={"driver_id": driver_id, "pin": pin})
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "pasajero_abordo"

