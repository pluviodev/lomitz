import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { readHashSession, readTokenHash } from './auth';

export type Profile = { id: string; name: string; email: string; role: 'participant' | 'helper' | 'admin' };

const LINK_ERROR = 'Der Login-Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.';

export const auth = $state<{ ready: boolean; session: Session | null; profile: Profile | null; linkError: string | null }>({
  ready: false,
  session: null,
  profile: null,
  linkError: null,
});

async function loadProfile(userId: string): Promise<void> {
  const { data } = await supabase.from('profiles').select('id, name, email, role').eq('id', userId).maybeSingle();
  auth.profile = (data as Profile | null) ?? null;
}

export async function refreshProfile(): Promise<void> {
  if (auth.session) await loadProfile(auth.session.user.id);
}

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
  if (data.session) await loadProfile(data.session.user.id);
  supabase.auth.onAuthStateChange((_event, session) => {
    auth.session = session;
    if (!session) auth.profile = null;
    // nicht im Callback awaiten (supabase-js-Hinweis) → entkoppeln
    else if (session.user.id !== auth.profile?.id) setTimeout(() => loadProfile(session.user.id), 0);
  });
  auth.ready = true;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  location.hash = '#/';
}
