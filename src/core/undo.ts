import { baseName, parentPath, samePath } from './fs/paths';

/**
 * File work that Ctrl+Z can take back (PRD F-9, as in 021: rename, move, copy).
 * A copy is taken back by sending the copies to the recycle bin, never by deleting them.
 */
export type UndoStep =
  | { kind: 'rename'; path: string; oldName: string; isDir: boolean }
  | { kind: 'move'; moves: { from: string; to: string }[] }
  | { kind: 'copy'; created: string[] };

/** How many steps are kept; older ones are dropped. */
export const UNDO_LIMIT = 50;

export function pushStep(stack: readonly UndoStep[], step: UndoStep): UndoStep[] {
  if (step.kind === 'move') {
    // A move into the folder an item already was in changes nothing.
    const moves = step.moves.filter((m) => !samePath(m.from, m.to));
    if (!moves.length) return [...stack];
    step = { kind: 'move', moves };
  }
  if (step.kind === 'copy' && !step.created.length) return [...stack];
  return [...stack, step].slice(-UNDO_LIMIT);
}

const what = (paths: string[]) => (paths.length === 1 ? `'${baseName(paths[0])}'` : `${paths.length}개 항목`);

/** The words for the menu and the confirmation, e.g. "'a.txt' 이동". */
export function describeStep(step: UndoStep): string {
  if (step.kind === 'rename') return `이름 바꾸기 ('${step.oldName}' → '${baseName(step.path)}')`;
  if (step.kind === 'move') return `${what(step.moves.map((m) => m.from))} 이동`;
  return `${what(step.created)} 복사`;
}

/** Moves that put the items back: grouped by the folder each came from, with the paths they are at now. */
export function moveBack(moves: { from: string; to: string }[]): { dest: string; sources: string[]; from: string[] }[] {
  const groups = new Map<string, { dest: string; sources: string[]; from: string[] }>();
  for (const m of moves) {
    const dest = parentPath(m.from);
    if (!dest) continue;
    const k = dest.toLowerCase();
    const group = groups.get(k) ?? { dest, sources: [], from: [] };
    group.sources.push(m.to);
    group.from.push(m.from);
    groups.set(k, group);
  }
  return [...groups.values()];
}
