import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/eb-garamond';
import '@fontsource/im-fell-english-sc';
// Map text (Stage 8, Caleb's font set A).
import '@fontsource/cinzel-decorative/700.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import './index.css';
import App from './App';
import { ScreenError } from './components/ScreenError';

// Installs the service worker. New versions activate on the next app launch.
if (!import.meta.env.DEV) registerSW({ immediate: true });

// Development only: lets automated tests look inside the running app.
if (import.meta.env.DEV) {
  void Promise.all([import('./lib/store'), import('./lib/db')]).then(([store, db]) => {
    (window as unknown as Record<string, unknown>).__wb = { ...store, db };
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The last net: even the app's frame failing shows a way out. */}
    <ScreenError what="the app">
      <App />
    </ScreenError>
  </StrictMode>,
);
