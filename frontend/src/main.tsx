import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

// Installable app (PWA). Production web build only: in `npm run dev` a service worker would get in the way of hot
// reload, and the Android/Windows apps (VITE_NATIVE=1) already ship their files inside the app.
if (import.meta.env.PROD && !import.meta.env.VITE_NATIVE && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* the site still works without it */ });
  });
}
