/**
 * Ghi chú/highlight của một tab: kiểu dữ liệu, kiểm dữ liệu đọc từ IndexedDB (không tin: có thể hỏng hay do bản khác ghi), CRUD bất biến,
 * thứ tự hiển thị và cờ "tab nào có ghi chú" (localStorage, để bundle chính biết có cần nạp module không). Hàm thuần, có test.
 */
import type { Quote, Span } from './anchor';

export const COLORS = 4;
export type Color = 1 | 2 | 3 | 4;
export const COLOR_NAMES = ['yellow', 'green', 'blue', 'pink'] as const;
export const MAX_NOTE = 4000;

export interface Note extends Quote { id: string; color: Color; note: string; t: number }
export interface NotesRec { v: 1; notes: Note[] }

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function isColor(v: unknown): v is Color { return v === 1 || v === 2 || v === 3 || v === 4; }

/** Bản ghi IndexedDB → danh sách hợp lệ (bỏ mục hỏng, trùng id). */
export function parseNotes(raw: unknown): Note[] {
  if (!raw || typeof raw !== 'object') return [];
  const list = (raw as { notes?: unknown }).notes;
  if (!Array.isArray(list)) return [];
  const out: Note[] = [], seen = new Set<string>();
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    if (!str(r['id'], 64) || !r['id'] || seen.has(r['id']) || !str(r['exact'], 4000) || !r['exact'] || !str(r['prefix'], 64) || !str(r['suffix'], 64) || !num(r['line']) || !isColor(r['color']) || !str(r['note'], MAX_NOTE) || !num(r['t'])) continue;
    seen.add(r['id']);
    out.push({ id: r['id'], exact: r['exact'], prefix: r['prefix'], suffix: r['suffix'], line: Math.max(0, Math.floor(r['line'])), color: r['color'], note: r['note'], t: r['t'] });
  }
  return out;
}

export const toRec = (notes: readonly Note[]): NotesRec => ({ v: 1, notes: notes.map((n) => ({ ...n })) });

export function newId(now = Date.now(), rnd = Math.random): string {
  return now.toString(36) + rnd().toString(36).slice(2, 8);
}

export const addNote = (list: readonly Note[], n: Note): Note[] => [...list.filter((x) => x.id !== n.id), n];
export const patchNote = (list: readonly Note[], id: string, p: Partial<Omit<Note, 'id'>>): Note[] => list.map((x) => (x.id === id ? { ...x, ...p, note: (p.note ?? x.note).slice(0, MAX_NOTE) } : x));
export const removeNote = (list: readonly Note[], id: string): Note[] => list.filter((x) => x.id !== id);
/** Mục bị xoá được đặt lại đúng chỗ cũ (Undo). */
export const restoreNote = (list: readonly Note[], n: Note, at: number): Note[] => { const l = list.filter((x) => x.id !== n.id); l.splice(Math.max(0, Math.min(at, l.length)), 0, n); return l; };

/**
 * Vùng chọn mới `s` rơi vào highlight đã có: trả id của mục NHỎ NHẤT bao trọn nó (bằng hoặc nằm trong), không thì null.
 * Cùng chữ ở chỗ khác trong bài KHÔNG tính (so theo khoảng đã định vị, không theo chữ).
 */
export function coveringNote(spans: ReadonlyMap<string, Span>, s: Span): string | null {
  let best: string | null = null, len = Infinity;
  for (const [id, x] of spans) if (x.start <= s.start && x.end >= s.end && x.end - x.start < len) { best = id; len = x.end - x.start; }
  return best;
}

/** Các khoảng liên tục còn lại sau khi cắt mọi highlight đã định vị, theo thứ tự trong bài. */
export function uncoveredSpans(spans: Iterable<Span>, s: Span): Span[] {
  const covered = [...spans].filter((x) => x.end > s.start && x.start < s.end).sort((a, b) => a.start - b.start);
  const rest: Span[] = [];
  let start = s.start;
  for (const x of covered) {
    if (x.start > start) rest.push({ start, end: x.start });
    start = Math.max(start, x.end);
    if (start >= s.end) return rest;
  }
  if (start < s.end) rest.push({ start, end: s.end });
  return rest;
}

/** Thứ tự danh sách: theo vị trí trong bài (đã định vị), mục orphaned xuống cuối theo thời gian tạo. */
export function sortNotes(list: readonly Note[], pos: ReadonlyMap<string, number>): Note[] {
  return [...list].sort((a, b) => {
    const pa = pos.get(a.id), pb = pos.get(b.id);
    if (pa !== undefined && pb !== undefined) return pa - pb || a.t - b.t;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return a.t - b.t;
  });
}

/** Đã định vị lại được ở chỗ có ngữ cảnh/dòng khác: trả bản cập nhật (để lần sau khớp chắc hơn), không đổi thì null. */
export function reanchor(n: Note, q: Quote): Note | null {
  return q.exact === n.exact && (q.prefix !== n.prefix || q.suffix !== n.suffix || q.line !== n.line) ? { ...n, prefix: q.prefix, suffix: q.suffix, line: q.line } : null;
}

// ---- cờ localStorage: mảng id tab có ghi chú ----
export function parseFlag(raw: string | null): string[] {
  if (!raw) return [];
  try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []; } catch { return []; }
}
export function setFlag(ids: readonly string[], id: string, has: boolean): string[] {
  const rest = ids.filter((x) => x !== id);
  return has ? [...rest, id] : rest;
}

/** Đoạn trích ngắn cho danh sách (cắt giữa từ thì thêm …). */
export function excerpt(s: string, max = 140): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max), sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut) + '…';
}
