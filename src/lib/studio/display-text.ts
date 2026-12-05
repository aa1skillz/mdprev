export const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); // như toLocaleString('en-US') nhưng không khởi tạo ICU ở lần dựng đầu (~20 ms CPU trên điện thoại)

/** Số cột hiển thị của một đoạn đầu dòng: tab nở tới bội của tab-size (2), khớp với `tab-size: 2` của ô soạn. */
export const cols = (t: string) => { let c = 0; for (const ch of t) c = ch === '\t' ? c + 2 - (c % 2) : c + 1; return c; };
export const lineOf = (text: string, pos: number) => { let n = 1; for (let i = text.indexOf('\n'); i !== -1 && i < pos; i = text.indexOf('\n', i + 1)) n++; return n; };

/** `OPENED SKILL.md` thành `Opened SKILL.md`: chỉ hạ các từ viết hoa toàn bộ, chữ cái đầu viết hoa. */
const KEEP_CAPS = new Set(['URL', 'HTML', 'PDF', 'MD', 'DOCX', 'IME', 'OS']);
export const sentence = (t: string): string => t.split(' ').map((w) => (/^[A-Z]{2,}[.,;:]?$/.test(w) && !KEEP_CAPS.has(w.replace(/[.,;:]$/, '')) ? w.toLowerCase() : w)).join(' ').replace(/^./, (c) => c.toUpperCase());

/** Tiêu đề hiển thị của một tài liệu: `title:` trong front matter, không thì tiêu đề # đầu tiên, không thì dòng đầu có chữ. */
export function docTitle(text: string): string {
  const lines = text.split('\n');
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      const m = lines.slice(1, end).map((l) => /^title:\s*(.+)$/i.exec(l)).find(Boolean);
      if (m) return m[1]!.replace(/^["']|["']$/g, '').trim();
      i = end + 1;
    }
  }
  return lines.slice(i).map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';
}
