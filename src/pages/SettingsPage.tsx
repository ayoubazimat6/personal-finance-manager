import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button, ConfirmSheet, FormSheet, Page, RowLink, Section, Segmented, SelectField, TextField } from '../components/ui';
import { useToast } from '../components/Toast';
import { ReminderSettings } from '../features/reminders/Reminders';
import { MfaSettings } from '../features/settings/MfaSettings';
import { useAction, useData } from '../hooks/useData';
import { useTheme, type Theme } from '../hooks/useTheme';
import { download, transactionsCsv } from '../lib/csv';
import * as api from '../services/api';
import { errorMessage } from '../services/errors';
import { supabase } from '../services/supabase';
import type { DateFormat, Settings } from '../types/domain';

const CURRENCIES: [string, string, string][] = [['MAD', 'DH', 'Dirham marocain'], ['EUR', '€', 'Euro'], ['USD', '$', 'Dollar américain'], ['GBP', '£', 'Livre sterling'], ['CAD', 'CA$', 'Dollar canadien'], ['CHF', 'CHF', 'Franc suisse'], ['AED', 'AED', 'Dirham émirati'], ['SAR', 'SAR', 'Riyal saoudien'], ['TND', 'DT', 'Dinar tunisien']];
const ZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

export default function SettingsPage() {
  const data = useData();
  const s = data.settings;
  const { run, busy } = useAction();
  const toast = useToast();
  const client = useQueryClient();
  const [theme, setTheme] = useTheme();
  const [sheet, setSheet] = useState<'password' | 'thresholds' | 'wipe' | 'account' | null>(null);
  const [backup, setBackup] = useState<{ content: unknown; name: string; count: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (values: Partial<Settings>) => void run(() => api.saveSettings(values), { refresh: 'app_settings', done: 'Réglage enregistré' });

  async function exportAll() {
    setExporting(true);
    try {
      download(`sauvegarde-finances-${data.today}.json`, JSON.stringify(await api.buildBackup(), null, 2), 'application/json');
      toast('Sauvegarde téléchargée. Range-la dans un endroit privé.');
    } catch (e) { toast(errorMessage(e), 'error'); }
    setExporting(false);
  }
  async function readBackup(f: File) {
    try {
      const content = JSON.parse(await f.text()) as { format?: string; data?: { transactions?: unknown[] } };
      if (content.format !== 'personal-finance-manager' || !Array.isArray(content.data?.transactions)) throw new Error('format');
      setBackup({ content, name: f.name, count: content.data.transactions.length });
    } catch { toast("Ce fichier n'est pas une sauvegarde de cette application.", 'error'); }
  }

  return (
    <Page title="Réglages" back="/plus">
      <div className="max-w-2xl">
        <Section title="Affichage">
          <Segmented<Theme> label="Thème" value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Automatique' }, { value: 'light', label: 'Clair' }, { value: 'dark', label: 'Sombre' }]} />
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <SelectField label="Devise" value={s.currency} disabled={busy} onChange={(e) => { const c = CURRENCIES.find(([k]) => k === e.target.value)!; set({ currency: c[0], currency_label: c[1] }); }} hint="Change l'affichage, sans convertir les montants.">{CURRENCIES.map(([k, , l]) => <option key={k} value={k}>{l}</option>)}</SelectField>
            <SelectField label="Format de date" value={s.date_format} disabled={busy} onChange={(e) => set({ date_format: e.target.value as DateFormat })}><option value="DD/MM/YYYY">31/12/2026</option><option value="YYYY-MM-DD">2026-12-31</option><option value="MM/DD/YYYY">12/31/2026</option></SelectField>
            <SelectField label="Fuseau horaire" value={s.timezone} disabled={busy} onChange={(e) => set({ timezone: e.target.value })} hint="Détermine le jour « aujourd'hui ».">{[...new Set([s.timezone, ...ZONES])].sort().map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}</SelectField>
          </div>
        </Section>
        <Section title="Repères et alertes">
          <dl className="divided">{[['Alertes de budget', `${s.budget_info_pct} %, ${s.budget_warning_pct} %, ${s.budget_limit_pct} %`], ["Objectif de taux d'épargne", `${s.savings_rate_target} %`], ["Réserve d'urgence visée", `${s.emergency_months} mois de dépenses`]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-3"><dt>{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>
          <Button variant="secondary" className="mt-3" onClick={() => setSheet('thresholds')}>Modifier ces repères</Button>
        </Section>
        <Section title="Rappels"><ReminderSettings /></Section>
        <Section title="Organisation"><div className="divided"><RowLink to="/categories" title="Catégories" detail="Ajouter, renommer, classer, archiver" /><RowLink to="/comptes" title="Comptes" detail="Banque, espèces, épargne" /></div></Section>
        <Section title="Sécurité">
          <MfaSettings />
          <div className="mt-4"><SelectField label="Déconnexion après inactivité" value={s.auto_logout_minutes ?? ''} disabled={busy} onChange={(e) => set({ auto_logout_minutes: e.target.value ? Number(e.target.value) : null })} hint="Utile si d'autres personnes ont accès à ton téléphone."><option value="">Jamais</option>{[5, 15, 30, 60, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} heure${m > 60 ? 's' : ''}`}</option>)}</SelectField></div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setSheet('password')}>Changer le mot de passe</Button>
            <Button variant="secondary" onClick={async () => { const { error } = await supabase.auth.signOut({ scope: 'others' }); toast(error ? errorMessage(error) : 'Autres appareils déconnectés', error ? 'error' : 'success'); }}>Déconnecter mes autres appareils</Button>
          </div>
        </Section>
        <Section title="Mes données">
          <p className="mb-4 text-muted">Une sauvegarde contient tout ce que tu as saisi. Garde-la dans un endroit privé, jamais dans GitHub. Il n'existe pas de sauvegarde automatique tant que tu n'en as pas configuré une.</p>
          <div className="flex flex-wrap gap-3">
            <Button busy={exporting} onClick={exportAll}>Télécharger une sauvegarde</Button>
            <Button variant="secondary" disabled={data.transactions.length === 0} onClick={() => { download(`export-operations-${data.today}.csv`, transactionsCsv(data), 'text/csv;charset=utf-8'); toast('Opérations exportées'); }}>Exporter les opérations (CSV)</Button>
            <Button variant="secondary" onClick={() => file.current?.click()}>Restaurer une sauvegarde</Button>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Fichier de sauvegarde" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readBackup(f); e.target.value = ''; }} />
          </div>
        </Section>
        <Section title="Zone sensible">
          <div className="flex flex-wrap gap-3"><Button variant="danger" onClick={() => setSheet('wipe')}>Effacer toutes mes données</Button><Button variant="danger" onClick={() => setSheet('account')}>Supprimer mon compte</Button></div>
        </Section>
      </div>

      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
      {sheet === 'thresholds' && <ThresholdSheet settings={s} onClose={() => setSheet(null)} />}
      {sheet === 'wipe' && <ConfirmSheet title="Effacer toutes tes données ?" confirm="Tout effacer" typeToConfirm="EFFACER" busy={busy} onClose={() => setSheet(null)} onConfirm={async () => { if (await run(async () => { await api.deleteAllData(); await api.restoreDefaultCategories(); }, { done: 'Données effacées' })) setSheet(null); }}><p>Comptes, opérations, budgets, objectifs, dettes et darets disparaissent définitivement. Télécharge une sauvegarde avant. Ta connexion et tes réglages restent.</p></ConfirmSheet>}
      {sheet === 'account' && <ConfirmSheet title="Supprimer ton compte ?" confirm="Supprimer" typeToConfirm="SUPPRIMER" busy={busy} onClose={() => setSheet(null)} onConfirm={async () => { try { await api.deleteAccount(); client.clear(); await supabase.auth.signOut({ scope: 'local' }); } catch (e) { toast(errorMessage(e), 'error'); } }}><p>Ta connexion et toutes tes données sont supprimées définitivement. Personne ne pourra les récupérer.</p></ConfirmSheet>}
      {backup && <ConfirmSheet title="Restaurer cette sauvegarde ?" confirm="Remplacer mes données" typeToConfirm="RESTAURER" busy={busy} onClose={() => setBackup(null)} onConfirm={async () => { if (await run(() => api.restoreBackup(backup.content), { done: 'Sauvegarde restaurée' })) setBackup(null); }}><p>« {backup.name} » contient {backup.count} opérations. Elles <strong>remplacent</strong> toutes tes données actuelles. En cas d'erreur, rien n'est modifié.</p></ConfirmSheet>}
    </Page>
  );
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { run, busy } = useAction();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  return (
    <FormSheet title="Changer le mot de passe" submit="Changer le mot de passe" busy={busy} disabled={password.length < 12 || password !== again} onClose={onClose}
      onSubmit={async () => { if (await run(async () => { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; }, { refresh: 'app_settings', done: 'Mot de passe changé' })) onClose(); }}>
      <TextField label="Nouveau mot de passe" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint="12 caractères au moins. Une phrase est plus facile à retenir." />
      <TextField label="Encore une fois" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} error={again && again !== password ? 'Les deux saisies diffèrent.' : null} />
    </FormSheet>
  );
}

function ThresholdSheet({ settings: s, onClose }: { settings: Settings; onClose: () => void }) {
  const { run, busy } = useAction();
  const [v, setV] = useState({ budget_info_pct: s.budget_info_pct, budget_warning_pct: s.budget_warning_pct, budget_limit_pct: s.budget_limit_pct, savings_rate_target: s.savings_rate_target, emergency_months: s.emergency_months });
  const ordered = v.budget_info_pct > 0 && v.budget_info_pct < v.budget_warning_pct && v.budget_warning_pct < v.budget_limit_pct && v.budget_limit_pct <= 200;
  const valid = ordered && v.savings_rate_target >= 0 && v.savings_rate_target <= 100 && v.emergency_months >= 1 && v.emergency_months <= 36;
  const input = (key: keyof typeof v, label: string, max: number, hint?: string) => <TextField label={label} hint={hint} type="number" inputMode="numeric" min={0} max={max} value={v[key]} onChange={(e) => setV({ ...v, [key]: Math.round(Number(e.target.value)) })} />;
  return (
    <FormSheet title="Repères et alertes" submit="Enregistrer" busy={busy} disabled={!valid} onClose={onClose} onSubmit={async () => { if (await run(() => api.saveSettings(v), { refresh: 'app_settings', done: 'Repères enregistrés' })) onClose(); }}>
      {input('budget_info_pct', 'Budget : première information (%)', 200)}{input('budget_warning_pct', 'Budget : avertissement (%)', 200)}{input('budget_limit_pct', 'Budget : limite atteinte (%)', 200)}
      {!ordered && <p className="text-sm text-bad">Les trois seuils doivent être croissants.</p>}
      {input('savings_rate_target', "Objectif de taux d'épargne (%)", 100)}{input('emergency_months', "Réserve d'urgence visée (mois)", 36)}
    </FormSheet>
  );
}
