import { describe, expect, it } from 'vitest';
import { describeStep, moveBack, pushStep, UNDO_LIMIT, type UndoStep } from './undo';

describe('undo', () => {
  it('drops moves that changed nothing and empty copies', () => {
    expect(pushStep([], { kind: 'move', moves: [{ from: 'C:\\a\\x', to: 'C:\\a\\x' }] })).toEqual([]);
    expect(pushStep([], { kind: 'copy', created: [] })).toEqual([]);
    const s = pushStep([], {
      kind: 'move',
      moves: [
        { from: 'C:\\a\\x', to: 'c:\\A\\x' },
        { from: 'C:\\a\\y', to: 'D:\\y' },
      ],
    });
    expect(s).toEqual([{ kind: 'move', moves: [{ from: 'C:\\a\\y', to: 'D:\\y' }] }]);
  });

  it('keeps at most the limit, newest last', () => {
    let s: UndoStep[] = [];
    for (let i = 0; i < UNDO_LIMIT + 5; i++) s = pushStep(s, { kind: 'copy', created: [`C:\\${i}`] });
    expect(s).toHaveLength(UNDO_LIMIT);
    expect(s.at(-1)).toEqual({ kind: 'copy', created: [`C:\\${UNDO_LIMIT + 4}`] });
  });

  it('describes steps', () => {
    expect(describeStep({ kind: 'rename', path: 'C:\\b.txt', oldName: 'a.txt', isDir: false })).toBe(
      "이름 바꾸기 ('a.txt' → 'b.txt')",
    );
    expect(describeStep({ kind: 'move', moves: [{ from: 'C:\\a', to: 'D:\\a' }] })).toBe("'a' 이동");
    expect(describeStep({ kind: 'copy', created: ['D:\\a', 'D:\\b'] })).toBe('2개 항목 복사');
  });

  it('moves items back to the folders they came from', () => {
    expect(
      moveBack([
        { from: 'C:\\a\\x', to: 'D:\\x' },
        { from: 'C:\\b\\y', to: 'D:\\y' },
        { from: 'c:\\A\\z', to: 'D:\\z (2)' },
      ]),
    ).toEqual([
      { dest: 'C:\\a', sources: ['D:\\x', 'D:\\z (2)'], from: ['C:\\a\\x', 'c:\\A\\z'] },
      { dest: 'C:\\b', sources: ['D:\\y'], from: ['C:\\b\\y'] },
    ]);
  });
});
