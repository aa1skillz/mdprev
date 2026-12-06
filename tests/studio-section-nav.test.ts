import { describe, expect, it } from 'vitest';
import { nextSection, previousSection, sectionAt } from '../src/lib/studio/section-nav';

const rows = [
  { line: 3, top: 64, h: 28 },
  { line: 42, top: 720, h: 24 },
  { line: 75, top: 1440, h: 40 },
];
const byLine = new Map(rows.map(({ line }, index) => [line, index]));
const end = 1400;

describe('Section navigator', () => {
  it('uses source headings at the reading edge with rounding tolerance', () => {
    expect(sectionAt(rows, byLine, 0, end)).toBe(-1);
    expect(sectionAt(rows, byLine, 62, end)).toBe(0);
    expect(sectionAt(rows, byLine, 700, end)).toBe(0);
    expect(sectionAt(rows, byLine, 719, end)).toBe(1);
    expect(sectionAt(rows, byLine, end, end)).toBe(2);
  });

  it('goes to the current section start before stepping back', () => {
    expect(previousSection(rows, 1, 800, end)).toBe(1);
    expect(previousSection(rows, 1, 720, end)).toBe(0);
    expect(previousSection(rows, 0, 64, end)).toBe(-1);
    expect(previousSection(rows, 2, end, end)).toBe(1);
  });

  it('goes forward from the preamble and stops at the end', () => {
    expect(nextSection(rows, -1)).toBe(0);
    expect(nextSection(rows, 1)).toBe(2);
    expect(nextSection(rows, 2)).toBe(-1);
    expect(nextSection([], -1)).toBe(-1);
    expect(sectionAt([], new Map(), 0, 0)).toBe(-1);
    expect(previousSection([], -1, 0, 0)).toBe(-1);
  });
});
