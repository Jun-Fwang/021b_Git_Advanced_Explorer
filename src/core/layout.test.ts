import { describe, expect, it } from 'vitest';
import { clampSidebar, clampSplit, workspaceColumns } from './layout';

describe('layout', () => {
  it('keeps the sidebar and split within limits, defaults for junk', () => {
    expect(clampSidebar(50)).toBe(120);
    expect(clampSidebar(900)).toBe(480);
    expect(clampSidebar('x')).toBe(190);
    expect(clampSplit(0)).toBe(0.15);
    expect(clampSplit(0.95)).toBe(0.85);
    expect(clampSplit(null)).toBe(0.5);
    expect(clampSplit(0.33333)).toBe(0.333);
  });

  it('builds the window columns', () => {
    expect(workspaceColumns(190, 0.5, true)).toBe('190px minmax(0, 0.5fr) minmax(0, 0.5fr)');
    expect(workspaceColumns(200, 0.3, true)).toBe('200px minmax(0, 0.3fr) minmax(0, 0.7fr)');
    expect(workspaceColumns(200, 0.3, false)).toBe('200px minmax(0, 1fr)');
  });
});
