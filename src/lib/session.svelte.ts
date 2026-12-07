import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { readHashSession, readTokenHash } from './auth';

const LINK_ERROR = 'Der Login-Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.';

export const auth = $state<{ ready: boolean; session: Session | null; linkError: string | null }>({
  ready: false,
  session: null,
  linkError: null,
});

export async function initAuth(): Promise<void> {
  const th = readTokenHash(location.search);
  if (th) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: th.tokenHash, type: th.type });
    if (error) auth.linkError = LINK_ERROR;
    history.replaceState(null, '', location.pathname + '#/');
  }
  const hs = readHashSession(location.hash);
  if (hs) {
    if (hs.kind === 'session') {
      const { error } = await supabase.auth.setSession({ access_token: hs.accessToken, refresh_token: hs.refreshToken });
      if (error) auth.linkError = LINK_ERROR;
    } else {
      auth.linkError = LINK_ERROR;
    }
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
