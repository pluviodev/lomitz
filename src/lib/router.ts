export type Route = { name: 'home' } | { name: 'notfound'; path: string };

export function parseRoute(hash: string): Route {
  let path = hash.replace(/^#/, '');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '' || path === '/') return { name: 'home' };
  return { name: 'notfound', path };
}
