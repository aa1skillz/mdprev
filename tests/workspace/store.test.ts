import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addFile, fromVfs, renameFile, type Workspace } from '../../src/lib/workspace/model';
import { deleteWorkspace, getWorkspace, listWorkspaces, putWorkspace, readWorkspace, replaceWorkspace, resetConnection, revisionOf, withEditorLock, workspaceWriter, WorkspaceConflict } from '../../src/lib/workspace/store';

const mk = (id: string, updatedAt: number): Workspace => ({
  ...fromVfs(new Map([['SKILL.md', { path: 'SKILL.md', size: 1, binary: false, text: 'a' }]]), { id, name: 'ws-' + id, label: 'l', now: updatedAt }),
});
const g = globalThis as { indexedDB?: unknown };
const real = g.indexedDB;
const memoryStorage = () => {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    key: (i: number) => [...entries.keys()][i] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
};

beforeEach(() => { resetConnection(); g.indexedDB = new IDBFactory(); });
afterEach(() => { g.indexedDB = real; vi.unstubAllGlobals(); });

describe('store', () => {
  it('put/get/delete', async () => {
    expect(await getWorkspace('x')).toBeUndefined();
    await putWorkspace(mk('x', 1));
    expect(await getWorkspace('x')).toEqual(mk('x', 1));
    await putWorkspace({ ...mk('x', 1), name: 'đổi' }, revisionOf(await getWorkspace('x')));
    expect((await getWorkspace('x'))?.name).toBe('đổi');
    await deleteWorkspace('x', revisionOf(await getWorkspace('x')));
    expect(await getWorkspace('x')).toBeUndefined();
    await deleteWorkspace('x'); // xoá cái không có: không lỗi
  });
  it('revision trong transaction: chỉ một ghi từ cùng snapshot cũ được commit, xoá cũ cũng bị chặn', async () => {
    const old = mk('x', 1);
    await putWorkspace(old);
    const revision = revisionOf(await getWorkspace(old.id));
    expect(revision).toBe(0);
    const primary = putWorkspace({ ...old, name: 'first edit' }, revision);
    const stale = putWorkspace({ ...old, name: 'stale edit' }, revision);
    await expect(primary).resolves.toMatchObject({ rev: 1 });
    await expect(stale).rejects.toBeInstanceOf(WorkspaceConflict);
    await expect(deleteWorkspace(old.id, revision)).rejects.toBeInstanceOf(WorkspaceConflict);
    expect(await getWorkspace(old.id)).toMatchObject({ rev: 1, name: 'first edit' });
  });
  it('chỉ dọn recovery draft của copy cũ sau khi thay hoặc xoá thành công', async () => {
    const old = mk('old', 1), replacement = mk('new', 2);
    const draft = new Map([['mdprev-ws-draft:old', 'old draft'], ['mdprev-ws-draft:new', 'new draft']]);
    vi.stubGlobal('sessionStorage', { removeItem: (key: string) => draft.delete(key) });
    await putWorkspace(old);
    await expect(replaceWorkspace(replacement, old.id, 9)).rejects.toBeInstanceOf(WorkspaceConflict);
    await expect(deleteWorkspace(old.id, 9)).rejects.toBeInstanceOf(WorkspaceConflict);
    expect(draft.has('mdprev-ws-draft:old')).toBe(true);
    await replaceWorkspace(replacement, old.id, 0);
    expect(draft.has('mdprev-ws-draft:old')).toBe(false);
    expect(draft.has('mdprev-ws-draft:new')).toBe(true);
    await deleteWorkspace(replacement.id, 0);
    expect(draft.has('mdprev-ws-draft:new')).toBe(false);
  });
  it('backup: luôn cập nhật bản của chính tab, bỏ khi hết thay đổi; giữ nguyên draft đang chờ người dùng xử lý', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    const ws = await putWorkspace(mk('b', 1));
    const key = 'mdprev-ws-draft:b';
    const w = workspaceWriter(ws, () => {});
    w.backup(ws, 'SKILL.md', 'first');
    w.backup(ws, 'SKILL.md', 'second'); // trang được khôi phục từ BFCache rồi rời lần nữa: bản mới phải thắng
    expect(JSON.parse(store.get(key)!).files).toEqual([{ path: 'SKILL.md', text: 'second' }]);
    w.backup(ws, 'SKILL.md', 'a'); // người dùng hoàn tác về đúng bản đã lưu
    expect(store.has(key)).toBe(false);
    store.set(key, 'pending');
    workspaceWriter(ws, () => {}, true).backup(ws, 'SKILL.md', 'third');
    expect(store.get(key)).toBe('pending');
  });
  for (const operation of ['add', 'rename'] as const) {
    it(`khôi phục file ${operation} khi thay đổi cây chưa commit`, async () => {
      vi.stubGlobal('sessionStorage', memoryStorage());
      const ws = await putWorkspace(mk('x', 1));
      const path = 'notes.md';
      const edited = operation === 'add' ? addFile(ws, path, '', 2) : renameFile(ws, 'SKILL.md', path, 2);
      workspaceWriter(ws, () => {}).backup(edited, path, 'draft');

      const recovered = await readWorkspace(ws.id, true, null);
      expect(recovered?.issue).toBeNull();
      expect(recovered?.path).toBe(path);
      expect((await getWorkspace(ws.id))?.files.map(({ path, text }) => [path, text])).toEqual([
        ...(operation === 'add' ? [['SKILL.md', 'a']] : []), [path, 'draft'],
      ]);
    });
  }
  it('khôi phục khi sessionStorage từ chối ghi do hết quota', async () => {
    vi.stubGlobal('sessionStorage', { ...memoryStorage(), setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } });
    vi.stubGlobal('localStorage', memoryStorage());
    const ws = await putWorkspace(mk('x', 1));
    workspaceWriter(ws, () => {}).backup(ws, 'SKILL.md', 'quota draft');
    expect((await readWorkspace(ws.id, true, null))?.workspace.files[0]?.text).toBe('quota draft');
  });
  it('không cho hai Inspector giữ khoá cùng lúc nếu thiếu Web Locks', async () => {
    vi.stubGlobal('navigator', {});
    const order: string[] = [];
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const held = new Promise<void>((resolve) => { release = resolve; });
    const first = withEditorLock(async (writable) => {
      expect(writable).toBe(true);
      order.push('first entered'); entered();
      await held;
      order.push('first left');
    });
    await started;
    const second = withEditorLock(async (writable) => { if (writable) order.push('second entered'); });
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['first entered', 'first left', 'second entered']);
  });
  it('list: mới nhất trước, kèm fileCount', async () => {
    await putWorkspace(mk('old', 1));
    await putWorkspace(mk('new', 9));
    await putWorkspace(mk('mid', 5));
    const l = await listWorkspaces();
    expect(l.map((w) => w.id)).toEqual(['new', 'mid', 'old']);
    expect(l[0]).toEqual({ id: 'new', name: 'ws-new', updatedAt: 9, fileCount: 1 });
  });
  it('list rỗng', async () => expect(await listWorkspaces()).toEqual([]));
  it('không có indexedDB → storage-unavailable', async () => {
    g.indexedDB = undefined;
    await expect(listWorkspaces()).rejects.toThrow('storage-unavailable');
    await expect(getWorkspace('x')).rejects.toThrow('storage-unavailable');
    await expect(putWorkspace(mk('x', 1))).rejects.toThrow('storage-unavailable');
    await expect(deleteWorkspace('x')).rejects.toThrow('storage-unavailable');
  });
  it('open ném hoặc báo lỗi → storage-unavailable', async () => {
    g.indexedDB = { open: () => { throw new Error('denied'); } };
    await expect(listWorkspaces()).rejects.toThrow('storage-unavailable');
    g.indexedDB = { open: () => { const r: Record<string, unknown> = {}; queueMicrotask(() => (r.onerror as () => void)()); return r; } };
    await expect(listWorkspaces()).rejects.toThrow('storage-unavailable');
    g.indexedDB = { open: () => { const r: Record<string, unknown> = {}; queueMicrotask(() => (r.onblocked as () => void)()); return r; } };
    await expect(listWorkspaces()).rejects.toThrow('storage-unavailable');
  });
});
