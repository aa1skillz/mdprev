import { codeBlock, hr, image, math, link, table, toggleLines, wrapSel, type Edit, type LineKind } from '../../lib/studio/edit';
import type { TransformId } from '../../lib/studio/transform';
import type { IconName } from './icons';

export type Fn = (text: string, s: number, e: number) => Edit;
const lines = (k: LineKind): Fn => (t, s, e) => toggleLines(t, s, e, k);
const wrap = (b: string, a: string, ph: string): Fn => (t, s, e) => wrapSel(t, s, e, b, a, ph);

interface Tool { id: string; label: string; title: string; run?: Fn; cls?: string; icon?: IconName }
/** Transform thường dùng hiện trong menu ⋯ của thanh nổi; còn lại qua Palette (">transform"). */
export const QUICK_TRANSFORMS: TransformId[] = ['sort', 'unique', 'title', 'wrap-80', 'quotes-curly'];
export const GROUPS: Tool[][] = [
  [
    { id: 'b', label: 'B', title: 'Bold (Ctrl/⌘+B)', run: wrap('**', '**', 'bold'), cls: 'pv-b', icon: 'bold' },
    { id: 'i', label: 'I', title: 'Italic (Ctrl/⌘+I)', run: wrap('*', '*', 'italic'), icon: 'italic' },
    { id: 's', label: 'S', title: 'Strikethrough', run: wrap('~~', '~~', 'text'), cls: 'pv-s', icon: 'strike' },
    { id: 'code', label: 'code', title: 'Inline code', run: wrap('`', '`', 'code'), icon: 'code' },
  ],
  [
    { id: 'h1', label: 'H1', title: 'Heading 1', run: lines('h1'), icon: 'h1' },
    { id: 'h2', label: 'H2', title: 'Heading 2', run: lines('h2'), icon: 'h2' },
    { id: 'h3', label: 'H3', title: 'Heading 3', run: lines('h3'), icon: 'h3' },
    { id: 'toc', label: 'ToC', title: 'Insert a table of contents', icon: 'toc' },
  ],
  [
    { id: 'ul', label: '-', title: 'Bullet list', run: lines('ul'), icon: 'list' },
    { id: 'ol', label: '1.', title: 'Numbered list', run: lines('ol'), icon: 'ol' },
    { id: 'task', label: '[x]', title: 'Task list', run: lines('task'), icon: 'task' },
  ],
  [
    { id: 'quote', label: 'quote', title: 'Quote', run: lines('quote'), icon: 'quote' },
    { id: 'fence', label: 'block', title: 'Code block', run: codeBlock, icon: 'fence' },
    { id: 'hr', label: 'rule', title: 'Horizontal rule', run: hr, icon: 'hr' },
    { id: 'math', label: 'math', title: 'Formula', run: math, icon: 'math' },
  ],
  [
    { id: 'link', label: 'link', title: 'Link (Ctrl/⌘+K)', run: link, icon: 'link' },
    { id: 'image', label: 'image', title: 'Image', run: image, icon: 'image' },
    { id: 'table', label: 'table', title: 'Table', run: table, icon: 'table' },
  ],
];
export const GROUP_NAMES = ['Text style', 'Headings', 'Lists', 'Blocks', 'Insert'];

export const BY_KEY: Record<string, string> = { b: 'b', i: 'i', k: 'link' };
export const TOOLS = Object.fromEntries(GROUPS.flat().map((t) => [t.id, t]));
/** Thanh công cụ nổi của zen: nhãn gọn, dùng lại đúng hành động của thanh công cụ thường. */
const zenBtn = (id: string, label?: string) => ({ id, label: label ?? TOOLS[id]!.label, title: TOOLS[id]!.title, cls: TOOLS[id]!.cls, icon: TOOLS[id]!.icon });
export const ZEN_MAIN = [zenBtn('h1'), zenBtn('h2'), zenBtn('h3'), zenBtn('b'), zenBtn('i'), zenBtn('link'), zenBtn('quote', '>'), zenBtn('ul', '•'), zenBtn('ol')];
export const ZEN_MORE = [zenBtn('s'), zenBtn('code', '`code`'), zenBtn('fence', 'block'), zenBtn('task'), zenBtn('table')];
