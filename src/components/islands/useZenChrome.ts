import { useEffect, type Dispatch, type StateUpdater } from 'preact/hooks';
import type { RefObject } from 'preact';
import { readPct } from '../../lib/studio/reading';

export function useZenChrome(
  zen: boolean,
  zr: boolean,
  html: string,
  out: RefObject<HTMLDivElement | null>,
  zCopyTimer: RefObject<number>,
  setZShow: (show: boolean) => void,
  setZMenu: (menu: boolean) => void,
  setZDark: (dark: boolean) => void,
  setZProg: Dispatch<StateUpdater<number | null>>,
) {
  // zen: chrome (rail, Copy, pill) dùng một trạng thái. Gõ: ẩn ngay, ngừng gõ ~1,5 giây thì hiện lại. Chuột: di chuyển thì hiện, đứng yên ~2,5 giây thì mờ và ẩn con trỏ chuột. Cuộn bằng bánh xe hoặc chạm ở mặt Đọc: ẩn.
  useEffect(() => {
    if (!zen) return;
    let idle = 0, still = 0;
    const html = document.documentElement;
    const wake = () => { html.removeAttribute('data-zidle'); clearTimeout(still); };
    const typed = () => { wake(); setZShow(false); clearTimeout(idle); idle = window.setTimeout(() => setZShow(true), 1500); };
    let scrollAt = 0, lastXY = '';
    let pending: ((ev: Event) => void) | null = null;
    // pointermove sau khi cuộn (Chrome bắn pointermove giả khi nội dung trượt dưới con trỏ, và chạm vuốt cũng bắn pointermove) làm chrome nháy: ẩn lúc cuộn rồi hiện lại ngay
    const move = (e?: PointerEvent) => {
      if (e && e.type === 'pointermove') {
        const xy = e.screenX + ',' + e.screenY;
        const same = xy === lastXY; lastXY = xy;
        if (e.pointerType !== 'mouse' || same || Date.now() - scrollAt < 700) return;
      }
      clearTimeout(idle); setZShow(true); html.removeAttribute('data-zidle'); clearTimeout(still);
      still = window.setTimeout(() => { setZShow(false); html.setAttribute('data-zidle', '1'); }, 2500);
    };
    const scroll = (e: Event) => { if ((e.target as HTMLElement | null)?.closest?.('.pv-out')) { scrollAt = Date.now(); wake(); setZShow(false); } }; // cuộn do người dùng (bánh xe, chạm), không phải cuộn do chương trình khi đổi mặt
    // bấm ra ngoài chrome thì đóng popover cài đặt; chạm cũng hiện chrome (iOS không có hover)
    const down = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.zc-keep')) setZMenu(false);
      // chạm trên mặt Đọc: chưa biết là chạm hay là bắt đầu vuốt, nên chờ nhả tay; vuốt (đã có cuộn) thì không hiện chrome
      if (e.pointerType === 'touch' && (e.target as HTMLElement | null)?.closest?.('.pv-out')) {
        const t0 = Date.now();
        const end = (ev: Event) => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); if (ev.type === 'pointerup' && scrollAt < t0) move(); };
        window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); // vuốt thì trình duyệt bắn pointercancel: gỡ cả hai
        pending = end;
        return;
      }
      move();
    };
    // 'input' ở pha bubble, SAU handler của textarea: setState ở pha capture làm Preact render bằng `src` cũ và ghi đè giá trị vừa gõ
    const syncDark = () => setZDark(document.documentElement.dataset['theme'] === 'dark');
    syncDark();
    const mo = new MutationObserver(syncDark);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('input', typed);
    window.addEventListener('pointermove', move); window.addEventListener('pointerdown', down); window.addEventListener('wheel', scroll, { passive: true }); window.addEventListener('touchmove', scroll, { passive: true });
    return () => { if (pending) { window.removeEventListener('pointerup', pending); window.removeEventListener('pointercancel', pending); } window.removeEventListener('input', typed); window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', down); window.removeEventListener('wheel', scroll); window.removeEventListener('touchmove', scroll); mo.disconnect(); clearTimeout(idle); clearTimeout(zCopyTimer.current); wake(); };
  }, [zen]);
  // zen mặt Read: % đã đọc. Nghe 'scroll' ở pha capture (scroll không nổi bọt); chỉ setState khi số nguyên đổi
  useEffect(() => {
    if (!zen || !zr) { setZProg(null); return; }
    let raf = 0;
    const calc = () => {
      const o = out.current; if (!o) return;
      const v = readPct(o.scrollTop, o.scrollHeight, o.clientHeight);
      setZProg((p) => (p === v ? p : v));
    };
    const onScroll = (e: Event) => { if (!(e.target as HTMLElement | null)?.classList?.contains('pv-out')) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(calc); };
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', calc);
    raf = requestAnimationFrame(calc);
    return () => { document.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', calc); cancelAnimationFrame(raf); };
  }, [zen, zr, html]);
}
