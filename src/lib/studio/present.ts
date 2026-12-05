/** Kênh giữa màn chiếu (trong studio) và cửa sổ người trình bày (`/app/presenter/`). */
export const PRESENT_CHANNEL = 'mdprev-md-present';
export const PRESENTER_NAME = 'mdprev-md-presenter';

export type PresentMsg =
  | { t: 'state'; slides: { html: string; notes: string }[]; i: number; t0: number; blank: boolean; rev?: number; rt?: number; doc?: string; dt?: { vars: [string, string][]; doc: { fontFamily?: string | undefined } } | null }
  | { t: 'end' }
  | { t: 'hello' }
  | { t: 'go'; i: number }
  | { t: 'step'; d: number; s?: boolean } // s: lệnh từ phím cuộn (↓/Space/PageDown/↑...): bên nhận cuộn trong slide dài trước khi chuyển
  | { t: 'blank' }
  | { t: 'reset' }
  | { t: 'scroll'; i: number; f: number };

/** Mọi tin trên kênh mang mã phiên `sid` của màn chiếu: nhiều tab cùng chiếu (hoặc tab cũ bỏ quên) không lẫn vào nhau.
 *  Presenter mở kèm `?s=<sid>`; mở không kèm thì `sid` rỗng và nó gắn với phiên đầu tiên trả lời. */
export type Wire = PresentMsg & { sid: string };
export const newSession = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
/** Hàm gửi gắn mã phiên (đọc mã tại thời điểm gửi: presenter có thể gắn phiên muộn). */
export const sender = (bc: BroadcastChannel, sid: () => string) => (m: PresentMsg): void => { bc.postMessage({ ...m, sid: sid() } satisfies Wire); };

/** Các mục được hiện từng bước: li của danh sách cấp 1 trong slide (gốc là `.sl-doc`). */
export const STEP_SEL = ':scope > ul > li, :scope > ol > li';
/** Số bước hiện từng bullet của một slide (0 = không có danh sách). */
export function revealCount(html: string): number {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.querySelectorAll(STEP_SEL).length;
}

/** mm:ss (hoặc h:mm:ss khi quá một giờ). */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}

/** Slide dài: cuộn nội dung trong khung trước khi chuyển slide. `true` nếu đã cuộn (còn chỗ để cuộn theo hướng đó). */
export function scrollWithin(cv: HTMLElement | null | undefined, fwd: boolean): boolean {
  if (!cv) return false;
  const room = fwd ? cv.scrollHeight - cv.clientHeight - cv.scrollTop > 2 : cv.scrollTop > 2;
  if (room) cv.scrollBy({ top: (fwd ? 1 : -1) * cv.clientHeight * 0.8, behavior: 'smooth' });
  return room;
}

/**
 * Đồng bộ vị trí cuộn của slide hiện tại giữa màn chiếu và presenter, theo tỉ lệ 0..1 (hai khung có thể khác cỡ/hướng).
 * `root` chứa slide hiện tại (`.sv-canvas[data-overflow]`); trả về hàm gỡ. Áp dụng không hoạt ảnh
 * và bỏ qua sự kiện ở đúng vị trí vừa áp dụng để không dội ngược.
 */
export function syncScroll(bc: BroadcastChannel, sid: () => string, root: () => HTMLElement | null, index: () => number): { onMsg: (m: PresentMsg) => void; stop: () => void } {
  const post = sender(bc, sid);
  const canvas = () => root()?.querySelector<HTMLElement>('.sv-canvas[data-overflow="1"]') ?? null;
  const frac = (cv: HTMLElement) => { const r = cv.scrollHeight - cv.clientHeight; return r > 0 ? cv.scrollTop / r : 0; };
  let applied: { cv: HTMLElement; top: number } | undefined;
  const onScroll = (ev: Event) => {
    const cv = ev.target as HTMLElement;
    if (cv !== canvas() || (applied?.cv === cv && applied.top === cv.scrollTop)) return;
    applied = undefined;
    post({ t: 'scroll', i: index(), f: frac(cv) });
  };
  document.addEventListener('scroll', onScroll, true); // `root` có thể chưa render lúc gắn (presenter chờ state): nghe ở document, lọc theo canvas hiện tại
  return {
    onMsg: (m) => {
      if (m.t !== 'scroll' || m.i !== index()) return;
      const cv = canvas(); if (!cv) return;
      const top = m.f * (cv.scrollHeight - cv.clientHeight);
      if (Math.abs(cv.scrollTop - top) < 1) return; // scrollTop có thể được làm tròn theo px
      cv.scrollTo({ top, behavior: 'instant' });
      applied = { cv, top: cv.scrollTop };
    },
    stop: () => document.removeEventListener('scroll', onScroll, true),
  };
}
