export type Route =
  | { name: 'home' }
  | { name: 'invite'; code: string }
  | { name: 'details' }
  | { name: 'admin-invites' }
  | { name: 'admin-admission' }
  | { name: 'notfound'; path: string };

const FIXED: Record<string, Route> = {
  '/angaben': { name: 'details' },
  '/admin/einladungen': { name: 'admin-invites' },
  '/admin/zusagen': { name: 'admin-admission' },
};

export function parseRoute(hash: string): Route {
  let path = hash.replace(/^#/, '');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '' || path === '/') return { name: 'home' };
  const inv = path.match(/^\/einladung\/([A-Za-z0-9]{6,64})$/);
  if (inv) return { name: 'invite', code: inv[1] };
  return FIXED[path] ?? { name: 'notfound', path };
}
