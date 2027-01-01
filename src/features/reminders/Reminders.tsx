import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, SelectField, Switch } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useAction, useData } from '../../hooks/useData';
import * as api from '../../services/api';
import { errorMessage } from '../../services/errors';
import { disablePush, enablePush, pushState, type PushState } from '../../services/push';

export function usePush() {
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void pushState().then(setState); }, []);
  const change = async (action: () => Promise<PushState>, done: string) => {
    setBusy(true);
    try {
      const next = await action();
      setState(next);
      if (next === 'on' || done === 'Rappels désactivés') toast(done);
    } catch (e) { toast(errorMessage(e), 'error'); }
    setBusy(false);
  };
  return { state, busy, enable: () => change(enablePush, 'Rappels activés sur cet appareil'), disable: () => change(disablePush, 'Rappels désactivés') };
}

const HELP: Partial<Record<PushState, string>> = {
  'install-first': "Sur iPhone, installe d'abord l'application : bouton Partager, puis « Sur l'écran d'accueil ». Ouvre-la ensuite depuis son icône et reviens ici.",
  unsupported: 'Ce navigateur ne permet pas les notifications. Utilise Chrome sur Android, ou l’application installée sur iPhone.',
  blocked: "Les notifications sont bloquées pour cette application. Autorise-les dans les réglages du téléphone ou du navigateur, puis reviens ici.",
};

/** Réglage complet, dans la page Réglages. */
export function ReminderSettings() {
  const { settings } = useData();
  const { run, busy: saving } = useAction();
  const { state, busy, enable, disable } = usePush();
  const set = (values: Parameters<typeof api.saveSettings>[0]) => void run(() => api.saveSettings(values), { refresh: 'app_settings', done: 'Réglage enregistré' });
  return (
    <div className="space-y-4">
      <div className="flex min-h-14 items-center justify-between gap-4">
        <div><p className="font-medium">Notifications sur cet appareil</p>{state === 'on' ? <Badge tone="good">Activées</Badge> : <p className="text-sm text-muted">{(state && HELP[state]) ?? 'Loyer, daret, internet, abonnements : un rappel avant chaque échéance.'}</p>}</div>
        {state === 'off' && <Button busy={busy} onClick={enable}>Activer les rappels</Button>}
        {state === 'on' && <Button variant="secondary" busy={busy} onClick={disable}>Désactiver les rappels</Button>}
      </div>
      {state === 'on' && (
        <>
          <SelectField label="Heure des rappels" value={settings.reminder_hour} disabled={saving} onChange={(e) => set({ reminder_hour: Number(e.target.value) })} hint="Ils arrivent dans les minutes qui suivent cette heure.">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>)}</SelectField>
          <Switch label="Afficher le montant" hint="Visible sur l'écran verrouillé." checked={settings.reminder_show_amount} onChange={(v) => set({ reminder_show_amount: v })} />
          <Button variant="secondary" busy={saving} onClick={() => run(() => api.sendTestNotification(), { refresh: 'app_settings', done: 'Notification envoyée : elle arrive dans quelques secondes.' })}>Envoyer une notification d'essai</Button>
        </>
      )}
      <p className="text-sm text-muted">Le délai se choisit sur chaque opération planifiée et chaque daret.</p>
    </div>
  );
}

/** Invitation discrète là où les échéances se trouvent, tant que l'appareil n'est pas inscrit. */
export function ReminderInvite() {
  const { state, busy, enable } = usePush();
  if (state !== 'off' && state !== 'install-first') return null;
  return (
    <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-sunken p-4">
      <BellRing className="size-5 shrink-0 text-accent" aria-hidden />
      <p className="min-w-52 flex-1">{state === 'off' ? 'Reçois une notification avant chaque échéance.' : HELP['install-first']}</p>
      {state === 'off' && <Button busy={busy} onClick={enable}>Activer les rappels</Button>}
    </div>
  );
}
