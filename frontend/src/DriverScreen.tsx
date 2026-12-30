import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const RIDE_ID = '1d646605-0baa-4ca3-b55c-8ed0b796fdf0';
const DRIVER_ID = 'f4f3ab79-058d-4626-883b-fd7d2eebbd48';

const pin = (color: string) =>
  L.divIcon({
    className: '',
    html: `<div style="width:20px;height:20px;border-radius:50%;background:${color};border:3px solid #0B3D1E;box-shadow:0 0 6px rgba(0,0,0,.5)"></div>`,
    iconSize: [20, 20],
  });

export default function DriverScreen() {
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const meMarker = useRef<L.Marker | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const [rideStatus, setRideStatus] = useState('accepted');

  useEffect(() => {
    if (!mapEl.current) return;
    const m = L.map(mapEl.current).setView([20.5620, -100.4050], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    return () => { m.remove(); };
  }, []);

  const connect = () => {
    setErr('');
    ws.current = new WebSocket(`${import.meta.env.VITE_WS_URL}/ws/${RIDE_ID}?role=driver`);
    ws.current.onopen = () => setStatus('connected');
    ws.current.onclose = () => setStatus('disconnected');
    if (navigator.geolocation) {
      navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude: lat, longitude: lng } = pos.coords;
          ws.current?.send(JSON.stringify({ lat, lng }));
          const m = map.current;
          if (!m) return;
          if (!meMarker.current) {
            meMarker.current = L.marker([lat, lng], { icon: pin('#22C55E') }).addTo(m).bindPopup('Tu estas aqui');
          } else {
            meMarker.current.setLatLng([lat, lng]);
          }
        },
        () => setErr('GPS no disponible'),
        { enableHighAccuracy: true }
      );
    } else {
      setErr('Geolocalizacion no soportada');
    }
  };

  const action = async (newStatus: string) => {
    try {
      const r = await fetch(`${import.meta.env.VITE_API_URL}/api/rides/${RIDE_ID}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ driver_id: DRIVER_ID, status: newStatus }),
      });
      const d = await r.json();
      if (r.ok) setRideStatus(d.status); else setErr(d.detail || 'Error');
    } catch { setErr('Backend no responde'); }
  };

  return (
    <div className="h-screen flex flex-col">
      <header className="bg-lolo-green text-white px-4 py-3 text-xl font-bold z-[1000]">
        LOLO Conductor <span className="text-lolo-lime text-sm ml-2">{rideStatus}</span>
      </header>
      <div ref={mapEl} className="flex-1" />
      <div className="bg-white p-4 shadow-2xl rounded-t-2xl space-y-2 z-[1000]">
        <div className="text-sm">WS: <b className={status === 'connected' ? 'text-green-600' : 'text-gray-500'}>{status}</b></div>
        {err && <div className="text-sm text-red-600">{err}</div>}
        <div className="flex gap-2">
          <button onClick={connect} className="flex-1 bg-lolo-green text-white font-bold py-3 rounded-xl">Conectar</button>
          <button onClick={() => action('en_route')} className="flex-1 bg-lolo-lime text-lolo-green font-bold py-3 rounded-xl">Llegue</button>
          <button onClick={() => action('finished')} className="flex-1 bg-green-600 text-white font-bold py-3 rounded-xl">Terminado</button>
        </div>
      </div>
    </div>
  );
}



