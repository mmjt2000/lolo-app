from dotenv import load_dotenv
load_dotenv()
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from .websocket_manager import manager
from .routers import auth, rides, drivers, referral, history, notifications, payments, webhook, rides_driver, admin, services, push, envios

app = FastAPI(title="LOLO API", version="0.6.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://extensions-value-ball-reads.trycloudflare.com", "http://localhost:5173", "http://localhost:8000", "https://lolo-frontend.onrender.com"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(rides.router, prefix="/api/rides", tags=["rides"])
app.include_router(drivers.router, prefix="/api/drivers", tags=["drivers"])
app.include_router(referral.router, prefix="/api/referral", tags=["referral"])

@app.websocket("/ws/{ride_id}")
async def websocket_endpoint(websocket: WebSocket, ride_id: str):
    role = websocket.query_params.get("role", "passenger")
    await manager.connect(websocket, ride_id, role)
    try:
        while True:
            data = await websocket.receive_json()
            await manager.broadcast_location(ride_id, data, role)
    except WebSocketDisconnect:
        manager.disconnect(websocket, ride_id, role)

@app.websocket("/ws/discover")
async def discover_endpoint(websocket: WebSocket):
    await manager.connect_driver(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_driver(websocket)

app.include_router(history.router, prefix="/api/history", tags=["history"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])
app.include_router(payments.router, prefix="/api/payments", tags=["payments"])
app.include_router(webhook.router, prefix="/api/webhook", tags=["webhook"])
app.include_router(rides_driver.router, prefix="/api/rides/driver", tags=["rides_driver"])
app.include_router(admin.router, prefix="/api/admin", tags=["admin"])
app.include_router(services.router, prefix="/api/services", tags=["services"])
app.include_router(push.router, prefix="/api/push", tags=["push"])
app.include_router(envios.router, prefix="/api/envios", tags=["envios"])

if __name__ == "__main__":
    import uvicorn
    import os
    port = int(os.getenv("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
