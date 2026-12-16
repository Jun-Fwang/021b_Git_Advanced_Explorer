import { describe, expect, it } from 'vitest';
import { baseName, isWithin, joinPath, normalizePath, parentPath, samePath } from './paths';

describe('paths', () => {
  it('normalizes what is typed in the address bar', () => {
    expect(normalizePath('c:')).toBe('C:\\');
    expect(normalizePath('d:/')).toBe('D:\\');
    expect(normalizePath(' c:/Users//me/ ')).toBe('C:\\Users\\me');
    expect(normalizePath('\\\\server\\share\\')).toBe('\\\\server\\share');
  });

  it('walks up to the drive root and stops there', () => {
    expect(parentPath('C:\\Users\\me')).toBe('C:\\Users');
    expect(parentPath('C:\\Users')).toBe('C:\\');
    expect(parentPath('C:\\')).toBeNull();
  });

  it('joins and names', () => {
    expect(joinPath('C:\\', 'a')).toBe('C:\\a');
    expect(joinPath('C:\\a', 'b')).toBe('C:\\a\\b');
    expect(baseName('C:\\a\\b.txt')).toBe('b.txt');
    expect(baseName('C:\\')).toBe('C:');
  });

  it('compares like Windows (case does not matter)', () => {
    expect(samePath('c:\\USERS', 'C:\\Users\\')).toBe(true);
    expect(isWithin('C:\\a\\b', 'C:\\A')).toBe(true);
    expect(isWithin('C:\\ab', 'C:\\a')).toBe(false);
    expect(isWithin('C:\\a', 'C:\\')).toBe(true);
  });
});
