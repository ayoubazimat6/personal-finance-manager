import { AmountField, Button, FormSheet, useAmount } from '../../components/ui';
import { useAction, useData } from '../../hooks/useData';
import * as api from '../../services/api';

/** Fourchette mensuelle habituelle des dépenses du quotidien. */
export function RangeSheet({ onClose }: { onClose: () => void }) {
  const { settings: s } = useData();
  const { run, busy } = useAction();
  const min = useAmount(s.daily_min), max = useAmount(s.daily_max);
  const valid = min.cents !== null && max.cents !== null && min.cents >= 0 && max.cents > 0 && min.cents <= max.cents;
  const save = async (values: { daily_min: number | null; daily_max: number | null }) => { if (await run(() => api.saveSettings(values), { refresh: 'app_settings', done: values.daily_min === null ? 'Fourchette retirée' : 'Fourchette enregistrée' })) onClose(); };
  return (
    <FormSheet title="Ma fourchette du quotidien" submit="Enregistrer" busy={busy} disabled={!valid} onClose={onClose} onSubmit={() => void save({ daily_min: min.cents, daily_max: max.cents })}
      danger={s.daily_max !== null && <Button variant="secondary" disabled={busy} onClick={() => void save({ daily_min: null, daily_max: null })}>Retirer</Button>}>
      <p className="text-muted">Ce que tu dépenses d'habitude en un mois pour l'alimentation, le transport et les autres charges variables. Les charges fixes et les imprévus n'y entrent pas.</p>
      <AmountField label="Entre" state={min} unit={s.currency_label} autoFocus />
      <AmountField label="Et" state={max} unit={s.currency_label} hint={min.cents !== null && max.cents !== null && min.cents > max.cents ? 'Le haut de la fourchette doit dépasser le bas.' : undefined} />
    </FormSheet>
  );
}
