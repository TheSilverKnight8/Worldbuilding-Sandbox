import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AppShell } from './components/AppShell';
import { DialogHost } from './components/dialogs';
import { ScreenError } from './components/ScreenError';
import { flushSaves, hasUnsavedChanges, initApp } from './lib/store';
import { Home } from './pages/Home';
import { WorldPage } from './pages/World';

/** The pages, with crash safety round them: a page that fails shows a message, and another page tries again. */
function Screens() {
  const { pathname } = useLocation();
  return (
    <ScreenError what="this page" resetKey={pathname}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/world/:id/*" element={<WorldPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ScreenError>
  );
}

export default function App() {
  useEffect(() => {
    void initApp();
    // Saving happens half a second after an edit. Save at once when the app is hidden
    // or closed, and warn if the window closes before that save is done.
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flushSaves();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges()) return;
      void flushSaves();
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppShell>
        <Screens />
      </AppShell>
      <DialogHost />
    </BrowserRouter>
  );
}
