import type { FinanceData, TransactionType } from '../types/domain';
import { toDecimal } from './money';

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Revenu', expense: 'Dépense', transfer: 'Transfert', debt_in: 'Emprunt reçu', debt_out: 'Capital remboursé', lend_out: 'Argent prêté', lend_in: 'Argent récupéré', daret_out: 'Cotisation de daret', daret_in: 'Cagnotte de daret',
};

/** Protège les guillemets et neutralise les formules (=, +, −, @) qu'un tableur exécuterait à l'ouverture. */
export function cell(value: string | null | undefined): string {
  let text = value ?? '';
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Séparateur « ; » et virgule décimale : s'ouvre directement dans Excel en français. */
export function transactionsCsv(d: FinanceData): string {
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? '';
  const header = ['Date', 'Type', 'Montant', 'Devise', 'Compte', 'Vers le compte', 'Catégorie', 'Sous-catégorie', 'Source', 'Crédit', 'Daret', 'Imprévu', 'Description', 'Note'];
  const rows = d.transactions.map((t) => {
    const category = d.categories.find((c) => c.id === t.category_id);
    const parent = category?.parent_id ? d.categories.find((c) => c.id === category.parent_id) : category;
    return [t.date, TYPE_LABELS[t.type], toDecimal(t.amount).replace('.', ','), d.settings.currency, cell(name(d.accounts, t.account_id)), cell(name(d.accounts, t.to_account_id)),
      cell(parent?.name), cell(category?.parent_id ? category.name : ''), cell(name(d.sources, t.income_source_id)), cell(name(d.loans, t.loan_id)), cell(name(d.darets, t.daret_id)), t.is_unexpected ? 'oui' : 'non', cell(t.description), cell(t.note)].join(';');
  });
  return `\ufeff${[header.join(';'), ...rows].join('\r\n')}\r\n`;
}

export const download = (filename: string, content: string, type: string): void => saveBlob(filename, new Blob([content], { type }));

export function saveBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
