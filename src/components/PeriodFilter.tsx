import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useData } from '../hooks/useData';
import { formatDate, isIsoDate, presetPeriod, PRESETS, type PresetKey } from '../lib/dates';
import type { Period } from '../types/domain';
import { Button, Sheet, TextField } from './ui';

/** Période choisie, gardée dans l'adresse : le retour en arrière la retrouve. Aucune donnée financière n'y figure. */
export function usePeriod(fallback: Exclude<PresetKey, 'custom'> = 'month') {
  const { today } = useData();
  const [params, setParams] = useSearchParams();
  const raw = params.get('periode');
  const from = params.get('du') ?? '', to = params.get('au') ?? '';
  const custom = raw === 'custom' && isIsoDate(from) && isIsoDate(to) && from <= to;
  const key: PresetKey = custom ? 'custom' : (PRESETS.find((p) => p.key === raw && p.key !== 'custom')?.key ?? fallback);
  const period = useMemo<Period>(() => (key === 'custom' ? { from, to } : presetPeriod(key, today)), [key, from, to, today]);
  const set = (next: PresetKey, range?: Period) => setParams((p) => {
    p.set('periode', next);
    if (range) { p.set('du', range.from); p.set('au', range.to); } else { p.delete('du'); p.delete('au'); }
    return p;
  }, { replace: true });
  return { key, period, set };
}

export function PeriodFilter({ value }: { value: ReturnType<typeof usePeriod> }) {
  const { settings } = useData();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value.period);
  return (
    <div className="-mx-4 mb-6 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <div className="flex w-max gap-1 rounded-xl bg-sunken p-1" role="group" aria-label="Période">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" aria-pressed={value.key === p.key} onClick={() => { if (p.key === 'custom') { setDraft(value.period); setEditing(true); } else value.set(p.key); }}
            className="min-h-10 rounded-lg px-3 text-[0.95rem] font-medium whitespace-nowrap text-muted aria-pressed:bg-raised aria-pressed:text-ink aria-pressed:shadow-sm">
            {p.key === 'custom' && value.key === 'custom' ? `${formatDate(value.period.from, settings.date_format)} au ${formatDate(value.period.to, settings.date_format)}` : p.label}
          </button>
        ))}
      </div>
      {editing && (
        <Sheet title="Choisir une période" onClose={() => setEditing(false)} footer={<Button wide disabled={!isIsoDate(draft.from) || !isIsoDate(draft.to) || draft.from > draft.to} onClick={() => { value.set('custom', draft); setEditing(false); }}>Afficher cette période</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Du" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
            <TextField label="Au" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} error={draft.from > draft.to ? 'La fin doit suivre le début.' : null} />
          </div>
        </Sheet>
      )}
    </div>
  );
}
