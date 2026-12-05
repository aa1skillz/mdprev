import type { RefObject } from 'preact';
import type { Match } from '../../lib/studio/find';
import { replaceAll, replaceOne } from '../../lib/studio/find-replace';

export function focusFind(input: HTMLInputElement | null) {
  if (!input?.getClientRects().length) return;
  const rect = input.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  if (rect.top < top || rect.bottom > top + (viewport?.height ?? innerHeight) || !input.contains(hit)) {
    input.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  input.focus({ preventScroll: true });
  input.select();
}

export function findSelection(editor: HTMLTextAreaElement | null) {
  const text = editor?.value.slice(editor.selectionStart, editor.selectionEnd) ?? '';
  return text.includes('\n') ? '' : text;
}

export function restoreFindFocus(opener: HTMLElement | null | undefined, fallback: HTMLElement | null) {
  (opener?.getClientRects().length ? opener : fallback)?.focus({ preventScroll: true });
}

export function showEditorMatch(editor: HTMLTextAreaElement, match: Match, top: number, lineHeight: number) {
  // Trên desktop Find có thể phủ phần đầu ô soạn. Trên phone nó có hàng riêng.
  const find = editor.closest('.pv-src')?.querySelector('.pv-find');
  const pad = find ? Math.max(0, find.getBoundingClientRect().bottom - editor.getBoundingClientRect().top) : 0;
  if (top < editor.scrollTop + lineHeight + pad || top > editor.scrollTop + editor.clientHeight - 2 * lineHeight) {
    editor.scrollTop = Math.max(0, top - pad - (editor.clientHeight - pad) * 0.35);
  }
  editor.setSelectionRange(match.index, match.index + match.length);
}

export function editorReplacement(src: string, matches: Match[], index: number | null, replacement: string, regex: boolean) {
  if (!matches.length) return;
  if (index === null) return { text: replaceAll(src, matches, replacement, regex), start: 0, end: 0 };
  const match = matches[index];
  if (!match) return;
  const { text, end } = replaceOne(src, match, replacement, regex);
  return { text, start: end, end };
}

interface Props {
  q: string; r: string; regex: boolean; cs: boolean; count: number; idx: number; error: string | undefined; status?: 'timeout' | 'pending' | undefined; inputRef: RefObject<HTMLInputElement | null>;
  /** chỉ đọc (Read, Zen Read): không có hàng Replace */
  ro?: boolean | undefined;
  hidden?: boolean;
  onQ(v: string): void; onR(v: string): void; onRegex(): void; onCase(): void; onNext(): void; onPrev(): void; onReplace(all: boolean): void; onClose(restoreFocus?: boolean): void;
}

/**
 * Thanh find/replace dành một hàng riêng trên phone. Enter = kết quả kế, Shift+Enter = kết quả trước, Esc = đóng.
 * Esc dừng ở đây (stopPropagation) để không kéo theo việc thoát zen.
 */
export function StudioFind(p: Props) {
  const key = (ev: KeyboardEvent, replace: boolean) => {
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (replace) p.onReplace(false); else if (ev.shiftKey) p.onPrev(); else p.onNext(); }
  };
  return (
    <div class="pv-find" hidden={p.hidden} role="search" aria-label="Find and replace" onKeyDown={(ev) => {
      if (ev.key !== 'Escape' || ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault(); ev.stopPropagation(); p.onClose();
    }}>
      <div class="pv-frow">
        <input ref={p.inputRef} class="pv-fin" value={p.q} placeholder="Find" aria-label="Find" spellcheck={false} onInput={(ev) => p.onQ((ev.target as HTMLInputElement).value)} onKeyDown={(ev) => key(ev, false)} />
        <span class="pv-fcount" role="status" aria-live={p.q ? 'polite' : 'off'}>{p.error ? 'invalid regex' : p.status === 'timeout' ? 'timed out' : p.status === 'pending' ? '…' : p.count ? `${p.idx + 1}/${p.count}` : p.q ? 'no results' : '0/0'}</span>
        <button type="button" class="pv-tool" title="Match case" aria-label="Match case" aria-pressed={p.cs} onClick={p.onCase}>Aa</button>
        <button type="button" class="pv-tool" title="Regular expression ($1 in the replacement)" aria-label="Regular expression" aria-pressed={p.regex} onClick={p.onRegex}>.*</button>
        <button type="button" class="pv-tool" title="Previous (Shift+Enter)" aria-label="prev Previous match" onClick={p.onPrev}>↑</button>
        <button type="button" class="pv-tool" title="Next (Enter)" aria-label="next Next match" onClick={p.onNext}>↓</button>
        <button type="button" class="pv-tool" title="Close (Esc)" aria-label="close Close find" onClick={() => p.onClose()}>×</button>
      </div>
      {!p.ro && <div class="pv-frow">
        <input class="pv-fin" value={p.r} placeholder="Replace" aria-label="Replace with" spellcheck={false} onInput={(ev) => p.onR((ev.target as HTMLInputElement).value)} onKeyDown={(ev) => key(ev, true)} />
        <button type="button" class="pv-tool" title="Replace this match (Enter in the replace field)" disabled={p.status === 'pending'} onClick={() => p.onReplace(false)}>replace</button>
        <button type="button" class="pv-tool" title="Replace all matches" disabled={p.status === 'pending'} onClick={() => p.onReplace(true)}>replace all</button>
      </div>}
    </div>
  );
}
