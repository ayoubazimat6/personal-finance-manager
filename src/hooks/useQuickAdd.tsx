import { createContext, use, useState, type ReactNode } from 'react';
import { TransactionSheet, type EntryPreset } from '../features/transactions/TransactionSheet';
import type { Transaction } from '../types/domain';

type Open = { preset?: EntryPreset; transaction?: Transaction };
const QuickAddContext = createContext<(o?: Open) => void>(() => {});
/** Ouvre la feuille de saisie (ou de modification) depuis n'importe quel écran. */
export const useQuickAdd = () => use(QuickAddContext);

export function QuickAddProvider({ children, initial }: { children: ReactNode; initial?: Open }) {
  const [open, setOpen] = useState<Open | null>(initial ?? null);
  return (
    <QuickAddContext value={(o = {}) => setOpen(o)}>
      {children}
      {open && <TransactionSheet {...open} onClose={() => setOpen(null)} />}
    </QuickAddContext>
  );
}
