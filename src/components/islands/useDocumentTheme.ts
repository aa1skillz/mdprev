import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { NEWSPRINT, newsprintState, paperIsDark } from '../../lib/studio/default-theme';
import type { DocTheme, ThemeState } from '../../lib/studio/theme';

const isDark = () => document.documentElement.dataset['theme'] === 'dark';

export function useDocumentTheme(phone: boolean) {
  // theme tài liệu (mục 4): token đã lọc, áp lên .pv-out (biến) và .md-doc (phông, cỡ, độ rộng); module chỉ nạp khi có theme
  // Mặc định là Newsprint: dựng đồng bộ để lần vẽ đầu đã đúng theme (không chớp); theme đã lưu của người dùng thắng khi nạp xong
  const [dt, setDt] = useState<ThemeState | null>(() => { try { return localStorage.getItem('mdprev-doc-theme') === null ? newsprintState() : null; } catch { return newsprintState(); } });
  const [implicit, setImplicit] = useState(() => { try { return localStorage.getItem('mdprev-doc-theme') === null; } catch { return true; } }); // dt là mặc định ngầm (chưa ai chọn): không đi theo link, không đè giao diện tối
  const [dk, setDk] = useState(isDark);
  useEffect(() => { const o = new MutationObserver(() => setDk(isDark())); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => o.disconnect(); }, []);
  const exportDt = implicit && dk ? null : dt;
  const dtx = phone && dk && paperIsDark(dt?.t.paper) === false ? null : exportDt;
  const dtxRef = useRef(dtx); dtxRef.current = dtx;
  const slideDt = dtx ? { vars: dtx.vars, doc: { fontFamily: dtx.doc.fontFamily } } : null; // slide và cửa sổ người trình bày đi theo theme đọc
  const readDark = () => paperIsDark(dtxRef.current?.t.paper) ?? isDark(); // mặt đọc tối hay sáng (theme đọc thắng giao diện app)
  const themeOf = (t: unknown, save: boolean) => void import('../../lib/studio/theme').then((m) => { setImplicit(false); setDt(m.prepare(t)); if (save) m.saveCurrent(t as DocTheme); });
  useEffect(() => { try { const has = localStorage.getItem('mdprev-doc-theme') !== null; void import('../../lib/studio/theme').then((m) => { if (has) setImplicit(false); setDt(has ? m.savedCurrent() : m.prepare(NEWSPRINT)); m.applyUserCss(); }); } catch { /* bị chặn */ } }, []);
  return { dt, dtx, exportDt, implicit, dark: dk, slideDt, readDark, themeOf };
}

export function useDocumentAppearance(
  out: RefObject<HTMLDivElement | null>, doc: RefObject<HTMLElement | null>,
  dt: ThemeState | null, dtx: ThemeState | null,
  zen: boolean, zr: boolean,
) {
  useLayoutEffect(() => {
    const o = out.current; if (!o) return;
    for (const k of [...o.style]) if (k.startsWith('--') && k !== '--pane-w') o.style.removeProperty(k);
    for (const [k, v] of dtx?.vars ?? []) o.style.setProperty(k, v);
    o.toggleAttribute('data-dt', !!dtx);
  }, [dtx]);
  // Giữ typography của tài liệu khi đổi mặt giấy để vị trí đọc không reflow.
  useLayoutEffect(() => {
    const d = doc.current; if (!d) return;
    const typo = dt?.doc;
    // cỡ chữ của theme là mốc gốc, Preview size nhân lên (--rs). Zen Read thì Size của menu Zen (--zfs) và cột --zcol quyết định: không áp cỡ/độ rộng của theme (nếu áp, inline thắng CSS và Size S/M/L của Zen không có tác dụng)
    const zrd = zen && zr;
    d.style.fontFamily = typo?.fontFamily ?? '';
    d.style.fontSize = !zrd && typo?.fontSize ? `calc(${parseFloat(typo.fontSize)} * var(--pv-doc-px, 1px) * var(--rs, 1))` : '';
    d.style.maxWidth = !zrd ? typo?.maxWidth ?? '' : '';
  }, [dt, zen, zr]);
  // bề rộng khung xem cho sơ đồ rộng (CSS không có đơn vị theo khung chứa mà không phải dựng container-type, thứ làm phần tử fixed bên trong đổi mốc định vị)
  useEffect(() => {
    const o = out.current; if (!o || typeof ResizeObserver === 'undefined') return;
    const set = () => {
      const width = o.clientWidth;
      if (width) o.style.setProperty('--pane-w', width + 'px');
    };
    set();
    const ro = new ResizeObserver(set); ro.observe(o);
    return () => ro.disconnect();
  }, []);
}
