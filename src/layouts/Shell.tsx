import { ArrowLeftRight, CalendarDays, ChartColumn, Ellipsis, FileText, Gauge, HandCoins, LayoutGrid, LogOut, Plus, Settings, Tags, Target, TrendingUp, Wallet, UsersRound, WalletCards, WifiOff } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Button, cx, Loading } from '../components/ui';
import { useData } from '../hooks/useData';
import { useQuickAdd } from '../hooks/useQuickAdd';
import { syncPush } from '../services/push';
import { supabase } from '../services/supabase';

const MAIN = [
  { to: '/', label: 'Accueil', icon: Gauge }, { to: '/operations', label: 'Opérations', icon: ArrowLeftRight }, { to: '/budgets', label: 'Budgets', icon: LayoutGrid }, { to: '/objectifs', label: 'Objectifs', icon: Target },
];
export const MORE = [
  { to: '/comptes', label: 'Comptes', detail: 'Soldes et historique', icon: Wallet }, { to: '/revenus', label: 'Revenus', detail: 'Sources, attendu et reçu', icon: TrendingUp }, { to: '/dettes', label: 'Dettes et prêts', detail: 'Ce que tu dois, ce qu’on te doit', icon: HandCoins },
  { to: '/darets', label: 'Darets', detail: 'Épargne collective, tours et cagnotte', icon: UsersRound }, { to: '/calendrier', label: 'Calendrier', detail: 'Charges fixes, échéances et rappels', icon: CalendarDays }, { to: '/releves', label: 'Relevés', detail: 'Mois, année ou dates, en PDF', icon: FileText }, { to: '/analyses', label: 'Analyses', detail: 'Tendances, prévisions, santé financière', icon: ChartColumn },
  { to: '/categories', label: 'Catégories', detail: 'Ajouter, renommer, classer', icon: Tags }, { to: '/reglages', label: 'Réglages', detail: 'Affichage, sécurité, sauvegarde', icon: Settings },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    addEventListener('online', update); addEventListener('offline', update);
    return () => { removeEventListener('online', update); removeEventListener('offline', update); };
  }, []);
  return online;
}

/** Déconnecte après la durée d'inactivité choisie, même si l'onglet était en veille. */
function useAutoLogout(minutes: number | null) {
  useEffect(() => {
    if (!minutes) return;
    let last = Date.now();
    const touch = () => { if (Date.now() - last < minutes * 60_000) last = Date.now(); };
    const verify = () => { if (Date.now() - last >= minutes * 60_000) void supabase.auth.signOut({ scope: 'local' }); };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const e of events) addEventListener(e, touch, { passive: true });
    document.addEventListener('visibilitychange', verify);
    const timer = setInterval(verify, 15_000);
    return () => { for (const e of events) removeEventListener(e, touch); document.removeEventListener('visibilitychange', verify); clearInterval(timer); };
  }, [minutes]);
}

export function Shell() {
  const { settings } = useData();
  const add = useQuickAdd();
  const online = useOnline();
  const { pathname } = useLocation();
  useAutoLogout(settings.auto_logout_minutes);
  useEffect(() => { void syncPush(); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const inMore = pathname === '/plus' || MORE.some((m) => pathname.startsWith(m.to));

  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#contenu" className="sr-only z-50 rounded-lg bg-accent px-4 py-3 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Aller au contenu</a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r bg-sunken p-4 lg:flex">
        <p className="mb-5 flex items-center gap-3 px-2 text-lg font-bold"><WalletCards className="size-6 text-accent" aria-hidden />Mes finances</p>
        <Button onClick={() => add()} className="mb-5"><Plus className="size-5" aria-hidden />Ajouter</Button>
        <nav aria-label="Navigation principale"><ul className="space-y-0.5">{[...MAIN, ...MORE].map(({ to, label, icon: I }) => <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium', isActive ? 'bg-accent-soft text-ink' : 'text-muted hover:text-ink')}><I className="size-5" aria-hidden />{label}</NavLink></li>)}</ul></nav>
        <button type="button" onClick={() => void supabase.auth.signOut({ scope: 'local' })} className="mt-auto flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium text-muted hover:text-ink"><LogOut className="size-5" aria-hidden />Se déconnecter</button>
      </aside>
      <div className="min-w-0">
        {!online && <p role="status" className="flex items-center gap-2 bg-ink px-4 py-2.5 text-bg"><WifiOff className="size-4 shrink-0" aria-hidden />Hors connexion : les chiffres peuvent dater et rien ne peut être enregistré.</p>}
        <main id="contenu" tabIndex={-1} className="outline-none"><Suspense fallback={<Loading label="Ouverture" />}><Outlet /></Suspense></main>
      </div>
      <button type="button" aria-label="Ajouter une opération" onClick={() => add()} className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 grid size-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-lg lg:hidden"><Plus className="size-7" /></button>
      <nav aria-label="Navigation principale" className="safe-bottom fixed inset-x-0 bottom-0 z-10 border-t bg-bg lg:hidden">
        <ul className="grid grid-cols-5">{[...MAIN, { to: '/plus', label: 'Plus', icon: Ellipsis }].map(({ to, label, icon: I }) => (
          <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => cx('flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium', isActive || (to === '/plus' && inMore) ? 'text-accent' : 'text-muted')}><I className="size-6" aria-hidden />{label}</NavLink></li>
        ))}</ul>
      </nav>
    </div>
  );
}
