import { useState, useEffect } from 'react';

const API = 'import.meta.env.VITE_API_URL || 'http://localhost:8000'';
const CLIENT_ID = 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0';

type Quote = { estimated_price: number; currency: string };

export default function Limpieza() {
  const [locationType, setLocationType] = useState('maison');
  const [surface, setSurface] = useState(80);
  const [level, setLevel] = useState('standard');
  const [address, setAddress] = useState('');
  const [scheduled, setScheduled] = useState('');
  const [recurring, setRecurring] = useState('one_shot');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [payDone, setPayDone] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSent, setRatingSent] = useState(false);

  const fetchQuote = async () => {
    setError('');
    try {
      const r = await fetch(`${API}/api/services/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ location_type: locationType, surface_m2: surface, cleaning_level: level })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error');
      setQuote(d);
    } catch (e: any) { setError(e.message); }
  };

  const payer = async (method: string) => {
    if (!bookingId) return;
    try {
      const r = await fetch(`${API}/api/services/bookings/${bookingId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error');
      setStatus('pagado');
      setPayDone(true);
      setShowRating(true);
    } catch (e: any) { setError(e.message); }
  };

  const enviarRating = async () => {
    if (!bookingId) return;
    try {
      await fetch(`${API}/api/services/bookings/${bookingId}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars, comment: ratingComment })
      });
      setRatingSent(true);
      setShowRating(false);
    } catch (e: any) { setError(e.message); }
  };

  const createBooking = async () => {
    setError('');
    try {
      const r = await fetch(`${API}/api/services/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          location_type: locationType,
          surface_m2: surface,
          cleaning_level: level,
          address,
          scheduled_at: scheduled,
          recurring
        })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Error');
      setBookingId(d.booking_id);
      setStatus(d.status);
    } catch (e: any) { setError(e.message); }
  };

  useEffect(() => {
    if (!bookingId) return;
    const poll = async () => {
      try {
        const r = await fetch(`${API}/api/services/bookings/${bookingId}/state`);
        const d = await r.json();
        setStatus(d.status);
      } catch (e) {}
    };
    poll();
    const t = window.setInterval(poll, 2000);
    return () => clearInterval(t);
  }, [bookingId]);

  if (bookingId) {
    return (
      <div className="h-screen flex flex-col bg-[#0B3D1E]">
        <header className="bg-[#0B3D1E] text-white px-4 py-3 text-xl font-bold">
          LOLO Limpieza <span className="text-[#84CC16] text-sm font-normal ml-2">Reserva</span>
        </header>
        <div className="flex-1 bg-white p-4 space-y-3 overflow-y-auto">
          <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4 space-y-2">
            <div className="text-lg font-bold text-[#0B3D1E]">✅ Reserva: {status}</div>
            <div className="text-xs text-gray-600">ID: {bookingId}</div>
          </div>

          {status === 'solicitado' && (
            <div className="bg-yellow-50 border border-yellow-400 rounded-xl p-3 text-sm">
              ⏳ Esperando asignación de un prestador...
            </div>
          )}
          {status === 'provider_assigned' && (
            <div className="bg-blue-50 border border-blue-400 rounded-xl p-3 text-sm">
              👤 Prestador asignado. Esperando que acepte...
            </div>
          )}
          {status === 'confirmed' && (
            <div className="bg-green-50 border border-green-400 rounded-xl p-3 text-sm">
              ✅ Prestador confirmado. El servicio está programado.
            </div>
          )}
          {status === 'in_progress' && (
            <div className="bg-purple-50 border border-purple-400 rounded-xl p-3 text-sm">
              🧹 Servicio en curso...
            </div>
          )}

          {status === 'finalizado' && !payDone && (
            <div className="space-y-2">
              <div className="text-sm font-bold text-[#0B3D1E]">💳 Elige método de pago</div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => payer('efectivo')} className="bg-green-700 text-white font-bold px-3 py-2 rounded-xl text-sm">💵 Efectivo</button>
                <button onClick={() => payer('oxxo')} className="bg-red-600 text-white font-bold px-3 py-2 rounded-xl text-sm">🏪 OXXO</button>
                <button onClick={() => payer('spei')} className="bg-purple-600 text-white font-bold px-3 py-2 rounded-xl text-sm">🏦 SPEI</button>
                <button onClick={() => payer('tarjeta')} className="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl text-sm">💳 Tarjeta</button>
              </div>
            </div>
          )}

          {showRating && !ratingSent && (
            <div className="bg-yellow-50 border-2 border-yellow-400 rounded-xl p-4 space-y-3">
              <div className="text-lg font-bold text-[#0B3D1E]">⭐ ¿Cómo fue el servicio?</div>
              <div className="flex justify-center gap-2 text-4xl">
                {[1,2,3,4,5].map(n => (
                  <button key={n} onClick={() => setStars(n)} className={n <= stars ? 'text-yellow-400' : 'text-gray-300'}>★</button>
                ))}
              </div>
              <textarea placeholder="Comentario (opcional)" value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} className="w-full p-2 border rounded" rows={2} />
              <button onClick={enviarRating} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">Enviar calificación</button>
            </div>
          )}

          {ratingSent && (
            <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4">
              <div className="text-lg font-bold text-[#0B3D1E]">✅ ¡Gracias por calificar!</div>
              <button onClick={() => { setBookingId(null); setQuote(null); setStatus(''); setPayDone(false); setRatingSent(false); setShowRating(false); }} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl mt-3">
                🔄 Nueva reserva
              </button>
            </div>
          )}

          {status === 'pagado' && !showRating && !ratingSent && (
            <button onClick={() => { setBookingId(null); setQuote(null); setStatus(''); setPayDone(false); }} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">
              🔄 Nueva reserva
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#0B3D1E]">
      <header className="bg-[#0B3D1E] text-white px-4 py-3 text-xl font-bold">
        LOLO Limpieza <span className="text-[#84CC16] text-sm font-normal ml-2">Servicios a domicilio</span>
      </header>
      <div className="flex-1 bg-white p-4 space-y-3 overflow-y-auto">
        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Tipo de lugar</label>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {['maison', 'appartement', 'bureau'].map((t) => (
              <button key={t} onClick={() => setLocationType(t)}
                className={`py-2 rounded-xl text-sm font-bold ${locationType === t ? 'bg-[#84CC16] text-[#0B3D1E]' : 'bg-gray-100'}`}>
                {t === 'maison' ? '🏠 Maison' : t === 'appartement' ? '🏢 Appt' : '💼 Bureau'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Superficie (m²)</label>
          <input type="number" value={surface} onChange={(e) => setSurface(Number(e.target.value))} className="w-full p-2 border rounded-xl mt-1" />
        </div>

        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Nivel de limpieza</label>
          <div className="grid grid-cols-3 gap-2 mt-1">
            {['standard', 'approfondi', 'post-demenagement'].map((l) => (
              <button key={l} onClick={() => setLevel(l)}
                className={`py-2 rounded-xl text-xs font-bold ${level === l ? 'bg-[#84CC16] text-[#0B3D1E]' : 'bg-gray-100'}`}>
                {l === 'standard' ? 'Standard' : l === 'approfondi' ? 'Approfondi' : 'Post-démén.'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Dirección</label>
          <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Calle 1, Centro, Querétaro" className="w-full p-2 border rounded-xl mt-1" />
        </div>

        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Fecha y hora</label>
          <input type="datetime-local" value={scheduled} onChange={(e) => setScheduled(e.target.value)} className="w-full p-2 border rounded-xl mt-1" />
        </div>

        <div>
          <label className="text-sm font-bold text-[#0B3D1E]">Frecuencia</label>
          <div className="grid grid-cols-4 gap-2 mt-1">
            {[{k:'one_shot',l:'Una vez'},{k:'weekly',l:'Semanal'},{k:'biweekly',l:'Quincenal'},{k:'monthly',l:'Mensual'}].map(({k, l}) => (
              <button key={k} onClick={() => setRecurring(k)}
                className={`py-2 rounded-xl text-xs font-bold ${recurring === k ? 'bg-[#84CC16] text-[#0B3D1E]' : 'bg-gray-100'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="text-sm text-red-600">{error}</div>}

        <button onClick={fetchQuote} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl">
          💰 Ver precio estimado
        </button>

        {quote && (
          <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4 space-y-2">
            <div className="text-sm text-gray-600">Precio estimado</div>
            <div className="text-3xl font-bold text-[#0B3D1E]">${quote.estimated_price} MXN</div>
            <button onClick={createBooking} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl mt-2">
              ✅ Reservar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}