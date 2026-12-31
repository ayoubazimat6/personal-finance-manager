import { useState } from 'react';
import { AmountField, FormSheet, SelectField, TextField, useAmount } from '../../components/ui';
import { useAction, useData } from '../../hooks/useData';
import { ACCOUNT_TYPES } from '../../lib/labels';
import * as api from '../../services/api';
import type { Account, AccountType } from '../../types/domain';

export function AccountSheet({ account, onClose }: { account?: Account; onClose: () => void }) {
  const data = useData();
  const { run, busy } = useAction();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [date, setDate] = useState(account?.opening_date ?? data.today);
  const balance = useAmount(account ? account.opening_balance : null);
  const cents = balance.text.trim() === '' ? 0 : balance.cents;

  return (
    <FormSheet title={account ? 'Modifier le compte' : 'Nouveau compte'} submit={account ? 'Enregistrer' : 'Créer le compte'} onClose={onClose} busy={busy} disabled={!name.trim() || cents === null || !date}
      onSubmit={async () => {
        const values = { name: name.trim(), type, opening_balance: cents!, opening_date: date, ...(account ? { id: account.id } : { sort_order: data.accounts.length }) };
        if (await run(() => api.save('accounts', values), { refresh: 'accounts', done: account ? 'Compte modifié' : 'Compte créé' })) onClose();
      }}>
      <TextField label="Nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Banque principale" autoFocus={!account} required />
      <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value as AccountType)} hint={type === 'savings' || type === 'reserve' ? 'Compté comme épargne, pas comme argent disponible.' : 'Compté comme argent disponible au quotidien.'}>
        {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </SelectField>
      <AmountField label="Solde de départ" state={balance} negative unit={data.settings.currency_label} hint="Ce qu'il y a sur le compte à la date ci-dessous. Négatif en cas de découvert." />
      <TextField label="Date de ce solde" type="date" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} hint="Pour saisir aussi des opérations passées, indique une date plus ancienne et le solde de ce jour-là." />
    </FormSheet>
  );
}
