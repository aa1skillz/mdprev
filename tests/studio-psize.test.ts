import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveVars, VARS } from '../src/lib/studio/export';
import { isPSize, stepSize } from '../src/lib/studio/psize';
import { GALLERY } from '../src/lib/studio/theme';

const css = readFileSync('src/styles/md-doc.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('Preview size', () => {
  it('stepSize đi một bậc theo hướng và dừng ở hai đầu', () => {
    expect(stepSize('m', 1)).toBe('l'); expect(stepSize('m', -1)).toBe('s');
    expect(stepSize('l', 1)).toBe('l'); expect(stepSize('s', -1)).toBe('s');
    expect(stepSize('s', 1)).toBe('m');
  });
  it('isPSize chỉ nhận s, m, l (giá trị lạ trong localStorage rơi về mặc định)', () => {
    for (const v of ['s', 'm', 'l']) expect(isPSize(v)).toBe(true);
    for (const v of ['', 'xl', 'M', null, undefined, 1]) expect(isPSize(v)).toBe(false);
  });
  it('file xuất luôn ở cỡ gốc: --rs và --rl có trong VARS và resolveVars đặt 1 dù giá trị đo được là gì', () => {
    expect(VARS).toContain('rs'); expect(VARS).toContain('rl');
    const v = resolveVars((n) => (n === '--rs' ? '1.15' : n === '--rl' ? '0.97' : '#123456'));
    expect(v).toContain('--rs:1;'); expect(v).toContain('--rl:1}');
    expect(resolveVars(() => '')).toMatch(/--rs:1;--rl:1}$/);
  });
  it('md-doc.css: mọi cỡ chữ của kiểu Default/Paper/Compact nhân --rs, nhịp dòng nhân --rl', () => {
    for (const sel of ["\\.md-doc \\{", "\\.md-doc\\[data-doc='paper'\\] \\{", "\\.md-doc\\[data-doc='compact'\\] \\{"]) {
      const body = new RegExp(`^${sel}([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
      expect(body, sel).toMatch(/font-size:\s*calc\([\d.]+px \* var\(--rs, 1\)\)/);
      expect(body, sel).toMatch(/line-height:\s*calc\([\d.]+ \* var\(--rl, 1\)\)/);
    }
    // không còn cỡ chữ px trần ở tiêu đề, bảng, code (chỉ nhãn nhỏ cố định: callout, đầu khối code, chân trang)
    for (const m of css.matchAll(/(^|\})\s*([^{}]*\b(?:h[1-6]|table|pre)\b[^{}]*)\{([^}]*)\}/g)) {
      const fs = /font-size:\s*([^;]+)/.exec(m[3]!)?.[1];
      if (fs && /^\d/.test(fs.trim()) && !/footnotes|callout|cb-h/.test(m[2]!)) throw new Error(`${m[2]!.trim()} → font-size: ${fs}`);
    }
  });
});

describe('typography md-doc.css', () => {
  it('cột đọc tính bằng ch: Default 64, Paper 62 (≈74 và ≈73 ký tự/dòng với Newsreader), Compact rộng hơn; không còn max-width px ở ba kiểu', () => {
    expect(css).toMatch(/^\.md-doc \{ max-width: 64ch;/m);
    expect(css).toMatch(/data-doc='paper'\] \{ max-width: 62ch;/);
    expect(css).toMatch(/data-doc='compact'\] \{ max-width: 96ch;/);
  });
  it('hanging-punctuation ở đoạn, mục danh sách, trích dẫn', () => {
    expect(css).toMatch(/:is\(p, li, blockquote\) \{ hanging-punctuation: first allow-end last; \}/);
  });
  it('chữ số: oldstyle chỉ ở thân bài Paper; bảng, tiêu đề, code dùng lining; bảng thêm tabular', () => {
    expect(css).toMatch(/data-doc='paper'\] \{[^}]*font-variant-numeric: oldstyle-nums/);
    expect(css).toMatch(/^\.md-doc table \{[^}]*font-variant-numeric: lining-nums tabular-nums/m);
    expect(css).toMatch(/data-doc='paper'\] table \{ font-variant-numeric: lining-nums tabular-nums; \}/);
    expect(css).toMatch(/data-doc='paper'\] :is\(h1, h2, h3, h4, h5, h6, \[data-h1\][^)]*\.cb[^)]*\) \{ font-variant-numeric: lining-nums; \}/);
    expect(css.match(/oldstyle-nums/g)).toHaveLength(1); // không nơi nào khác (không phải Default/Compact, không phải bảng/code)
  });
});

describe('theme Sepia của bản xem', () => {
  const sepia = GALLERY.find((g) => g.id === 'sepia')!.theme;
  const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
  const cr = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  it('có trong thư viện theme tài liệu (không phải theme của app)', () => { expect(sepia.paper).toBe('#f4ecd8'); });
  it('chữ và nhấn đạt AA (≥ 4,5) trên giấy và trên nền hover/code', () => {
    for (const k of ['ink', 'body', 'sub', 'dim', 'accent'] as const) for (const bg of ['paper', 'hover', 'code-bg'] as const) expect(cr(sepia[k]!, sepia[bg]!), `${k} trên ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(cr(sepia['code-fg']!, sepia['code-bg']!)).toBeGreaterThanOrEqual(4.5);
    expect(cr(sepia['code-label']!, sepia['code-bg']!)).toBeGreaterThanOrEqual(4.5);
  });
});
