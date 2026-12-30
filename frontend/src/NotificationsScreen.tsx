import { useEffect, useState, useRef } from 'react';

const USER_ID = 'dd7dfe72-6c7e-494c-9a21-bafa069b1cf0';

export default function NotificationsScreen() {
  const [notifs, setNotifs] = useState<any[]>([]);
  const [count, setCount] = useState(0);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/notifications/unread/${USER_ID}`)
      .then((r) => r.json())
      .then((d) => { setNotifs(d.notifications || []); setCount(d.count || 0); });

    ws.current = new WebSocket(`${import.meta.env.VITE_WS_URL}/api/notifications/ws/${USER_ID}`);
    ws.current.onmessage = (ev) => {
      const n = JSON.parse(ev.data);
      setNotifs((prev) => [{ id: Date.now().toString(), title: n.title, body: n.body, created_at: new Date().toISOString() }, ...prev]);
      setCount((c) => c + 1);
    };
    return () => ws.current?.close();
  }, []);

  const markAllRead = async () => {
    await fetch(`${import.meta.env.VITE_API_URL}/api/notifications/mark-read/${USER_ID}`, { method: 'POST' });
    setCount(0);
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <header className="bg-lolo-green text-white px-4 py-3 text-xl font-bold flex items-center justify-between">
        <div>LOLO <span className="text-lolo-lime text-sm ml-2">Notificaciones</span></div>
        {count > 0 && <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded-full">{count}</span>}
      </header>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {notifs.length === 0 && <div className="text-gray-500 text-center py-8">Sin notificaciones</div>}
        {notifs.map((n) => (
          <div key={n.id} className="bg-white rounded-xl p-4 shadow-sm border-l-4 border-lolo-lime">
            <div className="font-bold text-lolo-green">{n.title}</div>
            <div className="text-sm text-gray-600 mt-1">{n.body}</div>
            <div className="text-xs text-gray-400 mt-2">{new Date(n.created_at).toLocaleString('es-MX')}</div>
          </div>
        ))}
      </div>
      {count > 0 && (
        <button onClick={markAllRead} className="m-4 bg-lolo-green text-white font-bold py-3 rounded-xl">
          Marcar todas como leidas
        </button>
      )}
    </div>
  );
}


