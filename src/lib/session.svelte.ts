import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { readTokenHash } from './auth';

export const auth = $state<{ ready: boolean; session: Session | null; linkError: string | null }>({
  ready: false,
  session: null,
  linkError: null,
});

export async function initAuth(): Promise<void> {
  const th = readTokenHash(location.search);
  if (th) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: th.tokenHash, type: th.type });
    if (error) auth.linkError = 'Der Login-Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.';
    history.replaceState(null, '', location.pathname + '#/');
  }
  const { data } = await supabase.auth.getSession();
  auth.session = data.session;
  supabase.auth.onAuthStateChange((_event, session) => {
    auth.session = session;
  });
  auth.ready = true;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  location.hash = '#/';
}
