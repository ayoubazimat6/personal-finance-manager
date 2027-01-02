/** Montant en centimes entiers. Aucun calcul financier ne se fait sur des décimales flottantes. */
export type Cents = number;
/** Date civile « AAAA-MM-JJ », sans fuseau. */
export type IsoDate = string;

export type AccountType = 'checking' | 'cash' | 'savings' | 'reserve';
export type CategoryKind = 'expense' | 'income';
export type Nature = 'fixed' | 'variable';
export type TransactionType = 'income' | 'expense' | 'transfer' | 'debt_in' | 'debt_out' | 'lend_out' | 'lend_in' | 'daret_out' | 'daret_in';
export type IncomeSourceType = 'salary' | 'bonus' | 'freelance' | 'business' | 'additional' | 'exceptional' | 'reimbursement';
export type GoalKind = 'standard' | 'emergency' | 'family';
export type GoalStatus = 'active' | 'paused' | 'completed' | 'cancelled';
export type LoanDirection = 'owed' | 'receivable';
export type LoanType = 'bank' | 'personal' | 'installment' | 'family' | 'friend' | 'advance' | 'other';
export type LoanOrigin = 'existing' | 'cash' | 'purchase';
export type PaymentFrequency = 'once' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type RuleType = 'income' | 'expense' | 'transfer' | 'loan_payment' | 'goal_contribution' | 'daret_payment' | 'daret_payout';
export type RuleFrequency = 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type DateFormat = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';

export interface Settings {
  currency: string;
  currency_label: string;
  timezone: string;
  date_format: DateFormat;
  budget_info_pct: number;
  budget_warning_pct: number;
  budget_limit_pct: number;
  savings_rate_target: number;
  emergency_months: number;
  auto_logout_minutes: number | null;
  reminder_hour: number;
  reminder_show_amount: boolean;
  /** Fourchette mensuelle habituelle des dépenses du quotidien. */
  daily_min: Cents | null;
  daily_max: Cents | null;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  opening_balance: Cents;
  opening_date: IsoDate;
  sort_order: number;
  archived_at: string | null;
}

export interface Category {
  id: string;
  parent_id: string | null;
  kind: CategoryKind;
  name: string;
  icon: string;
  color: string;
  nature: Nature | null;
  system_key: string | null;
  sort_order: number;
  archived_at: string | null;
}

export interface IncomeSource {
  id: string;
  name: string;
  type: IncomeSourceType;
  archived_at: string | null;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: Cents;
  date: IsoDate;
  account_id: string | null;
  to_account_id: string | null;
  category_id: string | null;
  income_source_id: string | null;
  loan_id: string | null;
  loan_payment_id: string | null;
  daret_id: string | null;
  recurring_id: string | null;
  description: string | null;
  note: string | null;
  is_unexpected: boolean;
  created_at: string;
}

export interface Budget {
  id: string;
  category_id: string | null;
  month: IsoDate;
  amount: Cents | null;
}

export interface Goal {
  id: string;
  name: string;
  description: string | null;
  kind: GoalKind;
  target_amount: Cents;
  start_date: IsoDate;
  target_date: IsoDate | null;
  priority: number;
  status: GoalStatus;
  icon: string;
  notes: string | null;
}

export interface GoalAllocation {
  id: string;
  goal_id: string;
  amount: Cents;
  date: IsoDate;
  transaction_id: string | null;
  recurring_id: string | null;
  note: string | null;
}

export interface Loan {
  id: string;
  direction: LoanDirection;
  name: string;
  counterparty: string;
  loan_type: LoanType;
  initial_principal: Cents;
  opening_principal: Cents;
  origin: LoanOrigin;
  interest_rate: number | null;
  start_date: IsoDate;
  due_date: IsoDate | null;
  installment_amount: Cents | null;
  payment_frequency: PaymentFrequency | null;
  status: 'active' | 'closed';
  notes: string | null;
}

export interface LoanPayment {
  id: string;
  loan_id: string;
  kind: 'payment' | 'adjustment';
  date: IsoDate;
  principal: Cents;
  interest: Cents;
  fees: Cents;
  account_id: string | null;
  note: string | null;
}

export interface RecurringRule {
  id: string;
  name: string;
  type: RuleType;
  amount: Cents;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  income_source_id: string | null;
  loan_id: string | null;
  goal_id: string | null;
  daret_id: string | null;
  frequency: RuleFrequency;
  interval_count: number;
  start_date: IsoDate;
  end_date: IsoDate | null;
  active: boolean;
  /** Jours d'avance du rappel ; 0 = le jour même ; null = aucun. */
  reminder_days: number | null;
}

/** Épargne collective tournante : chacun cotise à chaque tour, une personne reçoit la cagnotte. */
export interface Daret {
  id: string;
  name: string;
  contribution: Cents;
  members: number;
  frequency: 'weekly' | 'monthly';
  interval_count: number;
  start_date: IsoDate;
  my_turn: number | null;
  /** Tours déjà payés avant le suivi dans l'application. */
  opening_rounds: number;
  opening_received: boolean;
  notes: string | null;
}

export interface OccurrenceRecord {
  id: string;
  recurring_id: string;
  due_date: IsoDate;
  status: 'confirmed' | 'skipped' | 'modified';
  override_amount: Cents | null;
  override_date: IsoDate | null;
  transaction_id: string | null;
  loan_payment_id: string | null;
  allocation_id: string | null;
}

export interface FinanceData {
  today: IsoDate;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  sources: IncomeSource[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  allocations: GoalAllocation[];
  loans: Loan[];
  loanPayments: LoanPayment[];
  darets: Daret[];
  rules: RecurringRule[];
  occurrences: OccurrenceRecord[];
}

export interface Period {
  from: IsoDate;
  to: IsoDate;
}
