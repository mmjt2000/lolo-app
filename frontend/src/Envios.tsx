import { useEffect, useState } from 'react';

const API = 'import.meta.env.VITE_API_URL || 'http://localhost:8000'';
const SENDER_ID = 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0';

export default function Envios() {
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [desc, setDesc] = useState('Paquete');
  const [weight, setWeight] = useState(1);
  const [quote, setQuote] = useState<number | null>(null);
  const [envioId, setEnvioId] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!envioId) return;
    const poll = async () => {
      try {
        const r = await fetch(`${API}/api/envios/${envioId}/state`);
        const d = await r.json();
        setStatus(d.status);
      } catch {}
    };
    poll();
    const t = window.setInterval(poll, 2000);
    return () => clearInterval(t);
  }, [envioId]);

  const getQuote = async () => {
    const r = await fetch(`${API}/api/envios/quote`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender_id: SENDER_ID, pickup_address: pickup, dropoff_address: dropoff, weight_kg: weight })
    });
    const d = await r.json();
    setQuote(d.estimated_price);
  };

  const createEnvio = async () => {
    const r = await fetch(`${API}/api/envios/`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender_id: SENDER_ID, pickup_address: pickup, dropoff_address: dropoff, package_desc: desc, weight_kg: weight })
    });
    const d = await r.json();
    setEnvioId(d.envio_id); setPin(d.delivery_pin); setStatus(d.status);
  };

  if (envioId) {
    return (
      <div className="h-screen flex flex-col bg-[#0B3D1E]">
        <header className="bg-[#0B3D1E] text-white px-4 py-3 text-xl font-bold">LOLO Envíos <span className="text-[#84CC16] text-sm font-normal ml-2">Seguimiento</span></header>
        <div className="flex-1 bg-white p-4 space-y-3 overflow-y-auto">
          <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4 space-y-2">
            <div className="text-lg font-bold text-[#0B3D1E]">Estado: {status}</div>
            <div className="text-xs text-gray-600">ID: {envioId}</div>
          </div>
          <div className="bg-yellow-100 border-2 border-yellow-400 rounded-xl p-3 text-center">
            <div className="text-xs text-gray-600">🔑 PIN de entrega (dale al destinatario)</div>
            <div className="text-3xl font-mono font-bold text-[#0B3D1E] tracking-widest">{pin}</div>
          </div>
          {status === 'solicitado' && <div className="text-sm text-gray-600">⏳ Buscando conductor...</div>}
          {status === 'driver_assigned' && <div className="text-sm text-blue-600">🚗 Conductor asignado</div>}
          {status === 'in_transit' && <div className="text-sm text-purple-600">📦 Paquete en camino</div>}
          {status === 'delivered' && <div className="text-sm text-green-600 font-bold">✅ Paquete entregado</div>}
          <button onClick={() => { setEnvioId(null); setPin(null); setQuote(null); setStatus(''); }} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl">🔄 Nuevo envío</button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#0B3D1E]">
      <header className="bg-[#0B3D1E] text-white px-4 py-3 text-xl font-bold">LOLO Envíos <span className="text-[#84CC16] text-sm font-normal ml-2">Paquetería local</span></header>
      <div className="flex-1 bg-white p-4 space-y-3 overflow-y-auto">
        <div><label className="text-sm font-bold text-[#0B3D1E]">Dirección de recogida</label><input value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Calle 1, Centro" className="w-full p-2 border rounded-xl mt-1" /></div>
        <div><label className="text-sm font-bold text-[#0B3D1E]">Dirección de entrega</label><input value={dropoff} onChange={(e) => setDropoff(e.target.value)} placeholder="Calle 2, Norte" className="w-full p-2 border rounded-xl mt-1" /></div>
        <div><label className="text-sm font-bold text-[#0B3D1E]">Descripción</label><input value={desc} onChange={(e) => setDesc(e.target.value)} className="w-full p-2 border rounded-xl mt-1" /></div>
        <div><label className="text-sm font-bold text-[#0B3D1E]">Peso (kg)</label><input type="number" value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="w-full p-2 border rounded-xl mt-1" /></div>
        <button onClick={getQuote} className="w-full bg-[#0B3D1E] text-white font-bold px-4 py-3 rounded-xl">💰 Ver precio</button>
        {quote && (
          <div className="bg-green-50 border-2 border-green-400 rounded-xl p-4">
            <div className="text-2xl font-bold text-[#0B3D1E]">${quote} MXN</div>
            <button onClick={createEnvio} className="w-full bg-[#84CC16] text-[#0B3D1E] font-bold px-4 py-3 rounded-xl mt-2">✅ Enviar paquete</button>
          </div>
        )}
      </div>
    </div>
  );
}
