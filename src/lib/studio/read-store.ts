/**
 * Vị trí đọc theo tab, lưu ở MỘT khoá (`KEYS.mdRead`): { [tabId]: { l, f, k } }.
 * l, f = Anchor của `reading.ts` (dòng nguồn + phần đi qua khối); k = dấu của tài liệu (băm phần đầu), để tài liệu khác
 * (New, Clear, mẫu, file khác trong cùng tab) không thừa hưởng vị trí cũ. Hàm thuần, có test.
 */
import type { Anchor } from './reading';

export interface ReadRec { l: number; f: number; k: string }
export type ReadMap = Record<string, ReadRec>;
/** Số tab tối đa giữ vị trí (tab mở + đã đóng gần đây là ~22): vượt thì bỏ cái cũ nhất. */
export const MAX_READ = 40;

/** Băm djb2 của 256 ký tự đầu: đủ để nhận ra "tài liệu khác"; sửa chữ ở giữa hay cuối bài không làm mất vị trí. */
export function docSig(src: string): string {
  let h = 5381;
  const n = Math.min(src.length, 256);
  for (let i = 0; i < n; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const isRec = (v: unknown): v is ReadRec => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r['l'] === 'number' && Number.isFinite(r['l']) && r['l'] >= 0 && typeof r['f'] === 'number' && Number.isFinite(r['f']) && typeof r['k'] === 'string';
};

/** Đọc bản đã lưu (không tin dữ liệu: khoá có thể hỏng hay do bản khác ghi). */
export function parseReadMap(raw: unknown): ReadMap {
  const out: ReadMap = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) if (isRec(v)) out[id] = { l: Math.floor(v.l), f: Math.min(1, Math.max(0, v.f)), k: v.k };
  return out;
}

/** Ghi vị trí của một tab (đẩy lên cuối thứ tự chèn), giữ tối đa MAX_READ. */
export function putRead(m: ReadMap, id: string, rec: ReadRec): ReadMap {
  const { [id]: _old, ...rest } = m;
  const entries = [...Object.entries(rest), [id, rec] as const];
  return Object.fromEntries(entries.slice(-MAX_READ));
}

/** Bỏ vị trí của tab không còn (đã gỡ hẳn). */
export function pruneRead(m: ReadMap, keep: ReadonlySet<string>): ReadMap {
  const out: ReadMap = {};
  for (const [id, v] of Object.entries(m)) if (keep.has(id)) out[id] = v;
  return out;
}

/** Anchor dùng được cho tài liệu `src`, hoặc null (không có, tài liệu khác, tài liệu trống). Dòng bị kẹp vào số dòng hiện có. */
export function usableRead(rec: ReadRec | undefined, src: string): Anchor | null {
  if (!rec || src.trim() === '' || rec.k !== docSig(src)) return null;
  let lines = 1;
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) lines++;
  return { line: Math.min(rec.l, lines), frac: rec.f };
}
