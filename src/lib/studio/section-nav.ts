import { anchorAt, LEAD, type Row } from './reading';

const ROUNDING = 2;
const SECTION_START = 8;

export function sectionAt(
  rows: readonly Row[], byLine: ReadonlyMap<number, number>, top: number, end: number,
): number {
  // The opening heading can sit just below the jump margin due to page padding.
  if (top <= ROUNDING && (rows[0]?.top ?? Infinity) <= LEAD) return 0;
  if (end > ROUNDING && top >= end - ROUNDING) return rows.length - 1;
  return byLine.get(anchorAt(rows, top + ROUNDING).line) ?? -1;
}

export function previousSection(rows: readonly Row[], index: number, top: number, end: number): number {
  const row = rows[index];
  if (!row) return -1;
  const start = Math.min(end, Math.max(0, row.top));
  return top > start + SECTION_START ? index : index - 1;
}

export function nextSection(rows: readonly Row[], index: number): number {
  return index + 1 < rows.length ? index + 1 : -1;
}
