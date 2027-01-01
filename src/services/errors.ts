/** Traduit toute erreur en message utile. Rien n'est écrit dans la console : une erreur peut contenir des montants. */
interface Known { code?: string; message?: string; status?: number; name?: string }

const AUTH: Record<string, string> = {
  invalid_credentials: 'E-mail ou mot de passe incorrect.',
  email_not_confirmed: "Confirme d'abord ton adresse avec le lien reçu par e-mail.",
  signup_disabled: 'Les inscriptions sont fermées.',
  email_address_invalid: "Cette adresse e-mail n'est pas valide.",
  user_already_exists: 'Un compte existe déjà avec cette adresse.',
  weak_password: 'Mot de passe trop faible : 12 caractères minimum, évite un mot de passe déjà utilisé ailleurs.',
  same_password: "Choisis un mot de passe différent de l'actuel.",
  over_request_rate_limit: 'Trop de tentatives. Attends quelques minutes.',
  over_email_send_rate_limit: "Trop d'e-mails demandés. Attends quelques minutes.",
  mfa_verification_failed: "Code incorrect. Vérifie l'heure de ton téléphone et réessaie.",
  mfa_challenge_expired: 'Ce code a expiré. Saisis le nouveau.',
  insufficient_aal: "Valide d'abord le code de ton application d'authentification.",
  reauthentication_needed: 'Par sécurité, déconnecte-toi, reconnecte-toi, puis recommence.',
};

const CONSTRAINTS: [RegExp, string][] = [
  [/accounts_user_id_name/, 'Un compte porte déjà ce nom.'],
  [/categories_.*name/, 'Une catégorie porte déjà ce nom à cet endroit.'],
  [/darets_.*name/, 'Une daret porte déjà ce nom.'],
  [/daret_turn|daret_opening/, 'Vérifie ton tour et le nombre de tours déjà payés.'],
  [/income_sources_.*name/, 'Une source porte déjà ce nom.'],
  [/recurring_occurrences/, 'Cette échéance est déjà traitée.'],
  [/goal_dates/, 'La date cible doit être après la date de début.'],
  [/loan_dates/, "L'échéance doit être après la date de début."],
  [/loan_principal_coherent/, "Le capital restant ne peut pas dépasser le montant d'origine."],
  [/recurring_dates/, 'La date de fin doit être après la première échéance.'],
  [/budget_thresholds/, 'Les seuils doivent être croissants.'],
];

export function errorMessage(error: unknown): string {
  const e = (error ?? {}) as Known;
  const message = e.message ?? '';
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'Tu es hors connexion. Rien n’a été enregistré.';
  if (e.code && AUTH[e.code]) return AUTH[e.code]!;
  if (/Database error saving new user|Inscription fermée/i.test(message)) return "Inscription refusée : cette application n'accepte que son propriétaire.";
  if (e.code === 'P0001') return message;
  if (e.code === '23503') return 'Cet élément est encore utilisé par des opérations. Archive-le plutôt.';
  if (e.code === '23505' || e.code === '23514') return CONSTRAINTS.find(([re]) => re.test(message))?.[1] ?? 'Cette valeur n’est pas acceptée.';
  if (e.code === '42501' || e.code === 'PGRST301' || e.status === 401) return 'Accès refusé. Reconnecte-toi.';
  if (e.code === '22003') return 'Ce montant est trop grand.';
  if (/fetch|network|load failed/i.test(message)) return 'Serveur injoignable. Vérifie ta connexion : rien n’a été enregistré.';
  return 'L’opération a échoué. Réessaie.';
}
