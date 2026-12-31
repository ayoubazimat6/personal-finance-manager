import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ToastProvider } from './components/Toast';
import './index.css';

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: true }, mutations: { retry: false } },
});

/** Dernier filet : un écran utile, sans détail technique ni montant. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto max-w-sm px-5 py-20"><h1 className="mb-3 text-2xl font-bold">L'affichage a rencontré un problème</h1><p className="mb-6">Tes données ne sont pas touchées. Recharge l'application pour continuer.</p><button type="button" className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent" onClick={() => location.assign('/')}>Recharger</button></main>;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Boundary><QueryClientProvider client={client}><ToastProvider><App /></ToastProvider></QueryClientProvider></Boundary></StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      // Une nouvelle version s'installe en arrière-plan et prend effet à la prochaine ouverture.
      const activate = () => { if (document.hidden) registration.waiting?.postMessage('update'); };
      document.addEventListener('visibilitychange', activate);
    } catch { /* l'application fonctionne sans */ }
  });
}
