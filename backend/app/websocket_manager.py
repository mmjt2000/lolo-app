from fastapi import WebSocket
from typing import Dict, List, Any

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, Dict[str, List[WebSocket]]] = {}
        self.drivers: set = set()
        self.pending_rides: List[Dict[str, Any]] = []

    async def connect(self, websocket: WebSocket, ride_id: str, role: str):
        await websocket.accept()
        if ride_id not in self.active_connections:
            self.active_connections[ride_id] = {"driver": [], "passenger": []}
        self.active_connections[ride_id][role].append(websocket)

    def disconnect(self, websocket: WebSocket, ride_id: str, role: str):
        if ride_id in self.active_connections:
            if websocket in self.active_connections[ride_id][role]:
                self.active_connections[ride_id][role].remove(websocket)

    async def broadcast_location(self, ride_id: str, data: dict, sender_role: str):
        if ride_id in self.active_connections:
            target = "passenger" if sender_role == "driver" else "driver"
            for ws in self.active_connections[ride_id][target]:
                try:
                    await ws.send_json(data)
                except Exception:
                    pass

    async def broadcast_status(self, ride_id: str, data: dict):
        if ride_id in self.active_connections:
            for role in ("driver", "passenger"):
                for ws in self.active_connections[ride_id][role]:
                    try:
                        await ws.send_json(data)
                    except Exception:
                        pass

    async def notify_new_ride(self, data: dict):
        self.pending_rides.append(data)
        print(f">>> RIDE ADDED to pending. Total pending = {len(self.pending_rides)}")
        for ws in list(self.drivers):
            try:
                await ws.send_json(data)
                print(">>> SENT to driver OK")
            except Exception as e:
                print(f">>> SEND FAILED: {e}")
                self.drivers.discard(ws)

    async def connect_driver(self, websocket: WebSocket):
        await websocket.accept()
        self.drivers.add(websocket)
        print(f">>> DRIVER CONNECTED. Total drivers = {len(self.drivers)}")
        for ride in self.pending_rides:
            try:
                await websocket.send_json(ride)
                print(f">>> SENT pending ride {ride.get('ride_id')} to new driver")
            except Exception as e:
                print(f">>> SEND pending FAILED: {e}")

    def disconnect_driver(self, websocket: WebSocket):
        self.drivers.discard(websocket)
        print(f">>> DRIVER DISCONNECTED. Total drivers = {len(self.drivers)}")

    def ride_accepted(self, ride_id: str):
        self.pending_rides = [r for r in self.pending_rides if r.get('ride_id') != ride_id]
        print(f">>> RIDE {ride_id} removed from pending. Remaining = {len(self.pending_rides)}")

manager = ConnectionManager()
