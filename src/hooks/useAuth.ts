import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { arrivedFromRecovery, supabase } from '../services/supabase';

export type AuthState = 'loading' | 'signed-out' | 'mfa' | 'recovery' | 'ready';

/** État de connexion. La protection réelle est dans la base (RLS) : ceci ne fait que choisir l'écran. */
export function useAuth() {
  const client = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [needsCode, setNeedsCode] = useState<boolean | null>(null);
  const [recovery, setRecovery] = useState(arrivedFromRecovery);
  const token = session?.access_token;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') { client.clear(); setRecovery(false); }
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  const checkLevel = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setNeedsCode(data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2');
  }, []);
  useEffect(() => { if (token) void checkLevel(); else setNeedsCode(null); }, [token, checkLevel]);

  const state: AuthState = session === undefined ? 'loading' : !session ? 'signed-out' : needsCode === null ? 'loading' : needsCode ? 'mfa' : recovery ? 'recovery' : 'ready';
  return { state, userId: session?.user.id, checkLevel, endRecovery: () => setRecovery(false) };
}
