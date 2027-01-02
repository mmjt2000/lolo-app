import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { GeocoderAutocomplete } from '@geoapify/geocoder-autocomplete';
import '@geoapify/geocoder-autocomplete/styles/minimal.css';import NotificationsScreen from './NotificationsScreen';
import 'leaflet/dist/leaflet.css';

type LatLng = { lat: number; lng: number };
type Quote = { distance_km: number; duration_min: number; express_fare: number; economico_fare: number };
type Driver = { id: string; full_name: string; vehicle_model: string; vehicle_plate: string; vehicle_color: string; rating: number; phone: string; is_verified: boolean };
type RideState = { ride_id: string; status: string; driver_rating: number | null; driver_rating_comment: string | null; driver: Driver | null };

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const PASSENGER_ID = 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0';

const pin = (color: string) => L.divIcon({
  className: '',
  html: `<div style="width:20px;height:20px;border-radius:50%;background:${color};border:3px solid #0B3D1E"></div>`,
  iconSize: [20, 20]
});

async function enablePushNotifications() {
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
    body: JSON.stringify({ user_id: 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0', subscription: sub })
  });
  alert('Notifications activees !');
}
(window as any).enablePushNotifications = enablePushNotifications;

export default function App() {
  const mapEl = useRef<HTMLDivElement>(null);
  const geocoderEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const originMarker = useRef<L.Marker | null>(null);
  const destMarker = useRef<L.Marker | null>(null);
  const driverMarker = useRef<L.Marker | null>(null);
  const routeLine = useRef<L.Polyline | null>(null);
  const wsPassenger = useRef<WebSocket | null>(null);
  const [origin, setOrigin] = useState<LatLng | null>(null);
  const [originAddress, setOriginAddress] = useState<string>('');
  const [destAddress, setDestAddress] = useState<string>('');
  const [dest, setDest] = useState<LatLng | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [rideId, setRideId] = useState<string | null>(null);
  const [rideStatus, setRideStatus] = useState<string>('');
  const [driver, setDriver] = useState<Driver | null>(null);
  const [err, setErr] = useState('');
  const [payStatus, setPayStatus] = useState<'idle'|'processing'|'success'|'error'>('idle');
  const [payResult, setPayResult] = useState<any>(null);
  const [showCardForm, setShowCardForm] = useState(false);
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [showRating, setShowRating] = useState(false);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSent, setRatingSent] = useState(false);
  const [femaleOnly, setFemaleOnly] = useState(false);
  const [ridePin, setRidePin] = useState<string | null>(null);

  useEffect(() => {
    if (!mapEl.current) return;
    const m = L.map(mapEl.current).setView([20.5887, -100.3899], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    return () => { m.remove(); };
  }, []);

  // GPS automatique a l'ouverture (seulement si dans la zone de Queretaro)
  useEffect(() => {
    if (!navigator.geolocation) return;
    const QRO_CENTER = { lat: 20.5887, lng: -100.3899 };
    const QRO_RADIUS_KM = 50;

    const distanceKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const R = 6371;
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLng = (lng2 - lng1) * Math.PI / 180;
      const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLng/2)**2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const dist = distanceKm(latitude, longitude, QRO_CENTER.lat, QRO_CENTER.lng);
        if (dist <= QRO_RADIUS_KM) {
          // L'utilisateur est dans la zone de Queretaro
          if (map.current) map.current.setView([latitude, longitude], 15);
          setOrigin({ lat: latitude, lng: longitude });
        } else {
          // L'utilisateur est hors zone (ex: Quebec) -> centrer sur Queretaro
          if (map.current) map.current.setView([QRO_CENTER.lat, QRO_CENTER.lng], 12);
        }
      },
      (err) => console.log('GPS refuse:', err.message),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  // Geoapify autocomplete
  useEffect(() => {
    if (!geocoderEl.current) return;
    // Nettoyer le conteneur (StrictMode double-render)
    geocoderEl.current.innerHTML = '';
    const autocomplete = new GeocoderAutocomplete(
      geocoderEl.current,
      '509a4c008cd0461da8fb536afa7dd873',
      { placeholder: '¿A dónde vas?', lang: 'es', limit: 5 }
    );
    autocomplete.on('select', (feature: any) => {
      if (feature && feature.properties) {
        setDest({ lat: feature.properties.lat, lng: feature.properties.lon });
        setDestAddress(feature.properties.formatted || feature.properties.address_line1 || 'Destino');
      }
    });
    return () => {
      // Cleanup au demontage
      if (geocoderEl.current) geocoderEl.current.innerHTML = '';
    };
  }, []);

  const resetMap = () => {
    const m = map.current;
    if (m) {
      if (originMarker.current) { m.removeLayer(originMarker.current); originMarker.current = null; }
      if (destMarker.current) { m.removeLayer(destMarker.current); destMarker.current = null; }
      if (driverMarker.current) { m.removeLayer(driverMarker.current); driverMarker.current = null; }
    if (routeLine.current) { m.removeLayer(routeLine.current); routeLine.current = null; }
    if (routeLine.current) { m.removeLayer(routeLine.current); routeLine.current = null; }
    }
  };

  const resetAll = () => {
    resetMap();
    if (wsPassenger.current) { wsPassenger.current.close(); wsPassenger.current = null; }
    setOrigin(null); setDest(null); setDestAddress(''); setOriginAddress(''); setDestAddress(''); setQuote(null); setRideId(null); setRideStatus(''); setDriver(null);
    setPayStatus('idle'); setPayResult(null); setShowCardForm(false);
    setShowRating(false); setRatingSent(false); setErr('');
  };

  useEffect(() => {
    const m = map.current; if (!m) return;
    const onClick = async (e: L.LeafletMouseEvent) => {
      const p = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (!origin || (origin && dest)) {
        resetAll(); setOrigin(p);
        // Reverse geocoding Geoapify pour l'adresse d'origine
        try {
          const r = await fetch(`https://api.geoapify.com/v1/geocode/reverse?lat=${p.lat}&lon=${p.lng}&apiKey=509a4c008cd0461da8fb536afa7dd873`);
          const d = await r.json();
          const addr = d.features?.[0]?.properties?.formatted || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
          setOriginAddress(addr);
        } catch {
          setOriginAddress(`${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`);
        }
      } else {
        setDest(p);
      }
    };
    m.on('click', onClick);
    return () => { m.off('click', onClick); };
  }, [origin, dest]);

  useEffect(() => {
    const m = map.current; if (!m) return;
    if (origin) {
      if (originMarker.current) originMarker.current.setLatLng([origin.lat, origin.lng]);
      else originMarker.current = L.marker([origin.lat, origin.lng], { icon: pin('#84CC16') }).addTo(m);
    } else if (originMarker.current) { m.removeLayer(originMarker.current); originMarker.current = null; }
    if (dest) {
      if (destMarker.current) destMarker.current.setLatLng([dest.lat, dest.lng]);
      else destMarker.current = L.marker([dest.lat, dest.lng], { icon: pin('#E63946') }).addTo(m);
    } else if (destMarker.current) { m.removeLayer(destMarker.current); destMarker.current = null; }
  }, [origin, dest]);

  useEffect(() => {
    if (!origin || !dest) return;
    setErr(''); setQuote(null);
    fetch(`${API}/api/rides/quote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origin, destination: dest }) })
      .then((r) => r.json()).then(setQuote).catch(() => setErr('Backend no responde'));
  }, [origin, dest]);

  // Tracer le trajet entre A et B
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (routeLine.current) { m.removeLayer(routeLine.current); routeLine.current = null; }
    if (!origin || !dest) return;

    // Appel backend /api/rides/route (a ajouter) ou fallback OSRM direct
    fetch(`${API}/api/rides/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, destination: dest })
    })
      .then(r => r.json())
      .then(data => {
        if (!data.coords) return;
        const latlngs = data.coords.map(([lng, lat]: [number, number]) => [lat, lng]);
        if (map.current) {
          routeLine.current = L.polyline(latlngs, { color: '#0B3D1E', weight: 5, opacity: 0.9 }).addTo(map.current);
        }
      })
      .catch(() => {
        // Fallback OSRM direct
        fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`)
          .then(r => r.json())
          .then(d => {
            if (!d.routes || !d.routes[0]) return;
            const latlngs = d.routes[0].geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]);
            if (map.current) routeLine.current = L.polyline(latlngs, { color: '#0B3D1E', weight: 5, opacity: 0.9 }).addTo(map.current);
          })
          .catch(() => {});
      });
  }, [origin, dest]);

  // Tracer le trajet entre A et B
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    // Retirer l'ancien tracé
    if (routeLine.current) { m.removeLayer(routeLine.current); routeLine.current = null; }
    if (!origin || !dest) return;

    // Appel OSRM pour le trajet
    fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`)
      .then(r => r.json())
      .then(data => {
        if (!data.routes || !data.routes[0]) return;
        const coords = data.routes[0].geometry.coordinates as [number, number][];
        const latlngs = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
        if (map.current) {
          routeLine.current = L.polyline(latlngs, { color: '#0B3D1E', weight: 5, opacity: 0.9 }).addTo(map.current);
        }
      })
      .catch(() => {});
  }, [origin, dest]);

  useEffect(() => {
    if (!rideId) return;
    const poll = async () => {
      try {
        const res = await fetch(`${API}/api/rides/${rideId}/state`);
        const state: RideState = await res.json();
        setRideStatus(state.status);
        if (state.driver) setDriver(state.driver);
        if (state.status === 'finalizado' && !ratingSent) setShowRating(true);
      } catch (e) {}
    };
    poll();
    const t = window.setInterval(poll, 2000);
    return () => clearInterval(t);
  }, [rideId, ratingSent]);

  const pedirLolo = async (tripType: 'express' | 'economico', isShared: boolean = false) => {
    if (!origin || !dest) return;
    setErr('');
    try {
      const r = await fetch(`${API}/api/rides/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passenger_id: PASSENGER_ID, origin, destination: dest, trip_type: tripType, is_shared: isShared, driver_gender_required: femaleOnly ? "F" : null, origin_address: originAddress, destination_address: destAddress }) });
      const d = await r.json();
      if (!d.ride_id) throw new Error('no ride_id');
      setRideId(d.ride_id);
      if (d.ride_pin) setRidePin(d.ride_pin);
      setRideStatus('solicitado');
      wsPassenger.current = new WebSocket(`import.meta.env.VITE_WS_URL || 'ws://localhost:8000'/ws/${d.ride_id}?role=passenger`);
      wsPassenger.current.onmessage = (ev) => {
        const p = JSON.parse(ev.data);
        const m = map.current; if (!m || p.type !== 'location') return;
        if (!driverMarker.current) driverMarker.current = L.marker([p.lat, p.lng], { icon: pin('#22C55E') }).addTo(m);
        else driverMarker.current.setLatLng([p.lat, p.lng]);
        m.panTo([p.lat, p.lng], { animate: true });
      };
    } catch { setErr('No se pudo pedir el viaje. ¿Backend en marcha?'); }
  };

  const acceptDriver = async () => {
    if (!rideId) return;
    await fetch(`${API}/api/rides/${rideId}/accept-driver`, { method: 'POST' });
  };

  const rejectDriver = async () => {
    if (!rideId) return;
    await fetch(`${API}/api/rides/${rideId}/reject-driver`, { method: 'POST' });
    setDriver(null);
  };

  const triggerSOS = async () => {
    if (!rideId) return;
    if (!confirm('🆘 ¿Activar alerta SOS? La central LOLO será notificada inmediatamente.')) return;
    try {
      // Récupérer la position actuelle si possible
      let lat = 20.5887, lng = -100.3899;  // Querétaro par défaut
      try {
        const st = await fetch(`${API}/api/rides/${rideId}/state`).then(r => r.json());
        if (st.origin) { lat = st.origin.lat; lng = st.origin.lng; }
      } catch {}
      // Enregistrement audio 10s (optionnel, si le navigateur le permet)
      let audio_b64 = null;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => chunks.push(e.data);
        const stopPromise = new Promise<void>((resolve) => {
          rec.onstop = async () => {
            const blob = new Blob(chunks, { type: 'audio/webm' });
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = reader.result as string;
              audio_b64 = result.split(',')[1]; // base64 sans prefixe
              resolve();
            };
            reader.readAsDataURL(blob);
          };
        });
        rec.start();
        await new Promise(r => setTimeout(r, 10000)); // 10 secondes
        rec.stop();
        stream.getTracks().forEach(t => t.stop());
        await stopPromise;
      } catch (e) { console.log('Audio non disponible:', e); }

      const resp = await fetch(`${API}/api/rides/${rideId}/sos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng, message: 'SOS activado por pasajero', audio_base64: audio_b64 })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || 'Error ' + resp.status);
      }
      alert('🆘 Alerta SOS enviada. La central LOLO fue notificada y te contactará.');
    } catch (e) { alert('Error al enviar SOS'); }
  };

  const pagar = async (method: string) => {
    if (!rideId) return;
    setPayStatus('processing'); setErr('');
    try {
      const body: any = { ride_id: rideId, method };
      if (method === 'card') { body.card_number = cardNumber; }
      const r = await fetch(`${API}/api/payments/create-order`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error de pago');
      setPayResult(d); setPayStatus('success'); setShowCardForm(false);
    } catch (e: any) { setPayResult({ error: e.message }); setPayStatus('error'); }
  };

  const enviarCalificacion = async () => {
    if (!rideId) return;
    try {
      await fetch(`${API}/api/rides/${rideId}/rate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stars, comment: ratingComment }) });
      setRatingSent(true); setShowRating(false);
    } catch (e) { setErr('Error al enviar calificacion'); }
  };

  const statusMessage = () => {
    switch (rideStatus) {
      case 'solicitado': return '🔍 Buscando conductor...';
      case 'driver_proposed': return '👤 Un conductor quiere hacer tu viaje';
      case 'conductor_asignado': return '✅ Conductor asignado. En camino a recogerte.';
      case 'en_camino': return '🚗 Conductor en camino. Llegará en unos minutos.';
      case 'llegado': return '📍 ¡El conductor llegó! Sal a su encuentro.';
      case 'pasajero_abordo': return '👤 El conductor confirmó que subiste. Viaje por iniciar.';
      case 'viaje_iniciado': return '🚗 Viaje en curso. Disfruta el trayecto.';
      case 'finalizado': return '🎉 Viaje finalizado. ¡Gracias por viajar con LOLO!';
      case 'pagado': return '✅ Pago confirmado. Sesión cerrada.';
      default: return '';
    }
  };

  return (
    <div className="h-screen flex flex-col">
            <div className="relative">
        <div ref={geocoderEl} style={{ position: 'absolute', top: 60, left: 8, right: 8, zIndex: 1000, background: 'white', borderRadius: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }} />
        <header className="bg-[#0B3D1E] text-white px-4 py-3 flex justify-between items-center z-[1000]">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-lg px-2 py-1">
            <img src="/lolo-banner.png" alt="LOLO" className="h-8 w-auto" />
          </div>
        </div>
        <button
          onClick={() => document.getElementById('notifbox')?.classList.toggle('hidden')}
          className="bg-[#84CC16] text-[#0B3D1E] text-xs font-bold px-3 py-1 rounded-lg"
        >
          🔔 Notificaciones
        </button>
      </header>
      </div>
      <div id="notifbox" className="hidden fixed inset-0 z-[2000] bg-white overflow-auto"><NotificationsScreen/></div><div ref={mapEl} className="flex-1" />
      <div className="bg-white p-4 shadow-2xl rounded-t-2xl space-y-2 z-[1000] max-h-[55vh] overflow-y-auto">
        <div className="flex items-start gap-2 text-sm">
          <span className="w-3 h-3 rounded-full bg-[#84CC16] border-2 border-[#0B3D1E] mt-1 flex-shrink-0" />
          <span className="flex-1">{origin ? (originAddress || 'Origen seleccionado') : 'Toca el mapa para el origen'}</span>
        </div>
        <div className="flex items-start gap-2 text-sm">
          <span className="w-3 h-3 rounded-full bg-red-500 border-2 border-[#0B3D1E] mt-1 flex-shrink-0" />
          <span className="flex-1">{dest ? (destAddress || 'Destino seleccionado') : 'Toca el mapa para el destino'}</span>
        </div>
        {err && <div className="text-sm text-red-600">{err}</div>}

        {quote && !rideId && (
          <div className="pt-2 space-y-2">
            <div className="text-sm font-bold text-[#0B3D1E]">Elige tu viaje</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="border-2 border-[#0B3D1E] rounded-xl p-3">
                <div className="text-lg font-bold text-[#0B3D1E]">🚗 Express</div>
                <div className="text-2xl font-extrabold text-[#0B3D1E]">${quote.express_fare.toFixed(2)} MXN</div>
                <div className="text-xs text-gray-500">~{Math.round(quote.duration_min)} min</div>
                <button onClick={() => pedirLolo('express')} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-3 py-2 rounded-xl mt-2">Pedir Express</button>
              </div>
              <div className="border-2 border-[#0D9488] rounded-xl p-3">
                <div className="text-lg font-bold text-[#0D9488]">💰 Económico</div>
                <div className="text-2xl font-extrabold text-[#0D9488]">${quote.economico_fare.toFixed(2)} MXN</div>
                <div className="text-xs text-gray-500">~{Math.round(quote.duration_min + 3)} min</div>
                <button onClick={() => pedirLolo('economico')} className="w-full bg-[#0D9488] text-white font-bold px-3 py-2 rounded-xl mt-2">Pedir Económico</button>
              </div>
            </div>
            <div className="mt-2 p-2 bg-[#F0FFF0] border-2 border-[#84CC16] rounded-xl flex items-center justify-between">
              <div className="text-sm font-bold text-[#0B3D1E]">👩 Conductor mujer</div>
              <button onClick={() => setFemaleOnly(!femaleOnly)}
                className={`px-3 py-1 rounded-lg text-sm font-bold ${femaleOnly ? 'bg-[#65A30D] text-white' : 'bg-gray-200 text-gray-700'}`}>
                {femaleOnly ? '✅ Activé' : 'Activer'}
              </button>
            </div>
            <div className="mt-3 p-3 bg-[#F0FFF0] border-2 border-[#84CC16] rounded-xl">
              <div className="text-sm font-bold text-[#0B3D1E]">🤝 LOLO Compartido</div>
              <div className="text-xs text-gray-600 mb-2">Comparte el viaje con otro pasajero y paga solo el 50%</div>
              <button onClick={() => pedirLolo('express', true)} className="w-full bg-[#65A30D] text-white font-bold px-3 py-2 rounded-xl">🤝 Compartir viaje (-50%)</button>
            </div>
          </div>
        )}

        {rideId && rideStatus === 'driver_proposed' && driver && (
          <div className="pt-2 bg-yellow-50 border-2 border-yellow-400 rounded-xl p-4 space-y-3">
            <div className="text-lg font-bold text-[#0B3D1E]">👤 Conductor propuesto</div>
            <div className="bg-white rounded-xl p-3 space-y-1">
              <div className="font-bold text-[#0B3D1E] flex items-center gap-2">
                {driver.full_name}
                {driver.is_verified && (
                  <span className="bg-green-500 text-white text-xs px-2 py-0.5 rounded-full font-bold">✅ Verificado</span>
                )}
              </div>
              <div className="text-xs text-gray-600">⭐ {driver.rating} / 5</div>
              <div className="text-sm">🚗 {driver.vehicle_model} · {driver.vehicle_color}</div>
              <div className="text-xs font-mono bg-gray-100 px-2 py-1 rounded inline-block mt-1">{driver.vehicle_plate}</div>
            </div>
            <div className="flex gap-2">
              <button onClick={acceptDriver} className="flex-1 bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">✅ Aceptar conductor</button>
              <button onClick={rejectDriver} className="flex-1 bg-red-500 text-white font-bold px-4 py-3 rounded-xl">❌ Rechazar</button>
            </div>
          </div>
        )}

        {rideId && rideStatus && rideStatus !== 'driver_proposed' && !showRating && (
          <div className="pt-2 bg-[#f0fff0] border-2 border-[#84CC16] rounded-xl p-3 space-y-2">
            <div className="text-sm font-bold text-[#0B3D1E]">{statusMessage()}</div>
            {driver && rideStatus !== 'solicitado' && (
              <div className="bg-white rounded-xl p-3 border border-gray-200 space-y-1">
                <div className="font-bold text-[#0B3D1E] text-sm flex items-center gap-2">
                  {driver.full_name}
                  {driver.is_verified && (
                    <span className="bg-green-500 text-white text-xs px-2 py-0.5 rounded-full font-bold">✅ Verificado</span>
                  )}
                </div>
                <div className="text-xs text-gray-600">⭐ {driver.rating} / 5</div>
                <div className="text-xs">🚗 {driver.vehicle_model} · {driver.vehicle_color}</div>
                <div className="text-xs font-mono bg-gray-100 px-2 py-1 rounded inline-block">{driver.vehicle_plate}</div>
                <div className="flex gap-2 mt-2">
                  {driver.phone && (
                    <a href={`tel:${driver.phone}`} className="flex-1 bg-[#84CC16] text-[#0B3D1E] font-bold text-center px-3 py-2 rounded-lg text-sm">📞 Appeler</a>
                  )}
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`🚗 Je voyage avec LOLO
Conducteur: ${driver.full_name}
Véhicule: ${driver.vehicle_model} ${driver.vehicle_color}
Plaque: ${driver.vehicle_plate}
Suivi en direct: http://localhost:5173/?ride=${rideId}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 bg-[#25D366] text-white font-bold text-center px-3 py-2 rounded-lg text-sm"
                  >📤 WhatsApp</a>
                </div>
              </div>
            )}
            {ridePin && (
              <div className="bg-yellow-100 border-2 border-yellow-400 rounded-xl p-3 text-center">
                <div className="text-xs text-gray-600">🔑 Código de viaje (dale al conductor al subir)</div>
                <div className="text-3xl font-mono font-bold text-[#0B3D1E] tracking-widest">{ridePin}</div>
              </div>
            )}
            <div className="text-xs text-gray-500">Viaje: {rideId}</div>
            <button onClick={triggerSOS} className="w-full bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold px-3 py-2 rounded-lg text-sm mt-2">🆘 SOS - Emergencia</button>
            <a href={`http://localhost:5173/track/${rideId}`} target="_blank" rel="noopener noreferrer" className="block w-full bg-[#0D9488] text-white font-bold text-center px-3 py-2 rounded-lg text-sm">🔗 Compartir seguimiento en vivo</a>
          </div>
        )}

        {rideId && payStatus === 'idle' && !showCardForm && rideStatus === 'finalizado' && (
          <div className="pt-2 space-y-2">
            <div className="text-sm font-bold text-[#0B3D1E]">💳 Elige método de pago</div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setShowCardForm(true)} className="bg-[#0D9488] text-white font-bold px-3 py-2 rounded-xl text-sm">💳 Tarjeta</button>
              <button onClick={() => pagar('oxxo')} className="bg-[#DC2626] text-white font-bold px-3 py-2 rounded-xl text-sm">🏪 OXXO</button>
              <button onClick={() => pagar('spei')} className="bg-purple-600 text-white font-bold px-3 py-2 rounded-xl text-sm">🏦 SPEI</button>
              <button onClick={() => pagar('efectivo')} className="bg-green-700 text-white font-bold px-3 py-2 rounded-xl text-sm">💵 Efectivo</button>
            </div>
          </div>
        )}

        {showCardForm && (
          <div className="pt-2 space-y-2 bg-blue-50 p-3 rounded-xl">
            <div className="text-sm font-bold text-blue-700">💳 Datos de la tarjeta (TEST: 4242 4242 4242 4242)</div>
            <input type="text" placeholder="Número de tarjeta" value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} className="w-full p-2 border rounded" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" placeholder="MM/AA" value={cardExpiry} onChange={(e) => setCardExpiry(e.target.value)} className="w-full p-2 border rounded" />
              <input type="text" placeholder="CVC" value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} className="w-full p-2 border rounded" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => pagar('card')} className="flex-1 bg-[#0D9488] text-white font-bold px-3 py-2 rounded-xl">Pagar con tarjeta</button>
              <button onClick={() => setShowCardForm(false)} className="bg-gray-300 text-gray-700 font-bold px-3 py-2 rounded-xl">Cancelar</button>
            </div>
          </div>
        )}

        {payStatus === 'processing' && <div className="pt-2 text-center text-sm text-gray-600">⏳ Procesando pago...</div>}
        {payStatus === 'success' && payResult && (
          <div className="pt-2 bg-green-50 border border-green-300 rounded-xl p-3 space-y-1">
            <div className="text-sm font-bold text-green-700">✅ {payResult.message || 'Pago confirmado'}</div>
            <div className="text-xs text-gray-600">Order: {payResult.order_id}</div>
            <div className="text-xs text-gray-600">Monto: ${payResult.amount} MXN</div>
          </div>
        )}
        {payStatus === 'error' && payResult && (
          <div className="pt-2 bg-red-50 border border-red-300 rounded-xl p-3 space-y-1">
            <div className="text-sm font-bold text-red-700">❌ Error de pago</div>
            <div className="text-xs text-gray-600">{payResult.error}</div>
            <button onClick={() => setPayStatus('idle')} className="text-xs text-[#0D9488] underline">Reintentar</button>
          </div>
        )}

        {showRating && !ratingSent && (
          <div className="pt-2 bg-yellow-50 border-2 border-yellow-400 rounded-xl p-4 space-y-3">
            <div className="text-lg font-bold text-[#0B3D1E]">⭐ ¿Cómo fue tu viaje?</div>
            <div className="flex justify-center gap-2 text-4xl">
              {[1,2,3,4,5].map(n => (
                <button key={n} onClick={() => setStars(n)} className={n <= stars ? 'text-yellow-400' : 'text-gray-300'}>★</button>
              ))}
            </div>
            <textarea placeholder="Comentario (opcional)" value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} className="w-full p-2 border rounded" rows={3} />
            <button onClick={enviarCalificacion} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">Enviar calificación</button>
          </div>
        )}

        {ratingSent && (
          <div className="pt-2 bg-green-50 border-2 border-green-400 rounded-xl p-4">
            <div className="text-lg font-bold text-[#0B3D1E]">✅ ¡Gracias por calificar!</div>
            <div className="text-sm text-gray-600 mt-1">Tu opinión nos ayuda a mejorar.</div>
            <button onClick={resetAll} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl mt-3">🔄 Nuevo viaje</button>
          </div>
        )}
      </div>
    </div>
  );
}