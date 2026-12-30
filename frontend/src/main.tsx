import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import Chauffeur from './Chauffeur'
import Admin from './Admin'
import Limpieza from './Limpieza'
import Prestataire from './Prestataire'
import Track from './Track'
import Envios from './Envios'

const path = window.location.pathname;
const rootElement = document.getElementById('root')!;
const root = createRoot(rootElement);

root.render(
  <StrictMode>
    {path.startsWith('/track/') ? <Track />
     : path === '/chauffeur' ? <Chauffeur />
     : path === '/admin' ? <Admin />
     : path === '/limpieza' ? <Limpieza />
     : path === '/prestataire' ? <Prestataire />
     : path === '/envios' ? <Envios />
     : <App />}
  </StrictMode>
)