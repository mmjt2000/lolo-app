import { useState } from 'react';

export default function Splash({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="h-screen flex flex-col bg-white">
      <div className="flex-1 flex items-center justify-center p-4">
        <img src="/lolo-banner.png" alt="LOLO - Tu viaje, más fácil" className="w-full max-w-md rounded-2xl shadow-2xl" />
      </div>
      <div className="p-6">
        <button onClick={onEnter} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl text-lg">
          Entrar
        </button>
      </div>
    </div>
  );
}
