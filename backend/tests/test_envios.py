import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

SENDER_ID = "dd7dfe72-6c7e-494c-9a21-bafa069b1cf0"
DRIVER_ID = "20975908-2755-400a-b6bf-ab92d08a7d84"  # Ines


def test_envio_quote():
    r = client.post("/api/envios/quote", json={
        "sender_id": SENDER_ID,
        "pickup_address": "Calle 1",
        "dropoff_address": "Calle 2",
        "weight_kg": 2.0
    })
    assert r.status_code == 200
    data = r.json()
    # 40 + (2.0 * 15) = 70
    assert data["estimated_price"] == 70.0
    assert data["currency"] == "MXN"


def test_envio_full_cycle():
    # 1. Creer
    r = client.post("/api/envios/", json={
        "sender_id": SENDER_ID,
        "pickup_address": "Calle 1, Centro",
        "dropoff_address": "Calle 2, Norte",
        "package_desc": "Documentos",
        "weight_kg": 0.5
    })
    assert r.status_code == 200
    envio_id = r.json()["envio_id"]
    pin = r.json()["delivery_pin"]
    assert len(pin) == 4
    assert pin.isdigit()

    # 2. Pending
    r_pend = client.get("/api/envios/pending")
    assert r_pend.status_code == 200

    # 3. Accepter
    r_acc = client.post(f"/api/envios/{envio_id}/accept", json={"driver_id": DRIVER_ID})
    assert r_acc.status_code == 200
    assert r_acc.json()["status"] == "driver_assigned"

    # 4. Pickup
    r_pick = client.post(f"/api/envios/{envio_id}/pickup", json={"driver_id": DRIVER_ID})
    assert r_pick.status_code == 200
    assert r_pick.json()["status"] == "in_transit"

    # 5. Deliver avec bon PIN
    r_ok = client.post(f"/api/envios/{envio_id}/deliver", json={"pin": pin})
    assert r_ok.status_code == 200
    assert r_ok.json()["status"] == "delivered"


def test_envio_wrong_pin():
    # Creer + accepter + pickup
    r = client.post("/api/envios/", json={
        "sender_id": SENDER_ID,
        "pickup_address": "Calle 1",
        "dropoff_address": "Calle 2",
        "package_desc": "Test PIN",
        "weight_kg": 1.0
    })
    envio_id = r.json()["envio_id"]
    pin = r.json()["delivery_pin"]

    client.post(f"/api/envios/{envio_id}/accept", json={"driver_id": DRIVER_ID})
    client.post(f"/api/envios/{envio_id}/pickup", json={"driver_id": DRIVER_ID})

    # Deliver avec mauvais PIN -> 403
    r_bad = client.post(f"/api/envios/{envio_id}/deliver", json={"pin": "0000"})
    assert r_bad.status_code == 403

    # Deliver avec bon PIN -> 200
    r_ok = client.post(f"/api/envios/{envio_id}/deliver", json={"pin": pin})
    assert r_ok.status_code == 200


def test_envio_double_accept():
    # Creer un envio
    r = client.post("/api/envios/", json={
        "sender_id": SENDER_ID,
        "pickup_address": "Calle 1",
        "dropoff_address": "Calle 2",
        "package_desc": "Test double accept",
        "weight_kg": 1.0
    })
    envio_id = r.json()["envio_id"]

    # 1er accept OK
    r1 = client.post(f"/api/envios/{envio_id}/accept", json={"driver_id": DRIVER_ID})
    assert r1.status_code == 200

    # 2eme accept -> 400 (ou 409)
    r2 = client.post(f"/api/envios/{envio_id}/accept", json={"driver_id": DRIVER_ID})
    assert r2.status_code in (400, 409)