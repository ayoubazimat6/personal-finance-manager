import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

/** Lu avant que Supabase ne nettoie l'adresse : l'utilisateur arrive d'un e-mail de réinitialisation. */
export const arrivedFromRecovery = typeof location !== 'undefined' && location.hash.includes('type=recovery');
export const linkError = typeof location !== 'undefined' && location.hash.includes('error_code=');

export const supabase = createClient(url || 'https://non-configure.supabase.co', key || 'non-configure', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Les liens reçus par e-mail s'ouvrent souvent dans un autre navigateur que l'application installée.
    flowType: 'implicit',
  },
});
