/**
 * Windows path helpers. Paths are kept as Windows shows them: `C:\Users\me`, with the
 * drive root written `C:\` and no trailing backslash anywhere else.
 */

/** Cleans what a user typed in the address bar: `/` → `\`, doubled and trailing `\` removed, `c:` → `C:\`. */
export function normalizePath(path: string): string {
  let p = path.trim().replace(/\//g, '\\');
  const unc = p.startsWith('\\\\');
  p = p.replace(/\\{2,}/g, '\\');
  if (unc) p = '\\' + p;
  if (/^[a-zA-Z]:\\?$/.test(p)) return p[0].toUpperCase() + ':\\';
  if (/^[a-zA-Z]:\\/.test(p)) p = p[0].toUpperCase() + p.slice(1);
  return p.replace(/\\+$/, '');
}

export function isDriveRoot(path: string): boolean {
  return /^[A-Za-z]:\\$/.test(path);
}

/** The folder above, or null at a drive root. */
export function parentPath(path: string): string | null {
  const p = normalizePath(path);
  if (isDriveRoot(p)) return null;
  const i = p.lastIndexOf('\\');
  if (i < 0) return null;
  const parent = p.slice(0, i);
  return /^[A-Za-z]:$/.test(parent) ? parent + '\\' : parent || null;
}

export function joinPath(dir: string, name: string): string {
  return dir.endsWith('\\') ? dir + name : `${dir}\\${name}`;
}

/** Last part of a path; a drive root gives `C:`. */
export function baseName(path: string): string {
  const p = normalizePath(path);
  if (isDriveRoot(p)) return p.slice(0, 2);
  return p.slice(p.lastIndexOf('\\') + 1);
}

/** Windows paths ignore letter case. */
export function samePath(a: string, b: string): boolean {
  return normalizePath(a).toLowerCase() === normalizePath(b).toLowerCase();
}

/** True when `inner` is `outer` or inside it. */
export function isWithin(inner: string, outer: string): boolean {
  const i = normalizePath(inner).toLowerCase();
  const o = normalizePath(outer).toLowerCase();
  return i === o || i.startsWith(o.endsWith('\\') ? o : o + '\\');
}
