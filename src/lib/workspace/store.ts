/** Lưu workspace vào IndexedDB. Tra `indexedDB` lười lúc gọi; không có hoặc bị chặn thì reject `storage-unavailable`, không treo. */
import { MAX_BYTES, totalBytes, type Workspace } from './model';
import { EDITOR_LOCK, newId } from './active';
import { applyDraft, checkpoint, clearDraft, journalKey, parseDraft, storedDraft, writeDraft, type Draft } from './recovery';

export { storedDraft } from './recovery';

const DB = 'mdprev';
const STORE = 'workspaces';
const unavailable = (): Error => new Error('storage-unavailable');

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (!idb) { reject(unavailable()); return; }
    let req: IDBOpenDBRequest;
    try { req = idb.open(DB, 1); } catch { reject(unavailable()); return; }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(unavailable());
    req.onblocked = () => reject(unavailable());
  });
}

let conn: Promise<IDBDatabase> | null = null;
/** Một kết nối dùng chung: mỗi lần ghi không phải mở lại DB (quan trọng khi ghi gấp lúc đóng tab). */
function db(): Promise<IDBDatabase> {
  conn ??= open().then((d) => { d.onclose = () => { conn = null; }; d.onversionchange = () => { d.close(); conn = null; }; return d; }, (e) => { conn = null; throw e; });
  return conn;
}
/** Chỉ cho test: bỏ kết nối đang giữ (mỗi test dùng một IndexedDB giả mới). */
export function resetConnection(): void { conn = null; }

export const revisionOf = (ws: Workspace | undefined): number | undefined => ws ? ws.rev ?? 0 : undefined;
export class WorkspaceConflict extends Error {}

/** Kiểm tra revision và thực hiện thay đổi trong cùng transaction. */
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, check?: { id: string; rev: number | undefined }): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? unavailable());
      const apply = () => {
        try {
          const req = fn(store);
          req.onsuccess = () => { result = req.result; };
        } catch (error) { failure = error; tx.abort(); }
      };
      if (!check) { apply(); return; }
      const current = store.get(check.id);
      current.onsuccess = () => {
        if (revisionOf(current.result) === check.rev) apply();
        else { failure = new WorkspaceConflict('workspace-changed'); tx.abort(); }
      };
    });
  } catch (e) { if (e instanceof DOMException && e.name === 'InvalidStateError') conn = null; throw e; }
}

export interface WorkspaceSummary { id: string; name: string; updatedAt: number; fileCount: number }

export async function listWorkspaces(): Promise<WorkspaceSummary[]> {
  const all = await run<Workspace[]>('readonly', (s) => s.getAll());
  return all
    .map((w) => ({ id: w.id, name: w.name, updatedAt: w.updatedAt, fileCount: w.files.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getWorkspace(id: string): Promise<Workspace | undefined> {
  return (await run<Workspace | undefined>('readonly', (s) => s.get(id))) ?? undefined;
}
/** Inspector dùng cùng khoá ghi với editor khi thay bản sao đang mở. */
export async function withEditorLock<T>(action: (writable: boolean) => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(EDITOR_LOCK, { ifAvailable: true }, (lock) => action(!!lock));
  const { withInspectorLock } = await import('./inspector-lock');
  return withInspectorLock(() => action(true));
}
const versioned = (ws: Workspace, rev: number): Workspace => ({ ...ws, rev: rev + 1, writeId: newId() });

async function save(next: Workspace, rev: number | undefined): Promise<Workspace> {
  await run('readwrite', (s) => s.put(next), { id: next.id, rev });
  return next;
}
export function putWorkspace(ws: Workspace, rev?: number): Promise<Workspace> {
  return save(rev === undefined ? ws : versioned(ws, rev), rev);
}
export async function deleteWorkspace(id: string, rev?: number): Promise<void> {
  await run('readwrite', (s) => s.delete(id), { id, rev });
  clearDraft(id);
}
export async function replaceWorkspace(next: Workspace, id: string, rev: number | undefined): Promise<void> {
  await run('readwrite', (store) => {
    const put = store.put(next);
    store.delete(id);
    return put;
  }, { id, rev });
  clearDraft(id);
}

export interface RecoveryIssue { message: string; draft: Workspace | string; discard: () => void }

/** Nạp bản nháp nếu nội dung trên đĩa vẫn khớp snapshot lúc rời trang. */
export async function readWorkspace(id: string, writable: boolean, preferred: string | null) {
  const stored = await getWorkspace(id);
  if (!stored) return null;
  let workspace = stored;
  const raw = storedDraft(id);
  let issue: RecoveryIssue | null = null;
  if (raw !== null) {
    const draft = parseDraft(raw);
    const discard = () => clearDraft(id, raw);
    if (!draft) issue = { message: 'The recovery draft is damaged.', draft: raw, discard };
    else {
      try {
        const base = checkpoint(workspace);
        const next = applyDraft(workspace, draft);
        if (next !== workspace) {
          if (!draft.basedOn.some(({ rev, writeId }) => rev === base.rev && writeId === base.writeId)) {
            throw new WorkspaceConflict('workspace-changed');
          }
          if (!writable) throw new Error('read-only');
          if (totalBytes(next) > MAX_BYTES) throw new Error('too-big');
          workspace = await putWorkspace(next, revisionOf(workspace));
        }
        if (writable) {
          preferred = draft.selected ?? draft.files[0]?.path ?? preferred;
          discard();
        }
      } catch (error) {
        const conflict = error instanceof WorkspaceConflict;
        if (conflict) workspace = await getWorkspace(id) ?? workspace;
        issue = {
          message: conflict ? 'This copy changed in another tab.'
            : writable ? 'Could not restore the recovery draft.' : 'A recovery draft is waiting to be restored.',
          draft: applyDraft(workspace, draft), discard,
        };
      }
    }
  }
  const first = workspace.files.find((f) => f.path === preferred) ?? workspace.files.find((f) => /(^|\/)SKILL\.md$/i.test(f.path))
    ?? workspace.files.find((f) => /\.md$/i.test(f.path)) ?? workspace.files[0];
  return { workspace, path: first?.path, issue };
}

/** Chỉ gửi lần ghi sau khi lần trước commit. Snapshot xung đột không được dùng tiếp.
 * `keepDraft`: draft đang chờ người dùng xử lý (xung đột/khôi phục lỗi) thì không ghi đè; còn lại backup luôn cập nhật bản của chính tab này. */
export function workspaceWriter(initial: Workspace, onError: (error: unknown) => void, keepDraft = false) {
  let saved = initial;
  let writing: Workspace | undefined;
  const key = journalKey(initial.id, Date.now().toString(36) + '-' + newId());
  let previous: string | null = null;
  let pending = Promise.resolve(true);
  const enqueue = (action: () => Promise<void>) => {
    pending = pending.then(async (ok) => {
      if (!ok) return false;
      try { await action(); return true; } catch (error) { onError(error); return false; }
    });
    return pending;
  };
  return {
    put: (next: Workspace) => enqueue(async () => {
      const rev = saved.rev ?? 0;
      writing = versioned(next, rev);
      try { saved = await save(writing, rev); } finally { writing = undefined; }
    }),
    remove: () => enqueue(() => deleteWorkspace(saved.id, revisionOf(saved))),
    settled: () => pending,
    backup: (current: Workspace, path: string | null, editorText: string) => {
      if (keepDraft) return;
      const before = new Map(saved.files.map((file) => [file.path, file.text]));
      const inFlight = new Map(writing?.files.map((file) => [file.path, file.text]));
      const basedOn = writing ? [checkpoint(saved), checkpoint(writing)] : [checkpoint(saved)];
      const files: Draft['files'] = [];
      const paths = new Set(current.files.map((f) => f.path));
      const removed = [...new Set([...before.keys(), ...inFlight.keys()])].filter((p) => !paths.has(p));
      for (const file of current.files) {
        const text = file.path === path && file.text.replace(/\r\n/g, '\n') !== editorText ? editorText : file.text;
        const base = before.get(file.path), sent = inFlight.get(file.path);
        if (text === base && (!writing || text === sent)) continue;
        files.push({ path: file.path, text });
      }
      const raw = files.length || removed.length ? JSON.stringify({ basedOn, files, removed, ...(path ? { selected: path } : {}) } satisfies Draft) : null;
      writeDraft(saved.id, key, raw, previous);
      previous = raw;
    },
  };
}

/** id ảnh mà các workspace đang lưu còn dùng: ảnh của vault và ảnh dán (`asset:<id>`) trong chữ của mọi file. */
export async function imageIdsInUse(): Promise<Set<string>> {
  const all = await run<Workspace[]>('readonly', (s) => s.getAll());
  const ids = new Set(all.flatMap((w) => (w.images ?? []).map((i) => i.id)));
  for (const w of all) for (const f of w.files) for (const m of f.text.matchAll(/\(asset:([a-z0-9]+\.[a-z0-9]+)/g)) ids.add(m[1]!);
  return ids;
}
