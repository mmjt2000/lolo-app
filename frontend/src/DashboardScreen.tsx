import { useEffect, useState } from 'react';

const DRIVER_ID = 'f4f3ab79-058d-4626-883b-fd7d2eebbd48';

export default function DashboardScreen() {
  const [stats, setStats] = useState<any>(null);
  const [rides, setRides] = useState<any[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([
      fetch(`${import.meta.env.VITE_API_URL}/api/history/driver-stats/${DRIVER_ID}`).then((r) => r.json()),
      fetch(`${import.meta.env.VITE_API_URL}/api/history/history/${DRIVER_ID}?limit=20`).then((r) => r.json()),
    ])
      .then(([s, h]) => { setStats(s); setRides(h.rides || []); })
      .catch(() => setErr('Backend no responde'));
  }, []);

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <header className="bg-lolo-green text-white px-4 py-3 text-xl font-bold">
        LOLO <span className="text-lolo-lime text-sm ml-2">{stats?.driver_name || "Conductor"}</span>
      </header>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {err && <div className="text-red-600 text-sm">{err}</div>}
        {stats && (
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white rounded-xl p-3 shadow-sm text-center">
              <div className="text-2xl font-extrabold text-lolo-green">{stats.completed_rides}</div>
              <div className="text-xs text-gray-500">Viajes</div>
            </div>
            <div className="bg-white rounded-xl p-3 shadow-sm text-center">
              <div className="text-2xl font-extrabold text-lolo-green">${stats.total_earnings}</div>
              <div className="text-xs text-gray-500">Ganancias</div>
            </div>
            <div className="bg-white rounded-xl p-3 shadow-sm text-center">
              <div className="text-2xl font-extrabold text-lolo-green">? {stats.average_rating}</div>
              <div className="text-xs text-gray-500">Rating</div>
            </div>
          </div>
        )}
        <div className="text-sm font-bold text-lolo-green">Últimos viajes</div>
        {rides.length === 0 && !err && <div className="text-gray-500 text-center py-4">Sin viajes</div>}
        {rides.map((r) => (
          <div key={r.ride_id} className="bg-white rounded-xl p-3 shadow-sm flex items-center justify-between">
            <div>
              <div className="font-bold text-lolo-green">${r.fare.toFixed(2)}</div>
              <div className="text-xs text-gray-500">{r.distance_km} km · {r.status}</div>
            </div>
            <div className="text-xs text-gray-400 font-mono">{r.ride_id.slice(0, 8)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}




