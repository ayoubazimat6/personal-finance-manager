import { ArrowLeft, ChevronRight, LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { parseAmount, toInput } from '../lib/money';
import type { Cents } from '../types/domain';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/* ------------------------------------------------------------------ Boutons */
const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'border border-line-strong bg-raised text-ink hover:bg-sunken',
  ghost: 'text-accent hover:bg-accent-soft',
  danger: 'border border-bad text-bad hover:bg-bad/10',
};
export function Button({ variant = 'primary', busy, wide, className, children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; busy?: boolean; wide?: boolean }) {
  return (
    <button type="button" {...props} disabled={disabled || busy}
      className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold transition disabled:opacity-50', VARIANTS[variant], wide && 'w-full', className)}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
export function IconButton({ label, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...props} className={cx('grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink disabled:opacity-35', className)}>{children}</button>;
}

/* ------------------------------------------------------------------ Champs */
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string, describedBy: string | undefined) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[0.95rem] font-medium">{label}</label>
      {children(id, note ? `${id}-note` : undefined)}
      {note && <p id={`${id}-note`} className={cx('mt-1.5 text-sm', error ? 'text-bad' : 'text-muted')}>{note}</p>}
    </div>
  );
}
export function TextField({ label, hint, error, ...props }: { label: string; hint?: ReactNode; error?: string | null } & ComponentProps<'input'>) {
  return <Field label={label} hint={hint} error={error}>{(id, d) => <input id={id} aria-describedby={d} aria-invalid={error ? true : undefined} className="field" {...props} />}</Field>;
}
export function TextArea({ label, hint, ...props }: { label: string; hint?: string } & ComponentProps<'textarea'>) {
  return <Field label={label} hint={hint}>{(id, d) => <textarea id={id} aria-describedby={d} className="field" {...props} />}</Field>;
}
export function SelectField({ label, hint, children, ...props }: { label: string; hint?: ReactNode } & ComponentProps<'select'>) {
  return <Field label={label} hint={hint}>{(id, d) => <select id={id} aria-describedby={d} className="field" {...props}>{children}</select>}</Field>;
}

/** Montant saisi en texte et converti en centimes entiers. */
export function useAmount(initial?: Cents | null) {
  const [text, setText] = useState(toInput(initial));
  return { text, setText, cents: parseAmount(text) };
}
export type AmountState = ReturnType<typeof useAmount>;
export function AmountField({ label, state, hint, unit = 'DH', large, negative, ...props }: { label: string; state: AmountState; hint?: ReactNode; unit?: string; large?: boolean; negative?: boolean } & Omit<ComponentProps<'input'>, 'value' | 'onChange'>) {
  const invalid = state.text !== '' && (state.cents === null || (!negative && state.cents < 0));
  return (
    <Field label={label} hint={hint} error={invalid ? 'Saisis un montant, par exemple 125,50.' : null}>
      {(id, d) => (
        <div className="relative">
          <input id={id} aria-describedby={d} aria-invalid={invalid || undefined} inputMode={negative ? 'text' : 'decimal'} autoComplete="off" placeholder="0" value={state.text}
            onChange={(e) => state.setText(e.target.value)} className={cx('field pr-14', large && '!h-16 !text-3xl font-semibold')} {...props} />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">{unit}</span>
        </div>
      )}
    </Field>
  );
}
export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-4 py-1">
      <span className="flex-1"><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="flex h-7 w-12 shrink-0 items-center rounded-full bg-line-strong p-1 transition-colors peer-checked:bg-accent peer-checked:*:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"><span className="size-5 rounded-full bg-white transition-transform" /></span>
    </label>
  );
}
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="flex rounded-xl bg-sunken p-1">
        {options.map((o) => (
          <label key={o.value} className="flex-1 cursor-pointer">
            <input type="radio" name={name} className="peer sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="flex min-h-10 items-center justify-center rounded-lg px-2 text-center text-[0.95rem] font-medium text-muted peer-checked:bg-raised peer-checked:text-ink peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-accent">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function Chip({ selected, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button type="button" aria-pressed={selected} {...props} className={cx('inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[0.95rem] whitespace-nowrap', selected ? 'border-accent bg-accent-soft font-semibold text-ink' : 'border-line-strong hover:bg-sunken')}>{children}</button>;
}

/* ------------------------------------------------------------------ Feuille modale (dialog natif : focus et Échap gérés par le navigateur) */
export function Sheet({ title, onClose, onBack, children, footer }: { title: string; onClose: () => void; onBack?: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = overflow; dialog.close(); };
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); (onBack ?? onClose)(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
          {onBack && <IconButton label="Retour" onClick={onBack} className="-ml-3"><ArrowLeft className="size-5" /></IconButton>}
          <h2 id={titleId} className="flex-1 text-lg font-semibold">{title}</h2>
          <IconButton label="Fermer" onClick={onClose}><X className="size-5" /></IconButton>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <footer className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer>}
      </div>
    </dialog>
  );
}

/** Formulaire dans une feuille : Entrée valide, le bouton reste visible en bas. */
export function FormSheet({ title, onClose, onSubmit, submit, busy, disabled, danger, children }: { title: string; onClose: () => void; onSubmit: () => void; submit: string; busy?: boolean; disabled?: boolean; danger?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <Sheet title={title} onClose={onClose} footer={<div className="flex gap-3">{danger}<Button type="submit" form={id} busy={busy} disabled={disabled} className="flex-1">{submit}</Button></div>}>
      <form id={id} className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!disabled && !busy) onSubmit(); }}>{children}</form>
    </Sheet>
  );
}

export function ConfirmSheet({ title, children, confirm, onConfirm, onClose, busy, typeToConfirm }: { title: string; children: ReactNode; confirm: string; onConfirm: () => void; onClose: () => void; busy?: boolean; typeToConfirm?: string }) {
  const [typed, setTyped] = useState('');
  return (
    <Sheet title={title} onClose={onClose} footer={<div className="flex gap-3"><Button variant="secondary" onClick={onClose} className="flex-1">Garder</Button><Button variant="danger" busy={busy} disabled={typeToConfirm !== undefined && typed.trim().toUpperCase() !== typeToConfirm} onClick={onConfirm} className="flex-1">{confirm}</Button></div>}>
      <div className="space-y-4">{children}{typeToConfirm && <TextField label={`Écris ${typeToConfirm} pour confirmer`} value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" />}</div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ Structure de page */
export function Page({ title, back, action, children }: { title: string; back?: string; action?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate();
  useEffect(() => { document.title = `${title}, Mes finances`; }, [title]);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-3 pb-32 sm:px-6 lg:px-10 lg:pt-8 lg:pb-16">
      <header className="mb-5 flex min-h-12 items-center gap-1">
        {back && <IconButton label="Retour" className="-ml-3" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}><ArrowLeft className="size-5" /></IconButton>}
        <h1 className="min-w-0 flex-1 text-2xl font-bold tracking-tight wrap-break-word lg:text-3xl">{title}</h1>
        {action}
      </header>
      {children}
    </div>
  );
}
export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cx('mt-10 first:mt-0', className)}>
      <div className="mb-2 flex min-h-10 items-center justify-between gap-3"><h2 id={id} className="text-lg font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}
export function RowLink({ to, icon, title, detail, end }: { to: string; icon?: ReactNode; title: string; detail?: string; end?: ReactNode }) {
  return (
    <Link to={to} className="row-link">
      {icon && <span className="text-accent" aria-hidden>{icon}</span>}
      <span className="min-w-0 flex-1"><span className="block font-medium">{title}</span>{detail && <span className="block text-sm text-muted">{detail}</span>}</span>
      {end}<ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl bg-sunken px-5 py-8">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-prose text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Loading({ label = 'Chargement de tes données' }: { label?: string }) {
  return <div role="status" className="grid min-h-60 place-items-center text-muted"><span className="flex items-center gap-3"><LoaderCircle className="size-5 animate-spin" aria-hidden />{label}</span></div>;
}

/* ------------------------------------------------------------------ Barres et états */
export type Tone = 'accent' | 'good' | 'warn' | 'bad' | 'goal' | 'savings';
const FILL: Record<Tone, string> = { accent: 'var(--accent)', good: 'var(--good-mark)', warn: 'var(--warn-mark)', bad: 'var(--bad-mark)', goal: 'var(--goal)', savings: 'var(--savings)' };
export function Progress({ value, tone = 'accent', label }: { value: number; tone?: Tone; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${Math.round(value)} %`}
      className="h-2 overflow-hidden rounded-full" style={{ background: `color-mix(in srgb, ${FILL[tone]} 20%, transparent)` }}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: FILL[tone] }} />
    </div>
  );
}
const BADGE: Record<'good' | 'warn' | 'bad' | 'neutral', string> = { good: 'text-good', warn: 'text-warn', bad: 'text-bad', neutral: 'text-muted' };
export function Badge({ tone, icon, children }: { tone: keyof typeof BADGE; icon?: ReactNode; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1.5 text-sm font-medium', BADGE[tone])}>{icon}{children}</span>;
}
