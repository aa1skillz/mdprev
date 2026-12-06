/**
 * Bộ icon nét (stroke) cho giao diện: lưới 24, nét 1,85, đầu cắt thẳng, gót cong, màu theo `currentColor` nên đổi theo chủ đề.
 * Chỉ giữ những icon đang dùng; thêm icon mới thì vẽ cùng lưới và độ dày nét này.
 */
import { kindOf } from '../../lib/skills/vfs';
const P = {
  back: { d: 'M15 5l-7 7 7 7' },
  outline: { d: 'M4 6h16M4 12h10M4 18h13' },
  exitZen: { d: 'M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4' },
  pen: { d: 'M4 20l1-4.2L16.2 4.6l3.2 3.2L8.2 19z' },
  book: { d: 'M3 6.2c3-1.6 6-1.4 9 1 3-2.4 6-2.6 9-1V19c-3-1.6-6-1.4-9 1-3-2.4-6-2.6-9-1zM12 7.2V20' },
  dots: { f: 'M3.6 12a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0m6.5 0a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0m6.5 0a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0' },
  left: { d: 'M19 12H5M11 6l-6 6 6 6' },
  right: { d: 'M5 12h14M13 6l6 6-6 6' },
  word: { d: 'M8 5H5v14h3M16 5h3v14h-3M9 12h6' },
  phoneUndo: { d: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3' },
  phoneRedo: { d: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3' },
  keyboardDown: { d: 'M3.5 4.5h17v9h-17zM7 8h.01M11 8h.01M15 8h.01M8 11h8M8 18l4 3 4-3' },
  selectAll: { d: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8M8 12h8M8 15h5' },
  phoneCopy: { d: 'M8 8h11v12H8zM5 16V4h11' },
  cut: { d: 'M8.6 7a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0m0 10a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0M8.2 8.6L20 18M8.2 15.4L20 6' },
  paste: { d: 'M9 5H5v15h14V5h-4M9 3h6v4H9z' },
  line: { d: 'M5 7h14M5 12h14M5 17h14M3 12h.01M21 12h.01' },
  lineStart: { d: 'M5 5v14M20 12H9M13 8l-4 4 4 4' },
  lineEnd: { d: 'M19 5v14M4 12h11M11 8l4 4-4 4' },
  prevWord: { d: 'M20 12H8M12 8l-4 4 4 4M4 18h8' },
  nextWord: { d: 'M4 12h12M12 8l4 4-4 4M12 18h8' },
  phoneFind: { d: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 16l5 5' },
  tab: { d: 'M3 12h14M13 8l4 4-4 4M21 5v14' },
  indent: { d: 'M4 5h16M12 10h8M12 15h8M4 20h16M4 9l3.5 3L4 15' },
  outdent: { d: 'M4 5h16M12 10h8M12 15h8M4 20h16M7.5 9L4 12l3.5 3' },
  phoneBold: { d: 'M7 4h6a3.5 3.5 0 0 1 0 7H7zM7 11h7a3.5 3.5 0 0 1 0 9H7z' },
  phoneItalic: { d: 'M10 4h8M6 20h8M15 4L9 20' },
  phoneLink: { d: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1' },
  phoneTask: { d: 'M4 4h16v16H4zM8 12l3 3 5-6' },
  link: { d: 'M9 16H7.5a4 4 0 0 1 0-8H10v2M15 8h1.5a4 4 0 0 1 0 8H14v-2M8.5 12h7' },
  quote: { d: 'M10 6c-3.5.8-5 3.3-5 7v4h5v-5H5m15-6c-3.5.8-5 3.3-5 7v4h5v-5h-5' },
  code: { d: 'M8.5 6 3 12l5.5 6M15.5 6l5.5 6-5.5 6M13.7 4.5l-3.4 15' },
  fence: { d: 'M3 5h18v11a3 3 0 0 1-3 3H3zM9 9l-3 3 3 3M15 9l3 3-3 3' },
  list: { d: 'M9 6h12M9 12h9M9 18h12', f: 'M3 4.5h3v1A2 2 0 0 1 4 7.5H3zM3 10.5h3v1A2 2 0 0 1 4 13.5H3zM3 16.5h3v1A2 2 0 0 1 4 19.5H3z' },
  ol: { d: 'M10 6h11M10 12h9M10 18h11M3 5l2-1v6M3 10h4M3 14q4-2 4 1 0 1-4 4h2q2 0 2-1' },
  task: { d: 'm4 6 1.8 1.8L9 4M11 6h10M11 12h8M11 18h10M4 11h4v4H4z', f: 'M3 17h3v1a2 2 0 0 1-2 2H3z' },
  table: { d: 'M4 9h16v8a3 3 0 0 1-3 3H4zM4 14.5h16M10 9v11M15 9v11', f: 'M3 4h18v5H3z' },
  aa: { d: 'm3 19 5-14 5 14M5 14h6m4 5 3-9 3 9m-5-3h4' },
  panelL: { d: 'M4 5h16v11a3 3 0 0 1-3 3H4zM9 5v14', f: 'M4 5h5v14H4z' },
  insp: { d: 'M4 5h16v11a3 3 0 0 1-3 3H4zM15 5v14', f: 'M15 5h5v11a3 3 0 0 1-3 3h-2z' },
  chev: { d: 'm5 9 6 6q1 1 2 0l6-6' },
  fdoc: { d: 'M6 3h7l5 5v10a3 3 0 0 1-3 3H6zM13 3v5h5M9 12h6m-6 4h5' },
  fcode: { d: 'M6 3h7l5 5v10a3 3 0 0 1-3 3H6zM13 3v5h5M10 12l-2 2.5 2 2.5m4-5 2 2.5-2 2.5' },
  fimg: { d: 'M6 3h7l5 5v10a3 3 0 0 1-3 3H6zM13 3v5h5M6 18l4-4 2.5 2.5 2.5-2.5 3 3', f: 'M8.5 10h2.5v1q0 1.5-1.5 1.5h-1z' },
  ffile: { d: 'M6 3h7l5 5v10a3 3 0 0 1-3 3H6zM13 3v5h5' },
  pencil: { d: 'm4 16 10-10 4 4L8 20H4zM12 8l4 4M10 20h8a2 2 0 0 0 2-2', f: 'm14 6 2.2-2.2a1.5 1.5 0 0 1 2.1 0l1.9 1.9a1.5 1.5 0 0 1 0 2.1L18 10z' },
  split: { d: 'M4 5h16v11a3 3 0 0 1-3 3H4zM7 9h3M15 9h2M15 13h2', f: 'M11 4h2v16h-2z' },
  sync: { d: 'M3 6h6v9q0 3-3 3H3zM15 6h6v9q0 3-3 3h-3zM9 12h6' },
  syncoff: { d: 'M3 6h6v9q0 3-3 3H3zM15 6h6v9q0 3-3 3h-3zM9 12h1.5m3 0H15' },
  read: { d: 'M7 4h13v12a4 4 0 0 1-4 4H7zM10.5 9h6M10.5 13h6M10.5 16.5h4', f: 'M3 3h4v18H3z' },
  zen: { d: 'M4 9V5h4M16 5h4v4M20 15v1a3 3 0 0 1-3 3h-1M8 19H4v-4M9 11h6M9 14h5' },
  gear: { f: 'M10 2.8h4l.6 2.8 1.5.9 2.8-.9 2 3.4-2.1 2v1.9l2.1 2-2 3.4-2.8-.9-1.5.9-.6 2.9h-4l-.6-2.9-1.5-.9-2.8.9-2-3.4 2.1-2v-1.9L3.1 9l2-3.4 2.8.9 1.5-.9zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' },
  sun: { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2', f: 'M12 7.5h4.5V12c0 2.6-1.95 4.5-4.5 4.5A4.5 4.5 0 0 1 12 7.5z' },
  moon: { f: 'M12.45 3.1a6.8 6.8 0 0 0 7.8 9.25v.35a8.5 8.5 0 1 1-9.1-9.6z' },
  fplus: { d: 'M6 3h7l5 5v10a3 3 0 0 1-3 3H6zM13 3v5h5M12 11v7m-3.5-3.5h7' },
  folder: { d: 'M4 10h16v6a3 3 0 0 1-3 3H4z', f: 'M3 5h6l2.7 2.8H21v2.7H3z' },
  scan: { d: 'M4 8V4h4m8 0h4v4m0 8v1a3 3 0 0 1-3 3h-1m-8 0H4v-4M7 12h10' },
  undo: { d: 'm8.5 4-4 5 4 5M5 9h9.7a4.8 4.8 0 0 1 0 9.6H13', f: 'M10 17.6h3v1A2 2 0 0 1 11 20.6h-1z' },
  redo: { d: 'm15.5 4 4 5-4 5M19 9H9.3a4.8 4.8 0 0 0 0 9.6H11', f: 'M14 17.6h-3v1a2 2 0 0 0 2 2h1z' },
  hr: { d: 'M3 12h15q3 0 3-3', f: 'M7 6h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2zM7 16h2v2H7zm4 0h2v2h-2zm4 0h2v2h-2z' },
  math: { d: 'M4 5h16M4 19h13q3 0 3-3M7 5l9 14M16 5 7 19' },
  image: { d: 'M4 5h16v11a3 3 0 0 1-3 3H4zM4 16.5l4-3.8 3.1 2.8 4.7-4.3 4.2 4', f: 'M7 8h3v1.1A1.9 1.9 0 0 1 8.1 11H7z' },
  toc: { d: 'M3 5h18M8 10h13M8 15h10M3 20h14q4 0 4-2' },
  copy: { d: 'M9 9h11v7a4 4 0 0 1-4 4H9z', f: 'M3.5 3.5h12v2.25H6v9.75H3.5z' },
  check: { f: 'm3.2 12.25 2-2 4.05 4.05 9.6-9.1 1.95 2.05-9.9 9.5a2.4 2.4 0 0 1-3.35 0z' },
  bold: { d: 'M7 12h6a3.5 3.5 0 0 0 0-7H7v14h7a3.5 3.5 0 0 0 0-7h-1' },
  italic: { d: 'M10 5h9M5 19h6q3 0 3-2m-4 2 4-14' },
  strike: { d: 'M4 12h16M16 8c0-4-8-4-8 0 0 3 8 3 8 7 0 5-8 5-9 1' },
  h1: { d: 'M4 5v14M11 5v11q0 3-3 3M4 12h7M16 10l3-2v11' },
  h2: { d: 'M4 5v14M11 5v11q0 3-3 3M4 12h7M15 11a2.5 2.5 0 0 1 5 0c0 2-3 4-5 8h6' },
  h3: { d: 'M4 5v14M11 5v11q0 3-3 3M4 12h7M15 8h5l-3 4q4 0 4 3.5t-3.5 3.5H15' },
  trash: { d: 'M6 8l.8 12h7.4a3.2 3.2 0 0 0 3.2-3l.6-9M9 7V4h6v3M10 11v6M14 11v6', f: 'M3.5 6.5h17v2.8h-17z' },
  diff: { d: 'M12 4v8M8 8h8M8 18h6q2 0 2-2' },
  play: { f: 'M6.5 3.8 19 10.6a1.6 1.6 0 0 1 0 2.8L6.5 20.2z' },
  cmd: { d: 'M8 5v14a2.5 2.5 0 1 1-2.5-2.5h13a2.5 2.5 0 1 1-2.5 2.5V5a2.5 2.5 0 1 1 2.5 2.5h-13A2.5 2.5 0 1 1 8 5z' },
  rowabove: { d: 'M4 12h16v6q0 2-2 2H4zM4 16h16M12 3v6M9 6h6' },
  rowbelow: { d: 'M4 4h16v6q0 2-2 2H4zM4 8h16M12 15v6M9 18h6' },
  rowdel: { d: 'M4 4h16v6q0 2-2 2H4zM4 8h16m-11 7 6 6m0-6-6 6' },
  colleft: { d: 'M12 4h8v13q0 3-3 3h-5zM16 4v16M2 12h7M5.5 8.5v7' },
  colright: { d: 'M4 4h8v13q0 3-3 3h-5zM8 4v16M15 12h7m-3.5-3.5v7' },
  coldel: { d: 'M4 4h8v13q0 3-3 3h-5zM8 4v16m7-11 6 6m0-6-6 6' },
  alignleft: { d: 'M4 5h16M4 10h10M4 14h16M4 19h8q2 0 2-2' },
  aligncenter: { d: 'M4 5h16M7 10h10M4 14h16M7 19h8q2 0 2-2' },
  alignright: { d: 'M4 5h16M10 10h10M4 14h16M10 19h8q2 0 2-2' },
  sortasc: { d: 'M7 4v16M3 8l4-4 4 4M14 7h7M14 12h5M14 17h2q2 0 2-2' },
  sortdesc: { d: 'M7 4v16m-4-4 4 4 4-4M14 7h3M14 12h5M14 17h5q2 0 2-2' },
  x: { d: 'm5 5 14 14M19 5 5 19' },
  chevl: { d: 'm15 5-6 6q-1 1 0 2l6 6' },
  chevr: { d: 'm9 5 6 6q1 1 0 2l-6 6' },
  grid: { d: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v3q0 3-3 3h-3z' },
  notes: { d: 'M4 4h16v9a3 3 0 0 1-3 3H9l-5 4zM8 8h8m-8 4h5' },
  monitor: { d: 'M3 4h18v10a3 3 0 0 1-3 3H3zM8 21h8M12 17v4' },
  download: { d: 'M12 3v12M7 10l5 5 5-5M4 17v3h12a4 4 0 0 0 4-4', f: 'M10.75 3h2.5v6h-2.5z' },
  expand: { d: 'M8 4H4v4M16 4h4v4M20 16v1a3 3 0 0 1-3 3h-1M8 20H4v-4' },
  blank: { d: 'M4 5h16v11a3 3 0 0 1-3 3H4zM3 3l18 18' },
  reset: { d: 'M4 10a8 8 0 1 1 0 5M4 4v6h6' },
  help: { d: 'M12 3h9v9a9 9 0 1 1-9-9zM9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14', f: 'M11 16h2.5v1q0 1.5-1.5 1.5h-1z' },
  print: { d: 'M7 8V3h10v5M7 16H4V8h16v6q0 2-2 2h-1M7 13h10v5a3 3 0 0 1-3 3H7z' },
  more: { f: 'M3 10h4v1.8A2.2 2.2 0 0 1 4.8 14H3zM10 10h4v1.8a2.2 2.2 0 0 1-2.2 2.2H10zM17 10h4v1.8a2.2 2.2 0 0 1-2.2 2.2H17z' },
  find: { d: 'M10.5 4H16v5.5A5.5 5.5 0 1 1 10.5 4z', f: 'm13.9 15.8 1.9-1.9 5 5v2h-2z' },
  pin: { d: 'M10 5v4l-3 4h10l-3-4V5M12 13v7M8 4.5h8', f: 'M10 5h4v4l3 4H7l3-4z' }, // phần thân được tô theo aria-pressed
} as const satisfies Record<string, { d?: string; f?: string }>;
export type IconName = keyof typeof P;

/** Icon file theo loại (skill, doc, script, asset, other) dùng chung cho cây file của editor và của Inspector. */
export const fileIconFor = (path: string): IconName => ({ skill: 'fdoc', doc: 'fdoc', script: 'fcode', asset: 'fimg', other: 'ffile' } as const)[kindOf(path)];

/** `s` là cạnh (px) của icon. */
export function Icon({ n, s = 16, stroke = 1.85, cls = '' }: { n: IconName; s?: number; stroke?: number; cls?: string }) {
  const p: { d?: string; f?: string } = P[n];
  return (
    <svg class={cls ? 'ic ' + cls : 'ic'} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke} stroke-linecap="butt" stroke-linejoin="round" aria-hidden="true">
      {p.d && <path d={p.d} />}
      {p.f && <path d={p.f} fill="currentColor" fill-rule="evenodd" stroke="none" />}
    </svg>
  );
}

/** Lối tới trang hướng dẫn. mdprev chưa có docs (bài hướng dẫn cũ nằm ở cris-blog), nên tạm thời không hiện gì. */
export default function GuideLink(_props: { tool: string; compact?: boolean }) {
  return null;
}
