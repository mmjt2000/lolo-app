import { useEffect, useState } from 'react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';

type DriverStat = {
  driver_id: string; email: string; phone: string; full_name: string; status: string;
  vehicle_model: string; vehicle_plate: string; vehicle_color: string;
  license_number: string; approval_status: string; photo_url: string;
  viajes: number; bruto: number; ganancias_85: number; nota: number;
};
type Kpis = { total_rides: number; pagado_rides: number; revenue_gross: number; revenue_lolo: number; revenue_drivers: number; avg_rating: number };
type ActiveRide = { ride_id: string; status: string; payment_method: string; fare: number; created_at: string | null; passenger_email: string; driver_email: string };
type Activity = { jour: string; courses: number; ca_brut: number; pagadas: number };
type Alert = { level: string; message: string; detail: any };
type DriverRide = { ride_id: string; status: string; fare: number; rating: number | null; created_at: string | null; passenger_email: string };

export default function Admin() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('lolo_admin_token'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [drivers, setDrivers] = useState<DriverStat[]>([]);
  const [active, setActive] = useState<ActiveRide[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [tab, setTab] = useState<'overview'|'drivers'|'active'|'activity'|'alerts'>('overview');
  const [lastUpdate, setLastUpdate] = useState<string>('');
  const [driverHistory, setDriverHistory] = useState<DriverStat | null>(null);
  const [historyRides, setHistoryRides] = useState<DriverRide[]>([]);
  const [serviceBookings, setServiceBookings] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [sosAlerts, setSosAlerts] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  });

  const handleLogin = async () => {
    setLoginErr('');
    try {
      const r = await fetch(`${API}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error login');
      localStorage.setItem('lolo_admin_token', d.token);
      setToken(d.token);
    } catch (e: any) { setLoginErr(e.message); }
  };

  const logout = () => {
    localStorage.removeItem('lolo_admin_token');
    setToken(null); setEmail(''); setPassword('');
  };

  const load = async () => {
    if (!token) return;
    try {
      const headers = authHeaders();
      const [k, d, a, act, al] = await Promise.all([
        fetch(`${API}/api/admin/kpis`, { headers }).then(r => r.json()),
        fetch(`${API}/api/admin/drivers`, { headers }).then(r => r.json()),
        fetch(`${API}/api/admin/active-rides`, { headers }).then(r => r.json()),
        fetch(`${API}/api/admin/activity`, { headers }).then(r => r.json()),
        fetch(`${API}/api/admin/alerts`, { headers }).then(r => r.json()),
      ]);
      setKpis(k); setDrivers(d); setActive(a); setActivity(act); setAlerts(al);
      const [sb, pv] = await Promise.all([
        fetch(`${API}/api/admin/services/bookings`, { headers }).then(r => r.json()),
        fetch(`${API}/api/admin/providers`, { headers }).then(r => r.json()),
      ]);
      setServiceBookings(sb); setProviders(pv);
      const sos = await fetch(`${API}/api/admin/sos`, { headers }).then(r => r.json());
      setSosAlerts(sos);
      const ships = await fetch(`${API}/api/admin/shipments`, { headers }).then(r => r.json());
      setShipments(ships);
      setLastUpdate(new Date().toLocaleTimeString('fr-FR'));
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!token) return;
    // Verification immediate du token avant de charger
    const checkAuth = async () => {
      try {
        const r = await fetch(`${API}/api/admin/kpis`, { headers: authHeaders() });
        if (r.status === 401) {
          localStorage.removeItem('lolo_admin_token');
          setToken(null);
          return;
        }
        load();
        const t = window.setInterval(load, 5000);
        return () => clearInterval(t);
      } catch (e) {
        load();
      }
    };
    checkAuth();
  }, [token]);

  const assignProvider = async (bookingId: string, providerId: string) => {
    await fetch(`${API}/api/admin/services/bookings/${bookingId}/assign?provider_id=${providerId}`, {
      method: 'POST', headers: authHeaders()
    });
    load();
  };

  const resolveSOS = async (id: string) => {
    await fetch(`${API}/api/admin/sos/${id}/resolve`, { method: 'POST', headers: authHeaders() });
    load();
  };

  const suspendDriver = async (id: string) => {
    await fetch(`${API}/api/admin/drivers/${id}/suspend`, { method: 'POST', headers: authHeaders() });
    load();
  };
  const activateDriver = async (id: string) => {
    await fetch(`${API}/api/admin/drivers/${id}/activate`, { method: 'POST', headers: authHeaders() });
    load();
  };
  const approveDriver = async (id: string) => {
    await fetch(`${API}/api/admin/drivers/${id}/approve`, { method: 'POST', headers: authHeaders() });
    load();
  };
  const rejectDriver = async (id: string) => {
    await fetch(`${API}/api/admin/drivers/${id}/reject`, { method: 'POST', headers: authHeaders() });
    load();
  };

  const openHistory = async (d: DriverStat) => {
    setDriverHistory(d);
    try {
      const r = await fetch(`${API}/api/admin/drivers/${d.driver_id}/rides`, { headers: authHeaders() });
      const data = await r.json();
      setHistoryRides(data);
    } catch { setHistoryRides([]); }
  };

  const statusBadge = (s: string) => {
    const map: Record<string, string> = {
      solicitado: 'bg-yellow-100 text-yellow-800',
      driver_proposed: 'bg-orange-100 text-orange-800',
      conductor_asignado: 'bg-blue-100 text-blue-800',
      en_camino: 'bg-blue-100 text-blue-800',
      llegado: 'bg-purple-100 text-purple-800',
      pasajero_abordo: 'bg-purple-100 text-purple-800',
      viaje_iniciado: 'bg-indigo-100 text-indigo-800',
      finalizado: 'bg-green-100 text-green-800',
      pagado: 'bg-green-200 text-green-900',
      pendiente_pago: 'bg-orange-100 text-orange-800',
      cancelado: 'bg-red-100 text-red-800',
    };
    return map[s] || 'bg-gray-100 text-gray-700';
  };

  const availBadge = (s: string) => {
    if (s === 'available') return 'bg-green-500 text-white';
    if (s === 'offline') return 'bg-gray-400 text-white';
    return 'bg-yellow-400 text-black';
  };

  const approvalBadge = (s: string) => {
    if (s === 'approved') return 'bg-green-100 text-green-800';
    if (s === 'rejected') return 'bg-red-100 text-red-800';
    return 'bg-yellow-100 text-yellow-800';
  };

  if (!token) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#0B3D1E] p-4">
        <div className="bg-white rounded-2xl p-8 w-full max-w-md shadow-2xl">
          <div className="flex justify-center mb-4">
            <img src="/lolo-banner.png" alt="LOLO" className="h-16 w-auto" />
          </div>
          <p className="text-sm text-gray-600 mb-6 text-center font-bold">Panel Administrador</p>
          <input type="email" placeholder="Email admin" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-3 border rounded-xl mb-3" />
          <input type="password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-3 border rounded-xl mb-3" />
          {loginErr && <div className="text-sm text-red-600 mb-3">{loginErr}</div>}
          <button onClick={handleLogin} className="w-full bg-[#84CC16] hover:bg-[#6fa812] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl transition">Iniciar sesión</button>
          <div className="text-xs text-gray-500 mt-4 text-center">Demo: admin@lolo.mx / admin123</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-[#0B3D1E] text-white px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <img src="/lolo-banner.png" alt="LOLO" className="h-10 w-auto bg-white rounded-lg px-2 py-1" />
          <div>
            <div className="text-xl font-bold">Panel Administrador</div>
            <div className="text-xs text-[#84CC16]">LOLO · Querétaro</div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-xs text-gray-300">Actualisation auto · {lastUpdate}</div>
          <button onClick={logout} className="bg-red-500 text-white text-sm font-bold px-3 py-1 rounded-lg hover:bg-red-600">Cerrar sesión</button>
        </div>
      </header>

      <div className="p-6 max-w-7xl mx-auto space-y-6">
        {kpis && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl p-4 shadow">
              <div className="text-xs text-gray-500">Viajes totales</div>
              <div className="text-3xl font-bold text-[#0B3D1E]">{kpis.total_rides}</div>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow">
              <div className="text-xs text-gray-500">Viajes pagados</div>
              <div className="text-3xl font-bold text-green-600">{kpis.pagado_rides}</div>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow">
              <div className="text-xs text-gray-500">Ingresos brutos</div>
              <div className="text-2xl font-bold text-[#0B3D1E]">${kpis.revenue_gross.toFixed(2)}</div>
              <div className="text-xs text-gray-500">MXN</div>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow">
              <div className="text-xs text-gray-500">Comisión LOLO (15%)</div>
              <div className="text-2xl font-bold text-[#84CC16]">${kpis.revenue_lolo.toFixed(2)}</div>
              <div className="text-xs text-gray-500">MXN</div>
            </div>
            <div className="bg-white rounded-2xl p-4 shadow">
              <div className="text-xs text-gray-500">Nota promedio</div>
              <div className="text-3xl font-bold text-yellow-600">⭐ {kpis.avg_rating}</div>
            </div>
          </div>
        )}

        <div className="flex gap-2 border-b-2 border-gray-200 flex-wrap">
          {[
            { k: 'overview', l: "📊 Vue d'ensemble" },
            { k: 'drivers', l: '🚗 Chauffeurs' },
            { k: 'active', l: '🛣️ Courses actives' },
            { k: 'activity', l: '📈 Activité' },
            { k: 'alerts', l: '⚠️ Alertes' },
            { k: 'limpieza', l: '🧹 Limpieza' },
            { k: 'sos', l: '🆘 SOS' },
            { k: 'shipments', l: '📦 Envíos' },
          ].map(({k, l}) => (
            <button key={k} onClick={() => setTab(k as any)}
              className={`px-4 py-2 font-bold rounded-t-lg ${tab === k ? 'bg-[#0B3D1E] text-white' : 'bg-gray-200 text-gray-700'}`}>
              {l}
            </button>
          ))}
        </div>

        {tab === 'drivers' && (
          <div className="bg-white rounded-2xl shadow overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[#0B3D1E] text-white">
                <tr>
                  <th className="text-left p-3">Email</th>
                  <th className="text-left p-3">Nom</th>
                  <th className="text-left p-3">Véhicule</th>
                  <th className="text-left p-3">Statut</th>
                  <th className="text-left p-3">Approbation</th>
                  <th className="text-right p-3">Viajes</th>
                  <th className="text-right p-3">Gains</th>
                  <th className="text-right p-3">Note</th>
                  <th className="text-center p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map((d) => (
                  <tr key={d.driver_id} className="border-b hover:bg-gray-50">
                    <td className="p-3 font-mono text-xs">{d.email}</td>
                    <td className="p-3">
                      <div className="font-bold">{d.full_name}</div>
                      <div className="text-xs text-gray-500">{d.phone}</div>
                    </td>
                    <td className="p-3 text-xs">
                      {d.vehicle_model ? (
                        <>
                          <div>{d.vehicle_model} · {d.vehicle_color}</div>
                          <div className="font-mono bg-gray-100 px-1 rounded inline-block">{d.vehicle_plate}</div>
                        </>
                      ) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${availBadge(d.status)}`}>{d.status}</span>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${approvalBadge(d.approval_status)}`}>{d.approval_status}</span>
                    </td>
                    <td className="p-3 text-right font-bold">{d.viajes}</td>
                    <td className="p-3 text-right text-green-700 font-bold">${d.ganancias_85.toFixed(2)}</td>
                    <td className="p-3 text-right">⭐ {d.nota}</td>
                    <td className="p-3 text-center space-x-1">
                      <button onClick={() => openHistory(d)} className="bg-blue-500 text-white text-xs font-bold px-2 py-1 rounded hover:bg-blue-600">Historial</button>
                      {d.approval_status !== 'approved' && (
                        <button onClick={() => approveDriver(d.driver_id)} className="bg-green-500 text-white text-xs font-bold px-2 py-1 rounded hover:bg-green-600">Approuver</button>
                      )}
                      {d.status === 'available' ? (
                        <button onClick={() => suspendDriver(d.driver_id)} className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded hover:bg-red-600">Suspendre</button>
                      ) : (
                        <button onClick={() => activateDriver(d.driver_id)} className="bg-green-500 text-white text-xs font-bold px-2 py-1 rounded hover:bg-green-600">Activer</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'active' && (
          <div className="bg-white rounded-2xl shadow overflow-hidden">
            <div className="p-4 bg-orange-50 border-b">
              <div className="text-sm font-bold text-orange-800">{active.length} course(s) active(s)</div>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-[#0B3D1E] text-white">
                <tr>
                  <th className="text-left p-3">Ride ID</th>
                  <th className="text-left p-3">Statut</th>
                  <th className="text-left p-3">Passager</th>
                  <th className="text-left p-3">Chauffeur</th>
                  <th className="text-left p-3">Paiement</th>
                  <th className="text-right p-3">Tarif</th>
                  <th className="text-left p-3">Créé</th>
                </tr>
              </thead>
              <tbody>
                {active.map((r) => (
                  <tr key={r.ride_id} className="border-b hover:bg-gray-50">
                    <td className="p-3 font-mono text-xs">{r.ride_id.slice(0, 8)}…</td>
                    <td className="p-3">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${statusBadge(r.status)}`}>{r.status}</span>
                    </td>
                    <td className="p-3 text-xs">{r.passenger_email}</td>
                    <td className="p-3 text-xs">{r.driver_email}</td>
                    <td className="p-3 text-xs">{r.payment_method}</td>
                    <td className="p-3 text-right font-bold">${r.fare.toFixed(2)}</td>
                    <td className="p-3 text-xs text-gray-500">{r.created_at ? new Date(r.created_at).toLocaleString('fr-FR') : '—'}</td>
                  </tr>
                ))}
                {active.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-gray-500">Aucune course active</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'activity' && (
          <div className="bg-white rounded-2xl shadow overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[#0B3D1E] text-white">
                <tr>
                  <th className="text-left p-3">Date</th>
                  <th className="text-right p-3">Courses</th>
                  <th className="text-right p-3">CA brut</th>
                  <th className="text-right p-3">Pagadas</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((a) => (
                  <tr key={a.jour} className="border-b hover:bg-gray-50">
                    <td className="p-3 font-bold">{a.jour}</td>
                    <td className="p-3 text-right">{a.courses}</td>
                    <td className="p-3 text-right">${a.ca_brut.toFixed(2)}</td>
                    <td className="p-3 text-right">{a.pagadas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'alerts' && (
          <div className="space-y-3">
            {alerts.length === 0 && (
              <div className="bg-white rounded-2xl shadow p-6 text-center text-gray-500">✅ Aucune alerte</div>
            )}
            {alerts.map((a, i) => (
              <div key={i} className={`rounded-2xl p-4 shadow ${a.level === 'warning' ? 'bg-yellow-50 border-l-4 border-yellow-500' : 'bg-blue-50 border-l-4 border-blue-500'}`}>
                <div className="font-bold text-[#0B3D1E]">{a.message}</div>
                <div className="text-sm text-gray-600 mt-1">
                  {Array.isArray(a.detail) ? a.detail.join(', ') : a.detail}
                </div>
              </div>
            ))}
          </div>
        )}

        {(tab as string) === 'limpieza' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow overflow-hidden">
              <div className="p-4 bg-green-50 border-b flex justify-between items-center">
                <div className="text-sm font-bold text-green-800">🧹 Reservas de limpieza</div>
                <button onClick={load} className="bg-[#84CC16] text-[#0B3D1E] font-bold text-xs px-3 py-1 rounded">🔄 Actualizar</button>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-[#0B3D1E] text-white">
                  <tr>
                    <th className="text-left p-2">ID</th>
                    <th className="text-left p-2">Estado</th>
                    <th className="text-left p-2">Cliente</th>
                    <th className="text-left p-2">Dirección</th>
                    <th className="text-left p-2">Prestador</th>
                    <th className="text-right p-2">Precio</th>
                    <th className="text-center p-2">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {serviceBookings.map((b) => (
                    <tr key={b.booking_id} className="border-b">
                      <td className="p-2 font-mono text-xs">{b.booking_id.slice(0,8)}…</td>
                      <td className="p-2">
                        <span className="px-2 py-1 rounded text-xs font-bold bg-yellow-100 text-yellow-800">{b.status}</span>
                      </td>
                      <td className="p-2 text-xs">{b.client_email}</td>
                      <td className="p-2 text-xs">{b.address}</td>
                      <td className="p-2 text-xs">{b.provider_name}</td>
                      <td className="p-2 text-right font-bold">${b.estimated_price}</td>
                      <td className="p-2 text-center">
                        {b.status === 'solicitado' && (
                          <select onChange={(e) => e.target.value && assignProvider(b.booking_id, e.target.value)} className="border rounded px-2 py-1 text-xs">
                            <option value="">Asignar a…</option>
                            {providers.filter(p => p.status === 'available').map((p) => (
                              <option key={p.provider_id} value={p.provider_id}>{p.full_name}</option>
                            ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                  {serviceBookings.length === 0 && (
                    <tr><td colSpan={7} className="p-6 text-center text-gray-500">Aucune reserva</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {(tab as string) === 'sos' && (
          <div className="space-y-3">
            {sosAlerts.length === 0 && (
              <div className="bg-white rounded-2xl shadow p-6 text-center text-gray-500">✅ Aucune alerte SOS</div>
            )}
            {sosAlerts.map((a) => (
              <div key={a.id} className={`rounded-2xl p-4 shadow border-l-4 ${a.status === 'open' ? 'bg-red-50 border-red-500' : 'bg-gray-50 border-gray-400'}`}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-bold text-[#0B3D1E]">🆘 {a.message}</div>
                    <div className="text-xs text-gray-600 mt-1">Pasajero: {a.passenger_email}</div>
                    <div className="text-xs text-gray-600">Viaje: {a.ride_id ? a.ride_id.slice(0, 8) + '…' : '—'}</div>
                    <div className="text-xs text-gray-600">Fecha: {a.created_at ? new Date(a.created_at).toLocaleString('fr-FR') : '—'}</div>
                    {a.lat && a.lng && (
                      <div className="text-xs font-mono mt-1">📍 {a.lat.toFixed(4)}, {a.lng.toFixed(4)}</div>
                    )}
                    {a.audio_base64 && (
                      <div className="mt-2">
                        <div className="text-xs text-gray-600 mb-1">🎙️ Audio SOS (10s):</div>
                        <audio controls src={`data:audio/webm;base64,${a.audio_base64}`} className="w-full max-w-xs" />
                      </div>
                    )}
                  </div>
                  {a.status === 'open' && (
                    <button onClick={() => resolveSOS(a.id)} className="bg-green-600 text-white text-xs font-bold px-3 py-1 rounded">✅ Resolver</button>
                  )}
                  {a.status === 'resolved' && <span className="text-xs text-green-700 font-bold">✅ Resuelta</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        {(tab as string) === 'shipments' && (
          <div className="bg-white rounded-2xl shadow overflow-hidden">
            <div className="p-4 bg-blue-50 border-b">
              <div className="text-sm font-bold text-blue-800">📦 Envíos ({shipments.length})</div>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-[#0B3D1E] text-white">
                <tr>
                  <th className="text-left p-2">ID</th>
                  <th className="text-left p-2">Estado</th>
                  <th className="text-left p-2">Desc</th>
                  <th className="text-left p-2">Recogida</th>
                  <th className="text-left p-2">Entrega</th>
                  <th className="text-left p-2">Sender</th>
                  <th className="text-left p-2">Driver</th>
                  <th className="text-right p-2">Precio</th>
                </tr>
              </thead>
              <tbody>
                {shipments.map((sh) => (
                  <tr key={sh.envio_id} className="border-b">
                    <td className="p-2 font-mono text-xs">{sh.envio_id.slice(0,8)}…</td>
                    <td className="p-2">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${sh.status === 'delivered' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>{sh.status}</span>
                    </td>
                    <td className="p-2 text-xs">{sh.package_desc} · {sh.weight_kg} kg</td>
                    <td className="p-2 text-xs">{sh.pickup_address}</td>
                    <td className="p-2 text-xs">{sh.dropoff_address}</td>
                    <td className="p-2 text-xs">{sh.sender_email}</td>
                    <td className="p-2 text-xs">{sh.driver_email}</td>
                    <td className="p-2 text-right font-bold">${sh.estimated_price}</td>
                  </tr>
                ))}
                {shipments.length === 0 && (
                  <tr><td colSpan={8} className="p-6 text-center text-gray-500">Aucun envío</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'overview' && (
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow">
              <h3 className="font-bold text-[#0B3D1E] mb-3">🚗 Top chauffeurs</h3>
              {drivers.slice(0, 5).map((d) => (
                <div key={d.driver_id} className="flex justify-between py-2 border-b">
                  <div>
                    <div className="font-bold text-sm">{d.full_name}</div>
                    <div className="text-xs text-gray-500">{d.email}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{d.viajes} viajes</div>
                    <div className="text-xs text-green-700">${d.ganancias_85.toFixed(2)}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-white rounded-2xl p-5 shadow">
              <h3 className="font-bold text-[#0B3D1E] mb-3">🛣️ Courses actives</h3>
              {active.length === 0 && <div className="text-sm text-gray-500">Aucune course active</div>}
              {active.slice(0, 5).map((r) => (
                <div key={r.ride_id} className="flex justify-between py-2 border-b">
                  <div>
                    <span className={`px-2 py-1 rounded text-xs font-bold ${statusBadge(r.status)}`}>{r.status}</span>
                    <div className="text-xs text-gray-500 mt-1">{r.passenger_email}</div>
                  </div>
                  <div className="text-right font-bold">${r.fare.toFixed(2)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {driverHistory && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[2000] p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-3xl max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-2xl font-bold text-[#0B3D1E]">{driverHistory.full_name}</h2>
                <div className="text-sm text-gray-500">{driverHistory.email} · {driverHistory.phone}</div>
                <div className="text-xs text-gray-600 mt-1">
                  🚗 {driverHistory.vehicle_model || '—'} · {driverHistory.vehicle_color || '—'} · {driverHistory.vehicle_plate || '—'}
                </div>
                <div className="text-xs text-gray-600">
                  📄 Permis : {driverHistory.license_number || '—'}
                </div>
              </div>
              <button onClick={() => setDriverHistory(null)} className="text-gray-500 hover:text-black text-2xl">×</button>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-green-50 p-3 rounded-xl">
                <div className="text-xs text-gray-600">Viajes</div>
                <div className="text-2xl font-bold text-green-700">{driverHistory.viajes}</div>
              </div>
              <div className="bg-blue-50 p-3 rounded-xl">
                <div className="text-xs text-gray-600">Gains (85%)</div>
                <div className="text-2xl font-bold text-blue-700">${driverHistory.ganancias_85.toFixed(2)}</div>
              </div>
              <div className="bg-yellow-50 p-3 rounded-xl">
                <div className="text-xs text-gray-600">Nota</div>
                <div className="text-2xl font-bold text-yellow-700">⭐ {driverHistory.nota}</div>
              </div>
            </div>

            <h3 className="font-bold text-[#0B3D1E] mb-2">Historial detallado ({historyRides.length} viajes)</h3>
            {historyRides.length === 0 ? (
              <div className="text-center text-gray-500 py-6">Aucun viaje registrado</div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="text-left p-2">Date</th>
                    <th className="text-left p-2">Ride ID</th>
                    <th className="text-left p-2">Statut</th>
                    <th className="text-left p-2">Passager</th>
                    <th className="text-right p-2">Tarif</th>
                    <th className="text-right p-2">Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRides.map((r) => (
                    <tr key={r.ride_id} className="border-b">
                      <td className="p-2 text-gray-600">{r.created_at ? new Date(r.created_at).toLocaleString('fr-FR') : '—'}</td>
                      <td className="p-2 font-mono">{r.ride_id.slice(0, 8)}…</td>
                      <td className="p-2">
                        <span className={`px-1 py-0.5 rounded text-xs font-bold ${statusBadge(r.status)}`}>{r.status}</span>
                      </td>
                      <td className="p-2">{r.passenger_email}</td>
                      <td className="p-2 text-right font-bold">${r.fare.toFixed(2)}</td>
                      <td className="p-2 text-right">{r.rating ? `⭐ ${r.rating}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}