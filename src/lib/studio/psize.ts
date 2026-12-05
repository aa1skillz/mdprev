/**
 * Preview size: cỡ chữ của bản xem (Read, Split). Ba bậc; .md-doc nhân cỡ chữ và nhịp dòng theo --rs / --rl (studio.css, `data-ps` trên `.pv`).
 * Zen Read không dùng hàm này: nó theo Size của menu Zen (cùng ba bậc s/m/l, nên `stepSize` dùng chung cho cả hai).
 */
export type PSize = 's' | 'm' | 'l';
export const PSIZES: readonly PSize[] = ['s', 'm', 'l'];
export const PSIZE_LABEL: Record<PSize, string> = { s: 'Small', m: 'Default', l: 'Large' };
export const isPSize = (v: unknown): v is PSize => v === 's' || v === 'm' || v === 'l';
/** Bậc kế tiếp theo hướng (+1 lớn hơn, -1 nhỏ hơn); dừng ở hai đầu. */
export const stepSize = (cur: PSize, dir: 1 | -1): PSize => PSIZES[Math.min(2, Math.max(0, PSIZES.indexOf(cur) + dir))]!;
