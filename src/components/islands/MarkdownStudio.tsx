import { TOOLS, QUICK_TRANSFORMS, ZEN_MAIN, ZEN_MORE, type Fn } from './studio-tools';
import { useWritingLog } from './useWritingLog';
import { useDocumentAppearance, useDocumentTheme } from './useDocumentTheme';
import { usePreviewRender } from './usePreviewRender';
import { useAppBarSlots, observeModeSeam, observeSyncButton } from './useStudioLayout';
import { createRemoteNavigation } from './remote-navigation';
import { readWelcomeClipboard, useHomeWelcomeHandoff, useWelcomeCard } from './useWelcomeCard';
import { renderEditorGutter, renderEditorLayer } from './editor-layers';
import { download, copyRich } from './studio-clipboard';
import { renderExportMenu, type ExportItem } from './export-menu';
import { isNewsprint } from '../../lib/studio/default-theme';
import { PSIZES, PSIZE_LABEL } from '../../lib/studio/psize';
import { renderDocumentGuard, renderOpenUrlDialog, renderOpenSharedDialog, renderBlockedImagesNotice, renderReplaceUndoNotice } from './studio-document-dialogs';
import { caretBox, caretY } from './caret-box';
import { PAD, measureLintBoxes, placeSlashMenu, placeSelectionBar, placeTableBar } from './useEditorOverlays';
import { useEditorSizing } from './useEditorSizing';
import { findHighlightRange, useEditorFind } from './editor-find';
import { clearShareHash, readShareHash } from './studio-share';
import { focusPreviewOverflow, watchBrokenPreviewImages } from './preview-dom';
import { num, cols, lineOf, docTitle, sentence } from '../../lib/studio/display-text';
import { recentAge, recentDocuments } from '../../lib/studio/recent';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isDark, readNavMode, setDark, writeNavMode, type NavMode } from '../../lib/prefs';
import { emit, on } from '../../lib/bus';
import { backFromSheet, consumeSheetPop, enterSheet, holdSheetEntry, layerNavigation, layerRequests, nativeLayer, nativeLayerUrl, navigateNativeLayers } from './studio-layers';
import { DocName } from './StudioDocName';
import { StudioTabs } from './StudioTabs';
import { MAX_TABS, activate, moveTab as moveTabIn, closeTab as closeTabIn, getActive, isPristine, openTab as openTabIn, reopenClosed, loadTabRecord, renameTab as renameTabIn, displayNames, isChangedVsFile, restore as restoreTabs, updateTab, type Tab, type TabsState } from '../../lib/studio/tabs';
import { copyText } from '../../lib/clipboard';
import { useOutline } from './studio-outline';
import type { Head } from '../../lib/studio/outline';
import { KEYS, readJson, readString, removeKey, writeJson, writeString, writeStringOk } from '../../lib/storage';
import { diffLines } from '../../lib/studio/diff';
import { diffSpan, indentLines, moveCell, link, tableCellAt, tableOp, toc, type TableOp, type Edit } from '../../lib/studio/edit';
import { linkAt, moveSection, swapSection } from '../../lib/studio/lineops';
import { createEditorKeyDown } from './editor-keydown';
import { useEditorSuggestions, type SlashPopup } from './useEditorSuggestions';
import { altFromName, hasAssets, inlineAssets, listAssets } from '../../lib/studio/assets';
import { slideAtLine, splitSlides } from '../../lib/studio/slides';
import { cleanHtml, fileNameOf, stats, titleOf } from '../../lib/studio/export';
import { decodeFragment } from '../../lib/studio/fragment';
import { findAll, lineStartsOf, segments } from '../../lib/studio/find';
import { runInWorker } from '../../lib/regex/regex-client';
import { fixTrailing, lint } from '../../lib/studio/lint';
import { POPOUT_NAME, type PopMsg } from '../../lib/studio/popout';
import { applyTransform, TRANSFORMS, type TransformId } from '../../lib/studio/transform';
import { url } from '../../lib/url';
import { SAMPLE } from '../../lib/studio/sample';
import WelcomeCard from '../WelcomeCard';
import { resolveLink, toRawUrl } from '../../lib/studio/source';
import { togglePreviewTask } from './studio-preview-interactions';
import { createTokenCache, HL_CHUNK, paragraphRange, paragraphLevels, renderLines, sentenceMarks, tokenizeLines } from '../../lib/studio/tokenize';
import { addSnapshot, listSnapshots, setHistoryDoc, type Snap } from '../../lib/studio/history';
import { TEMPLATES } from '../../lib/studio/templates';
import { useEditorPaste } from './editor-paste';
import { preloadTurndown } from '../../lib/studio/paste-html';
import { CHROMES, DEFAULT_ZPREFS, GOALS, type ZCopyKind, type ZPrefs } from './zen-prefs';
import { htmlToPlain } from '../../lib/studio/plain';
import { wantAllMermaid } from '../../lib/studio/mermaid';
import GuideLink, { Icon } from './icons';
import { useReadingPlace } from './useReadingPlace';
import { useScrollSync } from './useScrollSync';
import { usePreviewSize } from './usePreviewSize';
import { useReadNotes } from './useReadNotes';
import { anchorAt, measureRows, minsFor, minsLeft } from '../../lib/studio/reading';
import type { ComponentType, VNode } from 'preact';
import type { InspectorTab } from './InspectorPanel';
import { createPortal } from 'preact/compat';
import type { Workspace } from '../../lib/workspace/model';
import type { DocTheme } from '../../lib/studio/theme';
import type { Tracker } from '../../lib/studio/authorship-track';
import { EDITOR_LOCK, getActiveId } from '../../lib/workspace/active';
import { usePopoutChannel, type PreviewSnapshot } from './studio-popout-channel';
import { useWorkspaceSession } from './useWorkspaceSession';
import { useTabUndo } from './useTabUndo';
import { listenForTabSave, useTabRecords } from './useTabRecords';
import { createStudioFileIO, droppedFiles, type FsHandle, type PendingFile } from './studio-file-io';
import { useStudioShortcuts, type StudioShortcutActions } from './useStudioShortcuts';
import { createStudioDownloadItems } from './studio-export';
import { useFormattingToolbar } from './studio-formatting-toolbar';
import { PhoneFilename } from './PhoneFilename';
import { PhoneHeader } from './PhoneHeader';
import { renderFiles } from './studio-file-menus';
import { phoneSelection } from './phone-selection';
import { renderPhoneKeys, usePhoneKeys, usePhoneKeyEffects } from './studio-phone-keys';

const isPhoneWidth = () => matchMedia('(max-width: 640px)').matches;
type View = 'split' | 'src' | 'pv';
type Spell = 'off' | 'en';
type DocStyle = 'default' | 'paper' | 'compact';
const DOC_STYLES: DocStyle[] = ['default', 'paper', 'compact'];
const DOC_LABEL: Record<DocStyle, string> = { default: 'Default', paper: 'Paper', compact: 'Compact' };
const CLEAR_NOTICE = 'Cleared the document';
const SAMPLE_NOTICE = 'Sample loaded. Edit it or choose Clear sample in File.';
const loadPhoneFile = () => import('./MobileFileSheet');
const warmPhoneFile = () => { void loadPhoneFile().catch(() => {}); };
const DOC_HINT: Record<DocStyle, string> = { default: 'balanced', paper: 'serif, long reads', compact: 'specs, tables' };
const SPELL_LABEL: Record<Spell, string> = { off: 'Off', en: 'English' };
const SPELLS: Spell[] = ['off', 'en'];

interface LoadDocumentOptions {
  view?: View;
  file?: boolean;
  handle?: FsHandle | null;
  keepPrev?: boolean;
  inPlace?: boolean;
  name?: string;
  reason?: string;
  base?: string | null;
  snapshot?: boolean;
  keepStoredUndo?: boolean;
}

/** Thẻ nạp lười theo tính năng: chỉ tải module khi mở. */
const XD = { share: () => import('./ShareDialog'), theme: () => import('./ThemeDialog'), site: () => import('./SiteDialog') };

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => { const id = setTimeout(() => setD(v), ms); return () => clearTimeout(id); }, [v, ms]);
  return d;
}

/** Markdown Preview: ô soạn tô màu cú pháp (chỉ dựng phần đang nhìn thấy), bản xem tài liệu sạch, outline/jump, find, lint, zen. */
const AUTO_WRAP_LIMIT = 1000;

export default function MarkdownStudio() {
  const [src, setSrc] = useState<string>(() => readString(KEYS.md) ?? ''); // khách mới bắt đầu từ tờ giấy trống (thẻ chào); bài mẫu chỉ nạp khi họ bấm "Try a sample"
  const canPersistTabs = () => !restoringTab.current && canWrite.current && !roRef.current && !wsOnRef.current && !wsBusyRef.current;
  const undo = useTabUndo(src, () => ta.current, canPersistTabs);
  const [view, setView] = useState<View>(() => (matchMedia('(min-width: 960px)').matches ? 'split' : 'src')); // điện thoại: vào Edit (khách mới thấy thẻ chào trên tờ giấy trống; trước đây mở ở Read để xem bài mẫu, giờ không còn bài mẫu mặc định)
  const { load: loadLayer, invalidate, current: layerToken } = layerRequests;
  const [menu, updateMenu] = useState<'' | 'file' | 'export' | 'output' | 'view' | 'open' | 'keys' | 'phone-file'>('');
  const [FileSheet, setFileSheet] = useState<typeof import('./MobileFileSheet').default>();
  const phoneFileStart = useRef<'file' | 'template'>('file');
  const phoneFileButton = useRef<HTMLButtonElement>(null);
  const setMenu: typeof updateMenu = (next) => { invalidate(); updateMenu(next); };
  const [Output, setOutput] = useState<typeof import('./MobileOutput').default>();
  const [selMenu, setSelMenu] = useState(false); // menu ⋯ (Transform) của thanh nổi khi chọn chữ
  const [inspOpenDoc, setInspOpenDoc] = useState<boolean>(() => readString(KEYS.insp) === '1'); // panel Inspector bên phải (mặc định đóng)
  const [inspOpenSkill, setInspOpenSkill] = useState<boolean>(() => { const v = readString(KEYS.inspSkill); return v === null ? matchMedia('(min-width: 1280px)').matches : v !== '0'; }); // khi sửa bản sao skill: tự mở, nhớ riêng để không đè lựa chọn của Markdown thường
  const [inspTabDoc, setInspTabDoc] = useState<InspectorTab>(() => { const v = readString(KEYS.inspTab); return v === 'props' || v === 'checks' || v === 'history' || v === 'notes' ? v : 'outline'; });
  const [inspTabSkill, setInspTabSkill] = useState<InspectorTab>(() => { const v = readString(KEYS.inspTabSkill); return v === 'findings' || v === 'outline' || v === 'checks' ? v : 'overview'; });
  const histSub = useRef<'changes' | 'history'>('changes');
  const [InspC, setInspC] = useState<ComponentType<any> | null>(null);
  const inspOpener = useRef<HTMLElement | undefined>(undefined);
  const inspHeading = useRef<HTMLElement | undefined>(undefined);
  const toggleInsp = (opener?: HTMLElement) => {
    const n = !inspOpen;
    if (n && inspAvail && !slots.aa) resetFind();
    const apply = () => {
      if (n) inspOpener.current = opener;
      if (skillMode) { setInspOpenSkill(n); writeString(KEYS.inspSkill, n ? '1' : '0'); }
      else { setInspOpenDoc(n); writeString(KEYS.insp, n ? '1' : '0'); }
    };
    if (!n || InspC || zen) apply(); // trong Zen chỉ ghi tùy chọn, chưa hiển thị Inspector
    else loadLayer(import('./InspectorPanel'), (m) => { setInspC(() => m.default); apply(); },
      () => say('COULD NOT LOAD INSPECTOR · TRY AGAIN'));
  };
  const pickInspTab = (t: InspectorTab) => { if (skillMode) { setInspTabSkill(t); writeString(KEYS.inspTabSkill, t); } else { setInspTabDoc(t); writeString(KEYS.inspTab, t); } if (t === 'history') setHistOpen(false); }; // chỉ một bản StudioHistory: tab History thay ngăn cố định
  const [saveInfo, setSaveInfo] = useState<{ t: string; ok: boolean }>({ t: '', ok: true });
  const [failedFile, setFailedFile] = useState<number>();
  const [custom, setCustom] = useState<string>(() => readString(KEYS.mdName) ?? '');
  const [editName, setEditName] = useState<string | null>(null);
  const htmlCss = useRef<Promise<{ default: string } | null> | null>(null);
  const tplHover = useRef(0); // lúc mục mẫu tự mở vì rê chuột: cú bấm ngay sau đó không được đóng nó lại
  /** Bảng trượt trên điện thoại: mở mục con (Export, mẫu) thì cuộn mục đó lên đầu bảng để danh sách con thấy ngay, không phải cuộn tìm. */
  const sheetTop = (el: HTMLElement) => { if (!matchMedia('(max-width: 899px)').matches) return; setTimeout(() => el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 0); };
  const [tplOpen, setTplOpen] = useState(false); // mục "New from template" của menu File mở rộng tại chỗ
  useEffect(() => { if (menu !== 'file') setTplOpen(false); }, [menu]);
  const renderFormattingToolbar = useFormattingToolbar(view);
  const [active, setActive] = useState('');
  const [pos, setPos] = useState({ ln: 1, col: 1 });
  const [flash, setFlash] = useState('');
  const [zen, setZen] = useState(false);
  // xuống dòng ngoài zen: điện thoại mặc định bật (dòng dài bị cắt ở mép là lỗi dễ thấy nhất), màn lớn tắt; lựa chọn đã lưu luôn thắng
  const [wrapPref, setWrapPref] = useState<boolean | null>(() => { const v = readString(KEYS.mdWrap); return v === '1' ? true : v === '0' ? false : null; }); // null = tự động: ngắt dòng theo bề rộng khung (kéo thanh chia thì dòng và số dòng chảy theo), trừ tài liệu rất dài (ngắt dòng dựng cả văn bản)
  const [focused, setFocused] = useState(false);
  const [viewport, setWin] = useState({ from: 0, to: 80 });
  const [metrics, setMetrics] = useState({ lh: 23, cw: 8.4 });
  const [spell, setSpell] = useState<Spell>(() => { const v = readString(KEYS.mdSpell); return v === 'en' ? v : 'off'; }); // chỉ off hoặc English (giá trị 'vi' cũ về off)
  const [wide, setWide] = useState<boolean>(() => readString(KEYS.mdWide) === '1');
  const [pairOn, setPairOn] = useState<boolean>(() => readString(KEYS.mdPair) !== '0'); // tự đóng cặp ( " ` khi không chọn gì: mặc định bật
  const [lnOn, setLnOn] = useState<boolean>(() => readString(KEYS.mdLn) !== '0'); // số dòng ở lề ô soạn: mặc định bật
  const [eds, setEds] = useState<'s' | 'm' | 'l'>(() => { const v = readString(KEYS.mdEds); return v === 's' || v === 'l' ? v : 'm'; }); // cỡ chữ ô soạn, tách khỏi bản xem
  const backToEditor = () => { const t = ta.current; if (t && t.offsetParent !== null) t.focus({ preventScroll: true }); }; // chọn xong một tuỳ chọn ô soạn: trả con trỏ về chỗ đang gõ (nếu không, phím tiếp theo rơi vào nút menu và mất)
  const togglePair = () => { const n = !pairOn; setPairOn(n); writeString(KEYS.mdPair, n ? '1' : '0'); say(n ? 'AUTO-CLOSE ON' : 'AUTO-CLOSE OFF'); backToEditor(); };
  const toggleLn = () => { const n = !lnOn; setLnOn(n); writeString(KEYS.mdLn, n ? '1' : '0'); backToEditor(); };
  const setEdsSaved = (v: 's' | 'm' | 'l') => { setEds(v); writeString(KEYS.mdEds, v); backToEditor(); };
  const [cursorMark, setCursorMark] = useState<boolean>(() => readString(KEYS.mdCursor) === '1'); // vạch con trỏ ở bản xem (Split): mặc định tắt, bật trong View options
  const [syncOn, setSyncOn] = useState<boolean>(() => readString(KEYS.mdSync) !== '0'); // cuộn đồng bộ Split: mặc định bật
  const toggleSync = () => { const n = !syncOn; setSyncOn(n); writeString(KEYS.mdSync, n ? '1' : '0'); say(n ? 'SYNC SCROLL ON' : 'SYNC SCROLL OFF'); }; // dùng chung cho nút ở thanh trạng thái và lệnh Palette; bật lại thì effect [syncOn] bên dưới căn bản xem theo ô soạn
  const [split, setSplit] = useState<number>(() => { const n = Number(readString(KEYS.mdSplit)); return n >= 25 && n <= 75 ? n : 50; });
  const splitEl = useRef<HTMLDivElement>(null);
  // Nguồn của tài liệu mở từ URL (URL raw): dùng để resolve link/ảnh tương đối. Bài mặc định và file trên máy không có nguồn.
  const [base, setBaseState] = useState<string | null>(() => readString(KEYS.mdBase));
  const baseRef = useRef<string | null>(base);
  baseRef.current = base;
  const setBase = (b: string | null) => { baseRef.current = b; setBaseState(b); if (!canWrite.current) return; if (b) writeString(KEYS.mdBase, b); else removeKey(KEYS.mdBase); }; // cửa sổ chỉ đọc không ghi khoá dùng chung
  const nav = useRef<{ stack: string[]; i: number }>({ stack: [], i: -1 });
  const [, setNavTick] = useState(0);
  const pendingHash = useRef('');
  const loadingUrl = useRef(false);
  const [find, setFind] = useState({ open: false, q: '', r: '', regex: false, cs: false, idx: 0 });
  const [baseline, setBaseline] = useState<string>(() => readString(KEYS.md) ?? '');
  const [saved, setSaved] = useState<string | null>(null);
  const [recent, setRecent] = useState<Snap[]>([]); // mục "Recent" của menu File: dựng từ các bản chụp đã lưu, không có kho lưu riêng
  const undoBase = useRef<string | null>(null);
  const [undoBar, setUndoBar] = useState<string | null>(null); // thông báo có nút Undo sau khi thay tài liệu (thay cho confirm)
  const undoTimer = useRef(0);
  const pasteUndo = useRef<{ tab: Tab; handle: FsHandle | null; version: number; history: ReturnType<typeof undo.snapshot> } | undefined>(undefined);
  const [hasPrev, setHasPrev] = useState<boolean>(() => !!readString(KEYS.mdPrev));
  // ---- nhiều tài liệu (tab) trong MỘT ô soạn: tab không chọn chỉ là dữ liệu, không render/lint/đếm chữ ----
  const [tabsS, setTabsS] = useState<TabsState>(() => restoreTabs(readString(KEYS.mdTabs), readString(KEYS.md) ?? '', readString(KEYS.mdName) ?? '', readString(KEYS.mdTabId)));
  const tabsRef = useRef(tabsS);
  const [restoringTab] = useState(() => ({ current: isPhoneWidth() && readString(KEYS.mdTabId) === tabsS.activeId }));
  const documentVersion = useRef(0); // đổi tab hoặc nạp tài liệu tại chỗ đều huỷ paste đang chờ
  const tabSelection = useRef(0);
  const customRef = useRef(custom); customRef.current = custom;
  const baselineRef = useRef(baseline); baselineRef.current = baseline;
  const savedRef = useRef(saved); savedRef.current = saved;
  const handles = useRef(new Map<string, FsHandle>()); // file handle theo tab, chỉ trong phiên (v1 không lưu qua reload)
  const { persistTabs, hydrateBackground, withText, tabSaveFailed } = useTabRecords(canPersistTabs, undo, pruneTabReadingData, (message) => say(message));
  const canWrite = useRef(typeof navigator === 'undefined' || !navigator.locks), flushNow = useRef<() => void>(() => {}); // cửa sổ này đang giữ khoá soạn, được phép ghi
  const [tabToast, setTabToast] = useState<{ message: string; multiple?: boolean } | null>(null);
  // MỘT cửa sổ sửa, các cửa sổ khác chỉ đọc (Web Locks, một khoá cho cả ứng dụng). Cửa sổ chỉ đọc không ghi gì (bản gương, metadata, IndexedDB).
  // Take over: cửa sổ đang giữ khoá lưu xong rồi nhả khoá cho cửa sổ đang đợi.
  const [ro, setRo] = useState(false);
  const roRef = useRef(false); roRef.current = ro;
  const lockRel = useRef<(() => void) | null>(null);
  const holdLock = () => new Promise<void>((resolve) => { lockRel.current = resolve; });
  const handoffWorkspace = useRef<() => false | Promise<boolean> | undefined>(() => undefined);
  const writeMirror = () => { // khi vừa giữ được khoá: ghi toàn bộ khoá gương của tài liệu đang hiển thị (cửa sổ chỉ đọc không ghi gì)
    if (wsOnRef.current || wsBusyRef.current) return;
    const ok = writeStringOk(KEYS.mdTabId, tabsRef.current.activeId) && writeStringOk(KEYS.md, srcRef.current);
    if (customRef.current) writeString(KEYS.mdName, customRef.current); else removeKey(KEYS.mdName);
    if (baseRef.current) writeString(KEYS.mdBase, baseRef.current); else removeKey(KEYS.mdBase);
    return ok;
  };
  const [lockPending, setLockPending] = useState(() => typeof navigator !== 'undefined' && !!navigator.locks); // chỉ đọc cho tới khi biết có giữ được khoá hay không (một lần mỗi lần tải trang)
  const skipUnload = useRef(false);
  const allowWrite = () => {
    canWrite.current = true; setLockPending(false); setRo(false);
    setSaveInfo({ t: new Date().toTimeString().slice(0, 5), ok: writeMirror() !== false }); flushNow.current();
  };
  const acquireLock = (n = 0) => {
    const L = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!L) { canWrite.current = true; setLockPending(false); return; }
    const hold = (lock: unknown) => {
      if (!lock) { if (n === 0) setTimeout(() => acquireLock(1), 1200); else { setLockPending(false); setRo(true); } return; }
      allowWrite();
      return holdLock();
    };
    void L.request(EDITOR_LOCK, { ifAvailable: true }, hold).catch(() => { canWrite.current = false; setLockPending(false); setRo(true); });
  };
  const takeOver = () => {
    if (lockRel.current) return; // đang giữ khoá trong lúc lưu cho bên yêu cầu
    setLockPending(true);
    let leaving = false; // trang đang đóng/tải lại: yêu cầu bị huỷ có chủ đích, không giành khoá
    const onHide = () => { leaving = true; };
    window.addEventListener('pagehide', onHide, { once: true });
    void import('./studio-take-over').then(({ requestHandoff }) =>
      requestHandoff(async (accept, signal) => {
        const id = getActiveId();
        if (id && !await refreshWorkspace(id, true)) throw new Error('workspace-unavailable');
        signal.throwIfAborted();
        accept();
        if (id) allowWrite();
        else { skipUnload.current = true; location.reload(); }
        await holdLock();
      })
    ).then(() => window.removeEventListener('pagehide', onHide), () => { window.removeEventListener('pagehide', onHide); if (!leaving) stealLock(); }); // tab giữ khoá không trả lời (treo, bị đóng băng ở nền) hoặc chunk không tải được: giành khoá như trước; revision trong transaction chặn tab cũ ghi đè
  };
  const stealLock = () => {
    const L = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!L) { setLockPending(false); return; }
    void L.request(EDITOR_LOCK, { steal: true }, async () => {
      const id = getActiveId();
      if (id && !await refreshWorkspace(id, true)) throw new Error('workspace-unavailable');
      if (id) allowWrite();
      else { skipUnload.current = true; location.reload(); }
      await holdLock();
    }).catch(() => { setLockPending(false); say('COULD NOT TAKE OVER · TRY AGAIN'); });
  };
  useEffect(() => {
    acquireLock();
    const handoff = async (ev: StorageEvent) => {
      if (ev.key !== KEYS.takeOver || !ev.newValue || !lockRel.current || !canWrite.current) return;
      const { offerHandoff } = await import('./studio-take-over').catch(() => ({ offerHandoff: undefined }));
      if (!offerHandoff || !lockRel.current || !canWrite.current) return;
      await offerHandoff(ev.newValue, () => {
        writeMirror(); flushNow.current();
        const saved = handoffWorkspace.current();
        canWrite.current = false; setRo(true);
        return saved;
      }, allowWrite, () => {
        lockRel.current?.(); lockRel.current = null;
      }, () => { allowWrite(); return holdLock(); });
    };
    window.addEventListener('storage', handoff);
    return () => { window.removeEventListener('storage', handoff); lockRel.current?.(); };
  }, []);
  const readOnlyNotice = () => { say('READ-ONLY HERE · TAKE OVER FIRST'); return true; };
  const readOnlyHere = () => roRef.current && readOnlyNotice();
  const canEdit = () => canWrite.current && !roRef.current;
  const tabAct = useRef({ add: () => {}, close: () => {}, reopen: () => {}, go: (_i: number) => {}, step: (_d: number) => {} }); // gán sau khi các hàm tab được định nghĩa
  useEffect(() => { if (!tabToast) return; const id = setTimeout(() => setTabToast(null), 10000); return () => clearTimeout(id); }, [tabToast]);
  const [slides, setSlides] = useState<{ start: number; k: number } | null>(null);
  const [StudioSlides, setStudioSlides] = useState<typeof import('./StudioSlides').StudioSlides>();
  const [docStyle, setDocStyle] = useState<DocStyle>(() => { const v = readString(KEYS.mdDoc); return (DOC_STYLES as string[]).includes(v ?? '') ? (v as DocStyle) : 'paper'; });
  const [printToc, setPrintToc] = useState(false);
  // menu `/` ở đầu dòng: vị trí dấu `/`, chữ đã gõ, mục đang chọn
  // popup gợi ý tại con trỏ: menu `/` (kind 'slash') hoặc gợi ý link (`](#`, `[^`, `![…](`)
  const [slash, setSlash] = useState<SlashPopup>(null);
  const [assetList, setAssetList] = useState<{ id: string; name: string }[]>([]);
  const refreshAssets = () => { void listAssets().then((l) => setAssetList((l ?? []).map((a) => ({ id: a.id, name: a.name })))); };
  useEffect(refreshAssets, []);
  const slashRef = useRef(slash); slashRef.current = slash;
  const slashBox = useRef<HTMLUListElement>(null);
  useEffect(() => { slashBox.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [slash?.sel, slash?.q]);
  const [histOpen, setHistOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const assetsOpener = useRef<HTMLElement | null>(null);
  const [StudioAssets, setStudioAssets] = useState<typeof import('./StudioAssets').StudioAssets>();
  const [StudioHistory, setStudioHistory] = useState<typeof import('./StudioHistory').StudioHistory>();
  const openAssets = () => {
    assetsOpener.current = layerInvoker();
    resetFind();
    setHistOpen(false);
    if (StudioAssets) setAssetsOpen(true);
    else loadLayer(import('./StudioAssets'), (m) => { setStudioAssets(() => m.StudioAssets); setAssetsOpen(true); },
      () => say('COULD NOT LOAD IMAGES'));
  };
  const closeAssets = () => { setAssetsOpen(false); refreshAssets(); restoreLayerFocus(assetsOpener.current); };
  const toggleHistory = () => {
    if (!histOpen && !slots.aa) resetFind();
    if (histOpen || StudioHistory) setHistOpen(!histOpen);
    else loadLayer(import('./StudioHistory'), (m) => { setStudioHistory(() => m.StudioHistory); setHistOpen(true); },
      () => say('COULD NOT LOAD HISTORY'));
  };
  const plainNext = useRef(false);
  const lastSnap = useRef('');

  const ta = useRef<HTMLTextAreaElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const gut = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const slots = useAppBarSlots(root);
  const { dt, dtx, exportDt, implicit, dark: phoneDark, slideDt, readDark, themeOf } = useDocumentTheme(slots.narrow);
  const file = useRef<HTMLInputElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const focusFindOnOpen = useRef(false);
  const findOpener = useRef<HTMLElement | null>(null);
  const [findUi, setFindUi] = useState<typeof import('./StudioFind') | null>(null); // nạp lười; dùng chung với ReadFind
  const FindC = findUi?.StudioFind;
  const readFind = useRef<ReturnType<typeof import('./ReadFind').openReadFind>>(undefined);
  const index = useRef<{ line: number; el: HTMLElement }[]>([]);
  const skipUntil = useRef(0);
  const prevView = useRef<View>('split');
  const prevTop = useRef(0);
  const zenEnter = useRef(false);
  const [zp, setZp] = useState<ZPrefs>(() => {
    const v = readJson<Partial<ZPrefs>>(KEYS.mdZen, {});
    const D = DEFAULT_ZPREFS;
    return {
      face: v.face === 'mono' || v.face === 'openmono' ? v.face : D.face, dim: v.dim === 'strong' || v.dim === 'off' ? v.dim : D.dim,
      goal: (GOALS as readonly number[]).includes(v.goal ?? -1) ? v.goal! : D.goal,
      size: v.size === 's' || v.size === 'l' ? v.size : D.size, col: v.col === 'narrow' || v.col === 'wide' ? v.col : D.col,
      copy: v.copy === 'rich' || v.copy === 'plain' ? v.copy : D.copy,
      focus: v.focus === 'sentence' ? v.focus : D.focus, tw: v.tw === 'third' || v.tw === 'free' ? v.tw : D.tw,
      chrome: v.chrome === 'always' || v.chrome === 'hidden' ? v.chrome : D.chrome, pin: v.pin === true, hinted: v.hinted === true,
    };
  });
  const [ZenCards, setZenCards] = useState<typeof import('./ZenCards').default | null>(null);
  const zenCardsLoad = useRef<Promise<void> | null>(null);
  const zenExitFocused = useRef(false);
  // Giữ focus ở nút thoát khi thay nút tạm bằng thanh Zen đã tải xong.
  const rememberZenExit = useMemo(() => (button: HTMLButtonElement | null) => button ? () => {
    zenExitFocused.current = document.activeElement === button;
  } : undefined, []);
  useLayoutEffect(() => {
    if (zenExitFocused.current && document.activeElement === document.body) {
      root.current?.querySelector<HTMLButtonElement>('.zc-x')?.focus({ preventScroll: true });
    }
    zenExitFocused.current = false;
  }, [ZenCards]);
  const [zCopied, setZCopied] = useState<ZCopyKind | ''>('');
  const zCopyTimer = useRef(0);
  const zChromeToggled = useRef(false);
  const twRef = useRef(zp.tw); twRef.current = zp.tw;
  const [zr, setZr] = useState(false); // zen đang ở mặt ĐỌC (bản xem đã dựng) thay vì mặt VIẾT
  const zrRef = useRef(false); zrRef.current = zr; // caret() đọc qua ref (listener selectionchange đăng ký một lần)
  const [zMenu, setZMenu] = useState(false); // popover cài đặt zen (nút ⋯)
  const zMenuRef = useRef(false); zMenuRef.current = zMenu; // Esc đóng bảng cài đặt Zen trước, lần sau mới thoát Zen (listener đăng ký một lần nên đọc qua ref)
  const [zSel, setZSel] = useState<{ s: number; e: number } | null>(null); // vùng đang bôi đen trong zen
  const [zSelPos, setZSelPos] = useState<{ left: number; top: number; bottom: number } | null>(null);
  const [sel, setSel] = useState<{ s: number; e: number } | null>(null); // vùng đang bôi đen ngoài zen: chỗ neo của thanh định dạng nổi
  const [zTick, setZTick] = useState(0); // đổi khi ô soạn cuộn, để tính lại vị trí thanh công cụ nổi
  const zenStart = useRef({ w: 0, t: 0, chrome: zp.chrome });
  const savedSel = useRef({ s: 0, e: 0 });
  const raf = useRef(0);
  const winRaf = useRef(0);
  const fh = useRef<FsHandle | null>(null);
  const lastInput = useRef(0);
  const inCommit = useRef(false);
  const popChan = useRef<BroadcastChannel | null>(null);
  const popT = useRef(0);
  const uiT = useRef(0);
  const restored = useRef(false);
  const srcRef = useRef(src);
  const wsBusyRef = useRef(getActiveId() !== null);
  srcRef.current = src;

  const { lh, cw } = metrics;
  const lazy = useDebounced(src, 250);
  const small = src.length < 20000; // tài liệu nhỏ: đếm chữ theo từng phím (rẻ); lớn thì chờ debounce để không tốn khi gõ
  const st = useMemo(() => stats(small ? src : lazy), [small ? src : lazy]);
  const issues = useMemo(() => lint(lazy), [lazy]);
  const wPrev = useWritingLog(st.words, small || lazy === src);
  const lineCount = useMemo(() => { let n = 1; for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1)) n++; return n; }, [src]);
  const wrapAuto = useRef(true);
  if (lineCount > AUTO_WRAP_LIMIT) wrapAuto.current = false;
  else if (lineCount < 700) wrapAuto.current = true;
  const [largePaste, setLargePaste] = useState(false);
  const wrapOn = wrapPref ?? (wrapAuto.current && !largePaste);
  const wrapped = zen || wrapOn;
  const win = wrapped ? { from: 0, to: lineCount } : viewport;
  const derivedName = useMemo(() => fileNameOf(lazy), [lazy]);
  const fileName = custom || derivedName;
  // tab trình duyệt hiện tên tài liệu (chỉ ở /app/; trang chủ giữ tiêu đề SEO)
  // tiêu đề tab "thật" của trang, in tạm đổi document.title để PDF có tên đẹp rồi trả về đúng giá trị này (không chụp lại title hiện tại: bấm in hai lần liên tiếp sẽ chụp nhầm tên tạm)
  const baseTitle = useRef(document.title);
  const withExt = (ext: string) => fileName.replace(/\.[^./]*$/, '') + '.' + ext;
  const dirty = saved !== null && src !== saved;

  const [ws, setWs] = useState<Workspace | null>(null); // bản sao/vault đang sửa (xem phần workspace bên dưới)
  const [wsPath, setWsPath] = useState<string | null>(null);
  // ---- tô màu: tokenize cả văn bản (rẻ), nhưng chỉ dựng HTML cho phần đang nhìn thấy ----
  // wikilink (vault hoặc tài liệu có `[[`): bộ tô thêm nạp lười, đích không có trong vault tô kiểu cảnh báo
  const [wlLib, setWlLib] = useState<typeof import('../../lib/vault/hl') | null>(null);
  const wantWl = ws?.origin.kind === 'vault' || src.includes('[[');
  useEffect(() => { if (wantWl && !wlLib) void import('../../lib/vault/hl').then((m) => setWlLib(() => m)); }, [wantWl]);
  const wlPaths = ws?.origin.kind === 'vault' ? [...ws.files.map((f) => f.path), ...(ws.images ?? []).map((i) => i.path)].join('\n') : '';
  const wlExists = useMemo(() => (wlLib && wlPaths ? wlLib.existsIn(wlPaths.split('\n')) : undefined), [wlLib, wlPaths]);
  const cacheTokens = lineCount > HL_CHUNK;
  const tokenize = useMemo(() => cacheTokens ? createTokenCache() : tokenizeLines, [cacheTokens]);
  const tokens = useMemo(() => { const t = tokenize(src); return wlLib && wantWl ? wlLib.markWikilinks(t, wlExists) : t; }, [src, tokenize, wantWl, wlLib, wlExists]);
  const zenRange = useMemo<[number, number] | undefined>(() => (zen ? paragraphRange(src, pos.ln) : undefined), [zen, zen ? src : '', zen ? pos.ln : 0]);
  const zenLevels = useMemo(() => (zen ? paragraphLevels(src, pos.ln) : undefined), [zen, zen ? src : '', zen ? pos.ln : 0]);
  // Focus: Sentence. Chỉ tính khi bật (chế độ Paragraph giữ nguyên các phụ thuộc cũ); khoá dạng chuỗi để cả khi con trỏ đi trong cùng một câu cũng không dựng lại lớp tô màu
  const sentOn = zen && zp.focus === 'sentence' && !zr && zp.dim !== 'off';
  const zenSent = useMemo(() => (sentOn ? sentenceMarks(src, pos.ln, pos.col) : undefined), [sentOn, sentOn ? src : '', sentOn ? pos.ln : 0, sentOn ? pos.col : 0]);
  const sentKey = zenSent ? [...zenSent].map(([k, v]) => `${k}:${v[0]}-${v[1]}`).join(',') : '';
  const sentRef = useRef(zenSent); sentRef.current = zenSent;
  // lớp tô màu dựng theo khối 64 dòng: khi xuống dòng (cả văn bản) mỗi lần gõ chỉ khối bị đổi mới phải thay DOM, các khối còn lại giữ nguyên chuỗi nên Preact bỏ qua
  const previousWrap = useRef<{ tokens: typeof tokens; chunks: string[] } | null>(null);
  const hlChunks = useMemo(() => {
    const end = Math.min(win.to, tokens.length), out: string[] = [];
    const reuse = wrapped && !zen && cacheTokens;
    const prev = reuse ? previousWrap.current : null;
    for (let a = win.from; a < end; a += HL_CHUNK) {
      const b = Math.min(end, a + HL_CHUNK);
      let i = a;
      if (prev && Math.min(prev.tokens.length, a + HL_CHUNK) === b && (b < prev.tokens.length) === (b < end)) {
        while (i < b && prev.tokens[i] === tokens[i]) i++;
      }
      out.push(prev && i === b ? prev.chunks[out.length]! : renderLines(tokens, a, b, zenRange, zenLevels, sentRef.current) + (b < end ? '\n' : ''));
    }
    previousWrap.current = reuse ? { tokens, chunks: out } : null;
    return out;
  }, [tokens, win.from, win.to, wrapped, zen, cacheTokens, zenRange, zenLevels, sentKey]);
  const marks = useMemo(() => {
    const d = diffLines(baseline.split('\n'), lazy.split('\n'));
    return { a: new Set(d.added), m: new Set(d.modified), d: new Set(d.deleted) };
  }, [baseline, lazy]);
  // lint theo dòng: lề số dòng có dấu và chú thích khi rê chuột (lớp tô màu nằm dưới textarea nên không rê lên chữ được)
  const issueAt = useMemo(() => { const m = new Map<number, string[]>(); for (const i of issues) m.set(i.line, [...(m.get(i.line) ?? []), i.message]); return m; }, [issues]);
  const gutRows = useMemo(() => {
    const rows: VNode[] = [];
    for (let i = win.from; i < Math.min(lineCount, win.to); i++) {
      const n = i + 1;
      const w = issueAt.get(n);
      const c = [n === pos.ln ? 'cur' : '', marks.a.has(n) ? 'ga' : '', marks.m.has(n) ? 'gm' : '', marks.d.has(n) ? 'gd' : '', w ? 'gw' : ''].filter(Boolean).join(' ');
      const chg = marks.a.has(n) ? 'Added since the last save' : marks.m.has(n) ? 'Changed since the last save' : marks.d.has(n) ? 'Lines were deleted just above' : '';
      const ttl = w ? w.join(' · ') : chg;
      rows.push(<div key={n} class={c || undefined} title={ttl || undefined} data-ln={w ? n : undefined}>{n}</div>);
    }
    return rows;
  }, [win.from, win.to, lineCount, pos.ln, marks, issueAt]);

  // ---- authorship (mục 6): bật tay, gần đúng, chỉ cục bộ; bộ theo dõi nạp lười ----
  const [authOn, setAuthOn] = useState(() => readString(KEYS.mdAuth) === '1');
  const auth = useRef<Tracker | null>(null);
  const [authTick, setAuthTick] = useState(0);
  useEffect(() => {
    if (!authOn) return;
    let dead = false, tr: Tracker | null = null;
    void import('../../lib/studio/authorship-track').then((m) => (ta.current ? m.createTracker(ta.current, srcRef.current) : null)).then((t) => { if (dead) t?.destroy(); else { tr = t; auth.current = t; setAuthTick((n) => n + 1); } });
    return () => { dead = true; tr?.destroy(); auth.current = null; };
  }, [authOn]);
  useEffect(() => { auth.current?.update(src); auth.current?.paint(ta.current?.parentElement?.querySelector('.ed-hl') ?? null, wrapOn && !zen); }, [src, hlChunks, wrapOn, zen, authTick]);
  const toggleAuth = () => { const n = !authOn; setAuthOn(n); writeString(KEYS.mdAuth, n ? '1' : '0'); say(n ? 'AUTHORSHIP MARKS ON · LOCAL, APPROXIMATE, NOT PROOF' : 'AUTHORSHIP MARKS OFF'); };

  // ---- find ----
  const { found, fIdx } = useEditorFind(src, find, runInWorker);
  // ngắt dòng (chế độ thường): lớp tô là các `.l` thật, nên dấu lint và dấu thay đổi là lớp CSS trên từng dòng; Find dùng CSS Custom Highlight API (không cần đo vị trí dòng đã ngắt)
  useEffect(() => {
    if (!wrapOn || zen) return;
    const hl = ta.current?.parentElement?.querySelector('.ed-hl');
    if (!hl) return;
    hl.querySelectorAll<HTMLElement>('.l').forEach((el, i) => {
      const n = i + 1, c = el.classList;
      c.toggle('lw', issueAt.has(n)); c.toggle('ga', marks.a.has(n)); c.toggle('gm', marks.m.has(n)); c.toggle('gd', marks.d.has(n));
    });
  }, [wrapOn, zen, hlChunks, issueAt, marks]);
  useEffect(() => {
    const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!reg || !H) return;
    const clear = () => { reg.delete('mdprev-find'); reg.delete('mdprev-find-cur'); };
    const hl = ta.current?.parentElement?.querySelector('.ed-hl');
    if (!wrapOn || zen || !find.open || !found.matches.length || !hl) { clear(); return; }
    const lines = hl.querySelectorAll('.l');
    const starts = lineStartsOf(src);
    if (lines.length !== starts.length) { clear(); return; } // lớp tô chưa theo kịp văn bản: lần sau
    const all: Range[] = []; let cur: Range | null = null;
    try {
      found.matches.slice(0, 3000).forEach((m, i) => {
        const r = findHighlightRange(lines, starts, m);
        if (i === fIdx) cur = r; else all.push(r);
      });
      reg.set('mdprev-find', new H(...all));
      if (cur) reg.set('mdprev-find-cur', new H(cur)); else reg.delete('mdprev-find-cur');
    } catch { clear(); }
    return clear;
  }, [wrapOn, zen, find.open, found.matches, fIdx, hlChunks, src]);
  const starts = useMemo(() => (find.open ? lineStartsOf(src) : []), [find.open, src]);
  const boxes = useMemo(() => {
    if (!find.open || !found.matches.length) return [];
    const out: { left: number; top: number; width: number; on: boolean; key: string }[] = [];
    found.matches.forEach((m, i) => {
      for (const sg of segments(starts, src, m)) {
        if (sg.line < win.from || sg.line >= win.to) continue;
        const base = starts[sg.line] ?? 0;
        const c0 = cols(src.slice(base, base + sg.col));
        const c1 = cols(src.slice(base, base + sg.col + sg.len));
        out.push({ left: PAD + c0 * cw, top: PAD + sg.line * lh, width: (c1 - c0) * cw, on: i === fIdx, key: `${i}-${sg.line}` });
      }
    });
    return out;
  }, [find.open, found, starts, win.from, win.to, cw, lh, fIdx, src]);

  // Tài liệu mở từ link chia sẻ: hỏi trước khi thay bản đang soạn; ảnh ngoài bị chặn tới khi người dùng cho phép (nhớ qua lần tải lại)
  const [pendingShare, setPendingShare] = useState<string | null>(null);
  const shareHashToClear = useRef('');
  // thẻ nạp lười (link có mật khẩu, theme…): k chọn module, p là props
  const [xd, showXd] = useState<{ k: keyof typeof XD; p: Record<string, unknown>; C: ComponentType<any>; opener: HTMLElement | null } | null>(null);
  function setXd(request: Omit<NonNullable<typeof xd>, 'C' | 'opener'> | null) {
    if (!request) { showXd(null); return; }
    const opener = layerInvoker();
    resetFind();
    const endAction = () => {
      if (history.state?.mdprevSheet === 'output-action') {
        history.replaceState({ ...history.state, mdprevSheet: null }, '');
        focusOutputInvoker();
      }
    };
    loadLayer<{ default: ComponentType<any> }>(XD[request.k](), (m) => showXd({ ...request, C: m.default, opener }),
      () => { endAction(); say('COULD NOT LOAD DIALOG · TRY AGAIN'); }, endAction);
  }
  function closeXd(message?: string) {
    showXd(null);
    if (message) say(message);
    if (history.state?.mdprevSheet === 'output-action') backFromSheet();
    if (slots.phone && (xd?.k === 'site' || xd?.p.mode === 'new')) focusOutputInvoker();
    else restoreLayerFocus(xd?.opener);
  }
  // vault: note khác + ảnh cho wikilink trong bản xem; khoá đổi khi danh sách note/ảnh hay nội dung note khác đổi (worker giữ theo khoá)
  const vctx = useMemo(() => {
    if (ws?.origin.kind !== 'vault' || !wsPath) return undefined;
    const notes = ws.files.filter((f) => f.path !== wsPath).map((f) => ({ path: f.path, text: f.text }));
    const images = (ws.images ?? []).map((i) => ({ path: i.path, id: i.id }));
    return { key: [ws.id, wsPath, ...notes.map((f) => f.path + ':' + f.text.length), ...images.map((i) => i.id)].join('\n'), self: wsPath, notes, images };
  }, [ws, wsPath]);
  const wlHash = useRef(''); // heading cần cuộn tới sau khi mở note qua wikilink
  const latest = useRef<PreviewSnapshot>({ html: '', fm: null, title: '', doc: 'default', dt: undefined });
  // Trang chủ đã có đúng một H1 trong HTML tĩnh (tiêu đề trang). Ở đó tên file không phải heading và H1 của bài preview hạ xuống
  // role=heading cấp 2, để DOM sau khi chạy JS vẫn chỉ có một <h1>. Ở /app/ giữ nguyên.
  const onHome = useRef(!!document.querySelector('.home-tool')).current;
  const skillMode = ws !== null && ws.origin.kind === 'skill-copy'; // vault (mục 2) dùng Inspector của tài liệu; đang sửa một bản sao skill: Inspector có tab Overview · Findings · Outline
  const inspOpen = skillMode ? inspOpenSkill : inspOpenDoc;
  const inspTab = skillMode ? inspTabSkill : inspTabDoc;
  const { html, domHtml, heads, deck, outlineHeads, fm, busy, pvStale, setPvStale, openDetails, fullHtml, commitDom, setExtBlocked, allowImages, blockedN } = usePreviewRender({
    src, documentVersion, base, baseRef, vault: vctx, out, doc, canWrite, needsDom: view !== 'src' || zen || (inspOpen && inspTab === 'notes'), readDark, paperKey: dtx?.t.paper ?? '', onHome, onRemove: undo.domRemoved,
    saveDraft: () => {
      const writing = !wsOnRef.current && !wsBusyRef.current && canWrite.current; // chưa giữ khoá / chỉ đọc: không ghi nên không báo "Saved"
      const okW = wsOnRef.current || wsBusyRef.current ? true : (canWrite.current ? (writeStringOk(KEYS.mdTabId, tabsRef.current.activeId) && writeStringOk(KEYS.md, src)) : true);
      if (writing || wsOnRef.current || wsBusyRef.current) setSaveInfo((p) => { const t = okW ? new Date().toTimeString().slice(0, 5) : p.t; return p.ok === okW && p.t === t ? p : { t, ok: okW }; });
    },
    onHtml: () => {
      if (!wlHash.current) return;
      const el = doc.current?.querySelector<HTMLElement>('#' + CSS.escape(wlHash.current));
      if (el) { rd.jump(el); wlHash.current = ''; }
    },
  });

  useEffect(() => {
    const d = doc.current; if (!d || domHtml === undefined) return;
    index.current = [...d.querySelectorAll<HTMLElement>('[data-line]')].map((el) => ({ line: Number(el.dataset['line']), el })).sort((a, b) => a.line - b.line);
    trackActive();
    if (restored.current) { restored.current = false; editorToPreview(); }
    if (pendingHash.current) {
      const id = pendingHash.current; pendingHash.current = '';
      const o = out.current, el = d.querySelector<HTMLElement>('#' + CSS.escape(id));
      if (o && el) { skipUntil.current = performance.now() + 500; rd.jump(el); }
    }
  }, [domHtml]);

  /**
   * Split: khối của bản xem ứng với dòng con trỏ trong ô soạn được tô bằng MỘT phần tử phủ (không đổi gì trên nội dung bài, nên không làm style/layout của cả tài liệu).
   * Chỉ cập nhật khi đã ngừng gõ ~200 ms (đo ở tài liệu 3000 dòng: đặt thuộc tính lên khối ngay mỗi phím tốn thêm ~20 ms/phím); tìm nhị phân trong chỉ mục sẵn có.
   */
  const curBar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = curBar.current; if (!bar) return;
    if (view !== 'split' || zen || !cursorMark || pvStale) { bar.hidden = true; return; }
    const id = setTimeout(() => {
      const idx = index.current;
      let lo = 0, hi = idx.length - 1, a = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (idx[mid]!.line <= pos.ln) { a = mid; lo = mid + 1; } else hi = mid - 1; }
      const el = a >= 0 ? idx[a]!.el : null, page = bar.parentElement;
      if (!el || !page || !el.isConnected) { bar.hidden = true; return; }
      const pr = page.getBoundingClientRect(), er = el.getBoundingClientRect();
      bar.style.transform = `translate(${er.left - pr.left - 16}px, ${er.top - pr.top}px)`;
      bar.style.height = `${Math.min(er.height, 96)}px`; // chỉ một vạch mảnh ở lề, cao tối đa 96px: không phủ lên chữ
      bar.hidden = false;
    }, 200);
    return () => clearTimeout(id);
  }, [pos.ln, html, view, zen, cursorMark, split, wide, docStyle, pvStale]);

  /** Thông báo ngắn ở thanh trạng thái: viết hoa toàn bộ trong mã, hiện dạng câu (từ viết tắt URL, HTML, PDF, MD giữ nguyên). */
  const flashTimer = useRef(0);
  const say = (t: string, duration?: number) => {
    const sample = t === SAMPLE_NOTICE;
    clearTimeout(flashTimer.current);
    setFlash(sample || duration || t.startsWith('Download requested') ? t : sentence(t));
    flashTimer.current = window.setTimeout(() => setFlash(''), duration ?? (sample ? 8000 : 2000));
  };
  const sayOpened = (text: string, name: string) => say('Opened ' + (name || fileNameOf(text)), 3000);
  useEffect(() => {
    if (flash !== SAMPLE_NOTICE) return;
    const dismiss = () => setFlash((value) => value === SAMPLE_NOTICE ? '' : value);
    const opts = { capture: true, passive: true };
    document.addEventListener('pointerdown', dismiss, opts);
    document.addEventListener('keydown', dismiss, opts);
    document.addEventListener('wheel', dismiss, opts);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('keydown', dismiss, true);
      document.removeEventListener('wheel', dismiss, true);
    };
  }, [flash]);

  const { winRef, updateWin } = useEditorSizing({ ta, root, zen, wrapped, lh, lineCount, view, eds, setMetrics, setWin });

  // ---- bản sao đang sửa (workspace): lưu IndexedDB, panel file nạp lười. Không có workspace thì mọi thứ chạy như cũ (KEYS.md là tài liệu nháp) ----
  const [wsBusy, setWsBusy] = useState<boolean>(() => getActiveId() !== null); // đang nạp workspace: khoá ô soạn để không gõ đè lên tài liệu nháp
  // lúc nạp bản sao chưa đặt tiêu đề (tên bài nháp cũ không được lộ ra tab)
  useEffect(() => { if (!document.querySelector('.home-tool') && !wsBusy) { document.title = `${fileName || 'Untitled'} · mdprev`; baseTitle.current = document.title; } }, [fileName, wsBusy]);
  const [skillRep, setSkillRep] = useState<import('../../lib/skills/types').SkillReport | null | undefined>(undefined); // undefined = chưa quét xong (khác null = bản sao không có SKILL.md)
  const [navMode, setNavMode] = useState(readNavMode);
  const changeNavMode = (mode: NavMode) => { setNavMode(mode); writeNavMode(mode); };
  const [SectionNav, setSectionNav] = useState<typeof import('./SectionNav').default>();
  const sectionNav = !!slots.phone && (zen ? zr : view === 'pv') && navMode !== 'hidden' && !pvStale && !!src.trim();
  useEffect(() => {
    if (sectionNav && !SectionNav) void import('./SectionNav').then((m) => setSectionNav(() => m.default), () => {});
  }, [sectionNav, SectionNav]);
  const renderSectionNav = (openOutline: (opener: HTMLElement) => void, onStep?: () => void) =>
    sectionNav && SectionNav && <SectionNav key={documentVersion.current} out={out} doc={doc}
      mode={navMode} heads={heads} name={fileName} onActive={setActive} jump={rd.jump} openOutline={openOutline} onStep={onStep} />;
  const phoneOutput = slots.phone && menu === 'output';
  // inspector hiển thị ở mọi độ rộng (từ 900px là panel bên phải, dưới đó là một pane thay Edit/Read) và vắng trong Zen
  const inspAvail = !zen;
  const inspCover = inspAvail && inspOpen && !slots.aa;
  const inspHistory = !skillMode && inspOpen && inspTab === 'history' && inspAvail;
  useEffect(() => {
    if (inspHistory && !StudioHistory) void import('./StudioHistory').then((m) => setStudioHistory(() => m.StudioHistory))
      .catch(() => say('COULD NOT LOAD HISTORY'));
  }, [inspHistory, StudioHistory]);
  useEffect(() => {
    if (!inspOpen || !inspAvail || InspC) return;
    const load = import('./InspectorPanel'), mount = (m: Awaited<typeof load>) => setInspC(() => m.default);
    const failed = () => say('COULD NOT LOAD INSPECTOR · TRY AGAIN');
    if (slots.phone) {
      const cancel = () => {
        (skillMode ? setInspOpenSkill : setInspOpenDoc)(false);
        if (history.state?.mdprevSheet === 'inspector') history.replaceState({ ...history.state, mdprevSheet: null }, '');
      };
      loadLayer(load, mount, () => { cancel(); failed(); }, cancel);
    } else void load.then(mount, failed); // panel cố định, không tranh quyền focus
  }, [inspOpen, inspAvail, InspC, slots.phone]);
  const restoreInspFocus = () => {
    const opener = inspOpener.current;
    const target = opener?.getClientRects().length ? opener : root.current?.querySelector<HTMLElement>(view === 'pv' ? '.pv-toc-btn' : '.pv-insp-btn');
    target?.focus({ preventScroll: true });
  };
  const closeInspCover = () => { if (!slots.phone) restoreInspFocus(); toggleInsp(); };
  const wasInspCover = useRef(false);
  useLayoutEffect(() => {
    if (slots.phone) return;
    if (inspCover && InspC) root.current?.querySelector<HTMLElement>('.pv-insp [role="tab"][aria-selected="true"]')?.focus();
    else if (wasInspCover.current && !inspOpen && document.activeElement === document.body) restoreInspFocus();
    wasInspCover.current = inspCover;
  }, [inspCover, InspC, tabsS.activeId, slots.phone]);
  const lineIssue = issueAt.get(pos.ln);
  const [checkFocus, setCheckFocus] = useState<{ line: number; n: number } | null>(null);
  /** Bấm lần nữa vào chính liên kết đã mở Inspector ở tab đó thì đóng Inspector (như nút bật tắt). */
  const toggleInspTab = (t: InspectorTab, line?: number, opener?: HTMLElement) => {
    if (inspOpen && inspTab === t && (line === undefined || checkFocus?.line === line)) { toggleInsp(); return; }
    openInspTab(t, line, opener);
  };
  const openInspTab = (t: InspectorTab, line?: number, opener?: HTMLElement) => {
    if (line !== undefined) setCheckFocus((c) => ({ line, n: (c?.n ?? 0) + 1 }));
    if (!inspOpen) toggleInsp(opener);
    pickInspTab(t);
  };
  const {
    readOnly: wsReadOnly, issue: wsIssue, open: wsOpen, setOpen: setWsOpen, Panel: PanelC, Issue: WorkspaceIssue, workspaceRef: wsRef, pathRef: wsPathRef,
    internal: wsInternal, active: wsOnRef, flush: wsFlush, openFile: wsOpenFile, panelProps, refresh: refreshWorkspace, save: saveWorkspace, canSwitch,
  } = useWorkspaceSession({
    ws, wsPath, src, readText: () => ta.current?.value ?? srcRef.current, editorWritable: canWrite, lockPending, setWs, setWsPath, setInspC, setCustom, say,
    finishLoading: () => { wsBusyRef.current = false; setWsBusy(false); },
    load,
  });
  handoffWorkspace.current = saveWorkspace;
  useEffect(() => { // báo cáo skill của bản sao: dựng lại sau 350 ms ngừng gõ, lõi Inspector nạp muộn (không nằm trong chunk lõi)
    if (!ws || ws.origin.kind !== 'skill-copy') { setSkillRep(undefined); return; }
    let dead = false;
    const id = setTimeout(() => { void import('../../lib/workspace/inspect').then((m) => { const w = wsRef.current; if (!dead && w) setSkillRep(m.inspectWorkspace(w, wsPathRef.current, srcRef.current)); }); }, skillRep === undefined ? 0 : 350);
    return () => { dead = true; clearTimeout(id); };
  }, [ws, wsPath, src]);
  /** Sửa nhanh từ Overview: SKILL.md chưa có khối frontmatter thì thêm khung name/description ở đầu file, con trỏ ở sau `description: `. */
  const fixFrontmatter = () => {
    const t = ta.current; if (!t || !wsPathRef.current || !/(^|\/)SKILL\.md$/i.test(wsPathRef.current)) return;
    if (t.value.trimStart().startsWith('---')) { goToLine(1); say('FRONTMATTER EXISTS BUT IS NOT VALID, CHECK THE FIRST LINES'); return; }
    const dir = skillRep?.dir ? skillRep.dir.slice(skillRep.dir.lastIndexOf('/') + 1) : (wsRef.current?.name ?? 'my-skill');
    const nm = dir.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'my-skill';
    const head = `---\nname: ${nm}\ndescription: \n---\n\n`;
    const pos = head.indexOf('description: ') + 'description: '.length;
    commit({ text: head + t.value, start: pos, end: pos });
    say('ADDED FRONTMATTER: WRITE WHAT THE SKILL DOES AND WHEN TO USE IT');
  };
  /** Properties: viết lại một khoá một dòng của front matter (một bước undo). Danh sách dạng khối và object chỉ đọc. */
  const editProp = (k: string, v: string) => {
    const t = ta.current; if (!t) return;
    const m = /^---\n([\s\S]*?)\n---/.exec(t.value); if (!m) return;
    const lines = (m[1] ?? '').split('\n');
    const i = lines.findIndex((l) => l.startsWith(k + ':'));
    if (i < 0 || /^[ \t-]/.test(lines[i + 1] ?? '')) { say('THIS PROPERTY IS EDITED IN THE TEXT'); return; }
    const val = v.trim();
    const list = /^(tags|keywords|categories)$/.test(k) && val.includes(',');
    const out = list ? `[${val.split(',').map((x) => x.trim()).filter(Boolean).join(', ')}]` : /^[\s]|[:#\[\]{},&*!|>'"%@`]|\s$/.test(val) ? JSON.stringify(val) : val;
    if (lines[i] === `${k}: ${out}`) return;
    lines[i] = `${k}: ${out}`;
    const text = t.value.slice(0, 4) + lines.join('\n') + t.value.slice(4 + (m[1] ?? '').length);
    const c = Math.min(t.selectionStart, text.length);
    commit({ text, start: c, end: c });
    say('UPDATED ' + k.toUpperCase());
  };
  const installApp = async () => {
    const ev = window.__mdInstall;
    if (ev) {
      delete window.__mdInstall;
      try { await ev.prompt(); } catch { say('Install failed. Try installing from the browser menu.'); }
      return;
    }
    if (!matchMedia('(display-mode: standalone)').matches) say('INSTALL: BROWSER MENU → INSTALL APP, OR SHARE → ADD TO HOME SCREEN');
  };
  const pendingLine = useRef(0);
  const openFinding = (file: string | undefined, line: number | undefined) => {
    const w = wsRef.current; if (!w) return;
    if (file && file !== wsPathRef.current && w.files.some((f) => f.path === file)) { wsFlush(); pendingLine.current = line ?? 0; wsOpenFile(w, file); }
    else if (line && (!file || file === wsPathRef.current)) goToLine(line);
  };
  useEffect(() => { const l = pendingLine.current; if (!l) return; pendingLine.current = 0; setTimeout(() => goToLine(l), 0); }, [wsPath]);
  const fileInfo = useMemo(() => new Map((skillRep?.files ?? []).map((f) => [f.path, { tokens: f.tokens, flags: f.flags }])), [skillRep]);
  /** Vault (mục 2): mở thư mục/zip Markdown thành workspace rồi tải lại /app/ như "Edit a copy". Ô chọn file tạo động: không thêm input[type=file] vào DOM. */
  const openVault = (dir: boolean) => {
    setMenu('');
    const previous = getActiveId();
    const writable = () => canSwitch(previous) || !readOnlyNotice();
    if (!writable()) return;
    const i = document.createElement('input');
    i.type = 'file';
    if (dir) i.setAttribute('webkitdirectory', ''); else i.accept = '.zip,application/zip';
    i.onchange = async () => {
      const l = i.files; if (!l?.length || !writable()) return;
      say('READING THE VAULT…');
      try {
        const { openVault } = await import('../../lib/vault/open');
        await openVault(dir ? { files: [...l] } : { zip: l[0]! }, writable, saveWorkspace);
      } catch (e) { say(((e as Error)?.message || 'Could not read that vault').toUpperCase()); }
    };
    i.click();
  };
  /** Xuất site tĩnh: hộp thoại nạp lười kiểm link hỏng trước, rồi dựng zip. */
  function siteDialog() {
    wsFlush();
    const w = wsRef.current; if (!w) return;
    setXd({ k: 'site', p: { name: w.name, notes: w.files.map((f) => ({ path: f.path, text: f.text })), images: w.images ?? [], onGoto: (file: string, line: number) => {
      setXd(null);
      if (history.state?.mdprevSheet === 'output-action') backFromSheet();
      openFinding(file, line);
    } } });
  }

  // ---- ô soạn ----
  const lineStart = (ln: number) => { let off = 0; for (let i = 1; i < ln; i++) { const n = src.indexOf('\n', off); if (n === -1) return src.length; off = n + 1; } return off; };
  /**
   * Xuống dòng: dòng N không còn nằm ở (N-1)*lh mà ở đỉnh phần tử `.l` thứ N của lớp tô màu (đã dựng đủ khi xuống dòng).
   * `yOfLine` nhận số dòng 1-based có thể lẻ, trả toạ độ nội dung của ô soạn; `lineAtY` là hàm ngược.
   */
  const hlKids = (): ArrayLike<Element> | null => (winRef.current.wrap ? ta.current?.parentElement?.querySelectorAll('.ed-hl .l') ?? null : null);
  const yOfLine = (line: number): number => {
    const k = hlKids();
    if (!k || !k.length) return PAD + (line - 1) * lh;
    const i = Math.max(0, Math.min(k.length - 1, Math.floor(line) - 1));
    const a = k[i] as HTMLElement, b = k[i + 1] as HTMLElement | undefined;
    const h = (b ? b.offsetTop : a.offsetTop + a.offsetHeight) - a.offsetTop;
    return PAD + a.offsetTop + (line - 1 - i) * h;
  };
  const lineAtY = (y: number): number => {
    const k = hlKids();
    if (!k || !k.length) return (y - PAD) / lh + 1;
    const r = y - PAD;
    let lo = 0, hi = k.length - 1, i = 0;
    while (lo <= hi) { const m = (lo + hi) >> 1; if ((k[m] as HTMLElement).offsetTop <= r) { i = m; lo = m + 1; } else hi = m - 1; }
    const a = k[i] as HTMLElement, b = k[i + 1] as HTMLElement | undefined;
    const h = (b ? b.offsetTop : a.offsetTop + a.offsetHeight) - a.offsetTop;
    return i + 1 + (h > 0 ? Math.max(0, Math.min(1, (r - a.offsetTop) / h)) : 0);
  };
  // xuống dòng: vạch dòng hiện tại cao bằng cả dòng (nhiều hàng hiển thị), lấy từ chính phần tử `.l`
  const [curBox, setCurBox] = useState<{ top: number; h: number } | null>(null);
  useEffect(() => {
    if (!wrapped || zen) { setCurBox(null); return; }
    const el = ta.current?.parentElement?.querySelectorAll('.ed-hl .l')[pos.ln - 1] as HTMLElement | undefined;
    const base = (el?.offsetParent as HTMLElement | null)?.offsetTop ?? 0; // `.l` đã nằm trong phần đệm của `.ed-hl` (offsetTop của nó gồm cả PAD); chỉ cộng độ lệch của chính `.ed-hl` (cửa sổ ảo), không cộng PAD lần nữa
    if (el) setCurBox((o) => (o && o.top === base + el.offsetTop && o.h === el.offsetHeight ? o : { top: base + el.offsetTop, h: el.offsetHeight }));
  }, [pos.ln, src, wrapped, zen, hlChunks, view]);
  const [keysFocused, setKeysFocused] = useState(false);
  const composing = useRef(false);
  const compositionEpoch = useRef(0);
  const { phone, compact, phoneKeys, keyStart } = usePhoneKeys(focused || keysFocused, zen, view !== 'pv');
  const [keysModule, setKeysModule] = useState<typeof import('./phone-key-menu')>();
  const focusKeySheet = useRef(false);
  useEffect(() => { // Inspector mở ở ≥900px: bảng View lùi sang trái đúng bằng phần đè lên Inspector (đo thật, không đoán chiều rộng)
    const pop = document.querySelector<HTMLElement>('.pv-menu-view'), insp = document.querySelector<HTMLElement>('.pv-insp');
    if (!pop || !insp || menu !== 'view' || !matchMedia('(min-width: 900px)').matches) return;
    pop.style.transform = '';
    const over = pop.getBoundingClientRect().right - insp.getBoundingClientRect().left;
    if (over > 0) pop.style.transform = `translateX(${-Math.ceil(over) - 8}px)`;
  }, [menu, inspOpen]);
  usePhoneKeyEffects(phoneKeys, root, ta, composing);
  useEffect(() => {
    if (menu === 'keys' && !phoneKeys) setMenu('');
  }, [menu, phoneKeys]);
  const layers = () => {
    const t = ta.current; if (!t) return;
    if (inner.current) inner.current.style.transform = `translate(${-t.scrollLeft}px, ${-t.scrollTop}px)`;
    if (gut.current) gut.current.scrollTop = t.scrollTop;
    cancelAnimationFrame(winRaf.current);
    winRaf.current = requestAnimationFrame(updateWin);
  };
  const { editorToPreview, previewToEditor } = useScrollSync({ ta, out, view, syncOn, index, skipUntil, lineAtY, yOfLine });
  const onEdScroll = () => {
    if (zSel || sel) setZTick((n) => n + 1);
    layers(); if (!rd.isPlacing()) editorToPreview();
    const t = ta.current; if (!t) return;
    const now = performance.now();
    if (now - popT.current > 50) { popT.current = now; popChan.current?.postMessage({ t: 'scroll', line: lineAtY(t.scrollTop) } satisfies PopMsg); }
    scheduleUi();
  };

  const { canUndo, canRedo } = slots.phone && view === 'pv' ? { canUndo: false, canRedo: false } : undo.availability();
  /** Áp một sửa đổi qua lịch sử undo gốc của trình duyệt: chỉ thay đoạn khác nhau bằng `insertText`. */
  const commit = (r: Edit, replace?: ReturnType<typeof diffSpan>) => {
    const t = ta.current; if (!t || roRef.current) return;
    if (wsOnRef.current && t.readOnly) { say('THIS COPY IS READ-ONLY HERE'); return; }
    const old = t.value;
    inCommit.current = true;
    t.focus();
    if (old !== r.text) {
      const d = replace ?? diffSpan(old, r.text);
      t.setSelectionRange(d.from, d.aEnd);
      const rep = r.text.slice(d.from, d.bEnd);
      let ok = false;
      try { ok = rep === '' ? document.execCommand('delete') : document.execCommand('insertText', false, rep); } catch { /* dùng phương án dự phòng */ }
      if (!ok || t.value !== r.text) { t.value = r.text; undo.resetLog(r.text); } // gán thẳng value xoá ngăn xếp gốc: nhật ký làm lại từ đây
      lastInput.current = performance.now();
      setSrc(t.value);
    }
    t.setSelectionRange(r.start, r.end);
    inCommit.current = false;
    caret();
  };
  const linkHole = useRef<{ url: number; label: number; version: number } | null>(null);
  const apply = (fn: Fn) => {
    const t = ta.current; if (!t) return;
    const start = t.selectionStart;
    const r = fn(t.value, start, t.selectionEnd);
    linkHole.current = fn === link ? { url: r.start, label: compact && !zen ? start + 1 : r.start, version: documentVersion.current } : null;
    commit(r);
  };
  const applyTool = (id: string) => {
    const fn = TOOLS[id]?.run;
    if (fn) apply(fn);
    else if (id === 'toc') apply((t, s, e) => toc(t, s, e, heads)); // dùng id đúng như bản xem dựng
  };
  const menuRange = useRef<{ version: number; text: string; start: number; end: number; direction: HTMLTextAreaElement['selectionDirection'] } | null>(null);
  const saveMenuRange = (t: HTMLTextAreaElement) => {
    menuRange.current = { version: documentVersion.current, text: t.value, start: t.selectionStart, end: t.selectionEnd, direction: t.selectionDirection };
  };
  const restoreMenuRange = (t: HTMLTextAreaElement | null, focus: boolean) => {
    const range = menuRange.current;
    menuRange.current = null;
    if (!range || !t || range.version !== documentVersion.current) return false;
    if (document.activeElement === t) return true;
    if (range.text !== t.value) return false;
    if (focus) t.focus({ preventScroll: true });
    t.setSelectionRange(range.start, range.end, range.direction);
    return true;
  };
  const phoneAction = (id: string, keyboard: boolean) => {
    const t = ta.current;
    if (!t || composing.current || !(t === document.activeElement || document.activeElement?.closest('.pv-keys'))) return;
    const version = documentVersion.current;
    if (id === 'more' && menu !== 'keys') {
      saveMenuRange(t);
      focusKeySheet.current = keyboard;
      setMenu('keys');
      if (!keysModule) void import('./phone-key-menu').then(setKeysModule)
        .catch(() => setMenu((m) => m === 'keys' ? '' : m));
      return;
    }
    if (menu === 'keys') {
      setMenu('');
      if (id === 'more' || !restoreMenuRange(t, true)) return;
    }
    if (id === 'read') { checkLink(true); t.blur(); chooseView('pv'); return; }
    if (id === 'done') { (document.activeElement as HTMLElement)?.blur(); return; }
    if (id === 'Find') { openFind(); return; }
    t.focus({ preventScroll: true });
    if (phoneSelection(id, t)) { caret(); return; }
    const writable = () => canEdit() && !t.readOnly;
    if (id === 'copy' || id === 'cut' || id === 'paste') {
      if (!keysModule || (id !== 'copy' && !writable())) return;
      const { value: text, selectionStart: start, selectionEnd: end, selectionDirection: direction } = t;
      if (id !== 'paste' && start === end) return;
      const tab = tabsRef.current.activeId, epoch = compositionEpoch.current;
      const valid = () => ta.current === t && t === document.activeElement && tabsRef.current.activeId === tab &&
        documentVersion.current === version && t.value === text && t.selectionStart === start && t.selectionEnd === end &&
        t.selectionDirection === direction && !composing.current && compositionEpoch.current === epoch &&
        (id === 'copy' || writable());
      void keysModule.phoneClipboard(id, text.slice(start, end), valid, (insert) => {
        const at = start + insert.length;
        commit({ text: text.slice(0, start) + insert + text.slice(end), start: at, end: at },
          { from: start, aEnd: end, bEnd: at });
      }, say);
      return;
    }
    if (!writable()) return;
    if (id === 'Undo' || id === 'Redo') { undo.stepHistory(id === 'Redo'); return; }
    const { value, selectionStart: start, selectionEnd: end } = t;
    if (id === 'Indent' || id === 'Outdent') {
      const edit = indentLines(value, start, end, id === 'Indent' ? 1 : -1, true);
      if (edit) commit(edit);
    } else if (id === 'Tab') {
      if (checkLink(false, false)) return;
      commit(moveCell(value, start, 1) ?? indentLines(value, start, end, 1) ??
        { text: value.slice(0, start) + '  ' + value.slice(end), start: start + 2, end: start + 2 });
    } else if (id.startsWith('transform-')) runTransform(id.slice(10) as TransformId);
    else applyTool(id);
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Gõ tên miền trần (example.com) đè lên placeholder `https://` thì thêm `https://` khi con trỏ rời ô URL (hoặc ô soạn mất focus), thay vì âm thầm bỏ nó. Không sửa giữa chừng: gõ "http://…" từng ký tự không được bị chen `https://` vào. */
  const checkLink = (force = false, backwards?: boolean): boolean => {
    const t = ta.current, hole = linkHole.current;
    if (!hole || !t || inCommit.current || (compact && composing.current)) return false;
    const v = t.value, c = t.selectionStart;
    const { url, label, version } = hole;
    const hasLabel = label !== url;
    const h = hasLabel ? v.indexOf('](', label) + 2 : url;
    const close = v.indexOf(')', h);
    if (hasLabel && (version !== documentVersion.current || v[label - 1] !== '[' || v.slice(label, h - 2).includes('\n'))) { linkHole.current = null; return false; }
    if (v.slice(h - 2, h) !== '](' || close < 0) { linkHole.current = null; return false; } // ô URL đã bị phá
    if (backwards !== undefined) {
      if (!hasLabel) return false;
      if (c >= h && c <= close) t.setSelectionRange(backwards ? label : close + 1, backwards ? h - 2 : close + 1);
      else if (!backwards && c >= label && c <= h - 2) t.setSelectionRange(h, close);
      else return false;
      caret();
      return true;
    }
    if (!force && c >= label && c <= close) return false;
    linkHole.current = null;
    const typed = v.slice(h, close);
    if (!typed || /^(?:[a-z][a-z0-9+.-]*:|[#/?.])/i.test(typed)) return false; // trống, đã có scheme, hoặc neo/đường dẫn tương đối
    const pos = c > close ? c + 'https://'.length : c;
    commit({ text: v.slice(0, h) + 'https://' + typed + v.slice(close), start: pos, end: pos });
    return false;
  };
  function caret() {
    const t = ta.current; if (!t || inCommit.current) return;
    if (linkHole.current !== null) checkLink();
    if (zrRef.current && !zenEnter.current) return; // mặt Read của Zen: ô soạn ẩn, blur/selectionchange (WebKit đặt lại vùng chọn về 0) không được ghi đè vị trí con trỏ đã lưu
    const p = t.selectionStart;
    const before = t.value.slice(0, p);
    const ln = lineOf(t.value, p);
    const col = p - before.lastIndexOf('\n');
    savedSel.current = { s: p, e: t.selectionEnd };
    setPos((o) => (o.ln === ln && o.col === col ? o : { ln, col }));
    const se = t.selectionEnd;
    setZSel((o) => (zen && se !== p ? (o && o.s === p && o.e === se ? o : { s: p, e: se }) : o === null ? o : null));
    setSel((o) => (!zen && se !== p ? (o && o.s === p && o.e === se ? o : { s: p, e: se }) : o === null ? o : null));
    if (zen) {
      // typewriter theo dải: chỉ cuộn khi con trỏ rời vùng giữa (38–62% khung), cuộn mượt; lúc mới vào zen thì đặt thẳng vào giữa
      const y = caretY(t, p), vh = t.clientHeight, mode = twRef.current;
      const f = mode === 'third' ? 0.36 : 0.5; // Center: giữa khung; Third: 1/3 trên; Free: không tự cuộn (trừ lúc vừa vào zen)
      if (zenEnter.current || (mode !== 'free' && (y < t.scrollTop + vh * (f - 0.12) || y > t.scrollTop + vh * (f + 0.12)))) {
        t.scrollTo({ top: Math.max(0, y - vh * f), behavior: zenEnter.current || reduced() ? 'auto' : 'smooth' });
      }
    }
  }

  const { slashItems, pickSlash, syncSlash, onSuggestionKeyDown } = useEditorSuggestions({ ta, slash, slashRef, setSlash, heads, src, assetList, commit });

  const onKeyDown = createEditorKeyDown({
    onUndoKeyDown: (ev) => {
      if (undoBar === CLEAR_NOTICE && ta.current?.value === '' && canEdit()
        && !ev.defaultPrevented && !ev.isComposing && !ev.shiftKey && !ev.altKey
        && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        undoReplace();
      } else undo.onKeyDown(ev);
    },
    onSuggestionKeyDown, commit, applyTool, revealSel, present, plainNext, pairOn, tabToKeys: compact && !zen,
    tabLink: (backwards) => checkLink(false, backwards),
  });
  const { insertImages, onPaste } = useEditorPaste({
    ta, plainNext, documentVersion, canWrite: canEdit, commit, say, refreshAssets,
    beforeNativePaste: (text) => {
      if (!wrapped || wrapPref !== null || zen) return;
      const t = ta.current;
      if (!t) return;
      let lines = 1;
      for (let i = t.value.indexOf('\n'); i !== -1; i = t.value.indexOf('\n', i + 1)) lines++;
      const removed = t.value.slice(t.selectionStart, t.selectionEnd).split('\n').length;
      const remaining = AUTO_WRAP_LIMIT - lines + removed - 1;
      if (text.length <= remaining) return;
      let offset = -1;
      for (let i = 0; i <= remaining; i++) {
        offset = text.indexOf('\n', offset + 1);
        if (offset < 0) return;
      }
      // Trình duyệt bố trí textarea ngay khi chèn. Chọn cửa sổ trước native paste;
      // frame kế đọc lại số dòng thực (cả khi một listener khác huỷ paste).
      setLargePaste(true);
      requestAnimationFrame(() => setLargePaste(false));
    },
  });

  const goToLine = (line: number, center = 0.35, focus = true) => {
    const t = ta.current; if (!t) return;
    const off = lineStart(line);
    skipUntil.current = performance.now() + 250;
    if (focus) t.focus();
    t.setSelectionRange(off, off);
    t.scrollTop = Math.max(0, yOfLine(line) - t.clientHeight * center);
    layers(); caret();
  };

  /** Cuộn ô soạn cho vùng chọn hiện ra (sau Ctrl/⌘+D nhảy tới lần xuất hiện ở xa). */
  function revealSel() {
    const t = ta.current; if (!t) return;
    const top = zen ? caretY(t, t.selectionStart) - lh / 2 : yOfLine(lineOf(t.value, t.selectionStart));
    if (top < t.scrollTop + lh || top > t.scrollTop + t.clientHeight - 2 * lh) t.scrollTop = Math.max(0, top - t.clientHeight * 0.35);
    layers();
  }
  const pendingPresent = useRef<boolean | null>(null);
  useEffect(() => {
    if (busy || !slides || !pendingPresent.current) return;
    pendingPresent.current = null;
    const t = ta.current;
    const start = slideAtLine(splitSlides(html), t ? lineOf(t.value, t.selectionStart) : pos.ln);
    setSlides((sl) => (sl && sl.start !== start ? { start, k: Date.now() } : sl));
  }, [busy, html, !!slides]);
  /** Trình chiếu từ đầu, hoặc từ slide chứa dòng đang soạn. */
  const slidesOpener = useRef<HTMLElement | null>(null);
  const closeSlides = (restore = true) => {
    pendingPresent.current = null; setSlides(null);
    const opener = slidesOpener.current; slidesOpener.current = null;
    if (restore) requestAnimationFrame(() => {
      if (!nativeLayer() && opener?.getClientRects().length && opener !== document.body) opener.focus({ preventScroll: true });
    });
  };
  function present(here: boolean, opener = document.activeElement as HTMLElement | null) {
    setMenu(''); setSlash(null);
    const t = ta.current; // đọc thẳng từ ô soạn: Ln/Col (pos) cập nhật qua selectionchange nên có thể trễ một nhịp
    const start = here ? slideAtLine(splitSlides(html), t ? lineOf(t.value, t.selectionStart) : pos.ln) : 0;
    const mount = () => {
      slidesOpener.current = opener;
      wantAllMermaid(); // slide cần đủ sơ đồ
      pendingPresent.current = here && busy; // tính lại slide bắt đầu nếu HTML chưa cập nhật
      setSlides({ start, k: Date.now() });
    };
    if (StudioSlides) mount();
    else loadLayer(import('./StudioSlides'), (m) => { setStudioSlides(() => m.StudioSlides); mount(); },
      () => say('COULD NOT LOAD PRESENT · TRY AGAIN'));
  }
  /** Ctrl/⌘+click lên liên kết trong ô soạn: `#anchor` nhảy tới heading, URL mở tab mới, `.md` tương đối mở trong studio. */
  const followLink = (p: number) => {
    const t = ta.current; if (!t) return false;
    const hit = linkAt(t.value, p);
    if (!hit) return false;
    if (hit.kind === 'anchor') {
      const h = heads.find((x) => x.id === hit.id);
      if (h) goToLine(h.line); else say(`NO HEADING #${hit.id}`);
    } else if (hit.kind === 'url') window.open(hit.url, '_blank', 'noopener,noreferrer');
    else {
      const b = baseRef.current;
      const r = b ? resolveLink(hit.href, b) : null;
      if (!r) say('NO SOURCE URL · use File, Open URL');
      else if (r.md) void openRemote(r.md, { push: true, inPlace: true });
      else window.open(r.href, '_blank', 'noopener,noreferrer');
    }
    return true;
  };
  const onEdClick = (ev: MouseEvent) => {
    undo.breakRun();
    caret();
    setSlash(null);
    const t = ta.current;
    if (t && (ev.metaKey || ev.ctrlKey) && followLink(t.selectionStart)) ev.preventDefault(); // WebKit có thể chọn cả từ khi ⌘+click: chỉ cần vị trí đầu
  };

  // ---- bản xem ----
  function trackActive() {
    if (sectionNav && SectionNav) return;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const o = out.current, d = doc.current; if (!o || !d) return;
      const base = o.getBoundingClientRect().top + 24 + 2; // +2: WebKit làm tròn scrollTop nên heading vừa nhảy tới có thể lệch ~1px dưới vạch 24px (scroll-margin-top)
      let cur = '';
      const hs = d.querySelectorAll<HTMLElement>('h1,[data-h1],h2,h3,h4,h5,h6');
      for (const h of hs) { if (h.getBoundingClientRect().top <= base) cur = h.id; else break; }
      if (hs.length && o.scrollTop > 0 && o.scrollTop + o.clientHeight >= o.scrollHeight - 2) cur = hs[hs.length - 1]!.id; // chạm đáy: mục cuối là mục hiện tại dù nó ngắn tới mức không lên được tới đỉnh
      setActive(cur);
    });
  }
  const onPvScroll = () => { trackActive(); if (!rd.isPlacing()) previewToEditor(); rd.onScroll(); };
  const openPreviewImage = (el: HTMLImageElement) => {
    resetFind();
    loadLayer(import('./ImageLightbox'), (m) => m.openLightbox(el, doc.current));
  };
  const jumpTo = (h: Head) => {
    const o = out.current, el = doc.current?.querySelector<HTMLElement>('#' + CSS.escape(h.id)); if (!o || !el) return;
    skipUntil.current = performance.now() + 500;
    rd.jump(el, true);
    if (view === 'split' && h.line) goToLine(h.line);
    clearFilter();
    return el;
  };
  const focusInspHeading = () => {
    const heading = inspHeading.current;
    inspHeading.current = undefined;
    if (!heading?.isConnected) return false;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    return true;
  };
  /** Chọn một mục của Outline: Edit đưa con trỏ tới dòng, các chế độ khác cuộn bản xem. Dưới 900px Inspector phủ lên nội dung nên đóng nó để thấy chỗ vừa nhảy tới. */
  const pickHead = (h: Head) => {
    if (view === 'src') { goFromInspector(h.line); clearFilter(); }
    else {
      if (inspCover) toggleInsp();
      const heading = jumpTo(h);
      if (inspCover && view === 'pv' && heading) {
        inspHeading.current = heading;
        if (!slots.phone) requestAnimationFrame(focusInspHeading);
      }
    }
  };
  const goFromInspector = (line?: number) => {
    const focus = () => { if (line === undefined) backToEditor(); else goToLine(line); };
    if (!inspCover) { focus(); return; }
    toggleInsp();
    if (line !== undefined) setView('src');
    setTimeout(focus, 0); // chờ ô soạn hết inert
  };

  const { clearFilter, openFilter, restoreMovedFocus, render: renderOutline } = useOutline(outlineHeads, active, InspC, inspOpen, inspTab);
  function openRail() {
    if (!inspAvail) return; // Zen có cột mục lục riêng (ZenCards)
    openFilter(() => openInspTab('outline'));
  }

  // đóng menu (Esc, chạm ra ngoài, chọn mục) mà focus rơi về body thì trả về nút đã mở nó: người dùng bàn phím/trình đọc màn hình không mất vị trí
  const menuOpener = useRef<HTMLElement | null>(null);
  function layerInvoker() {
    const active = document.activeElement as HTMLElement | null;
    return active?.closest('.pv-menu') ? menuOpener.current : active;
  }
  function restoreLayerFocus(opener: HTMLElement | null | undefined) {
    (opener !== document.body && opener?.getClientRects().length ? opener : ta.current)?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const h = (ev: Event) => { const b = (ev.target as HTMLElement | null)?.closest<HTMLElement>('.pv-menuwrap > button[aria-haspopup]'); if (b) menuOpener.current = b; };
    document.addEventListener('click', h, true);
    return () => document.removeEventListener('click', h, true);
  }, []);
  const prevMenu = useRef('');
  useLayoutEffect(() => {
    const was = prevMenu.current; prevMenu.current = menu;
    if (!menu) {
      if (was === 'keys' && restoreMenuRange(ta.current, false)) {
        root.current?.querySelector<HTMLButtonElement>('.pv-keys-more > button')?.focus({ preventScroll: true });
      }
      if (was && document.activeElement === document.body) menuOpener.current?.focus({ preventScroll: true });
      return;
    }
    const panel = document.querySelector<HTMLElement>(`.pv-menu-${menu === 'export' ? 'exp' : menu}`);
    if (!panel) return;
    const trigger = panel.previousElementSibling as HTMLElement | null;
    if (trigger?.offsetWidth) menuOpener.current = trigger;
    const items = () => Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), a[href], summary')).filter((b) => b.offsetWidth);
    if (menu !== 'keys' || focusKeySheet.current) items()[0]?.focus({ preventScroll: true });
    const tab = (ev: KeyboardEvent) => {
      if (ev.key !== 'Tab') return;
      const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
      ev.preventDefault();
      all[at < 0 ? (ev.shiftKey ? all.length - 1 : 0) : (at + (ev.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    };
    document.addEventListener('keydown', tab, true);
    return () => document.removeEventListener('keydown', tab, true);
  }, [menu, slots, keysModule]);

  // ---- zen ----
  const zenHomeOffset = useRef<number | null>(null);
  const warmZen = () => {
    zenCardsLoad.current ??= import('./ZenCards').then((m) => setZenCards(() => m.default)).catch(() => {
      zenCardsLoad.current = null;
      if (act.current.zen) say('COULD NOT LOAD ZEN CONTROLS');
    });
  };
  const copyZen = (kind: ZCopyKind) => {
    const session = zenStart.current, t = ta.current;
    // Bắt đầu chép trong chính keydown/click để giữ user activation, kể cả khi chrome Zen còn đang nạp.
    const result = kind === 'sel' ? copyText(t ? t.value.slice(t.selectionStart, t.selectionEnd) : '')
      : kind === 'md' ? copyText(srcRef.current)
      : kind === 'plain' ? copyText(htmlToPlain(cleanHtml(html)))
      : copyRich(fullHtml().then((x) => inlineAssets(cleanHtml(x))), srcRef.current);
    void result.then((ok) => {
      if (!ok || !act.current.zen || session !== zenStart.current) return;
      setZCopied(kind); clearTimeout(zCopyTimer.current);
      zCopyTimer.current = window.setTimeout(() => setZCopied(''), 1600);
    }).catch(() => say('COPY FAILED'));
  };
  const zenKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey) return false;
    if (e.altKey && !e.shiftKey && e.code === 'KeyC') {
      const t = ta.current;
      e.preventDefault(); copyZen(!zr && t && t.selectionStart !== t.selectionEnd ? 'sel' : zp.copy);
      return true;
    }
    if (e.altKey && !e.shiftKey && e.code === 'KeyH') {
      e.preventDefault(); zChromeToggled.current = true;
      setZp((p) => ({ ...p, chrome: CHROMES[(CHROMES.indexOf(p.chrome) + 1) % CHROMES.length]! }));
      return true;
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!(e.altKey ? e.code === 'KeyV' : !typing && e.key === 'v')) return false;
    e.preventDefault(); setZr((r) => !r);
    return true;
  };
  const toggleZen = () => {
    const rootEl = document.documentElement;
    if (zen) {
      const dw = st.words - zenStart.current.w, mins = Math.round((Date.now() - zenStart.current.t) / 60000);
      if (dw !== 0 || mins >= 1) say(`Zen session: ${dw >= 0 ? '+' : ''}${dw} words · ${mins} min`);
      setZr(false);
      rootEl.removeAttribute('data-focus'); setZen(false); setView(prevView.current);
      setTimeout(() => {
        const t = ta.current; if (!t) return;
        if (!zr) { t.scrollTop = Math.max(0, yOfLine(lineOf(t.value, savedSel.current.s) + 0.5) - t.clientHeight / 2); updateWin(); } // thoát từ mặt Read: ô soạn đã được đưa tới chỗ đang đọc (useReadingPlace)
        if (out.current && (document.activeElement === out.current || !document.activeElement || document.activeElement === document.body)) { // mặt Đọc của Zen để focus ở bản xem: thoát ra thì trả về ô soạn (hoặc bỏ focus ở Read) để vòng focus không hiện thành một vạch lạ ở mép trên
          if (prevView.current === 'pv') out.current.blur(); else t.focus({ preventScroll: true });
        }
      }, 0);
      return;
    }
    warmZen();
    zenHomeOffset.current = root.current?.closest('.home-tool') ? scrollY : null;
    zChromeToggled.current = false; setZCopied('');
    prevView.current = view; prevTop.current = ta.current?.scrollTop ?? 0;
    zenStart.current = { w: st.words, t: Date.now(), chrome: zp.chrome }; setZr(view !== 'src'); setZMenu(false); setZSel(null); // Zen mở đúng mặt đang dùng: Edit vào Write, Read/Split vào Read; Alt+V hay nút Write/Read để đổi
    setView('src'); setZen(true); setMenu('');
    rootEl.setAttribute('data-focus', '1');
  };
  useLayoutEffect(() => {
    const top = zenHomeOffset.current;
    if (!zen || top === null) return;
    const href = location.href;
    let frame = 0;
    // Chromium mobile có thể dời scrollY khi viewport xoay dù About vẫn giữ chiều cao.
    const restore = () => {
      if (href === location.href && scrollY !== top) window.scrollTo({ top, behavior: 'instant' });
    };
    restore();
    const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(restore); };
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      restore();
      // Sau khi rời fixed layout, Chromium có thể áp lại scroll anchor ở khung kế.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!document.documentElement.hasAttribute('data-focus')) restore();
      }));
    };
  }, [zen]);
  // giữ chỗ khi chuyển Write ↔ Read, nhớ vị trí đọc theo tab, tiến độ ở Read (useReadingPlace.ts; đặt TRƯỚC effect của zen: nó đặt lại con trỏ/savedSel mà effect đó dùng)
  const rd = useReadingPlace(() => ({
    out: out.current, doc: doc.current, view, zen, zr, documentVersion: documentVersion.current, previewReady: !busy && !pvStale && domHtml !== undefined, src, html, pvStale, tabId: tabsS.activeId, words: st.words,
    persist: canWrite.current && !roRef.current && !wsOnRef.current && !wsBusyRef.current, syncOn,
    caretLine: (zenRead) => { const t = ta.current; return t ? lineOf(t.value, zenRead ? savedSel.current.s : t.selectionStart) : 1; },
    placeCaret: (line) => goToLine(line, 0.35, false),
    scrollEditor: (line) => { const t = ta.current; if (!t) return; t.scrollTop = Math.max(0, yOfLine(line) - t.clientHeight * 0.35); layers(); },
    syncPreview: editorToPreview,
  }));
  // Preview size (Read, Split) và phím +/- ở Read / Zen Read; Zen Read đổi Size của menu Zen (usePreviewSize.ts). Sau useReadingPlace vì cần rd.hold.
  const psz = usePreviewSize(() => ({ out: out.current, doc: doc.current, read: view === 'pv' && !zen, zread: zen && zr, zsize: zp.size, setZsize: (size) => setZp((p) => ({ ...p, size })), hold: rd.hold }));
  // highlight + ghi chú ở bản xem (ReadNotes.tsx, nạp lười: có vùng chọn trong bản xem, tab có cờ KEYS.mdNoted, tab Notes, Palette); nhảy tới ghi chú qua rd.hold
  const { NtL, notes } = useReadNotes(() => import('./ReadNotes'), () => ({
    out: out.current, doc: doc.current, tab: tabsS.activeId, read: zen ? zr : view === 'pv',
    rw: canWrite.current && !roRef.current, off: wsOnRef.current || wsBusyRef.current, hold: rd.hold,
    at: (y) => anchorAt(measureRows(doc.current!, out.current!), y), goto: (l) => goToLine(l, 0.35, false),
    closeInsp: () => { if (inspOpen) toggleInsp(); }, claimLayer: resetFind,
  }), tabsS.activeId, view, zen, zr);
  // vào zen: đợi bố cục zen (cột hẹp, xuống dòng mềm) áp xong rồi mới đặt con trỏ và căn giữa, nếu không y đo theo bề rộng cũ
  useEffect(() => {
    if (!zen) return;
    const t = ta.current; if (!t) return;
    if (zr) {
      // mặt ĐỌC: bỏ focus khỏi ô soạn (để phím không rơi vào ô ẩn) và focus bản xem; việc cuộn tới chỗ đang viết do useReadingPlace làm (layout effect, trước khi vẽ)
      t.blur();
      out.current?.focus({ preventScroll: true });
      return;
    }
    zenEnter.current = true;
    t.focus({ preventScroll: true }); t.setSelectionRange(savedSel.current.s, savedSel.current.e); caret(); layers();
    zenEnter.current = false;
    // từ mặt Read quay về Write, ô soạn vừa hiện lại: WebKit chưa có bố cục ở lần đo đầu và không bắn sự kiện scroll khi khôi phục vị trí cuộn, nên căn giữa lại sau một khung hình và kéo lớp tô màu theo
    const id = requestAnimationFrame(() => { zenEnter.current = true; const sel0 = savedSel.current; /* đọc lúc này, không chụp sớm: useReadingPlace có thể đã đặt con trỏ tới chỗ đang đọc (WebKit xếp khung này sau khung đặt đó) */ if (t.selectionStart !== sel0.s || t.selectionEnd !== sel0.e) t.setSelectionRange(sel0.s, sel0.e); caret(); layers(); zenEnter.current = false; });
    return () => cancelAnimationFrame(id);
  }, [zen, zr]);
  useEffect(() => { writeJson(KEYS.mdZen, zp); }, [zp]);
  // vị trí thanh công cụ nổi: phía trên dòng đầu của vùng bôi đen, căn giữa theo vùng chọn (nhiều dòng thì giữa cột chữ)
  useEffect(() => {
    const t = ta.current;
    if (!zen || zr || !zSel || !t) { setZSelPos(null); return; }
    const r = t.getBoundingClientRect(), a = caretBox(t, zSel.s), b = caretBox(t, zSel.e);
    const top = r.top + a.top - t.scrollTop, bottom = r.top + b.top + b.h - t.scrollTop;
    const left = r.left + (Math.abs(a.top - b.top) < 2 ? (a.x + b.x) / 2 : r.width / 2);
    setZSelPos(bottom < 0 || top > innerHeight ? null : { left, top, bottom }); // vùng chọn cuộn khỏi màn hình thì ẩn
  }, [zen, zr, zSel, zTick, src, zp.face]);
  const chooseView = (v: View) => { if (zen) { document.documentElement.removeAttribute('data-focus'); setZen(false); } setView(v); };

  // ---- tài liệu: thay thế (có chỗ lui), file trên máy, chia sẻ ----
  function pruneTabReadingData(ids: ReadonlySet<string>) {
    rd.prune(ids); // vị trí đọc của tab gỡ hẳn (và mồ côi, lần đầu)
    // Highlight và ghi chú: chỉ nạp kho khi cờ có id đã gỡ.
    try {
      const noted = JSON.parse(readString(KEYS.mdNoted) ?? '[]') as string[];
      if (noted.some((id) => !ids.has(id))) void import('../../lib/studio/notes/store').then((m) => m.pruneNotes(ids));
    } catch { /* cờ hỏng */ }
  }
  // lưu nền (gộp 600 ms) và khi ẩn trang; đổi/đóng/mở tab thì lưu ngay (xem persistTabs ở switchTab, closeTabAt, load)
  useEffect(() => {
    if (wsOnRef.current || wsBusyRef.current || ro) return;
    const flush = () => {
      if (!canPersistTabs()) return;
      const s = updateTab(tabsRef.current, tabsRef.current.activeId, capture()); tabsRef.current = s;
      persistTabs(s);
      undo.saveActive(s.activeId, srcRef);
    };
    flushNow.current = flush;
    return listenForTabSave(flush);
  }, [src, custom, saved, baseline, base, tabsS, ro, view, zen]);
  useEffect(() => {
    if (!restoringTab.current) return;
    const id = tabsRef.current.activeId;
    let live = true;
    void loadTabRecord(id).catch(() => undefined).then((record) => {
      if (!live) return;
      restoringTab.current = false;
      const state = tabsRef.current;
      if (!documentVersion.current && record && state.activeId === id) {
        if (getActive(state).hasFile) setSaved(record.savedFile);
        if (record.base && record.base === baseRef.current) setBaseline(record.baseline);
        if (record.text === srcRef.current) {
          setTabs({ ...state, tabs: state.tabs.map((tab) => tab.id === id ? { ...tab, updatedAt: record.updatedAt } : tab) });
          return;
        }
      }
      setTabs({ ...state });
    });
    return () => { live = false; };
  }, []);
  const [tabsHydrated, setTabsHydrated] = useState(false);
  useEffect(() => hydrateBackground(tabsRef, setTabs, () => setTabsHydrated(true)), []); // nạp nền các tab không chọn
  /** Trạng thái tài liệu đang chọn, để cất vào tab trước khi rời. */
  const capture = (): Partial<Tab> => {
    const e = ta.current;
    return { text: srcRef.current, name: customRef.current, baseline: baselineRef.current, savedFile: savedRef.current, base: baseRef.current, hasFile: savedRef.current !== null, sel: { s: e?.selectionStart ?? 0, e: e?.selectionEnd ?? 0 }, top: e?.scrollTop ?? 0, view: uiRef.current.zen ? prevView.current : uiRef.current.view };
  };
  const setTabs = (s: TabsState) => { tabsRef.current = s; setHistoryDoc(s.activeId); setTabsS(s); };
  setHistoryDoc(tabsRef.current.activeId);
  useLayoutEffect(() => { undo.restore(tabsRef.current.activeId, srcRef); }, []); // nạp ngay khi ô soạn xuất hiện để giữ được phím Ctrl+Z đầu tiên
  useEffect(() => { undo.syncValue(); }, [src]); // giá trị ô soạn đổi ngoài input: làm lại nhật ký
  const saveCurrentTab = () => (roRef.current ? tabsRef.current : updateTab(tabsRef.current, tabsRef.current.activeId, capture())); // chỉ đọc: không có gì thay đổi để cất
  /** Nạp một tab vào CÙNG ô soạn (undo, tác giả, vị trí đều làm lại như khi mở tài liệu khác). */
  const applyTab = (t: Tab, history: Parameters<typeof undo.bind>[2] = false) => {
    const text = t.text;
    if (text === null) return;
    setUndoBar(null);
    documentVersion.current++;
    resetFind();
    setFind((f) => ({ ...f, q: '', r: '', idx: 0 }));
    setExtBlocked(false);
    fh.current = handles.current.get(t.id) ?? null;
    setBase(t.base); setSaved(savedRef.current = t.savedFile); setBaseline(baselineRef.current = t.hasFile || (t.base && isPhoneWidth()) ? t.baseline : t.baseline || text);
    auth.current?.mark('import');
    const s = Math.min(t.sel.s, text.length), e = Math.min(t.sel.e, text.length);
    const before = text.slice(0, s), nl = before.lastIndexOf('\n');
    setPos({ ln: before.split('\n').length, col: s - nl });
    setPvStale(true);
    setSrc(srcRef.current = text);
    if (ta.current) { ta.current.value = text; ta.current.setSelectionRange(s, e); ta.current.scrollTop = t.top; }
    undo.bind(t.id, text, history);
    setCustom(customRef.current = t.name);
    openDetails.current.clear(); // details đã mở thuộc về tài liệu trước
    if (t.view && !uiRef.current.zen && (t.view !== 'split' || matchMedia('(min-width: 960px)').matches)) setView(t.view); // mỗi tab nhớ chế độ Edit/Split/Read của nó
    wPrev.current = stats(text).words; // đổi tab không tính là số chữ vừa viết
    if (canWrite.current) { if (t.name) writeString(KEYS.mdName, t.name); else removeKey(KEYS.mdName); }
    if (!wsOnRef.current && !wsBusyRef.current && canWrite.current) { writeString(KEYS.mdTabId, t.id); writeString(KEYS.md, text); } // gương: bản cũ (rollback) mở đúng tài liệu này
  };
  const switchTab = (id: string, ready?: () => void) => {
    if (wsOnRef.current || wsBusyRef.current) return;
    const selection = ++tabSelection.current, version = documentVersion.current;
    if (id === tabsRef.current.activeId) { ready?.(); return; }
    const target = tabsRef.current.tabs.find((t) => t.id === id); if (!target) return;
    resetFind();
    withText(target, (t) => {
      if (selection !== tabSelection.current || version !== documentVersion.current || wsOnRef.current || wsBusyRef.current) return;
      const current = saveCurrentTab();
      const latest = current.tabs.find((tab) => tab.id === id); if (!latest) return;
      const loaded = latest.text === null ? { ...t, name: latest.name } : latest;
      const s = activate({ ...current, tabs: current.tabs.map((tab) => tab === latest ? loaded : tab) }, id);
      setTabs(s); persistTabs(s); // chọn tab mới khi đã nạp xong, lưu ngay tab vừa rời
      applyTab(loaded); ready?.();
      if (isPhoneWidth()) sayOpened(loaded.text ?? '', loaded.name);
    });
  };
  const closeTabAt = (id: string) => {
    if (wsOnRef.current || wsBusyRef.current || readOnlyHere()) return;
    const was = id === tabsRef.current.activeId, version = documentVersion.current;
    const finish = (loaded?: Tab) => {
      if (wsOnRef.current || wsBusyRef.current || !canEdit()) return;
      const current = saveCurrentTab();
      const gone = current.tabs.find((tab) => tab.id === id);
      if (!gone || was !== (current.activeId === id) || (was && documentVersion.current !== version)) return;
      let s = closeTabIn(current, id);
      if (was) {
        const next = getActive(s);
        if (next.text === null) {
          if (loaded?.id !== next.id) { withText(next, finish); return; }
          s = { ...s, tabs: s.tabs.map((tab) => tab === next ? { ...loaded, name: next.name } : tab) };
        }
      }
      setTabs(s); persistTabs(s); handles.current.delete(id);
      const label = tabItems.find((t) => t.id === id)?.label ?? gone.name;
      if (!isPristine(gone)) setTabToast({ message: `Closed ${label || 'the document'}` });
      if (was) applyTab(getActive(s));
    };
    finish(); // đóng tab đang chọn: nạp đúng tab kế bên rồi mới đóng
  };
  /** Đóng nhiều tab một lượt (Close others / Close tabs to the right); `keep` là tab sẽ còn lại hoặc vẫn đang chọn. */
  const closeMany = (ids: string[], keep: string) => {
    if (wsOnRef.current || readOnlyHere() || !ids.length) return;
    const target = tabsRef.current.tabs.find((t) => t.id === keep);
    if (!target) return;
    const finish = (loaded: Tab) => {
      if (wsOnRef.current || readOnlyHere()) return;
      let s = saveCurrentTab();
      const kept = s.tabs.find((t) => t.id === keep);
      if (!kept) return;
      const closing = ids.filter((id) => s.tabs.some((t) => t.id === id));
      if (!closing.length) return;
      const switchToKept = closing.includes(s.activeId);
      // Đọc IndexedDB có thể chậm. Dùng nội dung và danh sách tab mới nhất khi áp dụng.
      const ready = kept.text === null ? { ...loaded, name: kept.name } : kept;
      if (switchToKept && ready.text === null) return;
      for (const id of closing) { s = closeTabIn(s, id); handles.current.delete(id); }
      if (switchToKept) s = activate(s, keep);
      setTabs(s); persistTabs(s);
      setTabToast({ message: `Closed ${closing.length} ${closing.length === 1 ? 'tab' : 'tabs'}`, multiple: closing.length > 1 });
      if (switchToKept) applyTab(ready);
    };
    if (ids.includes(tabsRef.current.activeId)) withText(target, finish); else finish(target);
  };
  const duplicateTab = (id: string) => {
    if (wsOnRef.current || readOnlyHere()) return;
    const cur = saveCurrentTab(), t = cur.tabs.find((x) => x.id === id); if (!t) return;
    const label = tabItems.find((x) => x.id === id)?.label ?? 'document.md';
    const copy = label.replace(/(\.[^./]*)?$/, ' copy$1');
    withText(t, (src0) => {
      if (wsOnRef.current || !canEdit() || !tabsRef.current.tabs.some((tab) => tab.id === id)) return;
      const r = openTabIn(saveCurrentTab(), { text: src0.text ?? '', name: copy, baseline: src0.text ?? '', base: src0.base, savedFile: null, hasFile: false });
      if (r.id === null) { say(`TOO MANY TABS (${MAX_TABS}) · CLOSE ONE FIRST`); return; }
      const placed = moveTabIn(r.state, r.id, r.state.tabs.findIndex((x) => x.id === id) + 1); // ngay sau tab gốc
      setTabs(placed); persistTabs(placed); setTabToast(null); applyTab(getActive(placed));
      if (isPhoneWidth()) sayOpened(src0.text ?? '', copy);
    });
  };
  const reopenTab = (id = tabsRef.current.closed[0]?.id) => {
    if (wsOnRef.current || readOnlyHere()) return;
    const top = tabsRef.current.closed.find((t) => t.id === id); if (!top) { say('NO CLOSED TAB TO REOPEN'); return; }
    withText(top, (t) => {
      if (wsOnRef.current || !canEdit() || !tabsRef.current.closed.some((tab) => tab.id === t.id)) return;
      const current = saveCurrentTab();
      const r = reopenClosed({ ...current, closed: current.closed.map((tab) => tab.id === t.id ? t : tab) }, t.id);
      if (r.full || r.id === null) { say(`TOO MANY TABS (${MAX_TABS}) · CLOSE ONE FIRST`); return; }
      setTabs(r.state); persistTabs(r.state); setTabToast(null); applyTab(t);
    });
  };
  const stash = (current: string) => { if (current.trim() && current !== SAMPLE) { writeString(KEYS.mdPrev, current); setHasPrev(true); void addSnapshot(current, 'replaced', ''); } };
  function load(text: string, name: string, opts: LoadDocumentOptions = {}) {
    if (!wsInternal.current && readOnlyHere()) return;
    if (wsOnRef.current && !wsInternal.current) { say('CLOSE THE COPY FIRST TO OPEN ANOTHER DOCUMENT'); return; } // nếu không, wsFlush sẽ ghi tài liệu này đè lên file đang mở của bản sao
    const clean = text.replace(/\r\n/g, '\n');
    openDetails.current.clear(); // tài liệu khác: details đã mở của bài trước không áp sang
    const nm0 = opts.name ?? opts.handle?.name;
    const original = opts.handle || (opts.file && isPhoneWidth()) ? clean : null;
    let openedFile: Tab | undefined;
    if (!opts.keepPrev && !opts.inPlace && (opts.file || clean !== srcRef.current)) { // file trùng nội dung vẫn là tài liệu riêng
      const r = openTabIn(saveCurrentTab(), { text: clean, name: nm0 ?? '', baseline: clean, savedFile: original, base: opts.base ?? null, hasFile: original !== null });
      if (r.id === null) { say(`TOO MANY TABS (${MAX_TABS}) · CLOSE ONE FIRST`); return; }
      setTabs(r.state); persistTabs(r.state); setTabToast(null);
      if (opts.file) openedFile = getActive(r.state);
    }
    if (clean !== SAMPLE && opts.snapshot !== false) void addSnapshot(clean, opts.reason ?? (opts.name || opts.handle ? 'opened' : 'loaded'), nm0 ?? '');
    if (openedFile) {
      if (opts.handle) handles.current.set(openedFile.id, opts.handle);
      else handles.current.delete(openedFile.id);
      applyTab(openedFile, true);
      if (isPhoneWidth()) { if (opts.view) chooseView(opts.view); dismissWelcome(); }
      if (isPhoneWidth()) sayOpened(clean, nm0 ?? '');
      else say(name);
      return;
    }
    documentVersion.current++;
    resetFind();
    setFind((f) => ({ ...f, q: '', r: '', idx: 0 }));
    setExtBlocked(false); // tài liệu khác: không còn là tài liệu chia sẻ
    if (!opts.keepPrev && opts.inPlace && clean !== srcRef.current) stash(srcRef.current); // thay tại chỗ (Clear, điều hướng link): cất bản cũ để Undo; dùng ref vì hàm này cũng được gọi từ hashchange (closure cũ)
    fh.current = opts.handle ?? null;
    if (!wsOnRef.current && !wsBusyRef.current) {
      if (opts.handle) handles.current.set(tabsRef.current.activeId, opts.handle);
      else handles.current.delete(tabsRef.current.activeId);
    }
    setBase(opts.base ?? null);
    setSaved(original);
    setBaseline(clean);
    if (clean !== srcRef.current) auth.current?.mark('import'); // tài liệu khác: cả văn bản là "có sẵn"
    setPos({ ln: 1, col: 1 });
    if (clean !== srcRef.current) setPvStale(true);
    wPrev.current = stats(clean).words; // nạp tài liệu không tính là số chữ vừa viết
    setSrc(clean);
    if (ta.current) { ta.current.value = clean; ta.current.scrollTop = 0; }
    undo.bind(tabsRef.current.activeId, clean, opts.keepStoredUndo ? null : true);
    const nm = opts.name ?? opts.handle?.name; // mở file (ô chọn file, kéo thả, hay File System Access) thì giữ đúng tên file
    if (wsOnRef.current || wsBusyRef.current) { setCustom(nm ?? ''); }
    else if (nm) { setCustom(nm); writeString(KEYS.mdName, nm); } else { setCustom(''); removeKey(KEYS.mdName); }
    if (isPhoneWidth() && opts.view) chooseView(opts.view);
    if (isPhoneWidth() && name === 'SAMPLE') say(SAMPLE_NOTICE);
    else if (isPhoneWidth() && !opts.inPlace && !opts.keepPrev && !name.startsWith('OPENED SHARED DOCUMENT')) sayOpened(clean, nm ?? '');
    else say(name);
  }
  const { openRemote, goHistory } = createRemoteNavigation({
    baseRef, doc, pendingHash, loadingUrl, nav, dirty, jump: rd.jump, say, load, setNavTick,
  });
  const [newAsk, setNewAsk] = useState<'' | 'new' | 'clear'>(''); // hỏi trước khi "New" hoặc "Clear" thay tài liệu đang có chữ (cùng một hộp, khác chữ)
  const [sampleBarOff, setSampleBarOff] = useState(false); // thanh "SAMPLE": "Keep this" tắt nó trong lần mở này
  const typeInto = (text: string) => commit({ text, start: text.length, end: text.length });
  const { welcomeUp, dismissWelcome, onWelcomeClick, pasteWelcome } = useWelcomeCard({
    src, zen, ta, loadSample: () => loadSample(), openFile: () => openFile(), typeInto,
    capturePasteTarget: () => {
      const id = tabsRef.current.activeId, version = documentVersion.current;
      const epoch = compositionEpoch.current, input = lastInput.current;
      return () => id === tabsRef.current.activeId && version === documentVersion.current && canEdit() &&
        !ta.current?.readOnly && ta.current?.value === '' && !composing.current &&
        compositionEpoch.current === epoch && lastInput.current === input;
    },
    pasteText: (text) => {
      const version = documentVersion.current;
      dismissWelcome();
      const enter = () => {
        if (version !== documentVersion.current || !canEdit() || ta.current?.value !== '' || ta.current.readOnly || composing.current) return;
        if (text === undefined) { backToEditor(); say('Nhấn giữ trong ô soạn rồi chọn Dán'); }
        else typeInto(text.replace(/\r\n?/g, '\n'));
      };
      if (view === 'pv') { chooseView('src'); requestAnimationFrame(enter); }
      else enter();
    },
    showEditor: () => { if (view === 'pv') { chooseView('src'); requestAnimationFrame(backToEditor); } },
  });
  const [urlDlg, setUrlDlg] = useState<string | null>(null); // thẻ "Open from URL" (thay cho prompt() gốc của trình duyệt)
  const [urlErr, setUrlErr] = useState('');
  const urlOpener = useRef<HTMLElement | null>(null);
  const openFromUrl = () => { urlOpener.current = layerInvoker(); setMenu(''); setUrlErr(''); setUrlDlg(''); };
  const closeUrl = () => { setUrlDlg(null); restoreLayerFocus(urlOpener.current); };
  const submitUrl = () => {
    const v = (urlDlg ?? '').trim();
    if (!v) { setUrlErr('Paste a link to a Markdown file.'); return; }
    const raw = toRawUrl(v);
    if (!raw) { setUrlErr('That is not a link to a Markdown file. Try github.com/owner/repo/blob/main/README.md or a raw .md URL.'); return; }
    setUrlDlg(null); setUrlErr('');
    void openRemote(raw + (v.includes('#') ? v.slice(v.indexOf('#')) : ''), { push: true });
  };
  const canBack = nav.current.i > 0, canFwd = nav.current.i >= 0 && nav.current.i < nav.current.stack.length - 1;
  const prevTitle = () => { const t = docTitle(readString(KEYS.mdPrev) ?? ''); return t.length > 26 ? t.slice(0, 25) + '…' : t; };
  const restore = () => {
    const prev = readString(KEYS.mdPrev); if (prev === null) return;
    clearTimeout(undoTimer.current); setUndoBar(null); // toast Undo của lần thay trước không còn đúng nữa
    writeString(KEYS.mdPrev, src); // đảo chỗ: bấm lần nữa để quay lại
    load(prev, 'RESTORED PREVIOUS', { keepPrev: true });
    setHasPrev(true);
  };
  useEffect(() => { // toast Undo tắt khi người dùng bắt đầu sửa tài liệu mới
    if (!undoBar) { undoBase.current = null; pasteUndo.current = undefined; return; }
    if (undoBase.current === null) { undoBase.current = src; return; }
    if (src !== undoBase.current) setUndoBar(null);
  }, [undoBar, src]);
  /** Thay tài liệu không hỏi: `load` đã cất bản cũ (Restore previous) và chụp snapshot; ở đây chỉ báo; thông báo có Undo ở lại tới khi gõ tiếp hoặc đóng. */
  const replaceDoc = (text: string, name: string, opts: Parameters<typeof load>[2], msg: string) => {
    if (wsOnRef.current && !wsInternal.current) { load(text, name, opts); return; } // `load` từ chối và tự báo; không hiện toast sai
    pasteUndo.current = undefined;
    const had = srcRef.current.trim() !== '' && srcRef.current !== SAMPLE;
    load(text, name, opts);
    clearTimeout(undoTimer.current);
    if (had && opts?.inPlace) setUndoBar(msg); else setUndoBar(null); // thông báo ở lại tới khi người dùng đóng, bấm Undo hoặc bắt đầu gõ (không còn tự tắt sau vài giây)
  };
  useEffect(() => { if (menu && matchMedia('(max-width: 899px)').matches) setUndoBar(null); }, [menu]); // bảng trượt từ đáy che toast; bản cũ vẫn ở Open ▾ → Restore previous
  useEffect(() => {
    if (menu !== 'file' && menu !== 'open' && !(welcomeUp && isPhoneWidth())) return;
    let live = true;
    void listSnapshots().then((l) => { if (live && l) setRecent(l); });
    return () => { live = false; };
  }, [menu, welcomeUp]);
  const openRecent = (snap: Snap, title: string) => {
    setMenu('');
    replaceDoc(snap.text, 'OPENED ' + title, { ...(snap.name ? { name: snap.name } : {}), reason: 'recent', snapshot: false }, `Opened ${title}`);
  };
  useEffect(() => { if (domHtml !== undefined) return focusPreviewOverflow(doc); return undefined; }, [domHtml, view, docStyle, wide]);
  useEffect(() => { if (domHtml !== undefined) return watchBrokenPreviewImages(out.current); return undefined; }, [domHtml, view]);
  const loadSample = () => { setMenu(''); replaceDoc(SAMPLE, 'SAMPLE', { snapshot: false, view: 'pv' }, 'Loaded the sample'); };
  const pasteFromClipboard = () => {
    setMenu('');
    const id = tabsRef.current.activeId;
    const version = documentVersion.current, t = ta.current, old = t?.value, input = lastInput.current;
    const current = () => canEdit() && t && !t.readOnly && t.value === old && !composing.current &&
      version === documentVersion.current && id === tabsRef.current.activeId && lastInput.current === input;
    if (!current()) return;
    void readWelcomeClipboard().then(async (text) => {
      if (!current()) return;
      if (text === undefined) { say('ALLOW CLIPBOARD ACCESS, OR PRESS CTRL/⌘+V IN THE EDITOR'); return; }
      if (!text) { say('CLIPBOARD IS EMPTY'); return; }
      if (text === old) return;
      if (old) {
        await undo.waitForRead();
        if (!current()) return;
        const tab = { ...getActive(tabsRef.current), ...capture(), text: old };
        const handle = fh.current;
        const history = undo.snapshot(old);
        load(text, 'PASTED', { inPlace: true, snapshot: false, view: 'src', keepStoredUndo: history === null });
        clearTimeout(undoTimer.current);
        undoBase.current = null;
        setUndoBar('Pasted from the clipboard');
        pasteUndo.current = { tab, handle, history, version: documentVersion.current };
        undoTimer.current = window.setTimeout(() => setUndoBar(null), 8000);
      } else {
        chooseView('src');
        requestAnimationFrame(() => { if (current()) typeInto(text.replace(/\r\n?/g, '\n')); });
      }
    });
  };
  const undoReplace = () => {
    clearTimeout(undoTimer.current);
    setUndoBar(null);
    const previous = pasteUndo.current;
    pasteUndo.current = undefined;
    if (!previous) { restore(); return; }
    const { tab, handle, history, version } = previous;
    if (version !== documentVersion.current || tab.id !== tabsRef.current.activeId || !canEdit()) return;
    writeString(KEYS.mdPrev, srcRef.current);
    setHasPrev(true);
    if (handle) handles.current.set(tab.id, handle);
    applyTab(tab, history);
    say('RESTORED PREVIOUS');
  };
  const newFromTemplate = (id: string) => {
    setMenu('');
    const t = TEMPLATES.find((x) => x.id === id); if (!t) return;
    replaceDoc(t.body(), `NEW ${t.label.toUpperCase()}`, { reason: 'template' }, `Started a ${t.label} document`);
  };
  /** Văn bản từ ngăn Changes/History đi qua commit() như mọi sửa đổi khác, nên Ctrl/⌘+Z hoàn tác được. */
  const applyFromPanel = (text: string, caret: number, msg: string, backup: boolean) => {
    if (backup) void addSnapshot(srcRef.current, 'before restore', '');
    commit({ text, start: caret, end: caret });
    say(msg);
  };
  const snapshotNow = async () => { const ok = await addSnapshot(srcRef.current, 'manual', fileName); say(ok ? 'SNAPSHOT TAKEN' : 'NOTHING NEW TO SNAPSHOT'); return ok; };
  const fileReadOnly = () => !canEdit() && readOnlyNotice();
  const { onFile, openFile, saveAs, save } = createStudioFileIO({
    file, fh, fileName, src, load: (text, label, opts) => load(text, label, { ...opts, view: 'pv', file: true }), say, readOnlyHere: fileReadOnly, setSaved, setBaseline,
    captureImport: () => {
      const version = documentVersion.current;
      return (sameDocument) => {
        if (!canEdit()) return 'READ-ONLY HERE · TAKE OVER FIRST';
        if (wsOnRef.current || wsBusyRef.current) return 'CLOSE THE COPY FIRST TO OPEN ANOTHER DOCUMENT';
        if (sameDocument && version !== documentVersion.current) return 'DOCUMENT CHANGED';
        return undefined;
      };
    },
    writeError: slots.phone ? (failed) => setFailedFile(failed ? documentVersion.current : undefined) : undefined,
    captureSave: () => {
      const tab = tabsRef.current.activeId, version = documentVersion.current;
      const read = () => ta.current?.value ?? srcRef.current;
      const text = read(), handle = fh.current;
      const sameTarget = () => canEdit() && tabsRef.current.activeId === tab && documentVersion.current === version && fh.current === handle;
      const recordAfterSwitch = () => {
        if (!handle || !canEdit() || handles.current.get(tab) !== handle) return;
        // close() đã ghi xong. Tab nguồn có thể đang ở nền hoặc đã được chọn lại.
        if (tabsRef.current.activeId === tab) {
          if (fh.current !== handle) return;
          setSaved(text);
          setBaseline(text);
        } else {
          const state = updateTab(tabsRef.current, tab, { savedFile: text, baseline: text });
          setTabs(state);
          persistTabs(state);
        }
      };
      return { text, sameTarget, current: () => sameTarget() && read() === text, recordAfterSwitch };
    },
    attachHandle: (h) => {
      fh.current = h;
      if (!wsOnRef.current && !wsBusyRef.current) {
        handles.current.set(tabsRef.current.activeId, h);
        writeString(KEYS.mdName, h.name);
      }
      setCustom(h.name);
    },
    closeMenu: () => setMenu(''),
    importExportMore: () => import('../../lib/studio/export-more'),
  });
  const shareDoc = () => (dt && !implicit ? { md: src, theme: dt.t } : { md: src }); // theme token đi theo link; CSS tuỳ ý thì không
  const share = async () => {
    const { canShare, encodeDoc } = await import('../../lib/studio/share'); // nạp lười: chỉ khi bấm hoặc khi mở link
    if (!canShare()) { say('SHARE NEEDS A NEWER BROWSER'); return; }
    const payload = await encodeDoc(shareDoc());
    const url = `${location.origin}${location.pathname}#d=${payload}`;
    if (url.length > 16000) { say(`TOO LARGE FOR A LINK (${Math.round(src.length / 1024)} KB), USE EXPORT`); return; }
    copyText(url).then((k) => k && say('COPIED SHARE LINK' + (hasAssets(src) ? ' · pasted images are not in the link' : '')));
  };
  useEffect(() => { // mở link chia sẻ (tải trang mới hoặc chỉ đổi #hash trong cùng tab): nạp vào, cất bản đang soạn vào "restore previous"
    let request = 0;
    const open = async () => {
      const id = ++request, hash = location.hash, version = documentVersion.current;
      const m = readShareHash();
      if (!m) return;
      const payload = m[2]!;
      const current = () => id === request && hash === location.hash && version === documentVersion.current;
      // Link đến từ URL; menu và Esc chỉ huỷ yêu cầu mở lớp từ UI.
      try {
        if (m[1] === 'e') {
          const { default: C } = await XD.share();
          if (!current()) return;
          const opener = layerInvoker();
          setMenu('');
          shareHashToClear.current = hash;
          showXd({ k: 'share', p: { mode: 'open', payload }, C, opener });
          return;
        }
        const { decodeDoc } = await import('../../lib/studio/share');
        const t = await decodeDoc(payload);
        if (!current()) return;
        if (t === null) { clearShareHash(); say('INVALID SHARE LINK'); return; }
        setMenu('');
        shareHashToClear.current = hash;
        pendingTheme.current = t.theme ?? null;
        setPendingShare(t.md);
      } catch {
        if (current()) say('COULD NOT LOAD SHARED LINK · RELOAD TO TRY AGAIN');
      }
    };
    void open();
    window.addEventListener('hashchange', open);
    return () => { request++; window.removeEventListener('hashchange', open); };
  }, []);
  useLayoutEffect(() => {
    if (pendingShare === null && !(xd?.k === 'share' && xd.p.mode === 'open')) return;
    if (shareHashToClear.current && shareHashToClear.current === location.hash) clearShareHash();
    shareHashToClear.current = '';
  }, [xd, pendingShare]);
  const pendingTheme = useRef<unknown>(null);
  /** Theme của người gửi chỉ áp cho lần xem này (không lưu), sau khi lọc. */
  const openShared = (t = pendingShare, th = pendingTheme.current) => { if (t === null) return; setPendingShare(null); setXd(null); load(t, th ? 'OPENED SHARED DOCUMENT · WITH THE SENDER\'S THEME' : 'OPENED SHARED DOCUMENT'); setExtBlocked(true); if (th) themeOf(th, false); };
  useDocumentAppearance(out, doc, dt, dtx, zen, zr);
  // PWA: service worker (chỉ bản build, chỉ nơi an toàn: HTTPS hay localhost). Lõi được cache khi cài; phần nạp động tải nền sau 5 giây nếu online và không tiết kiệm dữ liệu
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    window.addEventListener('online', up); window.addEventListener('offline', up);
    let warmT = 0;
    if (import.meta.env.PROD && 'serviceWorker' in navigator && isSecureContext) {
      navigator.serviceWorker.register(url('/app/sw.js'), { scope: url('/app/') }).then(async () => {
        const reg = await navigator.serviceWorker.ready;
        const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        if (navigator.onLine && !conn?.saveData) warmT = window.setTimeout(() => reg.active?.postMessage({ t: 'warm' }), 5000);
      }).catch(() => undefined);
    }
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', up); clearTimeout(warmT); };
  }, []);
  const [fileImports] = useState(() => {
    let ready!: () => void;
    const tail = new Promise<void>((resolve) => { ready = resolve; });
    return { ready, tail };
  });
  const enqueueFiles = (entries: PendingFile[]) => {
    if (!entries.length) return;
    resetFind();
    fileImports.tail = fileImports.tail.then(async () => {
      const { openLocalFiles } = await import('./studio-file-import');
      await openLocalFiles(entries, onFile, say);
    }).catch(() => say('COULD NOT OPEN FILES'));
  };
  useEffect(() => {
    // Có thể nhận file từ hệ điều hành trước khi tab và quyền ghi sẵn sàng.
    const lq = (window as Window & { launchQueue?: { setConsumer: (f: (p: { files?: FsHandle[] }) => void) => void } }).launchQueue;
    let live = true;
    lq?.setConsumer(({ files }) => { if (live && files) enqueueFiles(files); });
    return () => { live = false; };
  }, []);
  const tabsReady = tabsHydrated && !restoringTab.current && !lockPending;
  useEffect(() => { if (tabsReady) fileImports.ready(); }, [tabsReady]);
  useEffect(() => { // cảnh báo khi đóng tab với file đang sửa chưa lưu
    if (!dirty) return;
    const h = (ev: BeforeUnloadEvent) => { if (!skipUnload.current) ev.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // ---- menu ----
  const loadHtmlCss = () => htmlCss.current ??= import('../../lib/studio/export-html-css').catch(() => {
    htmlCss.current = null;
    return null;
  });
  const warmHtmlExport = () => { void loadHtmlCss(); };
  const outputHtml = () => fullHtml(!!slots.phone);
  const downloadItems = createStudioDownloadItems({
    fileName, withExt, src, base, compact: !!slots.phone, docStyle, dtx: exportDt, fullHtml: outputHtml, loadHtmlCss, say,
    // Giữ thứ tự dynamic import trong chunk Studio.
    loadExportMore: () => import('../../lib/studio/export-more'),
    loadDocx: () => Promise.all([import('../../lib/studio/docx'), import('../../lib/studio/raster')]),
  });
  const exportItems: ExportItem[] = [
    ...downloadItems,
    { group: 'Print to PDF', label: 'PDF (print)', hint: 'browser print dialog', run: () => runPrint(false) },
    { group: 'Print to PDF', label: 'PDF with contents', hint: 'adds a table of contents', run: () => runPrint(true) },
    { group: 'Print to PDF', label: 'Slides PDF', hint: 'one slide per page', run: () => runPrint('slides') },
    { group: 'Copy and share', label: 'Copy Markdown', hint: 'to clipboard', run: () => { copyText(src).then((k) => k && say('COPIED MARKDOWN')); } },
    { group: 'Copy and share', label: 'Copy HTML', hint: 'to clipboard', run: () => { void outputHtml().then((h) => inlineAssets(cleanHtml(h))).then((h) => copyText(h)).then((k) => k && say('COPIED HTML')).catch(() => say('COPY FAILED')); } },
    { group: 'Copy and share', label: 'Copy rich text', hint: 'paste into Docs or Mail', run: () => {
      const rendered = outputHtml().then((h) => inlineAssets(cleanHtml(h)));
      const copied = slots.phone ? copyRich(rendered, src) : rendered.then((h) => copyRich(h, src));
      void copied.then((k) => k && say('COPIED RICH TEXT')).catch(() => say('COPY FAILED'));
    } },
    { group: 'Copy and share', label: 'Copy share link', hint: 'document in the link', run: () => { void share(); } },
    { group: 'Copy and share', label: 'Share with password…', hint: 'encrypted link', run: () => setXd({ k: 'share', p: { mode: 'new', doc: shareDoc() } }) },
    ...(ws?.origin.kind === 'vault' ? [{ label: 'Static site (.zip)', hint: 'whole vault', run: siteDialog }] : [{ label: 'Publish a vault as a site…', hint: 'pick a folder', run: () => openVault(true) }]),
  ];
  function runPrint(mode: boolean | 'slides') {
    const version = documentVersion.current, id = tabsRef.current.activeId;
    const valid = slots.phone ? () => documentVersion.current === version && tabsRef.current.activeId === id && srcRef.current === src : undefined;
    void Promise.all([outputHtml(), import('./studio-print')]).then(([h, { printSlideDeck, printDocument }]) => {
      if (valid && !valid()) return;
      const context = { fileName, baseTitle, ta, say, valid };
      if (mode === 'slides') printSlideDeck(h, { ...context, docStyle, slideDt: exportDt, closeMenu: () => setMenu('') });
      else { commitDom(h); printDocument(mode, { ...context, setPrintToc }, exportDt !== dtx ? exportDt : null); }
    }).catch(() => say('PRINT FAILED'));
  }

  const commitName = () => {
    if (roRef.current) { setEditName(null); return; }
    const v = (editName ?? '').trim().replace(/[\\/:*?"<>|]+/g, '-');
    setEditName(null);
    const next = !v || v === derivedName ? '' : /\.[a-z0-9]+$/i.test(v) ? v : v + '.md';
    setCustom(next); writeString(KEYS.mdName, next);
  };

  // ---- find ----
  function openFind(opener = menu === 'file' ? menuOpener.current : null) {
    if (nativeLayer() || xd || urlDlg !== null || newAsk || pendingShare !== null) return;
    if (inspCover && !slots.phone) closeInspCover();
    if (readFind.current) { readFind.current.focus(); return; }
    const o = out.current;
    if (o && (zen ? zr : view === 'pv')) {
      loadLayer(import('./ReadFind'), (m) => {
        if (!root.current) return;
        const close = m.openReadFind({ out: o, root: root.current, stop: rd.stop, find: findAll, opener,
          dismissed: () => { readFind.current = undefined; } });
        if (close) readFind.current = close;
      });
      return;
    }
    const t = ta.current;
    loadLayer(import('./StudioFind'), (m) => {
      if (!find.open || opener) findOpener.current = opener;
      setFindUi(m);
      const sel = m.findSelection(t);
      setFind((f) => ({ ...f, open: true, q: sel || f.q, idx: 0 }));
      focusFindOnOpen.current = true;
    });
  }
  const closeFind = (restoreFocus = true) => {
    focusFindOnOpen.current = false;
    setFind((f) => f.open ? { ...f, open: false } : f);
    if (!restoreFocus) return;
    if (findUi) findUi.restoreFindFocus(findOpener.current, ta.current);
  };
  function resetFind() {
    invalidate();
    readFind.current?.close(false);
    closeFind(false);
  }
  const fileMenuOpen = menu === 'file' || menu === 'phone-file';
  const hideEditorFind = fileMenuOpen || (!!menu && !slots.aa);
  useLayoutEffect(() => {
    if (!find.open || hideEditorFind || !focusFindOnOpen.current) return;
    focusFindOnOpen.current = false;
    findUi?.focusFind(findInput.current);
  }, [find, hideEditorFind]);
  useLayoutEffect(() => { readFind.current?.suspend(!!menu); }, [menu]);
  const findSurface = zen ? (zr ? 'zen-read' : 'zen-write') : view === 'pv' ? 'read' : 'editor';
  const previousFindSurface = useRef(findSurface);
  useLayoutEffect(() => {
    if (previousFindSurface.current !== findSurface) resetFind();
    else invalidate();
    previousFindSurface.current = findSurface;
  }, [view, zen, zr]);
  useLayoutEffect(() => {
    const nav = (ev: MouseEvent) => {
      if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey &&
          (ev.target as Element | null)?.closest?.('a[href^="#"]')) resetFind();
    };
    document.addEventListener('click', nav, true);
    let href = location.href;
    const navigate = (event: Event) => {
      const nextHref = location.href;
      if (consumeSheetPop(event)) { href = nextHref; return; }
      // replaceState không phát sự kiện. Sheet vẫn nhớ URL thực tế lúc mở.
      const changed = (nativeLayerUrl() ?? href) !== nextHref;
      if (!changed && event.type === 'hashchange') return; // popstate đã xử lý cùng đích
      href = nextHref;
      const entry = history.state;
      if (changed && (entry?.mdprevDocuments || entry?.mdprevSheet)) {
        history.replaceState({ ...entry, mdprevDocuments: null, mdprevSheet: null }, '');
      }
      resetFind();
      const closedModal = navigateNativeLayers(changed);
      if (!changed) return; // sheet cùng URL tự xử lý Back/Forward và các lớp con
      document.dispatchEvent(new Event(layerNavigation));
      document.querySelector('.pv-lb-host')?.dispatchEvent(new Event(layerNavigation));
      updateMenu(''); showXd(null); setUrlDlg(null); setNewAsk(''); setPendingShare(null);
      const target = document.getElementById(decodeFragment(location.hash).slice(1));
      const exitZen = target && !target.closest('.pv') && act.current.zen;
      if (exitZen) act.current.toggleZen();
      if (target) requestAnimationFrame(() => {
        if (nativeLayer() || nextHref !== location.href || !target.getClientRects().length) return;
        if (closedModal || exitZen) target.scrollIntoView({ behavior: 'instant' });
        if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      });
    };
    window.addEventListener('popstate', navigate);
    window.addEventListener('hashchange', navigate);
    window.addEventListener('pagehide', resetFind);
    const offSearch = on<boolean>('search-state', (open) => { if (open) resetFind(); });
    const offShell = on('shell-overlay', resetFind);
    return () => {
      offSearch(); offShell();
      document.removeEventListener('click', nav, true);
      window.removeEventListener('popstate', navigate);
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('pagehide', resetFind);
      invalidate();
      readFind.current?.close(false);
    };
  }, []);
  const goMatch = (i: number) => {
    const ms = found.matches; if (!ms.length) return;
    const k = (i + ms.length) % ms.length;
    setFind((f) => ({ ...f, idx: k }));
    const t = ta.current, m = ms[k]!; if (!t) return;
    const top = zen ? caretY(t, m.index) - lh / 2 : yOfLine(lineOf(src, m.index));
    skipUntil.current = performance.now() + 250;
    findUi?.showEditorMatch(t, m, top, lh);
    layers();
  };
  const replaceMatches = (all: boolean) => {
    const edit = findUi?.editorReplacement(src, found.matches, all ? null : fIdx, find.r, find.regex);
    if (!edit) return;
    commit(edit);
    if (all) say(`REPLACED ${found.matches.length}`);
    const token = layerToken();
    setTimeout(() => { if (token === layerToken()) findInput.current?.focus({ preventScroll: true }); }, 0);
  };

  // ---- phím toàn trang ----
  const dismissOverlay = () => {
    if (nativeLayer()) return true;
    if (menu) setMenu('');
    else if (xd) closeXd();
    else if (newAsk) setNewAsk('');
    else if (urlDlg !== null) closeUrl();
    else if (pendingShare !== null) setPendingShare(null);
    else if (assetsOpen) closeAssets();
    else if (histOpen) setHistOpen(false);
    else if (zen && zMenuRef.current) {
      setZMenu(false);
      (zrRef.current ? out.current : ta.current)?.focus({ preventScroll: true });
    } else if (readFind.current) readFind.current.close();
    else if (find.open) closeFind();
    else if (inspCover && !slots.phone) closeInspCover();
    else return false;
    return true;
  };
  const act = useRef<StudioShortcutActions>({ toggleZen, zen, zenKey, save, openRail, openFind, dismissOverlay, cancelPending: invalidate, cmd: () => undefined, size: () => undefined });
  act.current = { toggleZen, zen, zenKey, save, openRail, openFind, dismissOverlay, cancelPending: invalidate, cmd: act.current.cmd, size: psz.step };
  useStudioShortcuts(act, tabAct, tabsRef);
  useEffect(() => {
    if (menu === 'phone-file') {
      if (!slots.phone) setMenu('');
      return;
    }
    if (menu === 'output' || (menu === 'export' && slots.phone)) {
      if (!phoneOutput) setMenu('');
      return;
    }
    if (!menu) return;
    const h = (ev: PointerEvent) => { const el = ev.target as HTMLElement; if (!el.closest('.pv-menuwrap') && !el.closest('.pv-scrim')) setMenu(''); }; // lớp mờ (.pv-scrim) tự đóng ở sự kiện click: đóng ở pointerdown thì lớp mờ biến mất trước click và cú chạm rơi xuống nút bên dưới
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [menu, slots.phone]);
  // bản chụp tự động: khi đã đổi so với lần trước và đã ngừng gõ một lúc, hoặc khi rời tab
  useEffect(() => {
    const tick = (idle: boolean) => {
      const cur = srcRef.current;
      if (cur === lastSnap.current || cur.length < 40 || (idle && performance.now() - lastInput.current < 20000)) return;
      lastSnap.current = cur;
      void addSnapshot(cur, 'auto', '');
    };
    const id = setInterval(() => tick(true), 120_000);
    const vis = () => { if (document.visibilityState === 'hidden') tick(false); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const caretRef = useRef(caret);
  caretRef.current = caret;
  useEffect(() => { // con trỏ đổi bằng chuột, phím hay mã đều cập nhật Ln/Col, dòng hiện tại và Zen
    const h = () => { if (document.activeElement === ta.current) caretRef.current(); };
    document.addEventListener('selectionchange', h);
    return () => document.removeEventListener('selectionchange', h);
  }, []);

  // ---- biến đổi văn bản, pop-out, lệnh từ Palette ----
  const runTransform = (id: TransformId) => {
    const t = ta.current; if (!t) return;
    if (!editing) { say('SWITCH TO EDIT FIRST'); return; } // ở Read ô soạn đang ẩn: không sửa văn bản người dùng không thấy
    const r = applyTransform(t.value, t.selectionStart, t.selectionEnd, id);
    if ('error' in r) say(r.error); else commit(r);
  };
  const popOut = () => { wantAllMermaid(); window.open(url('/app/preview/'), POPOUT_NAME, 'popup,width=900,height=920'); };
  const fixTrailingNow = () => { const t = ta.current; if (!t) return; const fixed = fixTrailing(t.value); const p = Math.min(t.selectionStart, fixed.length); commit({ text: fixed, start: p, end: p }); };
  const ex = (label: string) => () => exportItems.find((x) => x.label === label)?.run();
  const studioCmd = (c: string) => {
    if (c.startsWith('transform-')) { runTransform(c.slice(10) as TransformId); return; }
    if (c.startsWith('template-')) { newFromTemplate(c.slice(9)); return; }
    if (c.startsWith('table:')) { const t = ta.current; if (t && tableCellAt(t.value, t.selectionStart)) runTableOp(c.slice(6) as TableOp); else say('PUT THE CURSOR IN A TABLE FIRST'); return; }
    if (c.startsWith('section-nav:')) {
      const mode = c.slice(12);
      if (mode === 'auto' || mode === 'always' || mode === 'hidden') changeNavMode(mode);
      return;
    }
    if (c.startsWith('zen-set:')) {
      const [, k, v] = c.split(':');
      const ok: Record<string, readonly string[]> = { chrome: ['auto', 'always', 'hidden'], tw: ['center', 'third', 'free'], focus: ['paragraph', 'sentence'], dim: ['off', 'soft', 'strong'], face: ['sans', 'mono', 'openmono'], size: ['s', 'm', 'l'], col: ['narrow', 'normal', 'wide'], copy: ['md', 'rich', 'plain'] };
      if (k && v && ok[k]?.includes(v)) setZp((p) => ({ ...p, [k]: v }));
      return;
    }
    const m: Record<string, () => void> = {
      present: () => present(false), inspector: () => { if (inspCover && !slots.phone) closeInspCover(); else toggleInsp(); }, notes: () => { void notes(); if (zen) toggleZen(); openInspTab('notes'); }, sidebar: () => { if (wsRef.current) setWsOpen((o) => !o); else say('NO FILE PANEL: IT OPENS WHEN YOU EDIT A COPY OF A SKILL'); },
      history: () => { if (inspAvail && !skillMode) openInspTab('history'); else toggleHistory(); }, images: openAssets,
      zen: toggleZen, 'zen-read': () => { if (!act.current.zen) toggleZen(); setZr(true); }, 'zen-write': () => { if (!act.current.zen) toggleZen(); setZr(false); }, 'new': newDoc, 'reopen-tab': reopenTab, 'close-tab': () => closeTabAt(tabsRef.current.activeId), 'next-tab': () => tabAct.current.step(1), 'prev-tab': () => tabAct.current.step(-1), clear: clearDoc, sample: loadSample,
      sync: toggleSync,
      install: installApp, 'open-url': openFromUrl, template: () => { if (mobileHeader) holdSheetEntry(() => openPhoneFile('template'), false); else { setMenu('file'); setTplOpen(true); } }, find: openFind, jump: openRail, save: () => { void save(); }, 'export-md': ex('Download Markdown (.md)'), 'export-html': ex('HTML (.html)'), 'export-pdf': ex('PDF (print)'), 'export-pdf-toc': ex('PDF with contents'), 'export-docx': ex('Word (.docx)'), 'export-epub': ex('EPUB (.epub)'), 'export-tex': ex('LaTeX (.tex)'), 'export-textpack': ex('TextPack (.textpack)'), 'export-slides-pdf': ex('Slides PDF'),
      'copy-md': ex('Copy Markdown'), 'copy-html': ex('Copy HTML'), 'copy-rich': ex('Copy rich text'), share: ex('Copy share link'), 'share-pw': ex('Share with password…'), theme: () => setXd({ k: 'theme', p: {} }), restore,
      'psize-up': () => psz.step(1, true), 'psize-down': () => psz.step(-1, true), 'present-here': () => present(true), 'zen-present': () => present(false), 'zen-present-here': () => present(true), 'doc-style': cycleDocStyle, authorship: toggleAuth, 'authorship-reset': () => { auth.current?.clear(); setAuthTick((n) => n + 1); say(auth.current ? 'AUTHORSHIP MARKS STARTED OVER' : 'TURN ON AUTHORSHIP MARKS FIRST'); }, 'writing-log-clear': () => { void import('../../lib/studio/writing-log').then((m) => { m.clearLog(); say('WRITING LOG CLEARED'); }); }, 'vault-folder': () => openVault(true), 'vault-zip': () => openVault(false), 'fix-trailing': fixTrailingNow, popout: popOut, spell: cycleSpell, width: toggleWide,
    };
    m[c]?.();
  };
  act.current.cmd = studioCmd;

  usePopoutChannel({ channel: popChan, latest, ta, lh, html, fm, title: custom ? custom.replace(/\.(md|markdown|txt)$/i, '') : titleOf(lazy), docStyle, dtx: exportDt });

  // ---- nhớ trạng thái giao diện (con trỏ, cuộn, chế độ xem): khôi phục khi tải lại, chỉ khi tài liệu chưa đổi ----
  const writeUi = () => {
    if (!canWrite.current) return; // cửa sổ chỉ đọc không ghi trạng thái giao diện dùng chung
    writeStringOk(KEYS.mdUi, JSON.stringify({ s: savedSel.current.s, e: savedSel.current.e, top: uiRef.current.zen ? prevTop.current : ta.current?.scrollTop ?? 0, view: uiRef.current.zen ? prevView.current : uiRef.current.view, n: srcRef.current.length }));
  };
  function scheduleUi() { clearTimeout(uiT.current); uiT.current = window.setTimeout(writeUi, 500); }
  const uiRef = useRef({ view, zen });
  uiRef.current = { view, zen };
  useEffect(() => { scheduleUi(); }, [pos, view, zen, src.length]);
  useEffect(() => {
    ta.current?.setSelectionRange(0, 0); // mặc định con trỏ ở đầu tài liệu (trình duyệt đặt ở cuối khi gán value)
    try {
      const raw = readString(KEYS.mdUi) ?? '{}';
      const u = JSON.parse(raw) as { s?: number; e?: number; top?: number; view?: View; fm?: boolean; n?: number };
      const mode = (isPhoneWidth() && getActive(tabsRef.current).view) || u.view;
      if (mode && (mode !== 'split' || matchMedia('(min-width: 960px)').matches)) setView(mode);
      const t = ta.current;
      if (t && u.n === t.value.length && typeof u.s === 'number') {
        t.setSelectionRange(u.s, u.e ?? u.s);
        t.scrollTop = u.top ?? 0;
        const before = t.value.slice(0, u.s);
        setPos({ ln: lineOf(t.value, u.s), col: u.s - before.lastIndexOf('\n') });
        layers(); updateWin();
        restored.current = true;
      }
    } catch { /* bỏ qua: trạng thái hỏng thì bắt đầu mới */ }
  }, []);

  // Bàn giao sau khi listener thẻ chào đã gắn và đã khôi phục vị trí con trỏ.
  useHomeWelcomeHandoff(srcRef, typeInto, ta, !tabsReady, dismissWelcome, loadSample, () => {
    menuOpener.current = root.current?.querySelector<HTMLElement>('.wc-btns [data-wact="open"]') ?? null;
    setMenu('open');
  }, pasteWelcome);

  const cycleSpell = () => { const n = SPELLS[(SPELLS.indexOf(spell) + 1) % SPELLS.length]!; setSpell(n); writeString(KEYS.mdSpell, n); say(`SPELLCHECK ${n.toUpperCase()}`); };
  const clampSplit = (n: number) => Math.min(75, Math.max(25, Math.round(n)));
  const setSplitSaved = (n: number) => { const v = clampSplit(n); setSplit(v); writeString(KEYS.mdSplit, String(v)); };
  const dragSplit = (ev: PointerEvent) => {
    const box = splitEl.current; if (!box) return;
    const sep = ev.currentTarget as HTMLElement;
    sep.setPointerCapture(ev.pointerId);
    const rect = box.getBoundingClientRect(), cs = getComputedStyle(box);
    const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0; // panel file của bản sao chiếm padding trái: tỉ lệ tính trên phần còn lại
    const at = (x: number) => clampSplit(((x - rect.left - pl) / (rect.width - pl - pr)) * 100);
    const move = (e: PointerEvent) => setSplit(at(e.clientX));
    const up = (e: PointerEvent) => { sep.removeEventListener('pointermove', move); sep.removeEventListener('pointerup', up); sep.removeEventListener('pointercancel', up); writeString(KEYS.mdSplit, String(at(e.clientX))); };
    sep.addEventListener('pointermove', move); sep.addEventListener('pointerup', up); sep.addEventListener('pointercancel', up);
    ev.preventDefault();
  };
  const setDocStyleSaved = (n: DocStyle) => { setDocStyle(n); writeString(KEYS.mdDoc, n); say(`DOCUMENT STYLE ${n.toUpperCase()}`); };
  const cycleDocStyle = () => setDocStyleSaved(DOC_STYLES[(DOC_STYLES.indexOf(docStyle) + 1) % DOC_STYLES.length]!);
  const setSpellSaved = (n: Spell) => { setSpell(n); writeString(KEYS.mdSpell, n); say(`SPELLCHECK ${n.toUpperCase()}`); };
  const toggleWrap = () => { setWrapPref(!wrapOn); writeString(KEYS.mdWrap, wrapOn ? '0' : '1'); backToEditor(); };
  const toggleWide = () => { setWide(!wide); writeString(KEYS.mdWide, wide ? '0' : '1'); };
  const editing = view !== 'pv';
  const lintBoxes = useMemo(() => {
    if (wrapped || !issueAt.size) return [];
    return measureLintBoxes(src, issueAt.keys(), win.from, win.to, cw, lh);
  }, [wrapped, issueAt, win.from, win.to, cw, lh, src]);
  const slashCount = slashItems.length;
  const slashPos = useMemo(() => {
    const t = ta.current;
    if (!slash || !t) return null;
    return placeSlashMenu(t, src, slash.start, slashCount, wrapped, cw, lh);
  }, [slash, slashCount, src, wrapped, cw, lh, win.from]);
  const selPos = useMemo(() => {
    const t = ta.current;
    if (compact || !sel || zen || !focused || !t || view === 'pv' || wsBusy || sel.e - sel.s > 20000) return null;
    return placeSelectionBar(t, src, sel.s, wrapped, cw, lh);
  }, [compact, sel, zen, focused, view, wrapped, cw, lh, src, zTick, wsBusy]);
  useEffect(() => { if (!selPos) setSelMenu(false); }, [selPos]); // bỏ chọn chữ thì menu ⋯ đóng theo
  const tcell = useMemo(() => {
    const t = ta.current;
    if (zen || !focused || !t || view === 'pv' || menu === 'keys') return null;
    return tableCellAt(src, t.selectionStart);
  }, [zen, focused, view, src, pos, menu]);
  const tbarPos = useMemo(() => {
    const t = ta.current;
    if (!tcell || !t) return null;
    return placeTableBar(t, src, wrapped, lh, cw);
  }, [tcell, src, wrapped, lh, cw, pos]);
  const onGutClick = (ev: MouseEvent) => {
    const n = Number((ev.target as HTMLElement).closest<HTMLElement>('[data-ln]')?.dataset['ln']);
    if (!n) return;
    goToLine(n);
  };
  const runTableOp = (op: TableOp) => { const t = ta.current; if (!t) return; const r = tableOp(t.value, t.selectionStart, op); if (r) commit(r); else say(op === 'row-del' ? 'THE HEADER ROW STAYS' : 'CANNOT REMOVE THE LAST COLUMN'); };
  /** Outline: thả mục đang kéo trước mục ở dòng `before` (0 = cuối tài liệu). */
  const moveOutlineSection = (from: number, before: number) => {
    const t = ta.current; if (!t) return;
    const r = moveSection(t.value, from, before);
    if (!r) { say('CANNOT MOVE A SECTION INTO ITSELF'); return; }
    commit(r); say('MOVED SECTION');
  };
  const nudgeOutlineSection = (line: number, dir: 1 | -1, focusMovedHeading: (line: number) => void) => {
    const t = ta.current; if (!t) return;
    const r = swapSection(t.value, line, dir);
    if (!r) return;
    focusMovedHeading(lineOf(r.text, r.start));
    commit(r);
  };
  // Giữ lượt trả focus sau khi headings mới về ở đúng vị trí effect cũ.
  useEffect(restoreMovedFocus, [heads]);
  const trailing = issues.filter((i) => i.message === 'Trailing whitespace').length;
  const nameShown = editName ?? fileName;

  useEffect(() => {
    if (!slots.aa) return;
    return observeModeSeam(root.current, splitEl.current, view, split, !!ws && wsOpen, inspOpen);
  }, [slots.aa, slots.ex, view, split, wsOpen, ws, zen, wide, inspOpen, InspC, fileName]);
  useEffect(() => {
    if (view !== 'split') return;
    return observeSyncButton(splitEl.current);
  }, [view, split, wsOpen, inspOpen]);

  const toggleCursorMark = () => { const n = !cursorMark; setCursorMark(n); writeString(KEYS.mdCursor, n ? '1' : '0'); };
  const viewOpen = menu === 'view';
  const aaEl = (<>
    <span class="pv-menuwrap">
      <button type="button" class="pv-btn pv-ic" aria-haspopup="dialog" aria-expanded={viewOpen} aria-label="View options" title="View settings" onClick={() => setMenu(viewOpen ? '' : 'view')}><Icon n="gear" /></button>
      {viewOpen && (
        <div class="pv-menu pv-menu-view" role="dialog" aria-label="View options" aria-modal={!slots.aa || undefined}>
          <div class="pv-mv-h" role="presentation">Preview</div>
          <div class="pv-mv-row"><span class="pv-mv-l" id="mv-style">Style</span>
            <span class="pv-seg2" role="group" aria-labelledby="mv-style">{DOC_STYLES.map((d) => <button key={d} type="button" aria-pressed={docStyle === d} title={DOC_HINT[d]} onClick={() => { setMenu(''); setDocStyleSaved(d); }}>{DOC_LABEL[d]}</button>)}</span></div>
          <div class="pv-mv-row"><span class="pv-mv-l" id="mv-width">Width</span>
            <span class="pv-seg2" role="group" aria-labelledby="mv-width">
              <button type="button" aria-pressed={!wide} title="Reading column" onClick={() => { setMenu(''); if (wide) toggleWide(); }}>Narrow</button>
              <button type="button" aria-pressed={wide} title="Tables, code" onClick={() => { setMenu(''); if (!wide) toggleWide(); }}>Wide</button></span></div>
          <div class="pv-mv-row"><span class="pv-mv-l" id="mv-psize">Preview size</span>
            <span class="pv-seg2" role="group" aria-labelledby="mv-psize">{PSIZES.map((v) => <button key={v} type="button" aria-pressed={psz.ps === v} onClick={() => { setMenu(''); psz.set(v); }}>{PSIZE_LABEL[v]}</button>)}</span></div>
          <button type="button" class="pv-mv-go" onClick={() => { setMenu(''); setXd({ k: 'theme', p: {} }); }}>Theme…<span>{dt && !isNewsprint(dt.t) ? 'custom' : 'colors, font'}</span></button>
          <div class="pv-mv-h" role="presentation">Editor</div>
          <div class="pv-mv-row pv-nophone pv-eds"><span class="pv-mv-l" id="mv-size">Text size</span>
            <span class="pv-seg2" role="group" aria-labelledby="mv-size">{(['s', 'm', 'l'] as const).map((v) => <button key={v} type="button" aria-pressed={eds === v} title={v === 's' ? '13px' : v === 'm' ? '14px' : '17px'} onClick={() => { setMenu(''); setEdsSaved(v); }}>{v === 's' ? 'Small' : v === 'm' ? 'Default' : 'Large'}</button>)}</span></div>
          <div class="pv-mv-row"><span class="pv-mv-l" id="mv-spell">Spellcheck</span>
            <span class="pv-seg2" role="group" aria-labelledby="mv-spell">{SPELLS.map((v) => <button key={v} type="button" aria-pressed={spell === v} onClick={() => { setMenu(''); setSpellSaved(v); }}>{SPELL_LABEL[v]}</button>)}</span></div>
          <div class="pv-mv-tog">
            <button type="button" aria-pressed={wrapOn} onClick={() => { setMenu(''); toggleWrap(); }}>Wrap lines<i class="pv-sw" aria-hidden="true" /></button>
            <button type="button" aria-pressed={lnOn} onClick={() => { setMenu(''); toggleLn(); }}>Line numbers<i class="pv-sw" aria-hidden="true" /></button>
            <button type="button" aria-pressed={pairOn} onClick={() => { setMenu(''); togglePair(); }} title="Typing ( or &quot; or a backtick adds the closing one. Never [ { or ' (Vietnamese Telex uses [ ])">Auto-close ( &quot; `<i class="pv-sw" aria-hidden="true" /></button>
            <button type="button" aria-pressed={authOn} onClick={() => { setMenu(''); toggleAuth(); }} title="Mark pasted and dropped text in the editor. Local, approximate, not proof">Authorship marks<i class="pv-sw" aria-hidden="true" /></button>
            <button type="button" class="pv-nophone" aria-pressed={cursorMark} onClick={() => { setMenu(''); toggleCursorMark(); }} title="Split view: mark the block in the preview that matches the line your cursor is on">Cursor marker<i class="pv-sw" aria-hidden="true" /></button>
          </div>
          <button type="button" class="pv-mv-go pv-mv-last" onClick={() => { setMenu(''); popOut(); }}>Pop out preview<span>linked window</span></button>
        </div>
      )}
    </span>
    <button type="button" class="pv-btn pv-ic pv-insp-btn" aria-label="Inspector" aria-pressed={inspOpen} title="Inspector (⇧⌘\)" onClick={(ev) => toggleInsp(ev.currentTarget)}><Icon n="insp" /></button>
  </>);
  const openOutput = (opener: HTMLElement | null) => {
    menuOpener.current = opener;
    resetFind();
    if (Output) setMenu('output');
    else {
      setMenu('');
      loadLayer(import('./MobileOutput'), (m) => { setOutput(() => m.default); setMenu('output'); },
        () => say('COULD NOT LOAD OUTPUT · TRY AGAIN'));
    }
  };
  const focusOutputInvoker = () => {
    const opener = menuOpener.current;
    (opener?.getClientRects().length ? opener : document.querySelector<HTMLElement>('.pv-phone-file-go:not([data-phone-static] *)'))?.focus({ preventScroll: true });
  };
  const exportEl = renderExportMenu(slots.phone ? !!phoneOutput : menu === 'export', exportItems, setMenu, warmHtmlExport, !slots.aa, slots.phone ? openOutput : undefined);

  // New: đang sửa bản sao skill thì "New" là tạo file mới trong bản sao (mở form của panel), không xoá file đang mở
  const newDoc = () => {
    setMenu(''); if (ws) { if (wsReadOnly) { say('THIS COPY IS READ-ONLY HERE'); return; } setWsOpen(true); emit('ws-new'); return; }
    doNew(); };
  tabAct.current = { add: newDoc, close: () => closeTabAt(tabsRef.current.activeId), reopen: reopenTab, go: (i) => { const t = tabsRef.current.tabs[i]; if (t) switchTab(t.id); }, step: (d) => { const a = tabsRef.current, i = a.tabs.findIndex((x) => x.id === a.activeId), n = a.tabs.length; const t = a.tabs[(i + d + n) % n]; if (t) switchTab(t.id); } };
  const doNew = () => { setNewAsk(''); replaceDoc('', 'NEW DOCUMENT', { view: 'src' }, ''); };
  // Clear: xoá hết chữ của tài liệu đang mở, hỏi trước (cùng hộp với New). Bản cũ được cất: Open ▸ Restore previous, và thanh Undo hiện sau khi xoá.
  // Bài mẫu không phải của khách nên xoá thẳng. Khi đang sửa bản sao skill thì không có "Clear" (New ở đó là tạo file trong bản sao).
  const doClear = () => { setNewAsk(''); replaceDoc('', 'CLEARED', { inPlace: true }, CLEAR_NOTICE); ta.current?.focus(); };
  const clearDoc = () => {
    setMenu('');
    if (ws) { say('Clear is not available while you edit a copy'); return; }
    if (!src.trim()) { say('Nothing to clear'); return; }
    if (src === SAMPLE) { doClear(); return; }
    setNewAsk('clear');
  };
  const renderReopenRestore = () => (<>
    {!ws && tabsS.closed.length > 0 && <button type="button" onClick={() => { setMenu(''); reopenTab(); }} title="Bring back the tab you closed last (Alt+Shift+T)">Reopen closed tab<span>{(docTitle(tabsS.closed[0]!.text ?? '') || tabsS.closed[0]!.name || 'Closed tab').slice(0, 26)}</span></button>}
    {hasPrev && <button type="button" onClick={() => { setMenu(''); restore(); }} title="Swap with the document you had before">Restore previous<span>{prevTitle()}</span></button>}
  </>);
  const recentDocs = menu === 'open' || (welcomeUp && isPhoneWidth()) ? recentDocuments(recent, srcRef.current, custom) : [];
  const openMenuEl = menu === 'open' ? (
    <div class="pv-menu pv-menu-open" role="dialog" aria-label="Open" aria-modal={!slots.aa || undefined}>
      <button type="button" onClick={() => { void openFile(); }}>Open…</button>
      <button type="button" onClick={openFromUrl}>Open URL…</button>
      <a class="pv-menu-link" href={url('/app/inspect/')} title="Inspect a skill, then edit a copy">Open a skill…</a>
      <button type="button" onClick={() => openVault(true)} title="A folder of Markdown notes with [[wikilinks]], to publish as a static site">Open folder as vault…</button>
      <button type="button" onClick={() => openVault(false)} title="A zip of Markdown notes with [[wikilinks]], to publish as a static site">Open zip as vault…</button>
      {recentDocs.length > 0 && <div class="pv-menu-h" role="presentation">Recent</div>}
      {recentDocs.map(({ snap, title }) => <button key={snap.id} type="button" class="pv-menu-sub" title="Open this document again; the current one goes to Restore previous" onClick={() => openRecent(snap, title)}>{title}<span>{recentAge(snap.t, Date.now())}</span></button>)}
      {renderReopenRestore()}
    </div>
  ) : null;
  const filesEl = renderFiles(!!ws, wsOpen, () => setWsOpen(!wsOpen), newDoc, () => setMenu(menu === 'open' ? '' : 'open'), openMenuEl);
  const [fileSlot] = useState<HTMLElement | null>(() => document.getElementById('appbar-slot-files'));
  const mobileHeader = slots.phone;
  useLayoutEffect(() => {
    const fallback = document.querySelector('[data-phone-static]');
    const focused = document.activeElement as HTMLElement | null;
    if (focused && fallback?.contains(focused)) {
      slots.phone?.querySelector<HTMLElement>(`.pv-compact:not([data-phone-static]) [data-phone-action="${focused.dataset.phoneAction}"]`)
        ?.focus({ preventScroll: true });
    }
    fallback?.remove();
  }, [slots.phone]);
  useEffect(() => {
    const slot = slots.phone;
    const action = slot?.dataset.pending;
    if (!tabsReady || !slot || !action) return;
    delete slot.dataset.pending;
    slot.querySelector<HTMLButtonElement>(`[data-phone-action="${action}"]`)?.click();
  }, [slots.phone, tabsReady]);
  const [Documents, setDocuments] = useState<typeof import('./MobileDocuments').default>();
  const [docsRequest, setDocsRequest] = useState(0);
  const docsOpener = useRef<HTMLElement | null>(null);
  const openPhoneFile = (face: 'file' | 'template' = 'file') => {
    if (!mobileHeader) return;
    setMenu('');
    menuOpener.current = phoneFileButton.current;
    loadLayer(loadPhoneFile(), (m) => {
      phoneFileStart.current = face;
      setFileSheet(() => m.default);
      setMenu('phone-file');
    }, () => say('COULD NOT LOAD FILE AND VIEW · TRY AGAIN'));
  };
  const atDocuments = () => history.state?.mdprevDocuments === location.href;
  const loadDocuments = (open?: () => void) => {
    const entry = atDocuments() ? history.state : null;
    const cancel = () => {
      if (entry && history.state === entry) history.replaceState({ ...entry, mdprevDocuments: null }, '');
    };
    loadLayer(import('./MobileDocuments'), (m) => {
      if (open || atDocuments()) { setDocuments(() => m.default); open?.(); }
    }, () => { cancel(); say('COULD NOT LOAD DOCUMENTS · TRY AGAIN'); }, cancel);
  };
  const openDocuments = (opener: HTMLElement | null = null) => {
    setMenu(''); resetFind();
    const replace = history.state?.mdprevSheet === 'inspector';
    if (replace) history.replaceState({ ...history.state, mdprevSheet: null }, '');
    const open = () => {
      if (!atDocuments()) {
        enterSheet({ mdprevSheet: null, mdprevDocuments: location.href }, replace);
      }
      docsOpener.current = opener;
      setDocsRequest((n) => n + 1);
    };
    if (Documents) open();
    else loadDocuments(open);
  };
  const openLayers = [inspCover, !!slides, assetsOpen, !slots.aa && histOpen, !slots.aa && wsOpen, zMenu, !!xd, urlDlg !== null, !!newAsk, pendingShare !== null];
  const previousLayers = useRef<boolean[]>([]);
  useLayoutEffect(() => {
    if (openLayers.some((open, i) => open && !previousLayers.current[i])) resetFind();
    previousLayers.current = openLayers;
  }, openLayers);
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLElement>('.pv-guard #pv-url-in, .pv-guard[aria-label="Open shared document"] .pv-guard-go')
      ?.focus({ preventScroll: true });
  }, [urlDlg !== null, pendingShare !== null]);
  useEffect(() => {
    // Khôi phục sheet từ history sau khi view và tab ban đầu đã ổn định.
    if (!slots.phone || !tabsReady) return;
    const resume = () => {
      if (!Documents && atDocuments()) void loadDocuments();
      if (history.state?.mdprevSheet === 'output-action' && !xd) history.replaceState({ ...history.state, mdprevSheet: 'output' }, '');
      if (history.state?.mdprevSheet === 'output') openOutput(menuOpener.current);
      if (history.state?.mdprevSheet === 'file' && !document.querySelector('.pv-file-sheet:modal')) openPhoneFile();
      if (history.state?.mdprevSheet === 'inspector' && inspAvail) (skillMode ? setInspOpenSkill : setInspOpenDoc)(true);
    };
    resume();
    window.addEventListener('popstate', resume);
    return () => window.removeEventListener('popstate', resume);
  }, [slots.phone, tabsReady, Documents, Output, skillMode, inspAvail, mobileHeader]);
  useLayoutEffect(() => {
    if (!xd || history.state?.mdprevSheet !== 'output-action') return;
    const close = () => { setXd(null); focusOutputInvoker(); };
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, [xd]);
  const saveFailed = !saveInfo.ok || (slots.phone && !ws && !wsBusy && tabSaveFailed(tabsS.activeId));
  const fileWriteFailed = slots.phone && failedFile === documentVersion.current;
  const phoneSaved = !welcomeUp && !dirty && !saveFailed && !fileWriteFailed;
  const saveLabel = saveFailed ? 'Not saved' : fileWriteFailed ? 'File write failed' : fh.current ? (dirty ? 'Unsaved changes to file' : 'Saved to file')
    : saved !== null ? (dirty ? 'Edited · original file unchanged' : 'Opened from file')
    : base ? (src === baseline ? 'From URL' : 'From URL · edited copy here') : 'In this browser only';

  const fileUp = !!fileSlot && matchMedia('(min-width: 900px)').matches; // desktop: File nằm hàng 1 cạnh New/Open
  const fileMenuEl = (
            <span class="pv-menuwrap pv-menuwrap-l">
              <button type="button" class={fileUp ? 'appbar-btn appbar-act' : 'pv-btn pv-ic'} aria-haspopup="dialog" aria-expanded={menu === 'file'} aria-label="File menu" title="File menu: save, find and more" onClick={() => setMenu(menu === 'file' ? '' : 'file')}>{!fileUp && <Icon n="ffile" s={14} />}<span class={fileUp ? 'lbl' : 'pv-fl'} aria-hidden="true">File</span>{fileUp ? <Icon n="chev" s={14} /> : <Icon n="chev" />}</button>
              {menu === 'file' && (
                <div class="pv-menu pv-menu-file" role="dialog" aria-label="File" aria-modal={!slots.aa || undefined}>
                  <div class="pv-menu-doc"><b>{fileName}</b><span>{dirty ? 'Unsaved changes' : saveInfo.ok ? (saveInfo.t ? `Saved ${saveInfo.t} in this browser` : 'Saved in this browser') : 'Not saved: browser storage is full or blocked'}</span></div>
                  {fh.current && <button type="button" onClick={() => { setMenu(''); void save(); }}>Save<span>⌘/Ctrl+S</span></button>}
                  <button type="button" onClick={() => { void saveAs(); }}>Save as…</button>
                  <div class="pv-menu-sep" role="separator" />
                  <button type="button" aria-expanded={tplOpen} onClick={(ev) => { if (performance.now() - tplHover.current > 600) { setTplOpen(!tplOpen); sheetTop(ev.currentTarget as HTMLElement); } }} onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !tplOpen) { tplHover.current = performance.now(); setTplOpen(true); } }}>New from template<span aria-hidden="true">{tplOpen ? '▾' : '▸'}</span></button>
                  {tplOpen && TEMPLATES.map((t) => <button key={t.id} type="button" class="pv-menu-sub" title={t.hint} onClick={() => newFromTemplate(t.id)}>{t.label}</button>)}
                  <button type="button" onClick={() => { setMenu(''); openAssets(); }} title="Pasted images, stored in this browser">Images…</button>
                  {renderReopenRestore()}
                  <button type="button" onClick={() => { setMenu(''); installApp(); }} title="Install mdprev as an app; it then works offline">Install app</button>
                  <button type="button" onClick={() => { setMenu(''); loadSample(); }} title="A short document that shows what the editor can do">Sample</button>
                  {!ws && src.trim() !== '' && <button type="button" onClick={clearDoc} title="Remove all text. It stays in Open ▾ → Restore previous">Clear document</button>}
                  <p class="pv-menu-note">Your document is saved in this browser only. Save as… writes a file.</p>
                </div>
              )}
            </span>
  );
  // nhóm chế độ: ≥900px nằm giữa header (căn theo trục đường chia), dưới đó ở trong thanh tài liệu
  const modesEl = (
    <span class="pv-seg" role="group" aria-label="View mode">
            {matchMedia('(min-width: 960px)').matches
              ? <>
            <button type="button" aria-label="Edit" title="Edit: source only" aria-pressed={view === 'src'} onClick={() => chooseView('src')}><Icon n="pencil" s={15} /><span class="lbl">Edit</span></button>
            <button type="button" class="pv-zenseg" aria-label="Zen" aria-pressed={zen} title="Zen: a quiet reading column (Esc, then f). Alt+V to write" onPointerEnter={warmZen} onFocus={warmZen} onClick={toggleZen}><Icon n="zen" s={15} /><span class="lbl">Zen</span></button>
            <button type="button" class="pv-desk" aria-label="Split" title="Split: source and preview" aria-pressed={view === 'split'} onClick={() => chooseView('split')}><Icon n="split" s={15} /><span class="lbl">Split</span></button>
            <button type="button" aria-label="Read" title="Read: preview only" aria-pressed={view === 'pv'} onClick={() => chooseView('pv')}><Icon n="read" s={15} /><span class="lbl">Read</span></button>
            <button type="button" class="pv-presentseg" aria-label="Present" title="Present as slides (S)" onClick={() => present(false)}><Icon n="play" s={14} /><span class="lbl">Present</span></button>
              </>
              : <>
            <button type="button" aria-label="Edit" title="Edit: source only" aria-pressed={view === 'src' } onClick={() => chooseView('src')}><Icon n="pencil" s={15} /><span class="lbl">Edit</span></button>
            <button type="button" aria-label="Read" title="Read: preview only" aria-pressed={view === 'pv'} onClick={() => chooseView('pv')}><Icon n="read" s={15} /><span class="lbl">Read</span></button>
            <button type="button" class="pv-zenseg" aria-label="Zen" aria-pressed={zen} title="Zen: a quiet reading column (Esc, then f). Alt+V to write" onPointerEnter={warmZen} onFocus={warmZen} onClick={toggleZen}><Icon n="zen" s={15} /><span class="lbl">Zen</span></button>
            <button type="button" class="pv-presentseg" aria-label="Present" title="Present as slides (S)" onClick={() => present(false)}><Icon n="play" s={14} /><span class="lbl">Present</span></button>
              </>}
          </span>
  );

  const Title = (onHome ? 'div' : 'h1') as 'h1';
  const onPreviewClick = (ev: MouseEvent) => {
    const el = ev.target as HTMLElement;
    if (el instanceof HTMLInputElement && el.type === 'checkbox' && el.closest('.task-list-item')) { // checkbox của task list: bấm để đổi [ ] ↔ [x] ngay trong nguồn
      ev.preventDefault();
      const ln = Number(el.closest<HTMLElement>('li[data-line]')?.dataset['line']), t = ta.current;
      if (!ln || !t) return;
      const text = togglePreviewTask(t.value, ln);
      if (text !== null) commit({ text, start: t.selectionStart, end: t.selectionEnd });
      return;
    }
    // Ảnh ở Read / Zen Read ngoài liên kết mở lớp phủ xem ảnh lớn.
    if ((zen ? zr : view === 'pv') && ev.button === 0 && el instanceof HTMLImageElement && el.naturalWidth && !el.closest('a')) {
      openPreviewImage(el);
      return;
    }
    const btn = el.closest('.cb-copy');
    if (btn) {
      const code = btn.closest('.cb')?.querySelector('pre')?.textContent ?? '';
      copyText(code).then((k) => {
        if (!k) return;
        say('COPIED');
        btn.setAttribute('data-done', '');
        setTimeout(() => btn.removeAttribute('data-done'), 1500);
      });
      return;
    }
    const wl = el.closest<HTMLElement>('a[data-wl]');
    if (wl) { // vault: mở note đích trong workspace, rồi cuộn tới heading
      ev.preventDefault();
      const w = wsRef.current, p = wl.dataset['wl'] ?? '';
      wlHash.current = wl.dataset['wh'] ?? '';
      if (w && p !== wsPathRef.current && w.files.some((f) => f.path === p)) {
        wsFlush();
        wsOpenFile(w, p);
      } else if (wlHash.current) {
        const h = document.getElementById(wlHash.current);
        if (h) rd.jump(h);
        wlHash.current = '';
      }
      return;
    }
    const md = el.closest<HTMLAnchorElement>('a[data-md]');
    if (md && ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) {
      ev.preventDefault();
      void openRemote(md.dataset['md'] ?? '', { push: true, inPlace: true });
      return;
    }
    const hashA = el.closest<HTMLAnchorElement>('a[href^="#"]'); // liên kết #anchor trong bài: trình duyệt cuộn, ta chỉ nháy mục tiêu
    if (hashA) {
      const id = decodeFragment(hashA.getAttribute('href')!.slice(1));
      if (id) setTimeout(() => {
        const t = doc.current?.querySelector<HTMLElement>('#' + CSS.escape(id));
        if (t) rd.flash(t);
      }, 0);
    }
    const rel = el.closest<HTMLAnchorElement>('a[href]');
    if (rel && !baseRef.current && resolveLink(rel.getAttribute('href') ?? '', 'https://base.invalid/')) {
      ev.preventDefault();
      say('NO SOURCE URL · use File, Open URL');
      return;
    }
    if (el.closest('a') || el.closest('.pv-fm') || view === 'pv') return;
    const line = Number(el.closest<HTMLElement>('[data-line]')?.dataset['line']);
    if (line) goToLine(line, 0.35, false); // chỉ đưa con trỏ và cuộn ô soạn tới dòng đó; không lấy focus, để phím đơn (?, d, s) vẫn chạy khi đang đọc bản xem
  };
  /** Chế độ chỉ xem: nhấp đúp vào một khối thì mở ô soạn ở đúng dòng đó. */
  const onPreviewDbl = (ev: MouseEvent) => {
    if ((view !== 'pv' && view !== 'split') || zen) return;
    const el = ev.target as HTMLElement;
    if (el.closest('a, button, .pv-fm') || (view === 'pv' && el instanceof HTMLImageElement)) return; // ảnh ở Read: nhấp đã mở lightbox, nhấp đúp không chuyển sang Edit
    const line = Number(el.closest<HTMLElement>('[data-line]')?.dataset['line']);
    if (!line) return;
    getSelection()?.removeAllRanges();
    if (view === 'split') { goToLine(line); return; } // Split: nhấp đơn chỉ đưa con trỏ tới dòng, nhấp đúp mới chuyển focus sang ô soạn để gõ tiếp
    setView('src');
    setTimeout(() => goToLine(line), 0);
  };

  const tabsOn = tabsS.tabs.length >= 2 && !ws;
  const inactiveNames = useMemo(() => new Map(tabsS.tabs.map((t) => [t.id, t.text ? fileNameOf(t.text) : 'untitled.md'])), [tabsS]);
  const tabItems = useMemo(() => {
    const tabs = tabsS.tabs.map((t) => (t.id === tabsS.activeId ? { ...t, name: custom || derivedName, hasFile: saved !== null, savedFile: saved } : { ...t, name: t.name || inactiveNames.get(t.id) || 'untitled.md' }));
    const bare = tabs.map((t) => ({ ...t, name: t.name.replace(/\.(md|markdown|txt)$/i, '') })); // nhãn tab không mang đuôi: "untitled", "untitled (2)" phân biệt được khi bị cắt
    const names = displayNames(bare, () => '');
    return tabs.map((t, i) => ({ id: t.id, label: names[i]!, full: t.name, changed: t.id === tabsS.activeId ? dirty : isChangedVsFile(t) }));
  }, [tabsS, inactiveNames, custom, derivedName, saved, dirty]);
  const renameTabLabel = (id: string, raw: string) => { if (readOnlyHere()) return;
    const v = raw.trim().replace(/[\\/:*?"<>|]+/g, '-'); if (!v) return;
    const name = /\.[a-z0-9]+$/i.test(v) ? v : v + '.md'; // cùng quy tắc với ô tên file: thiếu đuôi thì thêm .md
    if (id === tabsS.activeId) { setCustom(name); if (canWrite.current) writeString(KEYS.mdName, name); }
    setTabs(renameTabIn(tabsRef.current, id, name)); };
  const barEl = (
    <div class="pv-bar" data-focus-hide>
          <Title class="pv-title">

            <span class="pv-sr">mdprev: </span>
            {tabsOn && <StudioTabs items={tabItems} activeId={tabsS.activeId} canAdd={!ws} onSwitch={switchTab} onClose={closeTabAt} onAdd={newDoc} onRename={renameTabLabel} onDuplicate={duplicateTab} onCloseOthers={(id) => closeMany(tabsRef.current.tabs.filter((t) => t.id !== id).map((t) => t.id), id)} onCloseRight={(id) => { const i = tabsRef.current.tabs.findIndex((t) => t.id === id); closeMany(tabsRef.current.tabs.slice(i + 1).map((t) => t.id), id); }} onReopen={reopenTab} canReopen={tabsS.closed.length > 0} />}
            {(
              <DocName crumb={ws ? { name: ws.name, path: wsPath ?? '' } : null} shown={nameShown} fileName={fileName} dirty={dirty && !tabsOn} saved={saveInfo} hideName={tabsOn} base={base} canBack={canBack} canFwd={canFwd}
              onEditStart={setEditName} onEdit={setEditName} onCommit={commitName} onCancel={() => setEditName(null)} onHistory={goHistory} />
            )}
            {!tabsOn && !ws && <button type="button" class="pv-tabadd1" aria-label="New tab" title="New document in a new tab (Alt+N)" onClick={newDoc}><span aria-hidden="true">+</span></button>}
          </Title>
            {!fileUp && fileMenuEl}
          {modesEl}
          <span class="pv-acts">
            <GuideLink tool="markdown" />
            {view === 'pv' && !zen && <button type="button" class="pv-btn pv-ic pv-toc-btn" aria-label="Contents" aria-pressed={inspOpen} title="Contents" onClick={(ev) => (inspOpen ? toggleInsp() : openInspTab('outline', undefined, ev.currentTarget))}><Icon n="toc" /></button>}
            {slots.aa ? null : aaEl}
            {slots.ex ? null : exportEl}
          </span>
        </div>
    );
  useEffect(() => {
    if (!mobileHeader || view !== 'pv' || zen) return;
    let dead = false, stop: (() => void) | undefined;
    void import('./mobile-read-chrome').then((m) => {
      if (!dead && root.current) stop = m.observeReadChrome(root.current, !!(menu || inspOpen || histOpen || assetsOpen || xd || urlDlg !== null || newAsk || pendingShare !== null || saveFailed || fileWriteFailed));
    });
    return () => { dead = true; stop?.(); };
  }, [mobileHeader, view, zen, menu, inspOpen, histOpen, assetsOpen, xd, urlDlg, newAsk, pendingShare, docsRequest, saveFailed, fileWriteFailed]);
  const sampleBar = src === SAMPLE && !sampleBarOff && !zen && !ws && (
            <div class="pv-samplebar" role="note" data-focus-hide>
              <span class="pv-sample-tag">SAMPLE</span><span class="pv-sample-txt">Example text, not yours. Edit it freely or clear it.</span>
              <button type="button" onClick={doClear}>Clear</button><button type="button" onClick={() => setSampleBarOff(true)}>Keep this</button>
            </div>
          );
  return (
    <div class={'pv' + (wide ? ' pv-wide' : '')} lang="en" ref={root} data-pv data-mobile={mobileHeader ? '' : undefined} data-sview={view} data-ps={psz.ps === 'm' ? undefined : psz.ps} data-zen={zen ? '1' : undefined} data-wrap={wrapOn ? '1' : undefined} data-noln={lnOn ? undefined : '1'} data-eds={eds === 'm' ? undefined : eds} data-ws={ws ? '1' : undefined} data-wsbusy={wsBusy ? '1' : undefined} data-wsclosed={ws && !wsOpen ? '1' : undefined} data-insp={inspOpen ? '1' : undefined} data-zface={zen ? zp.face : undefined} data-zdim={zen ? zp.dim : undefined} data-zsize={zen ? zp.size : undefined} data-zcol={zen ? zp.col : undefined} data-zread={zen && zr ? '1' : undefined}>
      {newAsk && renderDocumentGuard(newAsk, () => { setNewAsk(''); ta.current?.focus(); }, newAsk === 'clear' ? doClear : doNew)}
      {urlDlg !== null && renderOpenUrlDialog(urlDlg, urlErr,
        closeUrl, submitUrl,
        (value) => { setUrlDlg(value); setUrlErr(''); },
      )}
      {xd && <xd.C {...xd.p} copy={copyText} onClose={closeXd}
        onOpen={(d: { md: string; theme?: unknown }) => openShared(d.md, d.theme ?? null)} current={dt?.t ?? {}} onTheme={(t: DocTheme) => themeOf(t, true)} src={src}
        onTemplate={(body: string, n: string) => { setXd(null); replaceDoc(body, 'NEW FROM ' + n.toUpperCase(), { reason: 'template' }, `Started from ${n}`); }} />}
      {pendingShare !== null && renderOpenSharedDialog(
        () => { setPendingShare(null); say('SHARED DOCUMENT NOT OPENED'); }, () => openShared(),
      )}
      {!mobileHeader && barEl}
      <input ref={file} type="file" accept=".md,.markdown,.txt,.textpack,text/markdown,text/plain" hidden aria-label="Choose a Markdown file" onChange={(ev) => { const i = ev.target as HTMLInputElement; onFile(i.files?.[0]); i.value = ''; }} />
      {fileSlot && (!slots.phone || menu === 'open') && createPortal(filesEl, fileSlot)}
      {mobileHeader && createPortal(<PhoneHeader name={fileName} sample={src === SAMPLE} saved={phoneSaved}
        editAction={welcomeUp || view === 'pv'} dark={phoneDark}
        onDocuments={openDocuments} onFind={openFind} onTheme={() => setDark(!isDark())} onZen={toggleZen} onPresent={deck ? (opener) => present(false, opener) : undefined}
        onMode={() => {
          if (welcomeUp) { dismissWelcome(); chooseView('src'); ta.current?.focus(); }
          else chooseView(view === 'pv' ? 'src' : 'pv');
        }}
        fileButton={phoneFileButton} fileOpen={menu === 'phone-file'} warmFile={warmPhoneFile} onFile={() => openPhoneFile()} />, mobileHeader)}
      {fileSlot && fileUp && createPortal(fileMenuEl, fileSlot)}
      {slots.aa && createPortal(aaEl, slots.aa)}
      {slots.ex && createPortal(exportEl, slots.ex)}
      {mobileHeader && menu === 'phone-file' && FileSheet && <FileSheet name={fileName} initial={phoneFileStart.current} opener={phoneFileButton.current}
        dismiss={() => setMenu('')} documents={() => openDocuments(phoneFileButton.current)} output={() => openOutput(phoneFileButton.current)}
        outline={() => openInspTab('outline', undefined, phoneFileButton.current ?? undefined)} images={openAssets}
        newTab={newDoc} template={newFromTemplate} saveAs={saveAs} clear={!ws && !!src.trim() && clearDoc}
        sample={src === SAMPLE} editable={canEdit()} workspace={!!ws} paste={!ws && !!src && pasteFromClipboard}
        issue={lineIssue && [lineIssue[0]!, () => openInspTab('checks', pos.ln, phoneFileButton.current ?? undefined)]}
        commands={() => emit('search', true)} about={onHome}
        status={editing ? `Ln ${pos.ln}, Col ${pos.col}${online ? '' : ' · Offline'}` : online ? '' : 'Offline'}
        size={[psz.ps, psz.set]} style={[docStyle, setDocStyleSaved]} width={[wide, toggleWide]} navigator={[navMode, changeNavMode]}
        editing={editing && { spell: [spell, setSpellSaved], wrap: [wrapOn, toggleWrap], lines: [lnOn, toggleLn],
          pair: [pairOn, togglePair], authorship: [authOn, toggleAuth], undo: canUndo, redo: canRedo, stepHistory: undo.stepHistory }}
        documentTheme={() => setXd({ k: 'theme', p: {} })} popout={popOut} zen={toggleZen} present={() => present(false, phoneFileButton.current)} />}
      {phoneOutput && Output && <Output items={exportItems} name={fileName} status={saveLabel}
        noted={!!readString(KEYS.mdNoted)?.includes(`"${tabsS.activeId}"`)} handle={canEdit() ? fh.current : null} save={fh.current && canEdit() ? save : undefined}
        opener={menuOpener.current} onClose={() => setMenu('')} />}
      {Documents && <Documents request={docsRequest} invoker={docsOpener.current} compact={!!mobileHeader} status={saveLabel} tabs={tabsRef.current} items={tabItems} text={src} name={custom}
        workspace={!!ws} readOnly={!canEdit() || wsReadOnly} toast={tabToast} notice={/too many tabs|could not load/i.test(flash) ? flash : ''}
        onNew={newDoc} onOpen={ws ? undefined : openFile} onSwitch={(id, close) => switchTab(id, () => {
          close();
          requestAnimationFrame(() => (uiRef.current.view === 'pv' ? out.current : ta.current)?.focus({ preventScroll: true }));
        })}
        onRename={renameTabLabel} onDuplicate={duplicateTab} onCloseTab={closeTabAt} onReopen={reopenTab} onRecent={openRecent}
        onCloseOthers={(id) => closeMany(tabsRef.current.tabs.filter((t) => t.id !== id).map((t) => t.id), id)}
        onCloseRight={(id) => closeMany(tabsRef.current.tabs.slice(tabsRef.current.tabs.findIndex((t) => t.id === id) + 1).map((t) => t.id), id)}
        onDismissToast={() => setTabToast(null)}
        tools={(run) => <>
          {ws ? <button type="button" onClick={() => run(() => setWsOpen(true))}>Files</button> : <>
            <details><summary>New from template…</summary>
              {TEMPLATES.map((t) => <button key={t.id} type="button" disabled={!canEdit()} onClick={() => run(() => newFromTemplate(t.id))}>{t.label}</button>)}
            </details>
          </>}
          <details><summary>More</summary>
            {!ws && <>
              <button type="button" disabled={!canEdit()} onClick={() => run(openFromUrl)}>Open URL…</button>
              <button type="button" disabled={!canEdit()} onClick={() => run(() => openVault(true))}>Open folder as vault…</button>
              <button type="button" disabled={!canEdit()} onClick={() => run(() => openVault(false))}>Open zip as vault…</button>
              {hasPrev && <button type="button" disabled={!canEdit()} onClick={() => run(restore)}>Restore previous</button>}
              <button type="button" disabled={!canEdit()} onClick={() => run(loadSample)}>Load sample</button>
              {base && <a href={base} target="_blank" rel="noreferrer">Open original URL</a>}
              {canBack && <button type="button" onClick={() => run(() => goHistory(-1))}>Previous source</button>}
              {canFwd && <button type="button" onClick={() => run(() => goHistory(1))}>Next source</button>}
            </>}
            <a href={url('/app/inspect/')}>Skill inspector</a>
            <button type="button" onClick={() => run(openAssets)}>Images…</button>
            <button type="button" onClick={() => run(installApp)}>Install app</button>
          </details>
        </>}
      />}
      <div class="pv-save-error" role={compact ? undefined : 'status'} aria-live={compact ? undefined : 'polite'} data-focus-hide={!(compact && (saveFailed || fileWriteFailed)) || undefined} data-error={saveFailed || fileWriteFailed || undefined}
        onFocusOut={(ev) => { if (compact && !(ev.relatedTarget as Element | null)?.closest('.pv-keys')) setKeysFocused(false); }}>
        <span role={compact ? 'alert' : undefined}>{saveFailed ? 'Not saved · browser storage is full or blocked' : fileWriteFailed ? 'Save failed · could not write to the file' : ''}</span>
        {(saveFailed || fileWriteFailed) && <button type="button" class="pv-btn" onPointerDown={(ev) => { if (phoneKeys) ev.preventDefault(); }} onClick={ex('Download Markdown (.md)')}>{compact && phoneKeys ? 'Download copy' : 'Export Markdown'}</button>}
      </div>

      <div class="pv-split" data-view={view} ref={splitEl} style={`--pvr:${split}`}>
        {ws && PanelC && !zen && <PanelC {...panelProps(fileInfo, ws.origin.kind === 'vault' ? siteDialog : undefined)} />}
        {inspAvail && inspOpen && !InspC && <aside class="pv-insp" aria-label="Inspector" aria-busy="true" data-focus-hide />}
        {inspAvail && inspOpen && InspC && <InspC key={tabsS.activeId} phone={!!slots.phone} opener={inspOpener.current} restoreFocus={focusInspHeading} onClose={inspCover ? closeInspCover : undefined} onFix={fixFrontmatter} focusLine={checkFocus} mode={skillMode ? 'skill' : 'doc'} report={skillRep} onOpenFinding={openFinding} tab={inspTab} onTab={pickInspTab} renderOutline={() => <>{renderOutline(editing, pickHead, goFromInspector, moveOutlineSection, nudgeOutlineSection)}{mobileHeader && <button type="button" class="pv-btn pv-outline-documents" onClick={() => { closeInspCover(); openDocuments(); }}>Documents</button>}</>} fmRows={fm?.rows ?? []} onEditProp={editProp} issues={issues} onGoto={goFromInspector} trailing={trailing} onFixTrailing={fixTrailingNow} src={lazy} goal={zp.goal} auth={authOn && auth.current ? auth.current.stats() : undefined} onAuthExport={() => { const j = auth.current?.json(); if (j) { download(withExt('authorship.json'), 'application/json', j); say('DOWNLOADED AUTHORSHIP RECORD'); } }} onAuthClear={() => { auth.current?.clear(); setAuthTick((n) => n + 1); say('AUTHORSHIP RECORD CLEARED'); }} renderNotes={() => (NtL ? <NtL /> : (void notes(), null))} renderHistory={() => StudioHistory && <StudioHistory embedded initialTab={histSub.current} onTab={(t) => { histSub.current = t; }} src={src} baseline={baseline} onApply={applyFromPanel} onJump={goFromInspector} onSnapshot={snapshotNow} onClose={() => {}} />} />}
        <section class="pv-pane pv-src" aria-label="Editor" inert={inspCover}>
          {renderFormattingToolbar(editing, canUndo, canRedo, undo.stepHistory, applyTool, find.open, find.open ? () => closeFind() : openFind)}
          {/* thanh SAMPLE nằm NGAY DƯỚI thanh công cụ: hộp Find định vị ở top:44px (ngay dưới thanh công cụ) nên chỉ che tạm thanh này, không đè lên thanh công cụ */}
          {!isPhoneWidth() && sampleBar}
          {find.open && !fileMenuOpen && editing && FindC && (
            <FindC hidden={hideEditorFind}
              q={find.q} r={find.r} regex={find.regex} cs={find.cs} count={found.matches.length} idx={fIdx} error={found.error} status={found.timedOut ? 'timeout' : found.pending ? 'pending' : undefined} inputRef={findInput}
              onQ={(q) => setFind((f) => ({ ...f, q, idx: 0 }))} onR={(r) => setFind((f) => ({ ...f, r }))}
              onRegex={() => setFind((f) => ({ ...f, regex: !f.regex, idx: 0 }))} onCase={() => setFind((f) => ({ ...f, cs: !f.cs, idx: 0 }))}
              onNext={() => goMatch(fIdx + 1)} onPrev={() => goMatch(fIdx - 1)} onReplace={replaceMatches} onClose={closeFind}
            />
          )}
          <div class="ed">
            {renderEditorGutter(gut, onGutClick, lineCount * lh + 2 * PAD, PAD + win.from * lh, gutRows)}
            <div class={'ed-main' + (focused ? ' on' : '')}>
              {renderEditorLayer({
                inner, wrapped, zen, curBox, cursorTop: PAD + (pos.ln - 1) * lh,
                boxes, lintBoxes, hlChunks, highlightTop: win.from * lh, onRemove: undo.domRemoved,
              })}
              <textarea
                ref={ta} class="ed-ta" value={src} wrap={wrapped ? 'soft' : 'off'} spellcheck={spell !== 'off'} lang="en" autocomplete="off" autocapitalize="off"
                readOnly={wsBusy || ro || lockPending || (ws !== null && (wsReadOnly || wsPath === null))} aria-label="Markdown, press Esc to leave the editor" placeholder="Write or paste Markdown, or type / for blocks"
                aria-autocomplete="list" aria-controls={slash && slashItems.length ? 'pv-slash' : undefined}
                aria-activedescendant={slash && slashItems.length ? `pv-slash-${Math.min(slash.sel, slashItems.length - 1)}` : undefined}
                onInput={(ev) => { if (!undo.onInput(ev as InputEvent, lastInput, inCommit)) return; setSrc((ev.target as HTMLTextAreaElement).value); caret(); if (!(ev as InputEvent).isComposing) syncSlash(); }}
                onKeyDown={(ev) => {
                  if (menu === 'keys' && ev.key === 'Escape' && !composing.current && !ev.isComposing) {
                    ev.preventDefault(); ev.stopPropagation(); setMenu(''); return;
                  }
                  onKeyDown(ev);
                }} onClick={onEdClick} onScroll={onEdScroll} onPaste={onPaste}
                onBeforeInput={undo.onBeforeInput}
                onCompositionStart={() => { composing.current = true; compositionEpoch.current++; }}
                onCompositionEnd={() => { composing.current = false; }}
                onFocus={() => { undo.flush(); setFocused(true); preloadTurndown(); }} onBlur={(ev) => {
                  undo.breakRun();
                  if (phone && (ev.relatedTarget as Element | null)?.closest('.pv-keys, .pv-save-error')) {
                    if (menu === 'keys' && menuRange.current?.version === documentVersion.current) saveMenuRange(ev.currentTarget);
                    setKeysFocused(true);
                  }
                  else checkLink(true);
                  setFocused(false);
                  setSlash(null);
                }}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={(ev) => {
                  const transfer = ev.dataTransfer;
                  if (!transfer?.files.length) return;
                  ev.preventDefault();
                  const fs = [...transfer.files];
                  const files = droppedFiles(transfer);
                  const imgs = fs.filter((f) => f.type.startsWith('image/'));
                  if (imgs.length) insertImages(imgs); else enqueueFiles(files);
                }}
              />
              {tcell && !slash && (
                <div class="pv-tbar" role="toolbar" aria-label="Table" style={tbarPos ? `top:${tbarPos.top}px;left:${tbarPos.left}px` : undefined} onPointerDown={(ev) => ev.preventDefault()}>
                  <span class="pv-tbar-g">
                    <button type="button" title="Insert a row above" aria-label="+ above Insert a row above" onClick={() => runTableOp('row-above')}><Icon n="rowabove" /></button>
                    <button type="button" title="Insert a row below" aria-label="+ below Insert a row below" onClick={() => runTableOp('row-below')}><Icon n="rowbelow" /></button>
                    <button type="button" title="Delete this row" aria-label="delete Delete this row" disabled={tcell.row <= 1} onClick={() => runTableOp('row-del')}><Icon n="rowdel" /></button>
                  </span><span class="pv-tbar-g">
                    <button type="button" title="Insert a column to the left" aria-label="+ left Insert a column to the left" onClick={() => runTableOp('col-left')}><Icon n="colleft" /></button>
                    <button type="button" title="Insert a column to the right" aria-label="+ right Insert a column to the right" onClick={() => runTableOp('col-right')}><Icon n="colright" /></button>
                    <button type="button" title="Delete this column" aria-label="delete Delete this column" onClick={() => runTableOp('col-del')}><Icon n="coldel" /></button>
                  </span><span class="pv-tbar-g">
                  {(['left', 'center', 'right'] as const).map((a) => {
                    const sep = tcell.rows[1]?.[tcell.col] ?? '';
                    const on = a === 'left' ? sep.startsWith(':') && !sep.endsWith(':') : a === 'center' ? sep.startsWith(':') && sep.endsWith(':') && sep.length > 1 : !sep.startsWith(':') && sep.endsWith(':');
                    return <button key={a} type="button" aria-pressed={on} title={`Align this column ${a}`} aria-label={a} onClick={() => runTableOp(`align-${a}`)}><Icon n={a === 'left' ? 'alignleft' : a === 'center' ? 'aligncenter' : 'alignright'} /></button>;
                  })}
                  </span><span class="pv-tbar-g">
                    <button type="button" title="Sort rows by this column, ascending" aria-label="A-Z Sort rows by this column, ascending" onClick={() => runTableOp('sort-asc')}><Icon n="sortasc" /></button>
                    <button type="button" title="Sort rows by this column, descending" aria-label="Z-A Sort rows by this column, descending" onClick={() => runTableOp('sort-desc')}><Icon n="sortdesc" /></button>
                  </span>
                </div>
              )}
              {selPos && (
                <div class="pv-selbar" aria-hidden="true" style={`left:${selPos.left}px;top:${selPos.top}px`} onPointerDown={(ev) => ev.preventDefault()}>
                  <button type="button" tabIndex={-1} class="pv-b" onClick={() => applyTool('b')}>B</button>
                  <button type="button" tabIndex={-1} onClick={() => applyTool('i')}>I</button>
                  <button type="button" tabIndex={-1} class="pv-s" onClick={() => applyTool('s')}>S</button>
                  <i />
                  <button type="button" tabIndex={-1} onClick={() => applyTool('link')}><Icon n="link" /></button>
                  <button type="button" tabIndex={-1} onClick={() => applyTool('code')}><Icon n="code" /></button>
                  <button type="button" tabIndex={-1} aria-haspopup="menu" aria-expanded={selMenu} aria-label="More transforms" title="Transform selection" onClick={() => setSelMenu(!selMenu)}>⋯</button>
                  {selMenu && (
                    <div class="pv-selmenu" role="menu" aria-label="Transform selection">
                      {QUICK_TRANSFORMS.map((id) => <button key={id} type="button" role="menuitem" tabIndex={-1} onClick={() => { setSelMenu(false); runTransform(id); }}>{TRANSFORMS.find((t) => t.id === id)!.label}</button>)}
                      <button type="button" role="menuitem" tabIndex={-1} onClick={() => { setSelMenu(false); emit('search', '>transform'); }}>All transforms…</button>
                    </div>
                  )}
                </div>
              )}
              {slash && slashItems.length > 0 && slashPos && (
                <ul class={'pv-slash' + (slash.kind === 'slash' ? '' : ' pv-comp')} id="pv-slash" ref={slashBox} role="listbox" aria-label={slash.kind === 'slash' ? 'Insert block' : slash.kind === 'anchor' ? 'Link to heading' : slash.kind === 'footnote' ? 'Footnotes' : 'Pasted images'} tabIndex={0} style={`left:${slashPos.left}px;top:${slashPos.top}px`} onPointerDown={(ev) => ev.preventDefault()}>
                  {slashItems.map((it, k) => (
                    <li key={it.id} id={`pv-slash-${k}`} role="option" aria-selected={k === Math.min(slash.sel, slashItems.length - 1)} class="pv-slash-i"
                      onClick={() => pickSlash(it)} onMouseEnter={() => setSlash({ ...slash, sel: k })}>
                      <span>{it.label}</span><i>{it.hint}</i>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {mobileHeader && !welcomeUp && !zen && <div class="pv-phone-edit-status">
            <PhoneFilename name={fileName} /><span>· Ln {pos.ln}, Col {pos.col} · {phoneSaved ? 'Saved' : 'Not saved'}</span>
          </div>}
        </section>

        <div class="pv-sep" role="separator" aria-orientation="vertical" aria-label="Resize editor and preview" aria-valuemin={25} aria-valuemax={75} aria-valuenow={split} tabIndex={0}
          title="Drag to resize, double-click to reset"
          onPointerDown={dragSplit} onDblClick={() => setSplitSaved(50)}
          onKeyDown={(ev) => { if (ev.key === 'ArrowLeft') { ev.preventDefault(); setSplitSaved(split - 2); } else if (ev.key === 'ArrowRight') { ev.preventDefault(); setSplitSaved(split + 2); } else if (ev.key === 'Home') { ev.preventDefault(); setSplitSaved(50); } }} />
        <section class="pv-pane pv-view" aria-label="Preview" inert={inspCover}>
          <div class="pv-vb">
            <i class="pv-prog" ref={rd.barRef} aria-hidden="true" hidden />
            <div class="pv-out" ref={out} tabIndex={0} onClick={onPreviewClick} onDblClick={onPreviewDbl} onScroll={onPvScroll}>
              <div class="pv-page" data-stale={pvStale ? '1' : undefined} aria-busy={pvStale ? 'true' : undefined}>
                {printToc && heads.length > 0 && (
                  <nav class="pv-ptoc" aria-label="Contents">
                    <p class="pv-ptoc-h">Contents</p>
                    <ol>{heads.filter((h) => h.level <= 3).map((h) => <li key={h.id} class={'l' + h.level}><a href={'#' + h.id}>{h.text}</a></li>)}</ol>
                  </nav>
                )}
                <article class="md-doc" ref={doc} data-doc={docStyle === 'default' ? undefined : docStyle} />
                <div class="pv-cur" ref={curBar} aria-hidden="true" hidden />
                {src.trim() === '' && !pvStale && !welcomeUp && <div class="pv-empty"><p>Nothing to preview yet. Write in the editor and the formatted page appears here.</p>
                  <span class="pv-empty-acts"><button type="button" class="pv-btn" onClick={loadSample}>Load sample</button><button type="button" class="pv-btn" disabled={lockPending} onClick={pasteFromClipboard}>Paste from clipboard</button><button type="button" class="pv-btn" onClick={() => { void openFile(); }}>Open a file…</button></span></div>}
              </div>
            </div>
            {!zen && renderSectionNav((opener) => openInspTab('outline', undefined, opener))}
          </div>
        </section>
        {welcomeUp && <div class="wc-host" inert={inspCover} onClick={onWelcomeClick}><WelcomeCard locked={lockPending || ro} recent={recentDocs.length > 0 && <div class="wc-recent">
          <p>Recent</p>
          {recentDocs.map(({ snap, title }) => <button class="wc-b" key={snap.id} type="button" onClick={() => openRecent(snap, title)}>{title}</button>)}
        </div>} /></div>}
      </div>

      {phone && renderPhoneKeys(keyStart, phoneAction, menu === 'keys', canUndo, canRedo,
        canEdit() && !lockPending && !wsBusy && (!ws || (!wsReadOnly && wsPath !== null)),
        focused && ta.current ? ta.current.selectionStart !== ta.current.selectionEnd :
          !!menuRange.current && menuRange.current.start !== menuRange.current.end, keysModule?.PhoneKeyMenu, setKeysFocused)}
      {zen && (ZenCards ? (
        <ZenCards
          name={fileName} onHome={onHome} words={st.words} chars={st.chars} prefs={zp} read={zr} menu={zMenu} sel={zSelPos} saved={saveInfo} copyTimer={zCopyTimer}
          selection={zSel && !zr ? (() => { const x = src.slice(zSel.s, zSel.e); return { words: (x.match(/\S+/g) ?? []).length, chars: x.length }; })() : null}
          main={ZEN_MAIN} more={ZEN_MORE} onSave={ex('Download Markdown (.md)')} onPresent={present} onMove={(from, before) => { const t = ta.current; if (!t) return; const r = moveSection(t.value, from, before); if (r) { commit(r); say('MOVED SECTION'); } else say('CANNOT MOVE A SECTION INTO ITSELF'); }} heads={heads} activeId={zr ? active : (heads.filter((h) => h.level <= 3 && h.line <= pos.ln).pop()?.id ?? '')} onTool={applyTool}
          onMenu={setZMenu} compositionTarget={() => composing.current ? ta.current : null} onRead={setZr} onPrefs={setZp} onExit={toggleZen}
          onTheme={() => emit('theme')} onJump={(id) => { const h = heads.find((x) => x.id === id); if (!h) return; if (zr) jumpTo(h); else goToLine(h.line); }}
          renderSectionNav={renderSectionNav} onCopy={copyZen} goals={GOALS} copied={zCopied} showInitialChromeNote={zp.chrome === 'hidden' || zp.chrome !== zenStart.current.chrome || zChromeToggled.current}
          readingMinutes={(words, progress) => progress === null ? minsFor(words) : minsLeft(words, progress)}
        />
      ) : (
        <div class="zc-keep zc-top on">
          <span class="zc zc-split">
            <button type="button" class="zc-x zc-fallback-exit" ref={rememberZenExit} aria-label="Exit Zen" title="Exit Zen (Esc)" onClick={toggleZen}><Icon n="exitZen" s={20} /></button>
          </span>
        </div>
      ))}
      <div class="pv-notices">
      {pendingShare === null && blockedN > 0 && renderBlockedImagesNotice(blockedN, allowImages)}
      {ro && <div class="pv-ro" role="status" data-focus-hide><span>Open in another window, so read-only here.</span><button type="button" disabled={lockPending || wsBusy} onClick={takeOver}>Take over</button></div>}
      {ws && wsIssue && WorkspaceIssue && <WorkspaceIssue {...wsIssue} />}
      {tabToast && <div class="pv-toast" role="status" data-focus-hide><span>{tabToast.message}.</span><button type="button" onClick={() => reopenTab()}>{!slots.phone ? 'Reopen' : tabToast.multiple ? 'Reopen last tab' : 'Undo'}</button><button type="button" class="pv-toast-x" aria-label="Dismiss" onClick={() => setTabToast(null)}>×</button></div>}
      {undoBar && renderReplaceUndoNotice(undoBar, undoReplace, () => { clearTimeout(undoTimer.current); setUndoBar(null); })}
      </div>
      <span class={slots.phone && flash && !(fileWriteFailed && flash.startsWith('Save failed')) ? 'pv-phone-flash pv-flash' : 'pv-phone-flash'} data-opened={flash.startsWith('Opened ') || undefined} data-sample={flash === SAMPLE_NOTICE || undefined}
        role="status" aria-live="polite" aria-atomic="true">{slots.phone && !(fileWriteFailed && flash.startsWith('Save failed')) ? flash : ''}</span>
      <div class="pv-mode" data-focus-hide>
        <span class="pv-modetag" data-busy={busy ? '1' : undefined}><i class="pv-dot" aria-hidden="true" /><span>{busy ? 'RENDERING' : 'READY'}</span></span>
        {!online && <span class="pv-offline" title="No network. Editing, preview and export still work; Open URL and web images do not.">Offline</span>}
        <span class="pv-pos">Ln {pos.ln}, Col {pos.col}</span>
        <button type="button" class="pv-modebtn pv-words" title="Every word in the file, code and tables included. Click for Checks → Writing, which counts prose only." onClick={(ev) => toggleInspTab(skillMode ? 'findings' : 'checks', undefined, ev.currentTarget)}>{num(st.words)} words<span class="pv-more"> · {num(st.chars)} chars · {st.minutes} min</span></button>
        <span class="pv-left" ref={rd.leftRef} hidden />
        {inspAvail && lineIssue && <button type="button" class="pv-modebtn pv-curlint" title="Open this issue in Checks" aria-label={`Issue on this line: ${lineIssue[0]}`} aria-expanded={inspOpen && inspTab === 'checks' && checkFocus?.line === pos.ln} onClick={(ev) => toggleInspTab('checks', pos.ln, ev.currentTarget)}><span class="pv-warn" aria-hidden="true">!</span> {lineIssue[0]}</button>}
        <span class="pv-mode-r">
        {canWrite.current && (dirty ? <span class="pv-svt pv-svt-w" role="status">Unsaved changes</span> : saveInfo.ok && saveInfo.t ? <span class="pv-svt" title="Saved in this browser"><i class="pv-sv" aria-hidden="true" />Saved {saveInfo.t}</span> : null)}
        {inspAvail && <button type="button" class="pv-modebtn pv-chk" title={skillMode ? 'Open Findings in the inspector' : 'Open Checks in the inspector'} aria-expanded={inspOpen && inspTab === (skillMode ? 'findings' : 'checks')} onClick={(ev) => toggleInspTab(skillMode ? 'findings' : 'checks', undefined, ev.currentTarget)}>{skillMode ? (skillRep && skillRep.findings.length ? <><span class="pv-warn" aria-hidden="true">!</span> {skillRep.findings.length} {skillRep.findings.length === 1 ? 'finding' : 'findings'}</> : <><span class="pv-ok" aria-hidden="true">✓</span> No findings</>) : issues.length ? <><span class="pv-warn" aria-hidden="true">!</span> {issues.length} {issues.length === 1 ? 'issue' : 'issues'}</> : <><span class="pv-ok" aria-hidden="true">✓</span> No issues</>}</button>}
        {inspAvail && <span class="pv-sr" role="status" aria-live="polite">{skillMode ? (skillRep && skillRep.findings.length ? `${skillRep.findings.length} ${skillRep.findings.length === 1 ? 'finding' : 'findings'}` : 'No findings') : issues.length ? `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}` : 'No issues'}</span>}
        <button type="button" class="pv-modebtn" title="Changes since the last save and version history" aria-expanded={inspAvail && !skillMode ? inspHistory : histOpen} disabled={!editing} onClick={(ev) => { if (inspAvail && !skillMode) { toggleInspTab('history', undefined, ev.currentTarget); return; } toggleHistory(); }}>changes</button>
        <span role="status" aria-live="polite" class="pv-mode-s">
          {saveInfo.ok && saveInfo.t && <span class="pv-sr">Saved {saveInfo.t}</span>}
          {!slots.phone && flash && <span class="pv-flash">{flash}</span>}
        </span>
        </span>
        {view === 'split' && <button type="button" class="pv-sync" aria-pressed={syncOn} aria-label="Sync scroll" title={syncOn ? 'Sync scroll: on. Source and preview scroll together' : 'Sync scroll: off. Source and preview scroll on their own'} onClick={toggleSync}><Icon n={syncOn ? 'sync' : 'syncoff'} s={16} /></button>}
      </div>
      {assetsOpen && StudioAssets && <StudioAssets src={src} say={say} onClose={closeAssets}
        onInsert={(id, name) => { const t = ta.current; if (!t) return; const md = `![${altFromName(name)}](asset:${id})`; const s = t.selectionStart, e = t.selectionEnd; commit({ text: t.value.slice(0, s) + md + t.value.slice(e), start: s + md.length, end: s + md.length }); }} />}
      {histOpen && editing && !inspHistory && StudioHistory && <StudioHistory key={tabsS.activeId} src={src} baseline={baseline} onApply={applyFromPanel} onJump={(l) => goToLine(l)} onSnapshot={snapshotNow} onClose={() => setHistOpen(false)} />}
      {menu && menu !== 'phone-file' && !phoneOutput && <div class="pv-scrim" data-keys={menu === 'keys' || undefined} aria-hidden="true" onPointerDown={(ev) => { if (menu === 'keys') ev.preventDefault(); }} onClick={(ev) => { ev.preventDefault(); setMenu(''); }} />}
      {slides && StudioSlides && <StudioSlides key={slides.k} html={html} start={slides.start} doc={docStyle} dt={slideDt} onClose={closeSlides} onPrint={() => runPrint('slides')} />}
    </div>
  );
}
