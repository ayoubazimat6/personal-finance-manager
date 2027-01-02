import type { Account, Budget, Category, Cents, Daret, Goal, GoalAllocation, IncomeSource, IsoDate, Loan, LoanPayment, OccurrenceRecord, RecurringRule, Settings, Transaction } from '../types/domain';
import { toCents, toDecimal } from '../lib/money';
import { supabase } from './supabase';

/**
 * Accès aux données. Chaque montant est lu en texte (::text) puis converti en centimes entiers,
 * et renvoyé en décimal exact. Les requêtes sont paramétrées par PostgREST : pas de SQL construit à la main.
 */
export interface Tables {
  app_settings: Settings;
  accounts: Account;
  categories: Category;
  income_sources: IncomeSource;
  transactions: Transaction;
  budgets: Budget;
  savings_goals: Goal;
  goal_allocations: GoalAllocation;
  loans: Loan;
  loan_payments: LoanPayment;
  darets: Daret;
  recurring_transactions: RecurringRule;
  recurring_occurrences: OccurrenceRecord;
}
export type TableName = keyof Tables;

type Column<T> = keyof T & string;
interface Spec<T> { columns: Column<T>[]; money: Column<T>[] }
const spec = <T>(columns: Column<T>[], money: Column<T>[] = []): Spec<T> => ({ columns, money });

const SPECS: { [K in TableName]: Spec<Tables[K]> } = {
  app_settings: spec<Settings>(['currency', 'currency_label', 'timezone', 'date_format', 'budget_info_pct', 'budget_warning_pct', 'budget_limit_pct', 'savings_rate_target', 'emergency_months', 'auto_logout_minutes', 'reminder_hour', 'reminder_show_amount'], ['daily_min', 'daily_max']),
  accounts: spec<Account>(['id', 'name', 'type', 'opening_date', 'sort_order', 'archived_at'], ['opening_balance']),
  categories: spec<Category>(['id', 'parent_id', 'kind', 'name', 'icon', 'color', 'nature', 'system_key', 'sort_order', 'archived_at']),
  income_sources: spec<IncomeSource>(['id', 'name', 'type', 'archived_at']),
  transactions: spec<Transaction>(['id', 'type', 'date', 'account_id', 'to_account_id', 'category_id', 'income_source_id', 'loan_id', 'loan_payment_id', 'daret_id', 'recurring_id', 'description', 'note', 'is_unexpected', 'created_at'], ['amount']),
  budgets: spec<Budget>(['id', 'category_id', 'month'], ['amount']),
  savings_goals: spec<Goal>(['id', 'name', 'description', 'kind', 'start_date', 'target_date', 'priority', 'status', 'icon', 'notes'], ['target_amount']),
  goal_allocations: spec<GoalAllocation>(['id', 'goal_id', 'date', 'transaction_id', 'recurring_id', 'note'], ['amount']),
  loans: spec<Loan>(['id', 'direction', 'name', 'counterparty', 'loan_type', 'origin', 'interest_rate', 'start_date', 'due_date', 'payment_frequency', 'status', 'notes'], ['initial_principal', 'opening_principal', 'installment_amount']),
  loan_payments: spec<LoanPayment>(['id', 'loan_id', 'kind', 'date', 'account_id', 'note'], ['principal', 'interest', 'fees']),
  darets: spec<Daret>(['id', 'name', 'members', 'frequency', 'interval_count', 'start_date', 'my_turn', 'opening_rounds', 'opening_received', 'notes'], ['contribution']),
  recurring_transactions: spec<RecurringRule>(['id', 'name', 'type', 'account_id', 'to_account_id', 'category_id', 'income_source_id', 'loan_id', 'goal_id', 'daret_id', 'frequency', 'interval_count', 'start_date', 'end_date', 'active', 'reminder_days'], ['amount']),
  recurring_occurrences: spec<OccurrenceRecord>(['id', 'recurring_id', 'due_date', 'status', 'override_date', 'transaction_id', 'loan_payment_id', 'allocation_id'], ['override_amount']),
};

const PAGE = 1000;

/** Lit une table entière, page par page (l'API limite chaque réponse à 1 000 lignes). */
export async function fetchAll<K extends TableName>(table: K): Promise<Tables[K][]> {
  const { columns, money } = SPECS[table];
  const select = [...columns, ...money.map((m) => `${m}::text`)].join(',');
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select(select);
    if (table === 'transactions') query = query.order('date', { ascending: false }).order('created_at', { ascending: false });
    const { data, error } = await query.order(table === 'app_settings' ? 'user_id' : 'id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE) break;
  }
  for (const row of rows) for (const m of money) if (row[m] !== null) row[m] = toCents(row[m] as string);
  return rows as unknown as Tables[K][];
}

type Row = Record<string, unknown>;
function encode<K extends TableName>(table: K, values: Partial<Tables[K]>): Row {
  const row: Row = { ...values };
  for (const m of SPECS[table].money) if (typeof row[m] === 'number') row[m] = toDecimal(row[m] as Cents);
  return row;
}

async function check(request: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await request;
  if (error) throw error;
}

export type Draft<T extends { id: string }> = Partial<T>;

/** Crée (sans id) ou modifie (avec id) une ligne. user_id est toujours fourni par la session côté base. */
export async function save<K extends Exclude<TableName, 'app_settings'>>(table: K, values: Partial<Tables[K]> & { id?: string }): Promise<void> {
  const { id, ...rest } = values;
  const row = encode(table, rest as Partial<Tables[K]>);
  if (id) await check(supabase.from(table).update(row).eq('id', id).select('id').single());
  else await check(supabase.from(table).insert(row));
}

export const remove = (table: Exclude<TableName, 'app_settings'>, id: string): Promise<void> => check(supabase.from(table).delete().eq('id', id).select('id').single());

export async function saveSettings(values: Partial<Settings>): Promise<void> {
  const { data } = await supabase.auth.getSession();
  await check(supabase.from('app_settings').update(encode('app_settings', values)).eq('user_id', data.session?.user.id ?? '').select('id').single());
}

async function rpc<T = void>(name: string, args: Row = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export type NewLoan = Pick<Loan, 'direction' | 'name' | 'counterparty' | 'loan_type' | 'initial_principal' | 'opening_principal' | 'origin' | 'interest_rate' | 'start_date' | 'due_date' | 'installment_amount' | 'payment_frequency' | 'notes'>;

export const createLoan = (loan: NewLoan, accountId: string | null, categoryId: string | null): Promise<string> =>
  rpc('create_loan', { p_loan: encode('loans', loan), p_account_id: accountId, p_category_id: categoryId });

export const recordLoanPayment = (p: { loanId: string; date: IsoDate; principal: Cents; interest: Cents; fees: Cents; accountId: string; note: string | null }): Promise<void> =>
  rpc('record_loan_payment', { p_loan_id: p.loanId, p_date: p.date, p_principal: toDecimal(p.principal), p_interest: toDecimal(p.interest), p_fees: toDecimal(p.fees), p_account_id: p.accountId, p_note: p.note });

export const adjustLoan = (loanId: string, date: IsoDate, newRemaining: Cents, note: string | null): Promise<void> =>
  rpc('adjust_loan', { p_loan_id: loanId, p_date: date, p_new_remaining: toDecimal(newRemaining), p_note: note });

export const contributeToGoal = (p: { goalId: string; amount: Cents; date: IsoDate; from: string | null; to: string | null; note: string | null }): Promise<void> =>
  rpc('contribute_to_goal', { p_goal_id: p.goalId, p_amount: toDecimal(p.amount), p_date: p.date, p_from_account_id: p.from, p_to_account_id: p.to, p_note: p.note });

export type NewDaret = Omit<Daret, 'id'>;
export const createDaret = (daret: NewDaret, accountId: string, reminderDays: number | null): Promise<string> =>
  rpc('create_daret', { p_daret: encode('darets', daret), p_account_id: accountId, p_reminder_days: reminderDays });
export const updateDaret = (p: { id: string; name: string; turn: number | null; accountId: string; reminderDays: number | null; notes: string | null }): Promise<void> =>
  rpc('update_daret', { p_daret_id: p.id, p_name: p.name, p_my_turn: p.turn, p_account_id: p.accountId, p_reminder_days: p.reminderDays, p_notes: p.notes });

/** Appareils inscrits aux notifications. */
export const saveSubscription = (s: { endpoint: string; p256dh: string; auth: string }): Promise<void> =>
  check(supabase.from('push_subscriptions').upsert(s, { onConflict: 'user_id,endpoint' }));
export const removeSubscription = (endpoint: string): Promise<void> => check(supabase.from('push_subscriptions').delete().eq('endpoint', endpoint));
export const pushPublicKey = (): Promise<string | null> => rpc('push_public_key');
export const sendTestNotification = (): Promise<void> => rpc('send_test_notification');
export async function setAllReminders(ids: string[], days: number | null): Promise<void> {
  await check(supabase.from('recurring_transactions').update({ reminder_days: days }).in('id', ids));
}

export const setBudget = (categoryId: string | null, month: IsoDate, amount: Cents | null, onlyThisMonth: boolean): Promise<void> =>
  rpc('set_budget', { p_category_id: categoryId, p_month: month, p_amount: amount === null ? null : toDecimal(amount), p_only_this_month: onlyThisMonth });

export const confirmOccurrence = (p: { ruleId: string; due: IsoDate; date: IsoDate; amount: Cents; accountId: string; interest: Cents; fees: Cents }): Promise<void> =>
  rpc('confirm_occurrence', { p_recurring_id: p.ruleId, p_due_date: p.due, p_date: p.date, p_amount: toDecimal(p.amount), p_account_id: p.accountId, p_interest: toDecimal(p.interest), p_fees: toDecimal(p.fees) });

/** Annule ou reporte une seule échéance. */
export const markOccurrence = (ruleId: string, due: IsoDate, change: { status: 'skipped' } | { status: 'modified'; override_date: IsoDate; override_amount: Cents }): Promise<void> =>
  check(supabase.from('recurring_occurrences').upsert({ recurring_id: ruleId, due_date: due, override_date: null, ...encode('recurring_occurrences', change) }, { onConflict: 'user_id,recurring_id,due_date' }));

export const resetOccurrence = (ruleId: string, due: IsoDate): Promise<void> =>
  check(supabase.from('recurring_occurrences').delete().eq('recurring_id', ruleId).eq('due_date', due).neq('status', 'confirmed'));

export const reorderCategories = (ids: string[]): Promise<void> => rpc('reorder_categories', { p_ids: ids });
export const reorderGoals = (ids: string[]): Promise<void> => rpc('reorder_goals', { p_ids: ids });
export const deleteAllData = (): Promise<void> => rpc('delete_all_my_data');
export const restoreDefaultCategories = (): Promise<void> => rpc('restore_default_categories');
export const deleteAccount = (): Promise<void> => rpc('delete_my_account');
export const restoreBackup = (backup: unknown): Promise<void> => rpc('restore_backup', { p_backup: backup });

const BACKUP_TABLES = ['accounts', 'categories', 'income_sources', 'savings_goals', 'loans', 'darets', 'recurring_transactions', 'loan_payments', 'transactions', 'goal_allocations', 'budgets', 'recurring_occurrences'] as const;

/** Sauvegarde complète. Lue directement en base, montants en texte décimal, pour être restaurable à l'identique. */
export async function buildBackup(): Promise<Row> {
  const data: Row = {};
  for (const table of BACKUP_TABLES) {
    const { columns, money } = SPECS[table];
    const rows: unknown[] = [];
    const select = [...columns.filter((c) => c !== ('created_at' as never)), 'created_at', 'updated_at', ...money.map((m) => `${m}::text`)].join(',');
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await supabase.from(table).select(select).order('id').range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[table] = rows;
  }
  data.app_settings = (await fetchAll('app_settings'))[0];
  return { format: 'personal-finance-manager', version: 1, exported_at: new Date().toISOString(), data };
}
