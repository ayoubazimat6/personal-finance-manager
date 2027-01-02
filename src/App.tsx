import { lazy, useMemo } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router';
import { Button, Loading } from './components/ui';
import { AuthFrame, AuthPage, MfaChallenge, ResetPassword } from './features/auth/AuthPage';
import { useAuth } from './hooks/useAuth';
import { DataProvider } from './hooks/useData';
import { QuickAddProvider } from './hooks/useQuickAdd';
import { Shell } from './layouts/Shell';
import { isConfigured, supabase } from './services/supabase';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const GoalPage = lazy(() => import('./pages/GoalPage'));
const MorePage = lazy(() => import('./pages/MorePage'));
const AccountsPage = lazy(() => import('./pages/AccountsPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const IncomePage = lazy(() => import('./pages/IncomePage'));
const LoansPage = lazy(() => import('./pages/LoansPage'));
const LoanPage = lazy(() => import('./pages/LoanPage'));
const DaretsPage = lazy(() => import('./pages/DaretsPage'));
const DaretPage = lazy(() => import('./pages/DaretPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const StatementsPage = lazy(() => import('./pages/StatementsPage'));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

const signOut = () => void supabase.auth.signOut({ scope: 'local' });

export function App() {
  if (!isConfigured) return <AuthFrame title="Configuration à terminer"><p>L'adresse et la clé publique de ton projet Supabase manquent. Renseigne <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>, puis reconstruis l'application. Le guide est dans <code>docs/INSTALLATION.md</code>.</p></AuthFrame>;
  return <BrowserRouter><Gate /></BrowserRouter>;
}

function Gate() {
  const { state, userId, checkLevel, endRecovery } = useAuth();
  if (state === 'loading') return <Loading label="Ouverture" />;
  if (state === 'signed-out') return <AuthPage />;
  if (state === 'mfa') return <MfaChallenge onDone={() => void checkLevel()} />;
  if (state === 'recovery') return <ResetPassword onDone={endRecovery} />;
  return (
    <DataProvider key={userId} loading={<Loading />}
      denied={<AuthFrame title="Accès refusé"><p className="mb-6">Cette application est privée. Ce compte n'en est pas le propriétaire.</p><Button onClick={signOut}>Se déconnecter</Button></AuthFrame>}
      failed={(message, retry) => <AuthFrame title="Impossible de charger tes données"><p className="mb-6">{message}</p><div className="flex gap-3"><Button onClick={retry}>Réessayer</Button><Button variant="secondary" onClick={signOut}>Se déconnecter</Button></div></AuthFrame>}>
      <Main />
    </DataProvider>
  );
}

function Main() {
  // Raccourci de l'icône installée : « Ajouter une dépense »
  const [params] = useSearchParams();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initial = useMemo(() => (params.get('ajouter') === 'depense' ? { preset: { type: 'expense' as const } } : undefined), []);
  return (
    <QuickAddProvider initial={initial}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<DashboardPage />} />
          <Route path="operations" element={<TransactionsPage />} />
          <Route path="budgets" element={<BudgetsPage />} />
          <Route path="objectifs" element={<GoalsPage />} />
          <Route path="objectifs/:id" element={<GoalPage />} />
          <Route path="plus" element={<MorePage />} />
          <Route path="comptes" element={<AccountsPage />} />
          <Route path="comptes/:id" element={<AccountPage />} />
          <Route path="revenus" element={<IncomePage />} />
          <Route path="dettes" element={<LoansPage />} />
          <Route path="dettes/:id" element={<LoanPage />} />
          <Route path="darets" element={<DaretsPage />} />
          <Route path="darets/:id" element={<DaretPage />} />
          <Route path="calendrier" element={<CalendarPage />} />
          <Route path="releves" element={<StatementsPage />} />
          <Route path="analyses" element={<AnalyticsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="reglages" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </QuickAddProvider>
  );
}
