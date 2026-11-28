import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import './styles/global.css';
import { App } from './App';
import { appBase } from './lib/config';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${appBase}/sw.js`, { scope: `${appBase}/` }).catch(() => {
      // Offline support is optional; never block the app for it.
    });
  });
}
