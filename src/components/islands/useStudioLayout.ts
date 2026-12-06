import { useEffect, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { seamCenter, type SeamView } from '../../lib/studio/seam';

export function useAppBarSlots(root: RefObject<HTMLDivElement | null>) {
  // ≥900px: Aa, Inspector, Present và Export vào hai chỗ cắm ở cụm phải của header; nhóm chế độ ở lại thanh tài liệu (hàng 2) và bám đường chia ở đó
  // Export nằm ở header từ 641px, bản compact dùng lại menu ở hàng điều khiển dưới.
  const slotsNow = () => {
    const phone = matchMedia('(max-width: 640px)').matches;
    return {
      narrow: phone,
      aa: matchMedia('(min-width: 900px)').matches ? document.getElementById('appbar-slot-aa') : null,
      ex: phone ? null : document.getElementById('appbar-slot-export'),
      phone: phone ? document.getElementById('appbar-slot-phone') : null,
    };
  };
  const [slots, setSlots] = useState(slotsNow);
  useEffect(() => {
    const bounds = ['(max-width: 640px)', '(min-width: 900px)', '(min-width: 960px)'].map((q) => matchMedia(q));
    const sync = () => setSlots(slotsNow());
    for (const bound of bounds) bound.addEventListener('change', sync);
    return () => { for (const bound of bounds) bound.removeEventListener('change', sync); };
  }, []);
  // thanh trên đổi chiều cao (thanh tài liệu vào/ra, tên file dài làm nó xuống hàng): đo lại phần chừa cho editor
  useEffect(() => {
    const ab = document.querySelector('.appbar');
    if (!ab || typeof ResizeObserver === 'undefined') return;
    const refit = () => { const el = root.current; if (el) el.style.setProperty('--pv-top', el.getBoundingClientRect().top + window.scrollY + 'px'); };
    const ro = new ResizeObserver(refit); ro.observe(ab); refit();
    return () => ro.disconnect();
  }, []);
  return slots;
}

export function observeModeSeam(root: HTMLDivElement | null, splitNode: HTMLDivElement | null, view: SeamView, split: number, filesOpen: boolean, inspOpen: boolean) {
  const bar = root?.querySelector('.pv-bar') as HTMLElement | null;
  if (!bar || !splitNode) return;
  const place = () => {
    const seg = bar.querySelector('.pv-seg') as HTMLElement | null;
    if (!seg) return;
    const sr = splitNode.getBoundingClientRect();
    const panel = filesOpen ? (splitNode.querySelector('.wp') as HTMLElement | null) : null;
    const panelW = panel ? panel.getBoundingClientRect().width : 0;
    const sep = splitNode.querySelector('.pv-sep') as HTMLElement | null;
    const sepR = view === 'split' && sep ? sep.getBoundingClientRect() : null;
    const insp = inspOpen ? (splitNode.querySelector('.pv-insp') as HTMLElement | null) : null;
    const rightW = insp && getComputedStyle(insp).display !== 'none' ? insp.getBoundingClientRect().width : 0;
    const x = sepR && sepR.width > 0 ? sepR.left + sepR.width / 2 : seamCenter({ left: sr.left, width: sr.width }, split / 100, view, panelW, rightW);
    const br = bar.getBoundingClientRect();
    const segR = seg.getBoundingClientRect();
    const btn = (seg.querySelector('.pv-desk') as HTMLElement | null)?.getBoundingClientRect();
    const off = btn && btn.width > 0 ? btn.left + btn.width / 2 - segR.left : segR.width / 2; // từ mép trái nhóm tới tâm nút Split (hoặc tâm nhóm khi Split ẩn)
    bar.style.setProperty('--seg-off', `${off}px`);
    bar.style.setProperty('--seg-want', `${x - off - br.left}px`); // mép trái mong muốn của nhóm chế độ (trước khi kẹp): thanh tab dùng làm giới hạn phải, không phụ thuộc bề rộng của chính nó
    const leftEdges = ['.pv-title', '.pv-menuwrap-l'].map((q) => (bar.querySelector(q) as HTMLElement | null)?.getBoundingClientRect().right ?? br.left); // tên file và nút menu File ▾ đứng sau nó
    const left = Math.max(...leftEdges) + 12;
    const right = br.right - 12;
    const lo = left + off, hi = right - (segR.width - off);
    if (lo > hi) bar.dataset['seam'] = 'flow';
    else { bar.dataset['seam'] = 'seam'; bar.style.setProperty('--seam-x', `${Math.min(hi, Math.max(lo, x)) - br.left}px`); }
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(splitNode); ro.observe(bar);
  for (const q of ['.pv-title', '.pv-menuwrap-l']) { const n = bar.querySelector(q); if (n) ro.observe(n); }
  window.addEventListener('resize', place);
  return () => { ro.disconnect(); window.removeEventListener('resize', place); delete bar.dataset['seam']; bar.style.removeProperty('--seam-x'); bar.style.removeProperty('--seg-off'); bar.style.removeProperty('--seg-want'); };
}

export function observeSyncButton(sp: HTMLDivElement | null) {
  if (!sp) return;
  const mode = sp.parentElement?.querySelector('.pv-mode') as HTMLElement | null; if (!mode) return;
  const put = () => {
    const sep = sp.querySelector('.pv-sep') as HTMLElement | null; if (!sep || sep.offsetWidth === 0) return;
    const mr = mode.getBoundingClientRect(), r = sep.getBoundingClientRect();
    let lo = 0, hi = mr.width; // khoảng trống giữa cụm trái (Ready, Ln/Col, words…) và cụm phải (changes, Saved…)
    for (const e of Array.from(mode.children) as HTMLElement[]) { if (e.classList.contains('pv-sync') || e.hidden) continue; const b = e.getBoundingClientRect(); if (b.width === 0) continue; if (e.classList.contains('pv-mode-r')) hi = Math.min(hi, b.left - mr.left); else lo = Math.max(lo, b.right - mr.left); }
    lo += 18; hi -= 18; // nửa nút (12) + đệm
    const want = r.left + r.width / 2 - mr.left;
    if (lo > hi) mode.dataset['nosync'] = '1'; else delete mode.dataset['nosync']; // không còn chỗ: ẩn nút thay vì đè lên chữ
    mode.style.setProperty('--sync-x', `${Math.min(hi, Math.max(lo, want))}px`);
  };
  put();
  const ro = new ResizeObserver(put); ro.observe(sp); ro.observe(mode);
  const sep = sp.querySelector('.pv-sep'); if (sep) ro.observe(sep);
  for (const e of Array.from(mode.children)) ro.observe(e); // chữ trong thanh (số từ, Ln/Col) đổi bề rộng thì đo lại
  return () => { ro.disconnect(); mode.style.removeProperty('--sync-x'); delete mode.dataset['nosync']; };
}
