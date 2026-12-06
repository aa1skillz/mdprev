import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { KEYS, readString, writeString } from '../../lib/storage';

export async function readWelcomeClipboard() {
  try { return await navigator.clipboard?.readText?.(); } catch { return undefined; }
}

interface WelcomeOptions {
  src: string;
  zen: boolean;
  ta: RefObject<HTMLTextAreaElement | null>;
  loadSample: () => void;
  openFile: () => Promise<void>;
  capturePasteTarget: () => () => boolean;
  pasteText: (text: string | undefined) => void;
  typeInto: (text: string) => void;
  showEditor: () => void;
}

export function useWelcomeCard({ src, zen, ta, loadSample, openFile, capturePasteTarget, pasteText, typeInto, showEditor }: WelcomeOptions) {
  /** Thẻ chào: chỉ khách chưa có tài liệu nào và chưa tắt thẻ (cờ KEYS.welcomed). Tắt khi gõ chữ đầu tiên, Esc, bấm một nút, hoặc tài liệu hết trống. */
  const [welcome, setWelcome] = useState(() => src === '' && readString(KEYS.welcomed) === null && !/^#[de]=/.test(location.hash));
  const pasteWelcome = (pending?: ReturnType<typeof readWelcomeClipboard>) => {
    const button = ta.current?.closest('.pv')?.querySelector<HTMLButtonElement>('.wc-paste');
    if (!button || button.disabled || button.hasAttribute('aria-disabled')) return;
    const valid = capturePasteTarget();
    const result = pending ?? readWelcomeClipboard();
    button.setAttribute('aria-disabled', 'true');
    void import('./welcome-paste').then((m) => m.finishWelcomePaste(result, button, valid, pasteText))
      .catch(() => {}).finally(() => button.removeAttribute('aria-disabled'));
  };
  const welcomeUp = welcome && src === '' && !zen;
  const dismissWelcome = () => { setWelcome(false); writeString(KEYS.welcomed, '1'); };
  useEffect(() => { if (welcome && src !== '') dismissWelcome(); }, [welcome, src]); // tài liệu có chữ bằng bất kỳ đường nào (dán, mở file, thả file, mẫu): thẻ hết nhiệm vụ
  // Không tự focus ô soạn khi tải trang (ăn mất điểm dừng Tab đầu tiên là "Skip to editor"); thay vào đó phím in được ở bất kỳ đâu đều đi vào tài liệu:
  useEffect(() => { // phím khi thẻ đang hiện: Esc tắt thẻ; phím in được khi focus không ở ô soạn thì đưa chữ vào tài liệu (không phím tắt nào được nuốt mất chữ đầu tiên)
    if (!welcomeUp) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], .pal')) return; // hộp thoại / palette đang mở: phím là của chúng
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); dismissWelcome(); ta.current?.focus(); return; }
      if (ev.key.length !== 1 || ev.key === '/' || ev.key === '?') return; // Tab, Enter, phím mũi tên, "/" (palette) và "?" (trợ giúp) không tắt thẻ
      const t = ev.target as HTMLElement | null;
      if (t === ta.current || t?.closest?.('button, a[href], input, textarea, select, [contenteditable="true"]')) return;
      const box = ta.current; if (!box || box.readOnly) return;
      ev.preventDefault(); ev.stopImmediatePropagation();
      typeInto(ev.key); dismissWelcome();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [welcomeUp]);
  const onWelcomeClick = (ev: MouseEvent) => {
    const act = (ev.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-wact]')?.dataset['wact'];
    if (act === 'sample') loadSample(); // hết trống ⇒ thẻ tự tắt
    else if (act === 'open') { if (!matchMedia('(max-width: 640px)').matches) dismissWelcome(); void openFile(); }
    else if (act === 'paste') pasteWelcome();
    else if (act === 'start') { dismissWelcome(); showEditor(); ta.current?.focus(); }
  };
  return { welcomeUp, dismissWelcome, onWelcomeClick, pasteWelcome };
}

export function useHomeWelcomeHandoff(
  srcRef: RefObject<string>,
  typeInto: (text: string) => void,
  ta: RefObject<HTMLTextAreaElement | null>,
  lockPending: boolean,
  dismissWelcome: () => void,
  loadSample: () => void,
  showOpenMenu: () => void,
  pasteWelcome: (pending?: ReturnType<typeof readWelcomeClipboard>) => void,
) {
  useEffect(() => {
    const w = window as unknown as { __mdAct?: string; __mdKey?: string; __mdLive?: boolean; __mdPaste?: ReturnType<typeof readWelcomeClipboard> };
    if (w.__mdLive || lockPending) return;
    const act = w.__mdAct, text = w.__mdKey, paste = w.__mdPaste, box = ta.current;
    delete w.__mdAct; delete w.__mdKey; delete w.__mdPaste;
    if (text && box && !box.readOnly && srcRef.current === '') { typeInto(text); dismissWelcome(); }
    else if (act === 'paste' && paste) pasteWelcome(paste);
    else if (act === 'sample') { loadSample(); box?.focus({ preventScroll: true }); }
    else if (act === 'open') { if (!matchMedia('(max-width: 640px)').matches) dismissWelcome(); showOpenMenu(); } // chọn file cần cử chỉ người dùng còn nóng; editor nạp muộn nên mở menu Open thay vì gọi hộp chọn file
    else if (act) { if (act === 'start') dismissWelcome(); box?.focus({ preventScroll: true }); }
    w.__mdLive = true; // con trỏ đã sẵn sàng và listener của thẻ đã gắn
  }, [lockPending]);
}
