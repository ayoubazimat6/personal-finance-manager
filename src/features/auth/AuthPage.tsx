import { MailCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, TextField } from '../../components/ui';
import { errorMessage } from '../../services/errors';
import { linkError, supabase } from '../../services/supabase';

export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <img src="/icons/icon.svg" alt="" width={48} height={48} className="mb-6" />
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}

type Mode = 'login' | 'signup' | 'forgot';
const link = 'min-h-11 font-medium text-accent underline underline-offset-4';

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(linkError ? 'Ce lien a expiré ou a déjà servi. Demandes-en un nouveau.' : null);
  const [sent, setSent] = useState<Mode | null>(null);
  const [busy, setBusy] = useState(false);
  const go = (m: Mode) => { setMode(m); setError(null); setPassword(''); };

  async function submit() {
    setBusy(true);
    setError(null);
    const address = email.trim();
    const redirect = `${location.origin}/`;
    const { error: e } = mode === 'login' ? await supabase.auth.signInWithPassword({ email: address, password })
      : mode === 'signup' ? await supabase.auth.signUp({ email: address, password, options: { emailRedirectTo: redirect } })
      : await supabase.auth.resetPasswordForEmail(address, { redirectTo: redirect });
    setBusy(false);
    if (e) setError(errorMessage(e));
    else if (mode !== 'login') setSent(mode);
  }

  if (sent) return (
    <AuthFrame title="Regarde tes e-mails">
      <MailCheck className="mb-4 size-10 text-accent" aria-hidden />
      <p>{sent === 'signup' ? `Un lien de confirmation a été envoyé à ${email.trim()}. Ouvre-le pour activer ton compte.` : `Si ${email.trim()} correspond au compte, un lien de réinitialisation vient de partir.`}</p>
      <button type="button" className={`${link} mt-6 self-start`} onClick={() => { setSent(null); go('login'); }}>Revenir à la connexion</button>
    </AuthFrame>
  );
  return (
    <AuthFrame title={mode === 'login' ? 'Mes finances' : mode === 'signup' ? 'Créer mon compte' : 'Mot de passe oublié'}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {mode === 'signup' && <p className="text-muted">Un seul compte est possible, avec l'adresse que tu as autorisée dans Supabase.</p>}
        <TextField label="E-mail" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" spellCheck={false} />
        {mode !== 'forgot' && <TextField label="Mot de passe" type="password" required minLength={mode === 'signup' ? 12 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} hint={mode === 'signup' ? '12 caractères au moins. Une phrase est plus facile à retenir.' : undefined} />}
        {error && <p role="alert" className="text-bad">{error}</p>}
        <Button type="submit" wide busy={busy}>{mode === 'login' ? 'Se connecter' : mode === 'signup' ? 'Créer mon compte' : 'Envoyer le lien'}</Button>
      </form>
      <div className="mt-6 flex flex-col items-start">
        {mode === 'login' ? <><button type="button" className={link} onClick={() => go('forgot')}>Mot de passe oublié</button><button type="button" className={link} onClick={() => go('signup')}>Première utilisation : créer mon compte</button></> : <button type="button" className={link} onClick={() => go('login')}>Revenir à la connexion</button>}
      </div>
    </AuthFrame>
  );
}

export function MfaChallenge({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function verify() {
    setBusy(true);
    setError(null);
    const { data } = await supabase.auth.mfa.listFactors();
    const factorId = data?.totp[0]?.id;
    const { error: e } = factorId ? await supabase.auth.mfa.challengeAndVerify({ factorId, code }) : { error: { code: 'mfa_verification_failed' } };
    setBusy(false);
    if (e) { setError(errorMessage(e)); setCode(''); } else onDone();
  }
  return (
    <AuthFrame title="Code de vérification">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
        <TextField label="Code à 6 chiffres" hint="Dans ton application d'authentification." inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} error={error} />
        <Button type="submit" wide busy={busy} disabled={code.length !== 6}>Continuer</Button>
      </form>
      <button type="button" className={`${link} mt-6 self-start`} onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Changer de compte</button>
    </AuthFrame>
  );
}

export function ResetPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame title="Nouveau mot de passe">
      <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const { error: err } = await supabase.auth.updateUser({ password }); setBusy(false); if (err) setError(errorMessage(err)); else onDone(); }}>
        <TextField label="Nouveau mot de passe" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} hint="12 caractères au moins." error={error} />
        <Button type="submit" wide busy={busy} disabled={password.length < 12}>Enregistrer et ouvrir l'application</Button>
      </form>
    </AuthFrame>
  );
}
