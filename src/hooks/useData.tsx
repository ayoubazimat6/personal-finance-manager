import { useQueries, useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { todayIn } from '../lib/dates';
import { formatMoney, type FormatOptions } from '../lib/money';
import { formatDate } from '../lib/dates';
import { fetchAll, type TableName } from '../services/api';
import { errorMessage } from '../services/errors';
import type { Cents, FinanceData, IsoDate } from '../types/domain';
import { useToast } from '../components/Toast';

const TABLES = ['app_settings', 'accounts', 'categories', 'income_sources', 'transactions', 'budgets', 'savings_goals', 'goal_allocations', 'loans', 'loan_payments', 'recurring_transactions', 'recurring_occurrences', 'darets'] as const;

const DataContext = createContext<FinanceData | null>(null);

/** Données chargées en mémoire uniquement : jamais dans localStorage, IndexedDB ou le cache du service worker. */
export function DataProvider({ children, loading, failed, denied }: { children: ReactNode; loading: ReactNode; failed: (message: string, retry: () => void) => ReactNode; denied: ReactNode }) {
  const client = useQueryClient();
  const results = useQueries({ queries: TABLES.map((t) => ({ queryKey: ['data', t], queryFn: () => fetchAll(t) as Promise<unknown[]> })) });
  const settings = (results[0]?.data as FinanceData['settings'][] | undefined)?.[0];
  const [today, setToday] = useState<IsoDate | null>(null);

  useEffect(() => {
    if (!settings) return;
    const update = () => setToday(todayIn(settings.timezone));
    update();
    // Une application installée peut rester ouverte plusieurs jours.
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [settings]);

  const versions = results.map((r) => r.dataUpdatedAt).join();
  const data = useMemo<FinanceData | null>(() => {
    if (!settings || !today || results.some((r) => !r.data)) return null;
    const [, accounts, categories, sources, transactions, budgets, goals, allocations, loans, loanPayments, rules, occurrences, darets] = results.map((r) => r.data) as [unknown, FinanceData['accounts'], FinanceData['categories'], FinanceData['sources'], FinanceData['transactions'], FinanceData['budgets'], FinanceData['goals'], FinanceData['allocations'], FinanceData['loans'], FinanceData['loanPayments'], FinanceData['rules'], FinanceData['occurrences'], FinanceData['darets']];
    const bySort = <T extends { sort_order: number; name: string }>(list: T[]) => [...list].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'fr'));
    return { today, settings, accounts: bySort(accounts), categories: bySort(categories), sources: [...sources].sort((a, b) => a.name.localeCompare(b.name, 'fr')), transactions, budgets, goals, allocations, loans, loanPayments, rules, occurrences, darets };
    // versions résume l'état des treize requêtes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions, today, settings]);

  const error = results.find((r) => r.error && !r.data)?.error;
  if (error) return failed(errorMessage(error), () => void client.refetchQueries({ queryKey: ['data'] }));
  if (results[0]?.data && !settings) return denied;
  if (!data) return loading;
  return <DataContext value={data}>{children}</DataContext>;
}

export function useData(): FinanceData {
  const data = use(DataContext);
  if (!data) throw new Error('useData hors de DataProvider');
  return data;
}

/** Formats selon les réglages de l'utilisateur. */
export function useFormat() {
  const { settings } = useData();
  return useMemo(() => ({
    money: (c: Cents, o: FormatOptions = {}) => formatMoney(c, { label: settings.currency_label, ...o }),
    date: (d: IsoDate) => formatDate(d, settings.date_format),
  }), [settings]);
}

const RELATED: Partial<Record<TableName, TableName[]>> = {
  transactions: ['goal_allocations', 'recurring_occurrences'],
  loan_payments: ['transactions', 'loans', 'recurring_occurrences'],
  loans: ['transactions', 'loan_payments', 'recurring_transactions', 'recurring_occurrences'],
  savings_goals: ['goal_allocations', 'recurring_transactions', 'recurring_occurrences'],
  goal_allocations: ['transactions', 'recurring_occurrences'],
  recurring_transactions: ['recurring_occurrences'],
  recurring_occurrences: ['transactions', 'loan_payments', 'loans', 'goal_allocations'],
  categories: ['budgets'],
  darets: ['transactions', 'recurring_transactions', 'recurring_occurrences'],
};

/** Exécute une écriture, recharge les tables touchées, annonce le résultat. Renvoie true si tout a réussi. */
export function useAction() {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action: () => Promise<unknown>, { refresh, done }: { refresh?: TableName; done?: string }): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      const tables = refresh ? [refresh, ...(RELATED[refresh] ?? [])] : TABLES;
      await Promise.all(tables.map((t) => client.invalidateQueries({ queryKey: ['data', t] })));
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorMessage(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }, [client, toast]);
  return { run, busy };
}
