import type { Account, Category, Daret, FinanceData, Goal, Loan, LoanPayment, RecurringRule, Transaction, TransactionType } from '../../src/types/domain';

let n = 0;
const id = (p: string) => `${p}-${++n}`;

export const account = (o: Partial<Account> = {}): Account => ({ id: id('acc'), name: 'Banque', type: 'checking', opening_balance: 0, opening_date: '2026-01-01', sort_order: 0, archived_at: null, ...o });
export const category = (o: Partial<Category> = {}): Category => ({ id: id('cat'), parent_id: null, kind: 'expense', name: 'Divers', icon: 'tag', color: '#000000', nature: 'variable', system_key: null, sort_order: 0, archived_at: null, ...o });
export const tx = (type: TransactionType, amount: number, date: string, o: Partial<Transaction> = {}): Transaction => ({
  id: id('tx'), type, amount, date, account_id: null, to_account_id: null, category_id: null, income_source_id: null, loan_id: null, loan_payment_id: null, daret_id: null,
  recurring_id: null, description: null, note: null, is_unexpected: false, created_at: '', ...o });
export const goal = (o: Partial<Goal> = {}): Goal => ({ id: id('goal'), name: 'Objectif', description: null, kind: 'standard', target_amount: 1_000_000, start_date: '2026-01-01', target_date: null, priority: 0, status: 'active', icon: 'target', notes: null, ...o });
export const loan = (o: Partial<Loan> = {}): Loan => {
  const principal = o.opening_principal ?? 500_000;
  return { id: id('loan'), direction: 'owed', name: 'Prêt', counterparty: 'Banque', loan_type: 'bank', initial_principal: principal, opening_principal: principal, origin: 'existing', interest_rate: null, start_date: '2026-01-01', due_date: null, installment_amount: null, payment_frequency: null, status: 'active', notes: null, ...o };
};
export const payment = (loan_id: string, principal: number, date: string, o: Partial<LoanPayment> = {}): LoanPayment => ({ id: id('pay'), loan_id, kind: 'payment', date, principal, interest: 0, fees: 0, account_id: null, note: null, ...o });
export const daret = (o: Partial<Daret> = {}): Daret => ({ id: id('daret'), name: 'Daret', contribution: 100_000, members: 10, frequency: 'monthly', interval_count: 1, start_date: '2026-04-05', my_turn: 3, opening_rounds: 0, opening_received: false, notes: null, ...o });
export const rule = (o: Partial<RecurringRule> & Pick<RecurringRule, 'account_id'>): RecurringRule => ({ id: id('rule'), name: 'Règle', type: 'expense', amount: 10_000, to_account_id: null, category_id: null, income_source_id: null, loan_id: null, goal_id: null, daret_id: null, reminder_days: null, frequency: 'monthly', interval_count: 1, start_date: '2026-01-31', end_date: null, active: true, ...o });

export const data = (o: Partial<FinanceData> = {}): FinanceData => ({
  today: '2026-06-15',
  settings: { currency: 'MAD', currency_label: 'DH', timezone: 'Africa/Casablanca', date_format: 'DD/MM/YYYY', budget_info_pct: 70, budget_warning_pct: 85, budget_limit_pct: 100, savings_rate_target: 20, emergency_months: 3, auto_logout_minutes: null, reminder_hour: 9, reminder_show_amount: false, daily_min: null, daily_max: null },
  accounts: [], categories: [], sources: [], transactions: [], budgets: [], goals: [], allocations: [], loans: [], loanPayments: [], darets: [], rules: [], occurrences: [], ...o,
});
