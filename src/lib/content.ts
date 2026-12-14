// Shared by the site, the admin editor and the API: which pieces of text can be edited,
// and how saved edits are laid over the built-in text.
export type Overrides = Record<string, Record<string, string>>; // locale -> "dotted.path" -> text

// Not page text: link targets, identifiers, file names, and labels other code matches on.
const fixedKeys = new Set(['path', 'slug', 'image', 'source']);
const hiddenSections = new Set(['hero', 'fields', 'portal']); // kept from the earlier design, not shown on any page
export function editablePath(path: string) {
  const parts = path.split('.');
  if (hiddenSections.has(parts[0]) || fixedKeys.has(parts[parts.length - 1])) return false;
  // The journal filter matches these two against each other, so they are not edited separately.
  return !path.startsWith('journal.categories.') && !/^articles\.[^.]+\.category$/.test(path);
}
export function flatten(value: unknown, prefix = ''): [string, string][] {
  if (typeof value === 'string') return [[prefix, value]];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key));
}
// Returns a copy of `base` with each edited string replaced. Unknown paths are ignored.
export function applyOverrides<T>(base: T, edits?: Record<string, string>): T {
  if (!edits || Object.keys(edits).length === 0) return base;
  const copy = structuredClone(base) as any;
  for (const [path, text] of Object.entries(edits)) {
    if (!editablePath(path) || typeof text !== 'string') continue;
    const parts = path.split('.');
    let node = copy;
    for (const key of parts.slice(0, -1)) node = node && typeof node === 'object' ? node[key] : undefined;
    const last = parts[parts.length - 1];
    if (node && typeof node === 'object' && typeof node[last] === 'string') node[last] = text;
  }
  return copy as T;
}
