/**
 * Preview size: cỡ chữ của bản xem (Read, Split), nhớ ở KEYS.mdPsize. Zen Read không dùng khoá này mà theo Size của menu Zen (zp.size),
 * nên phím +/- và lệnh Palette đổi núm của bề mặt đang đọc: không bao giờ có hai núm cùng chỉnh một bề mặt.
 * Đổi cỡ làm layout dịch, từ BẤT KỲ nguồn nào (phím, menu View, menu Zen, Palette): lúc render, khi `ps` hoặc `zsize` vừa đổi và DOM vẫn
 * là của cỡ cũ, lấy neo đọc; rồi `hold` neo đó sau khi DOM đã áp cỡ mới (layout effect) để chỗ đang đọc đứng yên.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { KEYS, readString, writeString } from '../../lib/storage';
import { isPSize, stepSize, type PSize } from '../../lib/studio/psize';
import { readAnchor, type Anchor } from '../../lib/studio/reading';

export interface PSizeCtx {
  out: HTMLElement | null; doc: HTMLElement | null;
  /** Read thường / Zen Read: hai bề mặt "đang đọc" mà phím +/- tác động */
  read: boolean; zread: boolean;
  zsize: PSize; setZsize: (s: PSize) => void;
  hold: (a: Anchor, at: number) => void;
}

export function usePreviewSize(get: () => PSizeCtx) {
  const [ps, setPs] = useState<PSize>(() => { const v = readString(KEYS.mdPsize); return isPSize(v) ? v : 'm'; });
  const g = useRef(get); g.current = get;
  const c = get();
  const was = useRef({ ps, z: c.zsize });
  const pend = useRef<Anchor | null>(null);
  if (was.current.ps !== ps || was.current.z !== c.zsize) {
    const rel = c.zread ? was.current.z !== c.zsize : was.current.ps !== ps; // cỡ vừa đổi có ảnh hưởng tới bề mặt đang thấy không
    was.current = { ps, z: c.zsize };
    const v = rel && c.out && c.doc ? readAnchor(c.out, c.doc) : null;
    if (v) pend.current = v.anchor;
  }
  useLayoutEffect(() => { const a = pend.current; if (a) { pend.current = null; g.current().hold(a, 0); } }, [ps, c.zsize]);
  const set = (n: PSize) => { if (n !== ps) { setPs(n); writeString(KEYS.mdPsize, n); } };
  /** `force`: lệnh Palette/menu đổi Preview size cả khi chưa ở bề mặt đọc; phím trần chỉ tác động khi đang đọc. */
  const step = (dir: 1 | -1, force = false) => {
    const x = g.current();
    if (x.zread) x.setZsize(stepSize(x.zsize, dir));
    else if (x.read || force) set(stepSize(ps, dir));
  };
  return { ps, set, step };
}
