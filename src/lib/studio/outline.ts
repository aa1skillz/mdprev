import { nrm } from '../tags';

export interface Head { id: string; text: string; level: number; line: number }

export function filterHeadings(heads: Head[], query: string): Head[] {
  const q = nrm(query.trim());
  return q ? heads.filter((h) => q.split(/\s+/).every((w) => nrm(h.text).includes(w))) : heads;
}

interface OutlineItem {
  h: Head;
  /** Vị trí trong danh sách đã lọc, trước khi thu gọn các nhánh. */
  i: number;
  expanded: boolean | undefined;
}

export function visibleOutlineItems(items: Head[], foldable: boolean, folded: Set<number>): OutlineItem[] {
  const shown: OutlineItem[] = [];
  for (let i = 0, skip = 0; i < items.length; i++) {
    const h = items[i]!;
    if (skip && h.level > skip) continue;
    const hasChildren = foldable && (items[i + 1]?.level ?? 0) > h.level;
    const expanded = hasChildren ? !folded.has(h.line) : undefined;
    skip = expanded === false ? h.level : 0;
    shown.push({ h, i, expanded });
  }
  return shown;
}
