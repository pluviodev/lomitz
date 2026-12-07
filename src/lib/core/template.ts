/** Ersetzt {schluessel} durch vars[schluessel]; Unbekanntes bleibt stehen. */
export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{([a-z_]+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}
