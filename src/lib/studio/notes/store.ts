/**
 * Kho highlight/ghi chú (IndexedDB, chỉ ở máy này, không gửi đi đâu). DB RIÊNG `mdprev-md-notes` theo tiền lệ `mdprev-md-undo`
 * (không tăng version DB nào khác nên rollback an toàn). Khoá = id tab, giá trị `{ v: 1, notes }`; danh sách rỗng thì xoá bản ghi.
 * Cờ `KEYS.mdNoted` (mảng id tab có ghi chú) đi cùng mọi lần ghi để bundle chính biết khi nào cần nạp module. Chỉ cửa sổ giữ khoá soạn gọi các hàm ghi.
 */
import { KEYS, readString, writeString } from '../../storage';
import { parseFlag, parseNotes, setFlag, toRec, type Note } from './model';

const DB = 'mdprev-md-notes', STORE = 'notes';
const open = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  if (typeof indexedDB === 'undefined') return rej(new Error('no idb'));
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = <T,>(mode: IDBTransactionMode, f: (st: IDBObjectStore) => IDBRequest<T>): Promise<T> => open().then((db) => new Promise<T>((res, rej) => {
  const t = db.transaction(STORE, mode); const rq = f(t.objectStore(STORE));
  t.oncomplete = () => { db.close(); res(rq.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); };
}));

const flag = (id: string, has: boolean) => {
  const cur = parseFlag(readString(KEYS.mdNoted));
  if (cur.includes(id) === has) return;
  const next = setFlag(cur, id, has);
  writeString(KEYS.mdNoted, JSON.stringify(next));
};

export const getNotes = (id: string): Promise<Note[]> => tx<unknown>('readonly', (s) => s.get(id)).then(parseNotes);
export const putNotes = async (id: string, notes: readonly Note[]): Promise<void> => {
  flag(id, notes.length > 0); // cờ trước: tab có ghi chú mà thiếu cờ thì lần sau không nạp module (mất hiển thị); thừa cờ chỉ tốn một lần nạp
  await (notes.length ? tx('readwrite', (s) => s.put(toRec(notes), id)) : tx('readwrite', (s) => s.delete(id)));
};
/** Xoá ghi chú của mọi tab không còn trong `keep` (tab đang mở + ngăn "đóng gần đây"), cả bản ghi lẫn cờ. */
export const pruneNotes = async (keep: ReadonlySet<string>): Promise<void> => {
  const cur = parseFlag(readString(KEYS.mdNoted));
  const kept = cur.filter((x) => keep.has(x));
  if (kept.length !== cur.length) writeString(KEYS.mdNoted, JSON.stringify(kept));
  const all = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys()).catch(() => [] as IDBValidKey[]);
  await Promise.all(all.filter((k) => typeof k === 'string' && !keep.has(k)).map((k) => tx('readwrite', (s) => s.delete(k)).catch(() => undefined)));
};
