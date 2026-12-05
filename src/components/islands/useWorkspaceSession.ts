import type { ComponentProps, ComponentType, RefObject } from 'preact';
import { useEffect, useMemo, useRef, useState, type Dispatch, type StateUpdater } from 'preact/hooks';
import { KEYS, readString } from '../../lib/storage';
import { ACTIVE_KEY, getActiveId, setActiveId } from '../../lib/workspace/active';
import type { Workspace } from '../../lib/workspace/model';
import type { RecoveryIssue } from '../../lib/workspace/store';
import type WorkspacePanel from './WorkspacePanel';
import { download } from './studio-clipboard';

type WorkspacePanelProps = ComponentProps<typeof WorkspacePanel>;

const addedPath = (before: Workspace, after: Workspace) => after.files.find((f) => !before.files.some((o) => o.path === f.path))?.path;
const READ_ONLY = 'This copy is read-only here.';

interface WorkspaceSessionOptions {
  ws: Workspace | null;
  wsPath: string | null;
  src: string;
  readText: () => string;
  editorWritable: RefObject<boolean>;
  lockPending: boolean;
  setWs: (ws: Workspace | null) => void;
  setWsPath: (path: string | null) => void;
  finishLoading: () => void;
  setInspC: Dispatch<StateUpdater<ComponentType<any> | null>>;
  setCustom: (name: string) => void;
  load: (text: string, label: string, options: { name?: string; keepPrev: true; snapshot: false }) => void;
  say: (message: string) => void;
}

export function useWorkspaceSession({
  ws, wsPath, src, readText, editorWritable, lockPending, setWs, setWsPath, finishLoading, setInspC, setCustom, load, say,
}: WorkspaceSessionOptions) {
  const [issue, setIssue] = useState<RecoveryIssue | { message: string; draft?: undefined } | null>(null);
  const [closing, setClosing] = useState(false);
  const wsStale = useRef(false);
  const canEdit = () => editorWritable.current && !wsStale.current;
  const [wsOpen, setWsOpen] = useState<boolean>(() => !matchMedia('(max-width: 640px)').matches);
  const [workspaceUI, setWorkspaceUI] = useState<typeof import('./WorkspacePanel') | null>(null);
  const wsRef = useRef<Workspace | null>(null);
  const wsPathRef = useRef<string | null>(null);
  const writer = useRef<ReturnType<typeof import('../../lib/workspace/store').workspaceWriter> | null>(null);
  const wsLib = useRef<typeof import('../../lib/workspace/model') | null>(null);
  const wsStatus = useMemo(() => (ws && wsLib.current ? wsLib.current.statusOf(ws) : new Map()), [ws]);
  const wsErr = (e: unknown): string => {
    const c = (e as { code?: string })?.code;
    return c === 'bad-path' ? 'That path is not allowed (no empty, absolute or .. paths).' : c === 'exists' ? 'A file with that path already exists.' : c === 'too-big' ? 'This copy would exceed 10 MB.' : c === 'missing' ? 'That file is not in this copy.' : 'Could not save this copy in the browser.';
  };
  const wsCommit = (next: Workspace) => {
    if (!canEdit()) return;
    wsRef.current = next; setWs(next);
    void writer.current?.put(next);
  };
  const invalidate = (message: string) => {
    const w = wsRef.current, path = wsPathRef.current, model = wsLib.current;
    if (w && path && model) setWs(wsRef.current = model.snapshotEditorText(w, path, readText()));
    wsStale.current = true; setIssue((current) => current?.draft !== undefined ? current : { message });
  };
  /** Ghi nội dung đang gõ vào file đang mở của workspace (gọi trước khi đổi file, đổi tên, xuất, và khi rời trang). */
  const wsFlush = (): false | undefined => {
    const w = wsRef.current, p = wsPathRef.current, lib = wsLib.current;
    if (!canEdit() || !w || !p || !lib) return;
    const f = w.files.find((x) => x.path === p);
    const text = readText();
    if (!f || f.text.replace(/\r\n/g, '\n') === text) return;
    try { wsCommit(lib.setText(w, p, text, Date.now())); } catch (e) { say(wsErr(e)); return false; }
    return undefined;
  };
  const wsInternal = useRef(false); // true khi chính phần bản sao đang nạp nội dung vào editor
  const wsLoad = (text: string, label: string, name: string) => { wsInternal.current = true; try { load(text, label, { name, keepPrev: true, snapshot: false }); } finally { wsInternal.current = false; } };
  const selectPath = (path: string | null) => { wsPathRef.current = path; setWsPath(path); };
  const wsOpenFile = (w: Workspace, path: string) => {
    const f = w.files.find((x) => x.path === path);
    if (!f) return;
    selectPath(path);
    wsLoad(f.text, 'OPENED ' + path, path);
    if (matchMedia('(max-width: 640px)').matches) setWsOpen(false);
  };
  const wsEnter = async (id: string, writable = editorWritable.current): Promise<boolean> => {
    try {
      const [M, S, P, I] = await Promise.all([import('../../lib/workspace/model'), import('../../lib/workspace/store'), import('./WorkspacePanel'), import('./InspectorPanel')]);
      const loaded = await S.readWorkspace(id, writable, wsRef.current?.id === id ? wsPathRef.current : null);
      if (getActiveId() !== id) return false;
      if (!loaded) { if (writable) setActiveId(null); return false; }
      const { workspace: w, path, issue } = loaded;
      wsLib.current = M; wsRef.current = w; wsOnRef.current = true;
      wsStale.current = !!issue; setIssue(issue);
      writer.current = S.workspaceWriter(w, (error) => invalidate(error instanceof S.WorkspaceConflict ? 'This copy changed in another tab.' : 'Could not save this copy in the browser.'), !!issue);
      setWorkspaceUI(P); setInspC((c: ComponentType<any> | null) => c ?? I.default); setWs(w);
      if (path) wsOpenFile(w, path); else { selectPath(null); wsLoad('', 'EMPTY COPY', w.name); }
      return true;
    } catch {
      say('COULD NOT OPEN THE COPY');
      return false;
    } finally { finishLoading(); }
  };
  const wsOnRef = useRef(false); // đặt bằng lệnh ở wsEnter / wsCloseCopy, không suy ra từ state mỗi lần dựng
  useEffect(() => {
    if (lockPending || wsOnRef.current) return;
    const id = getActiveId();
    if (id) void wsEnter(id); else finishLoading();
  }, [lockPending]);
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== ACTIVE_KEY || ev.newValue === ev.oldValue || (!wsRef.current && ev.newValue === null)) return;
      wsFlush(); invalidate('The open copy changed in another tab.');
    };
    const leave = () => {
      if (!wsRef.current || (!canEdit() && !wsStale.current)) return;
      writer.current?.backup(wsRef.current, wsPathRef.current, readText());
      wsFlush();
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') wsFlush(); };
    window.addEventListener('pagehide', leave); window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('pagehide', leave); window.removeEventListener('storage', onStorage); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  useEffect(() => { // gõ trong một file của bản sao: lưu sau 400 ms
    if (!canEdit() || !ws || !wsPath) return;
    const f = ws.files.find((x) => x.path === wsPath);
    if (!f || f.text.replace(/\r\n/g, '\n') === src) return;
    const id = setTimeout(wsFlush, 400);
    return () => clearTimeout(id);
  }, [src, wsPath]);
  const wsCloseCopy = async () => {
    if (!canEdit()) { say(READ_ONLY); return; }
    const w = wsRef.current;
    if (!w || !writer.current) return;
    wsStale.current = true; setClosing(true);
    const removed = await writer.current.remove();
    setClosing(false);
    if (!removed) return;
    if (getActiveId() === w.id) setActiveId(null);
    const imgs = (w.images ?? []).map((i) => i.id);
    void import('../../lib/vault/release').then((m) => m.releaseImages(imgs, [readString(KEYS.md) ?? '', readString(KEYS.mdPrev) ?? ''])).catch(() => undefined); // ảnh của vault: xoá nếu không còn ai dùng
    writer.current = null;
    wsStale.current = false; setIssue(null);
    wsRef.current = null; wsOnRef.current = false; setWs(null); selectPath(null);
    const nm = readString(KEYS.mdName);
    load(readString(KEYS.md) ?? '', 'CLOSED THE COPY', nm ? { name: nm, keepPrev: true, snapshot: false } : { keepPrev: true, snapshot: false });
  };

  const downloadZip = (draft?: Workspace) => {
    wsFlush(); const lib = wsLib.current, w = draft ?? wsRef.current; if (!lib || !w) return;
    const bytes = lib.toZip(w, w.name);
    download(w.name + '.zip', 'application/zip', bytes); say('DOWNLOADED ' + w.name + '.zip');
  };
  const readOnly = !!issue || closing || !editorWritable.current;
  const panelProps = (fileInfo: NonNullable<WorkspacePanelProps['info']>, onSite: WorkspacePanelProps['onSite']): WorkspacePanelProps => ({
    ws: ws!, path: wsPath, status: wsStatus, info: fileInfo, readOnly,
    onOpen: (p: string) => { wsFlush(); const w = wsRef.current; if (w) wsOpenFile(w, p); },
    onAdd: (p: string) => {
      if (!canEdit()) return READ_ONLY;
      wsFlush(); const lib = wsLib.current, w = wsRef.current; if (!lib || !w) return 'Not ready yet.';
      try { const next = lib.addFile(w, p, '', Date.now()); wsCommit(next); const np = addedPath(w, next); if (np) wsOpenFile(next, np); return null; } catch (e) { return wsErr(e); }
    },
    onRename: (from: string, to: string) => {
      if (!canEdit()) return READ_ONLY;
      wsFlush(); const lib = wsLib.current, w = wsRef.current; if (!lib || !w) return 'Not ready yet.';
      try {
        const next = lib.renameFile(w, from, to, Date.now()); wsCommit(next);
        const np = addedPath(w, next);
        if (np && from === wsPathRef.current) { selectPath(np); setCustom(np); }
        return null;
      } catch (e) { return wsErr(e); }
    },
    onRemove: (p: string) => {
      if (!canEdit()) { say(READ_ONLY); return; }
      wsFlush(); const lib = wsLib.current, w = wsRef.current; if (!lib || !w) return;
      try {
        const next = lib.removeFile(w, p, Date.now()); wsCommit(next);
        if (p === wsPathRef.current) { const n = next.files[0]; if (n) wsOpenFile(next, n.path); else { selectPath(null); wsLoad('', 'DELETED', next.name); } }
      } catch (e) { say(wsErr(e)); }
    },
    onRestore: (p: string) => {
      if (!canEdit()) { say(READ_ONLY); return; }
      const lib = wsLib.current, w = wsRef.current; if (!lib || !w) return;
      try { wsCommit(lib.restoreFile(w, p, Date.now())); } catch (e) { say(wsErr(e)); }
    },
    onZip: () => downloadZip(),
    onDiff: (p: string) => { wsFlush(); const w = wsRef.current; const f = w?.files.find((x) => x.path === p); return { a: w?.base[p] ?? '', b: f?.text ?? '' }; },
    onClose: () => setWsOpen(false), onCloseWs: wsCloseCopy,
    onSite,
  });

  return {
    readOnly, open: wsOpen, setOpen: setWsOpen, Panel: workspaceUI?.default, Issue: workspaceUI?.WorkspaceIssue,
    workspaceRef: wsRef, pathRef: wsPathRef,
    issue: issue && {
      message: issue.message, recovery: issue.draft !== undefined, damaged: typeof issue.draft === 'string',
      onDownload: () => {
        if (typeof issue.draft === 'string') download((ws?.name ?? 'workspace') + '-recovery-draft.txt', 'text/plain', issue.draft);
        else downloadZip(issue.draft);
      },
      onDiscard: () => { if ('discard' in issue) issue.discard(); writer.current = null; location.reload(); },
    },
    internal: wsInternal, active: wsOnRef, flush: wsFlush, openFile: wsOpenFile, panelProps,
    canSwitch: (id: string | null) => canEdit() && id === (wsRef.current?.id ?? null) && id === getActiveId(),
    refresh: wsEnter, save: () => wsFlush() === false ? false : writer.current?.settled(),
  };
}
