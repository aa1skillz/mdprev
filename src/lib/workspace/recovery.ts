import { normalizePath } from '../skills/vfs';
import { type Workspace, type WsFile } from './model';

export const checkpoint = (ws: Workspace) => ({ rev: ws.rev ?? 0, writeId: ws.writeId });
type DraftFile = Pick<WsFile, 'path' | 'text'>;
export interface Draft {
  basedOn: ReturnType<typeof checkpoint>[];
  files: DraftFile[];
  removed?: string[];
  selected?: string;
}

const validPath = (value: unknown): value is string => typeof value === 'string' && normalizePath(value) === value;
export function parseDraft(raw: string): Draft | null {
  try {
    const d = JSON.parse(raw) as Draft | null;
    if (!d || !Array.isArray(d.basedOn) || !d.basedOn.length || !d.basedOn.every((c) =>
      c && Number.isSafeInteger(c.rev) && c.rev >= 0 && (c.writeId === undefined || typeof c.writeId === 'string'))) return null;
    if (!Array.isArray(d.files) || !d.files.every((f) => f && validPath(f.path) && typeof f.text === 'string')) return null;
    const removed = d.removed === undefined ? [] : d.removed;
    if (!Array.isArray(removed) || !removed.every(validPath) || (d.selected !== undefined && !validPath(d.selected))) return null;
    const paths = [...d.files.map((f) => f.path), ...removed];
    return paths.length && new Set(paths).size === paths.length ? d : null;
  } catch { return null; }
}

const enc = new TextEncoder();
export function applyDraft(ws: Workspace, draft: Draft): Workspace {
  const files = new Map(ws.files.map((f) => [f.path, f]));
  let changed = false;
  for (const path of draft.removed ?? []) if (files.delete(path)) changed = true;
  for (const { path, text } of draft.files) {
    if (files.get(path)?.text === text) continue;
    files.set(path, { path, text, size: enc.encode(text).length });
    changed = true;
  }
  return changed ? { ...ws, files: [...files.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0), updatedAt: Date.now() } : ws;
}

const keyOf = (id: string) => 'mdprev-ws-draft:' + id;
export const journalKey = (id: string, token: string) => keyOf(id) + ':' + token;

function localKeys(id: string): string[] {
  const prefix = keyOf(id) + ':';
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    return keys.sort();
  } catch { return []; }
}

// sessionStorage giữ draft riêng của tab khi reload. Bản journal có key riêng cho mỗi writer,
// sống qua đóng tab và vẫn dùng được nếu sessionStorage hết quota.
export function storedDraft(id: string): string | null {
  try { const raw = sessionStorage.getItem(keyOf(id)); if (raw !== null) return raw; } catch { /* dùng journal */ }
  for (const key of localKeys(id)) {
    try { const raw = localStorage.getItem(key); if (raw !== null) return raw; } catch { /* bị chặn */ }
  }
  return null;
}

export function clearDraft(id: string, raw?: string): void {
  const key = keyOf(id);
  try { if (raw === undefined || sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key); } catch { /* bị chặn */ }
  for (const key of localKeys(id)) {
    try { if (raw === undefined || localStorage.getItem(key) === raw) localStorage.removeItem(key); } catch { /* bị chặn */ }
  }
}

export function writeDraft(id: string, key: string, raw: string | null, previous: string | null): void {
  let journaled = false;
  try {
    if (raw === null) localStorage.removeItem(key); else localStorage.setItem(key, raw);
    journaled = true;
  } catch { /* vẫn thử sessionStorage và IndexedDB */ }
  try {
    if (raw !== null) sessionStorage.setItem(keyOf(id), raw);
    else if (previous !== null && sessionStorage.getItem(keyOf(id)) === previous) sessionStorage.removeItem(keyOf(id));
  } catch {
    if (journaled && previous !== null) {
      // Không để bản session cũ che bản journal mới sau khi sessionStorage hết quota.
      try { if (sessionStorage.getItem(keyOf(id)) === previous) sessionStorage.removeItem(keyOf(id)); } catch { /* bị chặn */ }
    }
  }
}
