import { useEffect, useState } from 'react';

const USER_ID = 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0';

const statusLabel: Record<string, { t: string; c: string }> = {
  requested: { t: 'Solicitado', c: 'bg-yellow-100 text-yellow-800' },
  accepted: { t: 'Aceptado', c: 'bg-blue-100 text-blue-800' },
  en_route: { t: 'En camino', c: 'bg-blue-200 text-blue-900' },
  finished: { t: 'Finalizado', c: 'bg-green-100 text-green-800' },
  paid: { t: 'Pagado', c: 'bg-green-200 text-green-900' },
  canceled: { t: 'Cancelado', c: 'bg-red-100 text-red-800' },
};

export default function HistoryScreen() {
  const [rides, setRides] = useState<any[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/history/history/${USER_ID}?limit=20`)
      .then((r) => r.json())
      .then((d) => setRides(d.rides || []))
      .catch(() => setErr('Backend no responde'));
  }, []);

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <header className="bg-lolo-green text-white px-4 py-3 text-xl font-bold">
        LOLO <span className="text-lolo-lime text-sm ml-2">Historial</span>
      </header>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {err && <div className="text-red-600 text-sm">{err}</div>}
        {rides.length === 0 && !err && <div className="text-gray-500 text-center py-8">Sin viajes</div>}
        {rides.map((r) => {
          const s = statusLabel[r.status] || { t: r.status, c: 'bg-gray-100' };
          return (
            <div key={r.ride_id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-bold px-2 py-1 rounded-full ${s.c}`}>{s.t}</span>
                <span className="text-xs text-gray-400">{new Date(r.created_at).toLocaleString('es-MX')}</span>
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-2xl font-extrabold text-lolo-green">${r.fare.toFixed(2)} MXN</div>
                  <div className="text-xs text-gray-500">{r.distance_km} km · ~{r.duration_min} min · {r.payment_method}</div>
                </div>
                <div className="text-xs text-gray-400 font-mono">{r.ride_id.slice(0, 8)}...</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


