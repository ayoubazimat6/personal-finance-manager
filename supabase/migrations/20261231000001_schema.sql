-- =============================================================================
-- Personal Finance Manager — schéma
-- Montants : numeric(14,2), jamais de flottants.
-- Chaque table personnelle : id uuid, user_id -> auth.users, created_at, updated_at.
-- Les clés étrangères sont composites (user_id, id) : une ligne ne peut jamais
-- pointer vers la donnée d'un autre utilisateur, même en cas d'erreur de politique.
-- =============================================================================

create table public.profiles (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.app_settings (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  currency              text not null default 'MAD' check (currency ~ '^[A-Z]{3}$'),
  currency_label        text not null default 'DH' check (char_length(currency_label) between 1 and 6),
  timezone              text not null default 'Africa/Casablanca',
  date_format           text not null default 'DD/MM/YYYY' check (date_format in ('DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY')),
  budget_info_pct       integer not null default 70,
  budget_warning_pct    integer not null default 85,
  budget_limit_pct      integer not null default 100,
  savings_rate_target   integer not null default 20 check (savings_rate_target between 0 and 100),
  emergency_months      integer not null default 3 check (emergency_months between 1 and 36),
  auto_logout_minutes   integer check (auto_logout_minutes between 1 and 1440),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint budget_thresholds_ordered check (
    budget_info_pct > 0 and budget_info_pct < budget_warning_pct
    and budget_warning_pct < budget_limit_pct and budget_limit_pct <= 200
  )
);

create table public.accounts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  type            text not null check (type in ('checking', 'cash', 'savings', 'reserve')),
  opening_balance numeric(14, 2) not null default 0,
  opening_date    date not null,
  sort_order      integer not null default 0,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id   uuid,
  kind        text not null check (kind in ('expense', 'income')),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  icon        text not null default 'tag' check (icon ~ '^[a-z0-9-]{1,40}$'),
  color       text not null default '#6a4ce2' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- Charge fixe ou variable (dépenses uniquement)
  nature      text check (nature in ('fixed', 'variable')),
  -- Rôle utilisé par l'application (intérêts, frais) ; renommable sans rien casser
  system_key  text check (system_key in ('loan_interest', 'loan_fees', 'loan_interest_income')),
  sort_order  integer not null default 0,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, id),
  unique nulls not distinct (user_id, kind, parent_id, name),
  unique (user_id, system_key),
  foreign key (user_id, parent_id) references public.categories (user_id, id) on delete no action,
  constraint category_not_own_parent check (parent_id is distinct from id),
  constraint category_nature check ((kind = 'expense') = (nature is not null))
);

create table public.income_sources (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  type        text not null check (type in ('salary', 'bonus', 'freelance', 'business', 'additional', 'exceptional', 'reimbursement')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.savings_goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  description   text check (char_length(description) <= 500),
  kind          text not null default 'standard' check (kind in ('standard', 'emergency', 'family')),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  start_date    date not null default current_date,
  target_date   date,
  priority      integer not null default 0,
  status        text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  icon          text not null default 'target' check (icon ~ '^[a-z0-9-]{1,40}$'),
  notes         text check (char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, id),
  constraint goal_dates check (target_date is null or target_date > start_date)
);

create table public.loans (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- owed : je dois cet argent ; receivable : on me le doit
  direction          text not null check (direction in ('owed', 'receivable')),
  name               text not null check (char_length(btrim(name)) between 1 and 80),
  counterparty       text not null check (char_length(btrim(counterparty)) between 1 and 80),
  loan_type          text not null check (loan_type in ('bank', 'personal', 'installment', 'family', 'friend', 'advance', 'other')),
  -- Montant d'origine (information) et capital restant au moment de l'enregistrement
  initial_principal  numeric(14, 2) not null check (initial_principal > 0),
  opening_principal  numeric(14, 2) not null check (opening_principal > 0),
  -- existing : situation antérieure ; cash : fonds passés par un compte ; purchase : achat financé
  origin             text not null default 'existing' check (origin in ('existing', 'cash', 'purchase')),
  interest_rate      numeric(6, 3) check (interest_rate >= 0 and interest_rate <= 100),
  start_date         date not null,
  due_date           date,
  installment_amount numeric(14, 2) check (installment_amount > 0),
  payment_frequency  text check (payment_frequency in ('once', 'weekly', 'monthly', 'quarterly', 'yearly')),
  status             text not null default 'active' check (status in ('active', 'closed')),
  notes              text check (char_length(notes) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, id),
  constraint loan_principal_coherent check (opening_principal <= initial_principal),
  constraint loan_dates check (due_date is null or due_date >= start_date),
  constraint loan_purchase_is_owed check (origin <> 'purchase' or direction = 'owed')
);

create table public.loan_payments (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  loan_id    uuid not null,
  -- payment : mouvement d'argent réel ; adjustment : correction du capital restant sans mouvement
  kind       text not null default 'payment' check (kind in ('payment', 'adjustment')),
  date       date not null,
  -- Capital remboursé (positif = le restant dû diminue). Négatif possible pour un ajustement.
  principal  numeric(14, 2) not null default 0,
  interest   numeric(14, 2) not null default 0 check (interest >= 0),
  fees       numeric(14, 2) not null default 0 check (fees >= 0),
  account_id uuid,
  note       text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, loan_id) references public.loans (user_id, id) on delete cascade,
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete no action,
  constraint payment_shape check (
    (kind = 'payment' and account_id is not null and principal >= 0 and principal + interest + fees > 0)
    or (kind = 'adjustment' and account_id is null and principal <> 0 and interest = 0 and fees = 0)
  )
);

create table public.recurring_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 80),
  type             text not null check (type in ('income', 'expense', 'transfer', 'loan_payment', 'goal_contribution')),
  amount           numeric(14, 2) not null check (amount > 0),
  account_id       uuid not null,
  to_account_id    uuid,
  category_id      uuid,
  income_source_id uuid,
  loan_id          uuid,
  goal_id          uuid,
  frequency        text not null check (frequency in ('once', 'daily', 'weekly', 'monthly', 'yearly')),
  interval_count   integer not null default 1 check (interval_count between 1 and 366),
  start_date       date not null,
  end_date         date,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete no action,
  foreign key (user_id, to_account_id) references public.accounts (user_id, id) on delete no action,
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete no action,
  foreign key (user_id, income_source_id) references public.income_sources (user_id, id) on delete no action,
  foreign key (user_id, loan_id) references public.loans (user_id, id) on delete cascade,
  foreign key (user_id, goal_id) references public.savings_goals (user_id, id) on delete cascade,
  constraint recurring_dates check (end_date is null or end_date >= start_date),
  constraint recurring_shape check (
    (type in ('income', 'expense') and to_account_id is null and loan_id is null and goal_id is null)
    or (type = 'transfer' and to_account_id is not null and to_account_id <> account_id and category_id is null and loan_id is null and goal_id is null)
    or (type = 'loan_payment' and loan_id is not null and to_account_id is null and goal_id is null and category_id is null)
    or (type = 'goal_contribution' and goal_id is not null and to_account_id is distinct from account_id and loan_id is null and category_id is null)
  ),
  constraint recurring_source check (income_source_id is null or type = 'income')
);

create table public.transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- income/expense : revenu et dépense réels ; transfer : entre mes comptes
  -- debt_in/debt_out : capital emprunté reçu / remboursé ; lend_out/lend_in : capital prêté / récupéré
  type             text not null check (type in ('income', 'expense', 'transfer', 'debt_in', 'debt_out', 'lend_out', 'lend_in')),
  amount           numeric(14, 2) not null check (amount > 0),
  date             date not null,
  account_id       uuid,
  to_account_id    uuid,
  category_id      uuid,
  income_source_id uuid,
  loan_id          uuid,
  loan_payment_id  uuid,
  recurring_id     uuid,
  description      text check (char_length(description) <= 200),
  note             text check (char_length(note) <= 2000),
  is_unexpected    boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete no action,
  foreign key (user_id, to_account_id) references public.accounts (user_id, id) on delete no action,
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete no action,
  foreign key (user_id, income_source_id) references public.income_sources (user_id, id) on delete no action,
  foreign key (user_id, loan_id) references public.loans (user_id, id) on delete cascade,
  foreign key (user_id, loan_payment_id) references public.loan_payments (user_id, id) on delete cascade,
  foreign key (user_id, recurring_id) references public.recurring_transactions (user_id, id) on delete set null (recurring_id),
  constraint transaction_transfer check (
    (type = 'transfer') = (to_account_id is not null) and (to_account_id is null or to_account_id <> account_id)
  ),
  constraint transaction_category check (category_id is null or type in ('income', 'expense')),
  constraint transaction_source check (income_source_id is null or type = 'income'),
  constraint transaction_loan check (type not in ('debt_in', 'debt_out', 'lend_out', 'lend_in') or loan_id is not null),
  -- Seul un achat financé par un crédit peut ne toucher aucun compte
  constraint transaction_account check (account_id is not null or (type = 'expense' and loan_id is not null)),
  -- Un imprévu n'est jamais une dépense récurrente
  constraint transaction_unexpected check (not is_unexpected or (type = 'expense' and recurring_id is null))
);

create table public.goal_allocations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id        uuid not null,
  -- Positif : argent réservé ; négatif : argent libéré. Ce n'est jamais une dépense.
  amount         numeric(14, 2) not null check (amount <> 0),
  date           date not null,
  -- Transfert réel associé, s'il y en a un
  transaction_id uuid,
  recurring_id   uuid,
  note           text check (char_length(note) <= 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, goal_id) references public.savings_goals (user_id, id) on delete cascade,
  foreign key (user_id, transaction_id) references public.transactions (user_id, id) on delete cascade,
  foreign key (user_id, recurring_id) references public.recurring_transactions (user_id, id) on delete set null (recurring_id)
);

create table public.budgets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- null = budget mensuel global
  category_id uuid,
  -- Premier jour du mois. Le montant s'applique à ce mois ET aux suivants, jusqu'à la ligne suivante.
  month       date not null check (extract(day from month) = 1),
  -- null = plus de budget à partir de ce mois
  amount      numeric(14, 2) check (amount >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, id),
  unique nulls not distinct (user_id, category_id, month),
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete cascade
);

-- Exceptions et confirmations d'une opération planifiée. Une occurrence sans ligne ici est « prévue ».
create table public.recurring_occurrences (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurring_id    uuid not null,
  due_date        date not null,
  status          text not null check (status in ('confirmed', 'skipped', 'modified')),
  override_amount numeric(14, 2) check (override_amount > 0),
  override_date   date,
  transaction_id  uuid,
  loan_payment_id uuid,
  allocation_id   uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, recurring_id, due_date),
  foreign key (user_id, recurring_id) references public.recurring_transactions (user_id, id) on delete cascade,
  -- Supprimer l'opération réelle remet l'occurrence à l'état « prévue »
  foreign key (user_id, transaction_id) references public.transactions (user_id, id) on delete cascade,
  foreign key (user_id, loan_payment_id) references public.loan_payments (user_id, id) on delete cascade,
  foreign key (user_id, allocation_id) references public.goal_allocations (user_id, id) on delete cascade,
  constraint occurrence_shape check (
    (status = 'confirmed') = (num_nonnulls(transaction_id, loan_payment_id, allocation_id) = 1)
    and (status <> 'modified' or num_nonnulls(override_amount, override_date) > 0)
  )
);

-- Index : filtres fréquents et clés étrangères
create index transactions_user_date_idx     on public.transactions (user_id, date desc, created_at desc);
create index transactions_account_idx       on public.transactions (user_id, account_id);
create index transactions_to_account_idx    on public.transactions (user_id, to_account_id) where to_account_id is not null;
create index transactions_category_idx      on public.transactions (user_id, category_id);
create index transactions_source_idx        on public.transactions (user_id, income_source_id) where income_source_id is not null;
create index transactions_loan_idx          on public.transactions (user_id, loan_id) where loan_id is not null;
create index transactions_loan_payment_idx  on public.transactions (user_id, loan_payment_id) where loan_payment_id is not null;
create index transactions_recurring_idx     on public.transactions (user_id, recurring_id) where recurring_id is not null;
create index categories_parent_idx          on public.categories (user_id, parent_id);
create index loan_payments_loan_idx         on public.loan_payments (user_id, loan_id, date);
create index loan_payments_account_idx      on public.loan_payments (user_id, account_id);
create index goal_allocations_goal_idx      on public.goal_allocations (user_id, goal_id, date);
create index goal_allocations_tx_idx        on public.goal_allocations (user_id, transaction_id) where transaction_id is not null;
create index goal_allocations_recurring_idx on public.goal_allocations (user_id, recurring_id) where recurring_id is not null;
create index recurring_account_idx          on public.recurring_transactions (user_id, account_id);
create index recurring_loan_idx             on public.recurring_transactions (user_id, loan_id) where loan_id is not null;
create index recurring_goal_idx             on public.recurring_transactions (user_id, goal_id) where goal_id is not null;
create index occurrences_tx_idx             on public.recurring_occurrences (user_id, transaction_id) where transaction_id is not null;
create index occurrences_payment_idx        on public.recurring_occurrences (user_id, loan_payment_id) where loan_payment_id is not null;
create index occurrences_allocation_idx     on public.recurring_occurrences (user_id, allocation_id) where allocation_id is not null;
