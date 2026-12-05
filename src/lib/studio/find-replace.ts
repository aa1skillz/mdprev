import type { Match } from './find';

/** Chuỗi thay thế: ở chế độ regex hiểu $& và $1..$9, $$; ngược lại là chữ nguyên văn. */
export function expand(repl: string, text: string, m: Match, regex: boolean): string {
  if (!regex) return repl;
  return repl.replace(/\$(\$|&|\d{1,2})/g, (_x, k: string) => (k === '$' ? '$' : k === '&' ? text.slice(m.index, m.index + m.length) : (m.groups[Number(k) - 1] ?? '')));
}

export function replaceOne(text: string, m: Match, repl: string, regex: boolean): { text: string; start: number; end: number } {
  const r = expand(repl, text, m, regex);
  return { text: text.slice(0, m.index) + r + text.slice(m.index + m.length), start: m.index, end: m.index + r.length };
}

export function replaceAll(text: string, ms: Match[], repl: string, regex: boolean): string {
  let out = '', last = 0;
  for (const m of ms) { out += text.slice(last, m.index) + expand(repl, text, m, regex); last = m.index + m.length; }
  return out + text.slice(last);
}
