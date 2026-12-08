import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/amiri-quran/400.css';
import App from './App';
import './index.css';

// Register offline-first PWA Service Worker in production web environments
if (
  'serviceWorker' in navigator &&
  import.meta.env.PROD &&
  !('__TAURI_INTERNALS__' in window)
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal in restricted WebView/preview contexts
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
