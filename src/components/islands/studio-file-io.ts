import type { RefObject } from 'preact';
import { addSnapshot } from '../../lib/studio/history';
import { download } from './studio-clipboard';

export interface FsHandle {
  name: string;
  getFile(): Promise<File>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
}
type HandleItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };
export type LocalFile = File | FsHandle;
export type PendingFile = LocalFile | Promise<LocalFile | null>;

export function droppedFiles(transfer: DataTransfer): PendingFile[] {
  // Chromium chỉ cho lấy handle trong cùng lượt xử lý sự kiện drop.
  if (!transfer.items.length) return Array.from(transfer.files);
  return Array.from(transfer.items as ArrayLike<HandleItem>, (item) => {
    const file = item.getAsFile();
    return item.getAsFileSystemHandle?.().then(
      (handle) => {
        if (handle?.kind === 'directory') return null;
        return handle && isMarkdownTextFile(handle.name) ? handle as FileSystemFileHandle : file;
      },
      () => file,
    ) ?? Promise.resolve(file);
  });
}

interface FsWindow {
  showOpenFilePicker?: (o?: object) => Promise<FsHandle[]>;
  showSaveFilePicker?: (o?: object) => Promise<FsHandle>;
}

const fsw = () => window as unknown as FsWindow;
const MARKDOWN_TEXT_TYPES = { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] };
const MD_TYPES = [{ description: 'Markdown', accept: { ...MARKDOWN_TEXT_TYPES, 'application/zip': ['.textpack'] } }];
const isMarkdownTextFile = (name: string) => {
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
  return Object.values(MARKDOWN_TEXT_TYPES).some((extensions) => extensions.includes(extension));
};
const cancelled = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';
interface StudioFileIOOptions {
  file: RefObject<HTMLInputElement | null>;
  fh: RefObject<FsHandle | null>;
  fileName: string;
  src: string;
  load: (text: string, message: string, opts: { handle?: FsHandle; name?: string }) => void;
  say: (message: string) => void;
  writeError?: ((failed: boolean) => void) | undefined;
  readOnlyHere: () => boolean;
  captureImport: () => (sameDocument: boolean) => string | undefined;
  captureSave: () => { text: string; current: () => boolean; sameTarget: () => boolean; recordAfterSwitch: () => void };
  attachHandle: (handle: FsHandle) => void;
  setSaved: (text: string) => void;
  setBaseline: (text: string) => void;
  closeMenu: () => void;
  importExportMore: () => Promise<typeof import('../../lib/studio/export-more')>;
}

export function createStudioFileIO({
  file, fh, fileName, src, load, say, writeError, readOnlyHere, captureImport, captureSave, attachHandle, setSaved, setBaseline, closeMenu, importExportMore,
}: StudioFileIOOptions) {
  const onFile = async (entry: LocalFile | undefined, report = say) => {
    if (!entry) return;
    const blocked = captureImport();
    try {
      const { openLocalFile } = await import('./studio-file-import');
      await openLocalFile(entry, isMarkdownTextFile(entry.name), blocked, load, report, importExportMore);
    } catch {
      report('COULD NOT OPEN ' + entry.name);
    }
  };
  const openFile = async () => {
    closeMenu();
    if (readOnlyHere()) return;
    const w = fsw();
    if (!w.showOpenFilePicker) { file.current?.click(); return; }
    let handle: FsHandle | undefined;
    try {
      [handle] = await w.showOpenFilePicker({ types: MD_TYPES });
    } catch (err) {
      if (!cancelled(err)) say('COULD NOT OPEN FILE');
      return;
    }
    await onFile(handle);
  };
  const writeTo = async (h: FsHandle, { text, current, sameTarget, recordAfterSwitch }: ReturnType<typeof captureSave>, attach = false) => {
    if (!current()) return;
    const wr = await h.createWritable();
    try {
      if (!current()) { await wr.abort(); return; }
      await wr.write(text);
      if (!current()) { await wr.abort(); return; }
      await wr.close();
    } catch (err) {
      try { await wr.abort(); } catch { /* A failed or closed stream can already be unavailable. */ }
      throw err;
    }
    if (!sameTarget()) {
      if (!attach) recordAfterSwitch();
      return;
    }
    if (attach) attachHandle(h);
    writeError?.(false);
    setSaved(text);
    setBaseline(text);
    say('SAVED ' + h.name);
    void addSnapshot(text, 'saved', h.name);
  };
  const saveFailed = (doc: ReturnType<typeof captureSave>) => {
    if (!doc.sameTarget()) return;
    writeError?.(true);
    say('SAVE FAILED · USE EXPORT TO DOWNLOAD MARKDOWN');
  };
  const saveAs = async () => {
    closeMenu();
    const w = fsw(), doc = captureSave();
    if (!w.showSaveFilePicker) { download(fileName, 'text/markdown', doc.text); say('DOWNLOADED ' + fileName); return; }
    if (readOnlyHere() || !doc.current()) return;
    let h: FsHandle;
    try {
      h = await w.showSaveFilePicker({ suggestedName: fileName, types: MD_TYPES });
    } catch (err) {
      if (!cancelled(err)) saveFailed(doc);
      return;
    }
    try { await writeTo(h, doc, true); } catch { saveFailed(doc); }
  };
  const save = async () => {
    if (readOnlyHere()) return;
    if (fh.current) {
      const doc = captureSave();
      try { await writeTo(fh.current, doc); } catch { saveFailed(doc); }
      return;
    }
    // chưa gắn tệp trên đĩa: ⌘S không bật hộp thoại, bản sao trong trình duyệt đã tự lưu; ghi ra đĩa là việc của "Save as…" và Export
    setBaseline(src); void addSnapshot(src, 'saved', fileName); say('SAVED IN THIS BROWSER · SAVE AS… WRITES A FILE');
  };
  return { onFile, openFile, saveAs, save };
}
