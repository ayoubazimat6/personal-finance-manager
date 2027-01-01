import { SelectField } from '../../components/ui';
import { REMINDERS } from '../../lib/labels';

export function ReminderField({ value, onChange }: { value: number | null; onChange: (days: number | null) => void }) {
  return <SelectField label="Me rappeler" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} hint={value === null ? undefined : "Le rappel s'arrête dès que tu confirmes."}>{REMINDERS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</SelectField>;
}
