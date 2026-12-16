import { describe, expect, it } from 'vitest';
import { parseZoom, stepZoom, zoomKey } from './zoom';

describe('stepZoom', () => {
  it('moves one step and stops at the ends', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(2, 1)).toBe(2);
    expect(stepZoom(0.5, -1)).toBe(0.5);
  });

  it('goes to the nearest step from a level between steps', () => {
    expect(stepZoom(1.2, 1)).toBe(1.25);
    expect(stepZoom(1.2, -1)).toBe(1.1);
  });
});

describe('parseZoom', () => {
  it('accepts a level in range only', () => {
    expect(parseZoom('1.25')).toBe(1.25);
    expect(parseZoom('3')).toBeUndefined();
    expect(parseZoom('abc')).toBeUndefined();
  });
});

describe('zoomKey', () => {
  it('reads +, - and 0 on the main row and the number pad', () => {
    expect(zoomKey({ key: '=', code: 'Equal' })).toBe(1);
    expect(zoomKey({ key: '+', code: 'NumpadAdd' })).toBe(1);
    expect(zoomKey({ key: '-', code: 'Minus' })).toBe(-1);
    expect(zoomKey({ key: '-', code: 'NumpadSubtract' })).toBe(-1);
    expect(zoomKey({ key: '0', code: 'Digit0' })).toBe(0);
    expect(zoomKey({ key: '1', code: 'Digit1' })).toBeNull();
  });
});
