import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, ConfirmSheet, FormSheet, TextField } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { errorMessage } from '../../services/errors';
import { supabase } from '../../services/supabase';

/** Double authentification TOTP. Une fois activée, la base elle-même refuse toute session qui n'a pas validé le code. */
export function MfaSettings() {
  const toast = useToast();
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactorId(data?.totp[0]?.id ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const attempt = async (action: () => Promise<{ error: unknown }>, done?: string) => {
    setBusy(true);
    const { error } = await action();
    setBusy(false);
    if (error) { toast(errorMessage(error), 'error'); return false; }
    if (done) toast(done);
    return true;
  };

  const start = () => attempt(async () => {
    // Un essai abandonné laisse un facteur non vérifié qui bloquerait le suivant.
    const { data: list } = await supabase.auth.mfa.listFactors();
    for (const f of list?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Mes finances', issuer: 'Mes finances' });
    if (data) setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    return { error };
  });

  if (factorId === undefined) return <p className="text-muted">Vérification…</p>;
  return (
    <div>
      <div className="flex min-h-14 items-center justify-between gap-4">
        <div><p className="font-medium">Double authentification</p>{factorId ? <Badge tone="good">Activée</Badge> : <p className="text-sm text-muted">Un code sur ton téléphone en plus du mot de passe. Recommandé.</p>}</div>
        {factorId ? <Button variant="secondary" onClick={() => setRemoving(true)}>Désactiver</Button> : <Button variant="secondary" busy={busy} onClick={start}>Activer</Button>}
      </div>
      {enroll && (
        <FormSheet title="Activer la double authentification" submit="Vérifier et activer" busy={busy} disabled={!/^\d{6}$/.test(code)} onClose={() => { setEnroll(null); setCode(''); }}
          onSubmit={async () => { if (await attempt(() => supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code }), 'Double authentification activée')) { setEnroll(null); setCode(''); void load(); } }}>
          <ol className="list-decimal space-y-4 pl-5">
            <li>Ouvre une application d'authentification (Google Authenticator, Aegis, 2FAS…) et scanne ce code.<img src={enroll.qr} alt="QR code à scanner" width={192} height={192} className="mt-3 rounded-lg bg-white p-2" /><span className="mt-2 block text-sm text-muted">Sur ce téléphone, copie plutôt cette clé :</span><code className="block text-sm break-all select-all">{enroll.secret}</code></li>
            <li>Garde cette clé dans un endroit sûr. Sans elle ni ton téléphone, tu ne pourrais plus te connecter.</li>
          </ol>
          <TextField label="Code à 6 chiffres" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </FormSheet>
      )}
      {removing && factorId && <ConfirmSheet title="Désactiver la double authentification ?" confirm="Désactiver" busy={busy} onClose={() => setRemoving(false)} onConfirm={async () => { if (await attempt(() => supabase.auth.mfa.unenroll({ factorId }), 'Double authentification désactivée')) { setRemoving(false); void load(); } }}><p>Ton mot de passe suffira de nouveau pour ouvrir l'application.</p></ConfirmSheet>}
    </div>
  );
}
