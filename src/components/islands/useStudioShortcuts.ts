import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';
import { emit, on } from '../../lib/bus';
import type { TabsState } from '../../lib/studio/tabs';
import { keyboardLayer, nativeLayer } from './studio-layers';

export interface StudioShortcutActions {
  toggleZen: () => void;
  zen: boolean;
  zenKey: (e: KeyboardEvent) => boolean;
  save: () => Promise<void>;
  openRail: () => void;
  openFind: () => void;
  cmd: (c: string) => void;
  size: (dir: 1 | -1) => void;
  cancelPending: () => boolean;
  dismissOverlay: () => boolean;
}

interface TabShortcuts {
  add: () => void;
  close: () => void;
  reopen: () => void;
  go: (index: number) => void;
  step: (dir: number) => void;
}

const typing = (el: EventTarget | null) => { const t = el as HTMLElement | null; return !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable); };

export function useStudioShortcuts(
  act: RefObject<StudioShortcutActions>,
  tabAct: RefObject<TabShortcuts>,
  tabsRef: RefObject<TabsState>,
) {
  useEffect(() => {
    const onWin = (ev: KeyboardEvent) => {
      if (ev.isComposing) return;
      const k = ev.key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey;
      const layer = keyboardLayer();
      const find = mod && !ev.shiftKey && !ev.altKey && k === 'f';
      const panels = mod && !ev.altKey && ev.code === 'Backslash';
      const outline = k === 'o' && !mod && !ev.altKey && !typing(ev.target);
      if (layer) {
        if (layer.matches('.pv-insp[data-cover]') && !document.querySelector('.pv-menu')) {
          if (find) { ev.preventDefault(); act.current.openFind(); }
          else if ((panels && ev.shiftKey) || outline) { ev.preventDefault(); act.current.cmd('inspector'); }
        }
        return;
      }
      if (act.current.zen && act.current.zenKey(ev)) return;
      if (ev.altKey && !ev.metaKey && !ev.ctrlKey) { // tab tài liệu: Alt+N mới, Alt+W đóng, Alt+Shift+T mở lại, Alt+1..9, Alt+PgUp/PgDn (Ctrl+T/W/Tab thuộc trình duyệt)
        const t = tabAct.current, many = tabsRef.current.tabs.length > 1;
        if (!ev.shiftKey && ev.code === 'KeyN') { ev.preventDefault(); t.add(); return; }
        if (!ev.shiftKey && ev.code === 'KeyW' && many) { ev.preventDefault(); t.close(); return; }
        if (ev.shiftKey && ev.code === 'KeyT') { ev.preventDefault(); t.reopen(); return; }
        if (!ev.shiftKey && many && /^Digit[1-9]$/.test(ev.code)) { ev.preventDefault(); t.go(Number(ev.code.slice(5)) - 1); return; }
        if (!ev.shiftKey && many && (ev.code === 'PageUp' || ev.code === 'PageDown')) { ev.preventDefault(); t.step(ev.code === 'PageUp' ? -1 : 1); return; }
      }
      // ⌘K trên Mac, Ctrl+K nơi khác (Ctrl+K trên Mac là "xoá tới cuối dòng" của ô soạn, không được chiếm)
      const mac = /Mac|iPhone|iPad/.test(navigator.platform);
      if ((mac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey) && !ev.shiftKey && !ev.altKey && k === 'k' && act.current.zen) { ev.preventDefault(); emit('search', '>zen '); return; } // lệnh zen bằng chữ
      if (panels) { ev.preventDefault(); act.current.cmd(ev.shiftKey ? 'inspector' : 'sidebar'); return; } // ⌘/Ctrl+\ panel file, ⌘/Ctrl+⇧+\ Inspector (⌘B/⌘I là đậm/nghiêng)
      if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && k === 'o') { ev.preventDefault(); act.current.openRail(); return; }
      if (find && (() => { const t = ev.target as HTMLElement | null; return !!t?.closest?.('.ed-main, .pv-find') || (!!t?.closest?.('.pv') && !t.closest('[role="dialog"], [role="alertdialog"], .pv-guard, .pv-menu')); })()) { ev.preventDefault(); act.current.openFind(); return; }
      if (outline) { ev.preventDefault(); act.current.openRail(); }
      if (!act.current.zen && ev.key === 's' && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !typing(ev.target)) { ev.preventDefault(); act.current.cmd('present'); }
      // Alt+P: trình chiếu từ slide đang soạn, cả khi đang ở mặt Read của zen (ô soạn đã có handler riêng)
      if (ev.altKey && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && ev.code === 'KeyP' && !(ev.target as HTMLElement | null)?.closest?.('.ed-ta')) { ev.preventDefault(); act.current.cmd('present-here'); }
    };
    window.addEventListener('keydown', onWin);
    const offStudio = on<{ cmd: string }>('studio', (d) => { if (!nativeLayer()) act.current.cmd(d.cmd); });
    // Esc đóng Palette thì không được kéo theo việc thoát zen. Palette tự đóng ngay trong lúc phát 'escape', nên chụp trạng thái lúc VỪA nhấn (pha capture, trước mọi handler khác)
    const pal = { open: false, atEsc: false };
    const offPal = on<boolean>('search-state', (o) => { pal.open = o; });
    const onCapture = (ev: KeyboardEvent) => {
      if (ev.isComposing) return;
      // Lightbox giữ keydown tại window capture, nên Save phải chạy trước lớp đó.
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 's') {
        ev.preventDefault(); void act.current.save(); return;
      }
      if (ev.key !== 'Escape') return;
      pal.atEsc = pal.open;
      if (!pal.open && !nativeLayer() && act.current.cancelPending()) {
        ev.preventDefault(); ev.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onCapture, true);
    const off = on<{ type: string; dir?: 1 | -1 }>('key', (a) => {
      if (a.type === 'focus') act.current.toggleZen();
      else if (a.type === 'size') act.current.size(a.dir ?? 1);
      else if (a.type === 'escape' && !pal.atEsc && !act.current.dismissOverlay() && act.current.zen) act.current.toggleZen();
    });
    return () => { window.removeEventListener('keydown', onWin); window.removeEventListener('keydown', onCapture, true); off(); offPal(); offStudio(); document.documentElement.removeAttribute('data-focus'); };
  }, []);
}
