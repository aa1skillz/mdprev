import type { RefObject, VNode } from 'preact';
import { HlChunk } from './HlChunk';

// Giữ nút của từng dòng: thay innerHTML khi Ln vừa đổi có thể ngắt nhóm undo gốc của Chromium giữa lúc gõ.
export function renderEditorGutter(
  gut: RefObject<HTMLDivElement | null>, onGutClick: (ev: MouseEvent) => void, height: number, top: number, rows: readonly VNode[],
) {
  return (
    <div class="ed-gut" ref={gut} aria-hidden="true" onClick={onGutClick}>
      <div class="ed-gutin" style={`height:${height}px`}>
        <div class="ed-gutwin" style={`top:${top}px`}>{rows}</div>
      </div>
    </div>
  );
}

interface EditorLayerOptions {
  inner: RefObject<HTMLDivElement | null>;
  wrapped: boolean;
  zen: boolean;
  curBox: { top: number; h: number } | null;
  cursorTop: number;
  boxes: readonly { left: number; top: number; width: number; key: string; on: boolean }[];
  lintBoxes: readonly { left: number; top: number; width: number; key: number }[];
  hlChunks: readonly string[];
  highlightTop: number;
  onRemove: () => void;
}

// Gọi trực tiếp để giữ vị trí và key của HlChunk trong cây VNode của editor.
export function renderEditorLayer({
  inner, wrapped, zen, curBox, cursorTop, boxes, lintBoxes, hlChunks, highlightTop, onRemove,
}: EditorLayerOptions) {
  return (
    <div class="ed-layer" aria-hidden="true">
      <div class="ed-inner" ref={inner}>
        {!wrapped && <div class="ed-cur" style={`top:${cursorTop}px`} />}
        {wrapped && !zen && curBox && <div class="ed-cur" style={`top:${curBox.top}px;height:${curBox.h}px`} />}
        {boxes.map((b) => <i key={b.key} class={'ed-find' + (b.on ? ' on' : '')} style={`left:${b.left}px;top:${b.top}px;width:${b.width}px`} />)}
        {lintBoxes.map((b) => <i key={b.key} class="ed-lint" style={`left:${b.left}px;top:${b.top}px;width:${b.width}px`} />)}
        <pre class="ed-hl" style={`top:${highlightTop}px`}>{hlChunks.map((h, i) => <HlChunk key={i} html={h} onRemove={onRemove} />)}</pre>
      </div>
    </div>
  );
}
