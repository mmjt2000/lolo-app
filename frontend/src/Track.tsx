import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const API = 'import.meta.env.VITE_API_URL || 'http://localhost:8000'';

export default function Track() {
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const driverMarker = useRef<L.Marker | null>(null);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  const rideId = window.location.pathname.split('/').pop();

  useEffect(() => {
    if (!mapEl.current || !rideId) return;
    const m = L.map(mapEl.current).setView([20.5887, -100.3899], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    return () => { m.remove(); };
  }, [rideId]);

  useEffect(() => {
    if (!rideId) return;
    const load = async () => {
      try {
        const r = await fetch(`${API}/api/rides/${rideId}/track`);
        if (!r.ok) throw new Error('Viaje no encontrado');
        const d = await r.json();
        setData(d);
        if (map.current) {
          // Marqueurs origine + destination (une seule fois)
          if (d.origin && !(window as any).__trackOriginAdded) {
            L.circleMarker([d.origin.lat, d.origin.lng], { radius: 8, color: '#0B3D1E', fillColor: '#84CC16', fillOpacity: 1 }).addTo(map.current).bindPopup('Origen');
            L.circleMarker([d.destination.lat, d.destination.lng], { radius: 8, color: '#0B3D1E', fillColor: '#E63946', fillOpacity: 1 }).addTo(map.current).bindPopup('Destino');
            (window as any).__trackOriginAdded = true;
          }
          if (d.driver_location) {
            const driverIcon = L.divIcon({
              className: '',
              html: '<div style="width:22px;height:22px;border-radius:50%;background:#22C55E;border:3px solid #0B3D1E;box-shadow:0 0 6px rgba(0,0,0,.5)"></div>',
              iconSize: [22, 22]
            });
            if (!driverMarker.current) driverMarker.current = L.marker([d.driver_location.lat, d.driver_location.lng], { icon: driverIcon }).addTo(map.current);
            else driverMarker.current.setLatLng([d.driver_location.lat, d.driver_location.lng]);
          }
        }
      } catch (e: any) { setError(e.message); }
    };
    load();
    const t = window.setInterval(load, 3000);
    return () => clearInterval(t);
  }, [rideId]);

  return (
    <div className="h-screen flex flex-col">
      <header className="bg-[#0B3D1E] text-white px-4 py-3 text-xl font-bold">
        LOLO <span className="text-[#84CC16] text-sm font-normal ml-2">Seguimiento en vivo</span>
      </header>
      <div ref={mapEl} className="flex-1" />
      <div className="bg-white p-4 shadow-2xl rounded-t-2xl space-y-2">
        {error && <div className="text-red-600 text-sm">{error}</div>}
        {data && (
          <>
            <div className="text-lg font-bold text-[#0B3D1E]">Estado: {data.status}</div>
            {data.driver && (
              <div className="text-sm">
                <div className="font-bold">{data.driver.name}</div>
                <div className="text-xs">🚗 {data.driver.vehicle}</div>
                <div className="text-xs font-mono">{data.driver.plate}</div>
              </div>
            )}
            <div className="text-xs text-gray-500">Viaje: {data.ride_id}</div>
          </>
        )}
      </div>
    </div>
  );
}