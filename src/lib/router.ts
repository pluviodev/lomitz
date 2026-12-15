export type Route =
  | { name: 'home' }
  | { name: 'invite'; code: string }
  | { name: 'details' }
  | { name: 'admin-invites' }
  | { name: 'admin-admission' }
  | { name: 'games' }
  | { name: 'add-game'; link: string | null }
  | { name: 'info' }
  | { name: 'faq' }
  | { name: 'admin-faq' }
  | { name: 'news' }
  | { name: 'forum' }
  | { name: 'forum-topic'; id: string }
  | { name: 'rides' }
  | { name: 'orga-list' }
  | { name: 'admin-broadcast' }
  | { name: 'admin-settings' }
  | { name: 'admin-schedule' }
  | { name: 'admin-duties' }
  | { name: 'admin-roles' }
  | { name: 'notfound'; path: string };

const FIXED: Record<string, Route> = {
  '/angaben': { name: 'details' },
  '/admin/einladungen': { name: 'admin-invites' },
  '/admin/zusagen': { name: 'admin-admission' },
  '/spiele': { name: 'games' },
  '/spiele/neu': { name: 'add-game', link: null },
  '/sammlung': { name: 'home' },
  '/info': { name: 'info' },
  '/faq': { name: 'faq' },
  '/admin/faq': { name: 'admin-faq' },
  '/neuigkeiten': { name: 'news' },
  '/forum': { name: 'forum' },
  '/mitfahren': { name: 'rides' },
  '/orga/teilnehmer': { name: 'orga-list' },
  '/admin/rundmail': { name: 'admin-broadcast' },
  '/admin/einstellungen': { name: 'admin-settings' },
  '/admin/ablauf': { name: 'admin-schedule' },
  '/admin/dienste': { name: 'admin-duties' },
  '/admin/rollen': { name: 'admin-roles' },
};

export function parseRoute(hash: string): Route {
  let path = hash.replace(/^#/, '');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '' || path === '/') return { name: 'home' };
  const inv = path.match(/^\/einladung\/([A-Za-z0-9]{6,64})$/);
  if (inv) return { name: 'invite', code: inv[1] };
  const topic = path.match(/^\/forum\/([0-9a-f-]{36})$/);
  if (topic) return { name: 'forum-topic', id: topic[1] };
  const link = path.match(/^\/spiele\/verknuepfen\/([0-9a-f-]{36})$/);
  if (link) return { name: 'add-game', link: link[1] };
  return FIXED[path] ?? { name: 'notfound', path };
}
