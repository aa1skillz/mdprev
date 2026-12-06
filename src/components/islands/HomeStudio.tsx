import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';

/**
 * Trang chủ `/`: ai đã có tài liệu riêng (hoặc mở link chia sẻ) thì editor nạp ngay. Khách lần đầu thấy khung tĩnh dựng sẵn và
 * editor (~170 KB JS) chỉ nạp khi họ bấm vào khung, hoặc Tab tới nó, nên trang đầu nhẹ và nhanh. Khung tĩnh là một nút bàn phím
 * được: thiếu điều đó, người dùng bàn phím sẽ không bao giờ có editor.
 */
export default function HomeStudio() {
  const [Studio, setStudio] = useState<ComponentType | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const facade = document.querySelector<HTMLElement>('.studio-facade');
    let started = false;

    const w = window as unknown as { __mdAct?: string; __mdKey?: string; __mdPaste?: unknown };
    const load = async (): Promise<void> => {
      if (started) return;
      started = true;
      root.dataset['studio'] = 'loading';
      try {
        const m = await import('./MarkdownStudio');
        setStudio(() => m.default);
      } catch {
        started = false; // không nạp được (mạng): cho phép bấm lại
        delete root.dataset['studio'];
        delete w.__mdPaste;
        facade?.querySelector('.wc-paste')?.removeAttribute('aria-disabled');
      }
    };

    if (root.dataset['returning'] === '1' || !facade) { void load(); return; }
    // Thẻ chào trong khung tĩnh: nút mang data-wact (start | open | sample). Nạp editor rồi MarkdownStudio đọc `__mdAct` khi mount.
    // "Inspect a skill" là liên kết thường: để trình duyệt điều hướng, không nạp editor. Phím in được đầu tiên cũng nạp editor và được
    // chuyển cho nó (`__mdKey`) để không nuốt mất chữ đầu tiên.
    const go = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('a[href]')) return;
      const act = t?.closest?.<HTMLElement>('[data-wact]')?.dataset['wact'];
      if (act === 'paste' || (w.__mdPaste && act === undefined)) return;
      w.__mdAct = act ?? 'focus';
      void load();
    };
    // Tab tới nút của thẻ chưa làm gì: nạp editor sẽ thay khung (nút biến mất giữa lúc Enter). Chỉ Tab vào phần khác của khung mới nạp.
    const warm = (e: Event) => { if ((e.target as HTMLElement | null)?.closest?.('.welcome')) return; go(e); };
    // Script inline của trang chủ đã bắt phím trước khi island hydrate.
    const typed = () => { void load(); };
    window.addEventListener('mdprev:home-type', typed);
    if (w.__mdKey || w.__mdAct || document.querySelector('#appbar-slot-phone[data-pending]')) typed();
    // chạm vào đâu trong khung cũng nạp editor; nút của thẻ là nút thật nên bàn phím (Tab tới, Enter) cũng dùng được
    facade.addEventListener('pointerdown', go);
    facade.addEventListener('focusin', warm);
    facade.addEventListener('click', go);
    return () => { window.removeEventListener('mdprev:home-type', typed); facade.removeEventListener('pointerdown', go); facade.removeEventListener('focusin', warm); facade.removeEventListener('click', go); };
  }, []);

  return Studio ? <Studio /> : null;
}
