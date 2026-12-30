import { useEffect, useState } from 'react';

const API = 'import.meta.env.VITE_API_URL || 'http://localhost:8000'';
const PROVIDER_ID = '222b122b-13c2-49d6-b14a-fb9fbe23c432';

type Booking = {
  booking_id: string;
  location_type: string;
  surface_m2: number;
  cleaning_level: string;
  address: string;
  scheduled_at: string;
  estimated_price: number;
  recurring: string;
};

export default function Prestataire() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activeBooking, setActiveBooking] = useState<string | null>(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');

  const loadPending = async () => {
    try {
      const r = await fetch(`${API}/api/services/bookings/pending?provider_id=${PROVIDER_ID}`);
      const d = await r.json();
      setBookings(d);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    loadPending();
    const t = window.setInterval(loadPending, 3000);
    return () => clearInterval(t);
  }, []);

  const accept = async (bookingId: string) => {
    try {
      const r = await fetch(`${API}/api/services/bookings/${bookingId}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider_id: PROVIDER_ID })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error');
      setActiveBooking(bookingId);
      setStatus('confirmed');
      setMessage('✅ Reserva confirmada. Listo para iniciar el servicio.');
    } catch (e: any) { setMessage(e.message); }
  };

  const startService = async () => {
    if (!activeBooking) return;
    const r = await fetch(`${API}/api/services/bookings/${activeBooking}/start`, { method: 'POST' });
    const d = await r.json();
    if (r.ok) setStatus('in_progress');
  };

  const finishService = async () => {
    if (!activeBooking) return;
    const r = await fetch(`${API}/api/services/bookings/${activeBooking}/finish`, { method: 'POST' });
    const d = await r.json();
    if (r.ok) { setStatus('finalizado'); setMessage('✅ Servicio finalizado'); }
  };

  return (
    <div className="h-screen flex flex-col bg-[#0B3D1E]">
      <header className="bg-[#0B3D1E] text-white px-4 py-3 flex justify-between items-center">
        <div className="text-xl font-bold">LOLO Limpieza <span className="text-[#84CC16] text-sm font-normal ml-2">Prestataire</span></div>
        <div className="text-xs text-[#84CC16]">👤 Maria Limpieza · ⭐ 4.8</div>
      </header>

      <div className="flex-1 bg-white p-4 space-y-3 overflow-y-auto">
        {activeBooking ? (
          <div className="bg-yellow-50 border-2 border-yellow-400 rounded-xl p-4 space-y-3">
            <div className="text-lg font-bold text-[#0B3D1E]">📋 Reserva activa</div>
            <div className="text-sm text-gray-600">{message}</div>
            <div className="text-xs font-mono text-gray-500">ID: {activeBooking}</div>
            <div className="text-sm font-bold">Estado: {status}</div>
            {status === 'provider_proposed' && (
              <div className="text-sm text-orange-700">⏳ Esperando que el cliente acepte...</div>
            )}
            {status === 'provider_proposed' && (
              <button onClick={async () => {
                const r = await fetch(`${API}/api/services/bookings/${activeBooking}/state`);
                const d = await r.json();
                if (d.status === 'confirmed') {
                  setStatus('confirmed');
                  setMessage('✅ Cliente acepto. Puedes iniciar el servicio.');
                }
              }} className="w-full bg-blue-500 text-white font-bold px-3 py-2 rounded-xl">
                🔄 Verificar si el cliente acepto
              </button>
            )}
            {status === 'confirmed' && (
              <button onClick={startService} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">
                ▶️ Iniciar servicio
              </button>
            )}
            {status === 'in_progress' && (
              <button onClick={finishService} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl">
                ✅ Finalizar servicio
              </button>
            )}
            {status === 'finalizado' && (
              <button onClick={() => { setActiveBooking(null); setStatus('idle'); setMessage(''); }} className="w-full bg-gray-500 text-white font-bold px-4 py-3 rounded-xl">
                🔄 Volver a esperar
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="text-sm text-gray-600">📡 Buscando reservas de limpieza...</div>
            {bookings.length === 0 && <div className="text-sm text-gray-400 text-center py-6">No hay reservas pendientes</div>}
            {bookings.map((b) => (
              <div key={b.booking_id} className="border-2 border-[#84CC16] rounded-xl p-4 space-y-2 bg-[#f0fff0]">
                <div className="text-sm font-bold text-[#0B3D1E]">🔔 Nueva reserva</div>
                <div className="text-xs text-gray-600">
                  {b.location_type === 'maison' ? '🏠 Maison' : b.location_type === 'appartement' ? '🏢 Appt' : '💼 Bureau'}
                  {' · '}{b.surface_m2} m² · {b.cleaning_level}
                </div>
                <div className="text-xs text-gray-600">📍 {b.address}</div>
                <div className="text-xs text-gray-600">📅 {b.scheduled_at ? new Date(b.scheduled_at).toLocaleString('fr-FR') : '—'}</div>
                <div className="text-lg font-bold text-[#0B3D1E]">${b.estimated_price} MXN</div>
                <button onClick={() => accept(b.booking_id)} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">
                  ✅ Aceptar reserva
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}