import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const QUERETARO_POS = { lat: 20.5887, lng: -100.3899 };

const pin = (color: string, z: number) => L.divIcon({
  className: '',
  html: `<div style="width:22px;height:22px;border-radius:50%;background:${color};border:3px solid #0B3D1E;box-shadow:0 0 6px rgba(0,0,0,.5)"></div>`,
  iconSize: [22, 22],
  zIndexOffset: z
});

async function enablePushNotificationsChauffeur(driverId: string | null) {
  if (!driverId) { alert('Connecte-toi d\'abord'); return; }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    alert('Notifications push non supportees');
    return;
  }
  const reg = await navigator.serviceWorker.register('/sw.js');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') { alert('Permission refusee'); return; }
  const vapidRes = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}/api/push/vapid-key`);
  const { publicKey } = await vapidRes.json();
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey
  });
  await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: driverId, subscription: sub })
  });
  alert('🔔 Notificaciones activadas para el conductor');
}

export default function Chauffeur() {
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [driverId, setDriverId] = useState<string | null>(null);
  const [isAvailable, setIsAvailable] = useState<boolean>(true);
  const [pinInput, setPinInput] = useState<string>('');
  const [showEnvios, setShowEnvios] = useState<boolean>(false);
  const [pendingEnvios, setPendingEnvios] = useState<any[]>([]);
  const [activeEnvio, setActiveEnvio] = useState<any>(null);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [demandZones, setDemandZones] = useState<Array<{lat:number;lng:number;count:number;avg_fare:number;level:string}>>([]);
  const heatmapLayer = useRef<L.LayerGroup | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [showStats, setShowStats] = useState(false);
  const [stats, setStats] = useState<{total_rides: number; avg_rating: number; total_earnings: number} | null>(null);
  const [rideId, setRideId] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('idle');
  const [pending, setPending] = useState<any>(null);
  const [passengerPos, setPassengerPos] = useState<{lat:number;lng:number}|null>(null);
  const [destPos, setDestPos] = useState<{lat:number;lng:number}|null>(null);
  const [demoMode, setDemoMode] = useState(true);
  const myPosRef = useRef<{lat:number;lng:number}>(QUERETARO_POS);
  const driverMarker = useRef<L.Marker|null>(null);
  const passengerMarker = useRef<L.Marker|null>(null);
  const destMarker = useRef<L.Marker|null>(null);
  const routeLine = useRef<L.Polyline|null>(null);
  const wsRide = useRef<WebSocket|null>(null);
  const lastSeenRef = useRef<string | null>(null);
  const geoWatchId = useRef<number | null>(null);
  const demoInterval = useRef<number | null>(null);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (!mapEl.current || map.current) return;
    const m = L.map(mapEl.current).setView([QUERETARO_POS.lat, QUERETARO_POS.lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    setTimeout(() => m.invalidateSize(), 200);
    return () => { if (map.current) { map.current.remove(); map.current = null; } };
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (demoMode) { if (geoWatchId.current !== null) navigator.geolocation.clearWatch(geoWatchId.current); return; }
    if (!navigator.geolocation) return;
    geoWatchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        myPosRef.current = { lat: latitude, lng: longitude };
        const m = map.current;
        if (m) {
          if (!driverMarker.current) driverMarker.current = L.marker([latitude, longitude], { icon: pin('#22C55E', 999), zIndexOffset: 999 }).addTo(m);
          else driverMarker.current.setLatLng([latitude, longitude]);
          if (rideId) m.panTo([latitude, longitude], { animate: true });
        }
        if (rideId && wsRide.current && wsRide.current.readyState === WebSocket.OPEN) {
          wsRide.current.send(JSON.stringify({ type: 'location', lat: latitude, lng: longitude }));
        }
      },
      (err) => console.error('GPS error:', err),
      { enableHighAccuracy: true, maximumAge: 1000 }
    );
    return () => { if (geoWatchId.current !== null) navigator.geolocation.clearWatch(geoWatchId.current); };
  }, [isLoggedIn, rideId, demoMode]);

  useEffect(() => {
    if (!isLoggedIn || rideId || !isAvailable) return;
    const poll = async () => {
      try {
        const res = await fetch(`${API}/api/rides/pending?driver_id=${driverId}`);
        const rides = await res.json();
        if (rides.length > 0 && rides[0].ride_id !== lastSeenRef.current) {
          lastSeenRef.current = rides[0].ride_id;
          setPending(rides[0]);
        }
      } catch (e) {}
    };
    poll();
    const t = window.setInterval(poll, 1500);
    return () => clearInterval(t);
  }, [isLoggedIn, rideId]);

  const toggleAvailability = async () => {
    if (!driverId) return;
    const newStatus = isAvailable ? 'offline' : 'available';
    try {
      const res = await fetch(`${API}/api/drivers/${driverId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (res.ok) {
        setIsAvailable(newStatus === 'available');
      } else {
        alert('Error al cambiar estado');
      }
    } catch (e) {
      alert('Error de conexion');
    }
  };

  useEffect(() => {
    if (!isLoggedIn || !showEnvios) return;
    const poll = async () => {
      try {
        const r = await fetch(`${API}/api/envios/pending`);
        const d = await r.json();
        setPendingEnvios(d);
      } catch {}
    };
    poll();
    const t = window.setInterval(poll, 3000);
    return () => clearInterval(t);
  }, [isLoggedIn, showEnvios]);

  const acceptEnvio = async (envioId: string) => {
    const r = await fetch(`${API}/api/envios/${envioId}/accept`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ driver_id: driverId })
    });
    if (r.ok) {
      setActiveEnvio({ envio_id: envioId, status: 'driver_assigned' });
      setShowEnvios(false);
    }
  };

  const pickupEnvio = async () => {
    if (!activeEnvio) return;
    const r = await fetch(`${API}/api/envios/${activeEnvio.envio_id}/pickup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ driver_id: driverId })
    });
    if (r.ok) setActiveEnvio({ ...activeEnvio, status: 'in_transit' });
  };

  const deliverEnvio = async (pin: string) => {
    if (!activeEnvio) return;
    const r = await fetch(`${API}/api/envios/${activeEnvio.envio_id}/deliver`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin })
    });
    if (r.ok) setActiveEnvio({ ...activeEnvio, status: 'delivered' });
    else {
      const d = await r.json();
      alert(d.detail || 'Error');
    }
  };

  const loadHeatmap = async () => {
    try {
      const res = await fetch(`${API}/api/drivers/demand-heatmap`);
      const data = await res.json();
      setDemandZones(data.zones || []);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!isLoggedIn) return;
    if (showHeatmap) {
      loadHeatmap();
      const t = window.setInterval(loadHeatmap, 30000);
      return () => clearInterval(t);
    }
  }, [isLoggedIn, showHeatmap]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (heatmapLayer.current) { m.removeLayer(heatmapLayer.current); heatmapLayer.current = null; }
    if (!showHeatmap || demandZones.length === 0) return;
    const group = L.layerGroup().addTo(m);
    heatmapLayer.current = group;
    demandZones.forEach((z) => {
      const color = z.level === 'high' ? '#DC2626' : z.level === 'medium' ? '#F59E0B' : '#FBBF24';
      const radius = z.level === 'high' ? 500 : z.level === 'medium' ? 350 : 200;
      const circle = L.circle([z.lat, z.lng], {
        radius, color, fillColor: color, fillOpacity: 0.4, weight: 2,
      }).addTo(group);
      circle.bindPopup(`🔥 ${z.count} solicitud(es)<br/>💰 Tarifa promedio: $${z.avg_fare}`);
    });
  }, [showHeatmap, demandZones]);

  const handleLogin = async () => {
    setLoginErr('');
    try {
      const res = await fetch(`${API}/api/drivers/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Error de login');
      setDriverId(data.driver_id);
      setIsLoggedIn(true);
      try {
        await fetch(`${API}/api/drivers/${data.driver_id}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'available' })
        });
      } catch {}
      setIsAvailable(true);
    } catch (e: any) { setLoginErr(e.message); }
  };

  const loadStats = async () => {
    if (!driverId) return;
    try {
      const res = await fetch(`${API}/api/drivers/stats?driver_id=${driverId}`);
      const data = await res.json();
      setStats(data);
      setShowStats(true);
    } catch (e) {}
  };

  const updateMarker = (ref: React.MutableRefObject<L.Marker|null>, pos: {lat:number;lng:number}, color: string, z: number) => {
    const m = map.current; if (!m) return;
    if (!ref.current) ref.current = L.marker([pos.lat, pos.lng], { icon: pin(color, z), zIndexOffset: z }).addTo(m);
    else ref.current.setLatLng([pos.lat, pos.lng]);
  };

  const fetchRoute = async (from:{lat:number;lng:number}, to:{lat:number;lng:number}) => {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`);
    const data = await res.json();
    if (!data.routes || !data.routes[0]) throw new Error('No route');
    return data.routes[0].geometry.coordinates as [number,number][];
  };

  const drawRoute = (coords: [number,number][]) => {
    const m = map.current; if (!m) return;
    if (routeLine.current) m.removeLayer(routeLine.current);
    const latlngs = coords.map(([lng,lat]) => [lat,lng]) as [number,number][];
    routeLine.current = L.polyline(latlngs, { color: '#0B3D1E', weight: 5, opacity: 0.9 }).addTo(m);
  };

  const callEndpoint = async (rid: string, endpoint: string, extra: any = {}): Promise<any> => {
    try {
      const res = await fetch(`${API}/api/rides/driver/${rid}/${endpoint}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ driver_id: driverId, ...extra })
      });
      const data = await res.json();
      if (res.ok) { setStatus(data.status); return data; }
      alert(data.detail || 'Error'); return null;
    } catch (e) { alert('Error de conexion'); return null; }
  };

  const simularSolicitud = async () => {
    try {
      await fetch(`${API}/api/rides/`, { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({passenger_id:'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0', origin:{lat:20.59,lng:-100.39}, destination:{lat:20.60,lng:-100.38}, trip_type:'express'}) });
    } catch (e) { alert('Error al crear viaje'); }
  };

  const animateAlongRoute = (coords: [number,number][], onArrive: () => void) => {
    if (demoInterval.current) clearInterval(demoInterval.current);
    const m = map.current;
    let i = 0;
    const step = Math.max(1, Math.floor(coords.length / 60));
    demoInterval.current = window.setInterval(() => {
      if (i >= coords.length) {
        if (demoInterval.current) clearInterval(demoInterval.current);
        onArrive();
        return;
      }
      const [lng, lat] = coords[i];
      myPosRef.current = { lat, lng };
      if (driverMarker.current) driverMarker.current.setLatLng([lat, lng]);
      else if (m) driverMarker.current = L.marker([lat, lng], { icon: pin('#22C55E', 999), zIndexOffset: 999 }).addTo(m);
      if (m) m.panTo([lat, lng], { animate: true });
      if (rideId && wsRide.current && wsRide.current.readyState === WebSocket.OPEN) {
        wsRide.current.send(JSON.stringify({ type: 'location', lat, lng }));
      }
      i += step;
    }, 150);
  };

  const aceptar = async () => {
    if (!pending) return;
    const rid = pending.ride_id;
    const pPos = pending.origin; const dPos = pending.destination;
    setRideId(rid); setPassengerPos(pPos); setDestPos(dPos);
    updateMarker(passengerMarker, pPos, '#3B82F6', 500);
    updateMarker(destMarker, dPos, '#EF4444', 500);
    wsRide.current = new WebSocket(`import.meta.env.VITE_WS_URL || 'ws://localhost:8000'/ws/${rid}?role=driver`);
    const acceptResult = await callEndpoint(rid, 'accept');
    if (!acceptResult) { setPending(null); return; }

    if (acceptResult.status === 'driver_proposed') {
      const waitForPassenger = async () => {
        try {
          const res = await fetch(`${API}/api/rides/${rid}/state`);
          const st = await res.json();
          if (st.status === 'conductor_asignado') {
            setStatus('conductor_asignado');
            const coords = await fetchRoute(myPosRef.current, pPos);
            drawRoute(coords);
            if (demoMode) {
              myPosRef.current = { lat: coords[0][1], lng: coords[0][0] };
              if (driverMarker.current) driverMarker.current.setLatLng([coords[0][1], coords[0][0]]);
              else if (map.current) driverMarker.current = L.marker([coords[0][1], coords[0][0]], { icon: pin('#22C55E', 999), zIndexOffset: 999 }).addTo(map.current);
              await callEndpoint(rid, 'en_route');
              animateAlongRoute(coords, () => callEndpoint(rid, 'arrived'));
            }
            return;
          }
          if (st.status === 'solicitado') {
            setRideId(null); setStatus('idle'); setPending(null);
            alert('El pasajero rechazo. Esperando otro viaje...');
            return;
          }
          setTimeout(waitForPassenger, 2000);
        } catch (e) {
          setTimeout(waitForPassenger, 2000);
        }
      };
      waitForPassenger();
      setPending(null);
      return;
    }

    try {
      const coords = await fetchRoute(myPosRef.current, pPos);
      drawRoute(coords);
      if (demoMode) {
        myPosRef.current = { lat: coords[0][1], lng: coords[0][0] };
        if (driverMarker.current) driverMarker.current.setLatLng([coords[0][1], coords[0][0]]);
        else if (map.current) driverMarker.current = L.marker([coords[0][1], coords[0][0]], { icon: pin('#22C55E', 999), zIndexOffset: 999 }).addTo(map.current);
        await callEndpoint(rid, 'en_route');
        animateAlongRoute(coords, () => callEndpoint(rid, 'arrived'));
      }
    } catch (e) {}
    setPending(null);
  };

  const iniciarViaje = async () => {
    if (!rideId || !passengerPos || !destPos) return;
    const ok = await callEndpoint(rideId, 'start_trip'); if (!ok) return;
    try {
      const coords = await fetchRoute(passengerPos, destPos);
      drawRoute(coords);
      if (demoMode) {
        myPosRef.current = { lat: coords[0][1], lng: coords[0][0] };
        if (driverMarker.current) driverMarker.current.setLatLng([coords[0][1], coords[0][0]]);
        else if (map.current) driverMarker.current = L.marker([coords[0][1], coords[0][0]], { icon: pin('#22C55E', 999), zIndexOffset: 999 }).addTo(map.current);
        animateAlongRoute(coords, () => callEndpoint(rideId, 'finish_trip'));
      }
    } catch (e) { alert('Error ruta'); }
  };

  const confirmarPago = async () => { if (!rideId) return; await callEndpoint(rideId, 'confirm_payment'); };

  const cerrarSesion = () => {
    if (wsRide.current) wsRide.current.close();
    if (demoInterval.current) clearInterval(demoInterval.current);
    const m = map.current;
    if (m) {
      if (driverMarker.current) { m.removeLayer(driverMarker.current); driverMarker.current = null; }
      if (passengerMarker.current) { m.removeLayer(passengerMarker.current); passengerMarker.current = null; }
      if (destMarker.current) { m.removeLayer(destMarker.current); destMarker.current = null; }
      if (routeLine.current) { m.removeLayer(routeLine.current); routeLine.current = null; }
      m.setView([QUERETARO_POS.lat, QUERETARO_POS.lng], 13);
    }
    setRideId(null); setStatus('idle'); setPassengerPos(null); setDestPos(null);
    myPosRef.current = QUERETARO_POS;
    lastSeenRef.current = null;
  };

  if (!isLoggedIn) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-[#0B3D1E] p-4">
        <div className="bg-white rounded-2xl p-8 w-full max-w-md shadow-2xl">
          <div className="flex justify-center mb-4">
            <img src="/lolo-banner.png" alt="LOLO" className="h-16 w-auto" />
          </div>
          <p className="text-sm text-gray-600 mb-6 text-center">Panel Conductor</p>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-3 border rounded-xl mb-3" />
          <input type="password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-3 border rounded-xl mb-3" />
          {loginErr && <div className="text-sm text-red-600 mb-3">{loginErr}</div>}
          <button onClick={handleLogin} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">Iniciar sesión</button>
          <div className="text-xs text-gray-500 mt-4 text-center">Demo: ines@gmail.com / 1234</div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col">
      <header className="bg-[#0B3D1E] text-white px-4 py-3 flex justify-between items-center z-[1000]">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-xl px-2 py-1 flex items-center">
            <img src="/lolo-banner.png" alt="LOLO" className="h-9 w-auto" />
          </div>
          <div className="text-xs text-[#84CC16] font-bold">{demoMode ? '🧭 Modo demo' : '📡 GPS real'}</div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setDemoMode(!demoMode)} className={`font-bold px-3 py-2 rounded-xl text-sm ${demoMode ? 'bg-yellow-400 text-[#0B3D1E]' : 'bg-gray-600 text-white'}`}>
            {demoMode ? '🧭 Demo' : '📡 GPS'}
          </button>
          <button onClick={() => setShowHeatmap(!showHeatmap)} className={`font-bold px-3 py-2 rounded-xl text-sm ${showHeatmap ? 'bg-orange-500 text-white' : 'bg-gray-200 text-gray-700'}`}>
            🔥 Zonas
          </button>
          <button onClick={() => setShowEnvios(!showEnvios)} className={`font-bold px-3 py-2 rounded-xl text-sm ${showEnvios ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-700'}`}>
            📦 Envíos
          </button>
          <button onClick={() => enablePushNotificationsChauffeur(driverId)} className="bg-[#84CC16] text-[#0B3D1E] font-bold px-3 py-2 rounded-xl text-sm">
            🔔
          </button>
          <button onClick={toggleAvailability} className={`font-bold px-3 py-2 rounded-xl text-sm ${isAvailable ? 'bg-green-500 text-white' : 'bg-gray-500 text-white'}`}>
            {isAvailable ? '🟢 Disponible' : '⚪ Fuera de servicio'}
          </button>
          <button onClick={loadStats} className="bg-[#84CC16] text-[#0B3D1E] font-bold px-3 py-2 rounded-xl text-sm">💰 Gains</button>
        </div>
      </header>
      <div ref={mapEl} className="flex-1 z-0" />
      <div className="bg-white p-4 shadow-2xl rounded-t-2xl space-y-3 z-[1000]">
        <div className="text-sm font-bold text-gray-700">Estado: <span className="text-[#0B3D1E]">{status}</span></div>
        {rideId && <div className="text-xs text-gray-500">Viaje: {rideId}</div>}

        {pending && status === 'idle' && (
          <div className="space-y-2 border-2 border-[#84CC16] rounded-xl p-3 bg-[#f0fff0]">
            <div className="text-sm text-[#0B3D1E] font-bold">🔔 Nueva solicitud de viaje</div>
            {pending.origin_address && (
              <div className="text-xs text-gray-700">
                <span className="font-bold text-[#84CC16]">📍 Recogida:</span> {pending.origin_address}
              </div>
            )}
            {pending.destination_address && (
              <div className="text-xs text-gray-700">
                <span className="font-bold text-red-600">🏁 Destino:</span> {pending.destination_address}
              </div>
            )}
            <div className="text-xs text-gray-600">💰 Tarifa: ${pending.fare} MXN · {pending.trip_type}</div>
            <button onClick={aceptar} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">✅ Aceptar viaje</button>
            <button onClick={() => setPending(null)} className="w-full bg-gray-200 text-gray-600 font-bold px-4 py-2 rounded-xl">Rechazar</button>
          </div>
        )}

        {showEnvios && !activeEnvio && (
          <div className="space-y-2">
            <div className="text-sm font-bold text-blue-700">📦 Envíos disponibles ({pendingEnvios.length})</div>
            {pendingEnvios.length === 0 && <div className="text-xs text-gray-500">No hay envíos pendientes</div>}
            {pendingEnvios.map((e) => (
              <div key={e.envio_id} className="border-2 border-blue-400 rounded-xl p-3 bg-blue-50">
                <div className="text-xs font-bold text-blue-700">📦 {e.desc} · {e.weight} kg</div>
                <div className="text-xs text-gray-600">📍 {e.pickup}</div>
                <div className="text-xs text-gray-600">🏁 {e.dropoff}</div>
                <div className="text-lg font-bold text-[#0B3D1E]">${e.price} MXN</div>
                <button onClick={() => acceptEnvio(e.envio_id)} className="w-full bg-blue-600 text-white font-bold px-3 py-2 rounded-xl mt-2">✅ Aceptar envío</button>
              </div>
            ))}
          </div>
        )}

        {activeEnvio && (
          <div className="space-y-2 border-2 border-blue-500 rounded-xl p-3 bg-blue-50">
            <div className="text-sm font-bold text-blue-700">📦 Envío activo: {activeEnvio.status}</div>
            <div className="text-xs text-gray-600">ID: {activeEnvio.envio_id.slice(0, 8)}...</div>
            {activeEnvio.status === 'driver_assigned' && (
              <button onClick={pickupEnvio} className="w-full bg-blue-600 text-white font-bold px-3 py-2 rounded-xl">📦 Recoger paquete</button>
            )}
            {activeEnvio.status === 'in_transit' && (
              <div className="space-y-2">
                <input type="text" placeholder="PIN de entrega (4 dígitos)" maxLength={4} onChange={(e) => { if (e.target.value.length === 4) deliverEnvio(e.target.value); }} className="w-full p-2 border-2 border-blue-400 rounded-xl text-center font-mono text-2xl tracking-widest" />
                <div className="text-xs text-gray-600 text-center">Ingresa el PIN del destinatario para confirmar</div>
              </div>
            )}
            {activeEnvio.status === 'delivered' && (
              <div className="space-y-2">
                <div className="text-lg font-bold text-green-700 text-center">✅ Paquete entregado</div>
                <button onClick={() => setActiveEnvio(null)} className="w-full bg-gray-500 text-white font-bold px-3 py-2 rounded-xl">🔄 Volver</button>
              </div>
            )}
          </div>
        )}

        {!pending && status === 'idle' && (
          <div className="space-y-2">
            <div className="text-sm text-gray-600">
              {isAvailable
                ? `📡 Escuchando solicitudes del pasajero... ${demoMode ? '(🧭 modo demo Querétaro)' : '(📡 GPS real)'}`
                : '⚪ Estás fuera de servicio. Actívate para recibir viajes.'}
            </div>
            <button onClick={simularSolicitud} className="w-full bg-[#0B3D1E] hover:bg-[#0a2f18] text-white font-bold px-4 py-3 rounded-xl transition">🧪 Simular solicitud (test)</button>
          </div>
        )}

        {status === 'driver_proposed' && (
          <div className="space-y-2">
            <div className="text-sm text-orange-700 font-bold">⏳ Esperando que el pasajero acepte...</div>
          </div>
        )}
        {status === 'conductor_asignado' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">✅ Viaje aceptado. Ruta hacia el pasajero trazada.</div>
            {!demoMode && <button onClick={() => callEndpoint(rideId!, 'en_route')} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">🚗 Estoy en camino</button>}
          </div>
        )}
        {status === 'en_camino' && <div className="text-sm text-[#0B3D1E] font-bold">🚗 Conductor en camino... {demoMode ? '(simulación automática)' : '(GPS real enviando posición)'}</div>}
        {status === 'llegado' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">📍 Conductor llegó al pasajero.</div>
            <input type="text" placeholder="Codigo PIN (4 digitos)" value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} maxLength={4} className="w-full p-2 border-2 border-orange-400 rounded-xl text-center font-mono text-2xl tracking-widest" />
            <button onClick={async () => { const r = await callEndpoint(rideId!, 'board', { pin: pinInput }); if (r) setPinInput(''); }} disabled={pinInput.length !== 4} className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold px-4 py-3 rounded-xl transition disabled:opacity-50">👤 Confirmar pasajero a bordo</button>
          </div>
        )}
        {status === 'pasajero_abordo' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">✅ Pasajero a bordo confirmado.</div>
            <button onClick={iniciarViaje} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">▶️ Iniciar viaje hacia el destino</button>
          </div>
        )}
        {status === 'viaje_iniciado' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">🚗 Viaje en curso. {demoMode ? '(simulación automática)' : '(GPS real)'}</div>
            {!demoMode && <button onClick={() => callEndpoint(rideId!, 'finish_trip')} className="w-full bg-[#0B3D1E] hover:bg-[#0a2f18] text-white font-bold px-4 py-3 rounded-xl transition">✅ Finalizar viaje</button>}
          </div>
        )}
        {status === 'finalizado' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">🎉 Viaje finalizado. Cobrar al pasajero.</div>
            <button onClick={confirmarPago} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">💰 Confirmar pago recibido</button>
          </div>
        )}
        {status === 'pagado' && (
          <div className="space-y-2">
            <div className="text-sm text-[#0B3D1E] font-bold">✅ Pago confirmado. Sesión cerrada correctamente.</div>
            <div className="text-xs text-green-700 font-bold">💵 Ganancia registrada. Listo para el próximo viaje.</div>
            <button onClick={cerrarSesion} className="w-full bg-[#0B3D1E] hover:bg-[#0a2f18] text-white font-bold px-4 py-3 rounded-xl transition">🔄 Esperar nuevo viaje</button>
          </div>
        )}
      </div>

      {showStats && stats && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[2000] p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold text-[#0B3D1E] mb-4">📊 Tus estadísticas</h2>
            <div className="space-y-4">
              <div className="bg-[#f0fff0] p-4 rounded-xl">
                <div className="text-sm text-gray-600">Viajes completados</div>
                <div className="text-3xl font-bold text-[#0B3D1E]">{stats.total_rides}</div>
              </div>
              <div className="bg-yellow-50 p-4 rounded-xl">
                <div className="text-sm text-gray-600">Calificación promedio</div>
                <div className="text-3xl font-bold text-yellow-600">⭐ {stats.avg_rating}</div>
              </div>
              <div className="bg-green-50 p-4 rounded-xl">
                <div className="text-sm text-gray-600">Ganancias totales (85%)</div>
                <div className="text-3xl font-bold text-green-700">${stats.total_earnings} MXN</div>
              </div>
            </div>
            <button onClick={() => setShowStats(false)} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl mt-6">Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
