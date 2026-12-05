import { describe, expect, it } from 'vitest';
import { buildIndex, expandToWord, indexAt, lineAt, locate, quoteAt, trimSpan, MAX_EXACT, WORD_MAX, type Chunk, type TextIndex } from '../src/lib/studio/notes/anchor';
import { handleKey } from '../src/lib/keys';
import { addNote, coveringNote, excerpt, newId, parseFlag, parseNotes, patchNote, reanchor, removeNote, restoreNote, setFlag, sortNotes, toRec, uncoveredSpans, type Note } from '../src/lib/studio/notes/model';

/** Mỗi khối là một đoạn văn: [dòng nguồn, chữ]. Một khối có thể gồm nhiều nút văn bản (mảng). */
const doc = (blocks: [number, string | string[]][]): Chunk[] => blocks.flatMap(([line, t], b) => (Array.isArray(t) ? t : [t]).map((text) => ({ text, line, block: b })));
const ix = (blocks: [number, string | string[]][]) => buildIndex(doc(blocks));
const span = (x: TextIndex, s: string, from = 0) => { const i = x.text.indexOf(s, from); return { start: i, end: i + s.length }; };
const at = (x: TextIndex, s: { start: number; end: number } | null) => (s ? x.text.slice(s.start, s.end) : null);

describe('buildIndex', () => {
  it('gộp khoảng trắng, thêm dấu cách giữa các khối, bỏ khoảng trắng đầu', () => {
    const x = ix([[1, '  Hello\n   world'], [3, 'Next'], [5, ['in', 'line']]]);
    expect(x.text).toBe('Hello world Next inline');
  });
  it('khối liền nhau không có khoảng trắng vẫn tách chữ', () => {
    expect(ix([[1, 'a'], [2, 'b']]).text).toBe('a b');
  });
  it('ánh xạ ký tự về đúng nút văn bản và offset', () => {
    const x = ix([[1, ['ab  ', 'cd']]]);
    expect(x.text).toBe('ab cd');
    const i = x.text.indexOf('c');
    expect([x.chunk[i], x.off[i]]).toEqual([1, 0]);
    expect([x.chunk[2], x.off[2]]).toEqual([0, 2]);
  });
  it('indexAt: vị trí DOM → chỉ số (kể cả cuối đoạn và khoảng trắng bị gộp)', () => {
    const x = ix([[1, ['ab  ', 'cd']]]);
    expect(indexAt(x, 1, 0)).toBe(3);
    expect(indexAt(x, 0, 3)).toBe(3); // khoảng trắng thứ hai đã bị gộp: tới ký tự kế
    expect(indexAt(x, 1, 2)).toBe(5);
  });
  it('lineAt theo khối chứa ký tự', () => {
    const x = ix([[1, 'one'], [7, 'two']]);
    expect(lineAt(x, x.text.indexOf('two'))).toBe(7);
  });
});

describe('trimSpan / quoteAt', () => {
  it('cắt khoảng trắng hai đầu, từ chối rỗng và quá dài', () => {
    const x = ix([[1, 'alpha beta gamma']]);
    expect(at(x, trimSpan(x, { start: 5, end: 11 }))).toBe('beta');
    expect(trimSpan(x, { start: 5, end: 6 })).toBeNull();
    const big = buildIndex([{ text: 'x'.repeat(MAX_EXACT + 1), line: 1, block: 0 }]);
    expect(trimSpan(big, { start: 0, end: MAX_EXACT + 1 })).toBeNull();
  });
  it('lưu prefix/suffix 32 ký tự và dòng của khối đầu', () => {
    const x = ix([[2, 'The quick brown fox jumps over the lazy dog and keeps running far away from here.']]);
    const q = quoteAt(x, span(x, 'lazy dog'));
    expect(q).toMatchObject({ exact: 'lazy dog', line: 2 });
    expect(q.prefix.length).toBe(32);
    expect(q.prefix.endsWith('over the ')).toBe(true);
    expect(q.suffix.startsWith(' and keeps')).toBe(true);
  });
});

describe('expandToWord (tô theo từ)', () => {
  const grow = (x: TextIndex, s: { start: number; end: number }) => at(x, expandToWord(x, s));
  it('vùng chọn dừng giữa từ thì lấy hết từ ở cả hai đầu', () => {
    const x = ix([[1, 'Quản lý Context trong Hệ thống Production hôm nay']]);
    const i = x.text.indexOf('Production');
    expect(grow(x, { start: x.text.indexOf('Hệ'), end: i + 3 })).toBe('Hệ thống Production'); // "Pro|duction"
    expect(grow(x, { start: i + 4, end: i + 7 })).toBe('Production'); // chọn "duc": cả hai đầu giữa từ
  });
  it('đã đứng đúng ranh giới thì giữ nguyên (không nuốt dấu cách hay dấu câu)', () => {
    const x = ix([[1, 'Một câu, hai vế. Xong!']]);
    expect(grow(x, span(x, 'hai vế'))).toBe('hai vế');
    expect(grow(x, span(x, 'câu'))).toBe('câu');
    expect(grow(x, span(x, 'Một câu,'))).toBe('Một câu,');
  });
  it('chữ Việt có dấu, cả dạng NFC lẫn NFD', () => {
    for (const form of ['NFC', 'NFD'] as const) {
      const x = ix([[1, 'Người dùng đọc tài liệu'.normalize(form)]]);
      const w = 'Người'.normalize(form), full = x.text.indexOf(w);
      expect(grow(x, { start: full, end: full + 3 }), form).toBe(w); // "Ngư|ời" (NFD: dừng giữa các dấu kết hợp cũng không cắt đôi từ)
      const d = x.text.indexOf('dùng'.normalize(form));
      expect(grow(x, { start: d + 1, end: x.text.length }), form).toBe('dùng đọc tài liệu'.normalize(form));
    }
  });
  it('từ trải qua nhiều nút văn bản (in đậm giữa từ) vẫn là một từ', () => {
    const x = ix([[1, ['Pro', 'duction', ' line']]]);
    expect(grow(x, { start: 1, end: 5 })).toBe('Production');
  });
  it('chữ số và dấu nháy trong từ; từ quá dài không mở rộng vô hạn; quá MAX_EXACT trả vùng gốc', () => {
    const x = ix([[1, "it's 2026 ok"]]);
    expect(grow(x, { start: 2, end: 3 })).toBe("it's");
    expect(grow(x, { start: 7, end: 8 })).toBe('2026');
    const long = buildIndex([{ text: 'x'.repeat(500), line: 1, block: 0 }]);
    const g = expandToWord(long, { start: 200, end: 210 });
    expect(g.end - g.start).toBeLessThanOrEqual(10 + 2 * WORD_MAX);
    const big = buildIndex([{ text: 'a'.repeat(MAX_EXACT - 1) + 'bcd efg', line: 1, block: 0 }]);
    expect(expandToWord(big, { start: 0, end: MAX_EXACT - 10 })).toEqual({ start: 0, end: MAX_EXACT - 10 });
  });
  it('anchor tạo từ vùng đã mở rộng vẫn định vị lại đúng chữ', () => {
    const x = ix([[1, 'First paragraph about Production systems and more.'], [2, 'Other text.']]);
    const s = expandToWord(x, { start: x.text.indexOf('Production') - 6, end: x.text.indexOf('Production') + 3 });
    const q = quoteAt(x, s);
    expect(q.exact).toBe('about Production');
    expect(at(x, locate(x, q))).toBe('about Production');
  });
});

describe('locate', () => {
  const base: [number, string][] = [
    [1, 'Intro paragraph about notes.'],
    [3, 'The same phrase appears here.'],
    [5, 'Then something else entirely.'],
    [7, 'The same phrase appears here.'],
  ];
  it('khớp lại đúng chỗ sau lần render lại không đổi', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'something else'));
    expect(at(x, locate(x, q))).toBe('something else');
  });
  it('trích dẫn trùng: chọn theo ngữ cảnh (lần thứ hai)', () => {
    const x = ix(base);
    const s2 = span(x, 'same phrase', x.text.indexOf('entirely'));
    const q = quoteAt(x, s2);
    expect(locate(x, q)?.start).toBe(s2.start);
  });
  it('trích dẫn trùng, ngữ cảnh giống hệt: dòng gần hơn thắng', () => {
    const x = ix([[1, 'x'], [3, 'repeat'], [5, 'x'], [7, 'repeat'], [9, 'x']]);
    const s2 = span(x, 'repeat', 5);
    const q = { ...quoteAt(x, s2), prefix: '', suffix: '' }; // ngữ cảnh rỗng như nhau: chỉ còn dòng
    expect(locate(x, { ...q, line: 7 })?.start).toBe(s2.start);
    expect(locate(x, { ...q, line: 3 })?.start).toBe(x.text.indexOf('repeat'));
  });
  it('trích dẫn, ngữ cảnh và dòng trùng nhau: orphaned', () => {
    const x = ix([[1, 'repeat '.repeat(20)]]);
    const q = quoteAt(x, { start: 70, end: 76 });
    expect(locate(x, q)).toBeNull();
    expect(locate(x, { ...q, suffix: q.suffix + '!' })).toBeNull();
  });
  it('khớp toàn bộ ngữ cảnh của một khúc ngắn sau giới hạn quét', () => {
    const x = ix([[1, 'repeat '.repeat(501) + 'then repeat once more']]);
    const s = span(x, 'repeat', x.text.indexOf('then'));
    expect(locate(x, quoteAt(x, s))).toEqual(s);
  });
  it('chèn một khối phía trên: vẫn khớp (dòng lệch, ngữ cảnh giữ)', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'something else'));
    const y = ix([[1, 'A brand new first paragraph.'], ...base.map(([l, t]) => [l + 2, t] as [number, string])]);
    expect(at(y, locate(y, q))).toBe('something else');
  });
  it('xoá chữ đã tô: orphaned (null), không đoán chỗ khác', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'something else'));
    const y = ix(base.filter(([l]) => l !== 5));
    expect(locate(y, q)).toBeNull();
  });
  it('sửa một ký tự trong chữ đã tô: orphaned', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'Intro paragraph'));
    expect(locate(ix([[1, 'Intro paragrap about notes.'], ...base.slice(1)]), q)).toBeNull();
  });
  it('chữ ngắn trùng nhiều chỗ, ngữ cảnh đã đổi hết: orphaned', () => {
    const x = ix([[1, 'alpha the beta'], [3, 'gamma the delta']]);
    const q = quoteAt(x, span(x, 'the'));
    expect(locate(ix([[1, 'zzzz the yyyy'], [3, 'wwww the vvvv']]), q)).toBeNull();
  });
  it('trích dẫn dài và duy nhất: nhận dù ngữ cảnh xung quanh đổi', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'something else entirely'));
    const y = ix([[1, 'Totally rewritten intro.'], [3, 'Before: then something else entirely! After.']]);
    expect(at(y, locate(y, q))).toBe('something else entirely');
  });
  it('trích dẫn qua hai khối', () => {
    const x = ix(base);
    const s = { start: x.text.indexOf('notes.'), end: x.text.indexOf('phrase') + 6 };
    const q = quoteAt(x, s);
    expect(q.exact).toBe('notes. The same phrase');
    expect(at(x, locate(x, q))).toBe('notes. The same phrase');
  });
  it('khoảng trắng của lần render khác (xuống dòng, thụt lề) không làm lệch', () => {
    const x = ix(base);
    const q = quoteAt(x, span(x, 'appears here. Then'));
    const y = ix(base.map(([l, t]) => [l, '\n  ' + t.replace(/ /g, '  \n') + '\n'] as [number, string]));
    expect(at(y, locate(y, q))).toBe('appears here. Then');
  });
  it('exact rỗng: null', () => {
    expect(locate(ix(base), { exact: '', prefix: '', suffix: '', line: 1 })).toBeNull();
  });
});

const note = (id: string, o: Partial<Note> = {}): Note => ({ id, exact: 'x', prefix: '', suffix: '', line: 1, color: 1, note: '', t: 1, ...o });

describe('model', () => {
  it('parseNotes bỏ mục hỏng, trùng id, màu lạ; giữ mục hợp lệ', () => {
    const ok = note('a', { note: 'hi' });
    const r = parseNotes({ v: 1, notes: [ok, { ...ok }, note('b', { color: 9 as never }), { id: 'c' }, null, note('d', { exact: '' }), note('e', { line: 3.7 })] });
    expect(r.map((n) => n.id)).toEqual(['a', 'e']);
    expect(r[1]!.line).toBe(3);
    expect(parseNotes(null)).toEqual([]);
    expect(parseNotes({ notes: 'x' })).toEqual([]);
  });
  it('toRec rồi parseNotes giữ nguyên', () => {
    const l = [note('a'), note('b', { color: 3, note: 'n' })];
    expect(parseNotes(JSON.parse(JSON.stringify(toRec(l))))).toEqual(l);
  });
  it('CRUD bất biến và Undo trả về đúng chỗ', () => {
    const l = [note('a'), note('b'), note('c')];
    const l2 = patchNote(l, 'b', { color: 2, note: 'yo' });
    expect(l[1]!.color).toBe(1);
    expect(l2[1]).toMatchObject({ color: 2, note: 'yo' });
    const r = removeNote(l2, 'b');
    expect(r.map((n) => n.id)).toEqual(['a', 'c']);
    expect(restoreNote(r, l2[1]!, 1).map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(addNote(l, note('a', { color: 4 })).filter((n) => n.id === 'a')).toHaveLength(1);
  });
  it('sortNotes: theo vị trí, orphaned xuống cuối theo thời gian', () => {
    const l = [note('o2', { t: 5 }), note('p2', { t: 1 }), note('o1', { t: 2 }), note('p1', { t: 9 })];
    const pos = new Map([['p1', 10], ['p2', 40]]);
    expect(sortNotes(l, pos).map((n) => n.id)).toEqual(['p1', 'p2', 'o1', 'o2']);
  });
  it('reanchor chỉ cập nhật khi ngữ cảnh/dòng đổi', () => {
    const n = note('a', { exact: 'q', prefix: 'p', suffix: 's', line: 2 });
    expect(reanchor(n, { exact: 'q', prefix: 'p', suffix: 's', line: 2 })).toBeNull();
    expect(reanchor(n, { exact: 'q', prefix: 'p', suffix: 's', line: 4 })?.line).toBe(4);
    expect(reanchor(n, { exact: 'other', prefix: 'p', suffix: 's', line: 4 })).toBeNull();
  });
  it('cờ: đọc an toàn, thêm/bớt id', () => {
    expect(parseFlag(null)).toEqual([]);
    expect(parseFlag('{bad')).toEqual([]);
    expect(parseFlag('["a",1,"b"]')).toEqual(['a', 'b']);
    expect(setFlag(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(setFlag(['a', 'b'], 'a', false)).toEqual(['b']);
    expect(setFlag(['a'], 'a', true)).toEqual(['a']);
  });
  it('phím h, n (lib/keys.ts): trần ngoài ô nhập; có phím bổ trợ, trong ô nhập hay Palette đang mở thì không', () => {
    const act = (e: Parameters<typeof handleKey>[0], open = false) => handleKey(e, open).action;
    expect(act({ key: 'h' })).toEqual({ type: 'note', note: false });
    expect(act({ key: 'n', targetTag: 'DIV' })).toEqual({ type: 'note', note: true });
    expect(act({ key: 'H' }).type).toBe('none'); // Shift+H: để trống
    expect(act({ key: 'h', ctrlKey: true }).type).toBe('none');
    expect(act({ key: 'n', altKey: true }).type).toBe('none');
    expect(act({ key: 'h', targetTag: 'TEXTAREA' }).type).toBe('none');
    expect(act({ key: 'n', targetTag: 'INPUT' }).type).toBe('none');
    expect(act({ key: 'h' }, true).type).toBe('none');
    expect(handleKey({ key: 'h' }, false).preventDefault).toBe(false);
  });
  it('newId và excerpt', () => {
    expect(newId(36, () => 0.5)).toBe('10' + (0.5).toString(36).slice(2, 8));
    expect(excerpt('short')).toBe('short');
    const e = excerpt('word '.repeat(60), 50);
    expect(e.endsWith('…')).toBe(true);
    expect(e.length).toBeLessThanOrEqual(51);
  });
});

describe('coveringNote (chống trùng highlight)', () => {
  const m = (...e: [string, number, number][]) => new Map(e.map(([id, start, end]) => [id, { start, end }]));
  it('đúng khoảng đã có hoặc nằm trong nó → id mục đó', () => {
    expect(coveringNote(m(['a', 10, 20]), { start: 10, end: 20 })).toBe('a');
    expect(coveringNote(m(['a', 10, 20]), { start: 12, end: 15 })).toBe('a');
  });
  it('không có mục bao trọn nếu ở chỗ khác, chồng lấn một phần, hay bao ngoài', () => {
    expect(coveringNote(m(['a', 10, 20]), { start: 40, end: 50 })).toBeNull();
    expect(coveringNote(m(['a', 10, 20]), { start: 15, end: 25 })).toBeNull();
    expect(coveringNote(m(['a', 10, 20]), { start: 5, end: 30 })).toBeNull();
  });
  it('nhiều mục bao trọn: lấy mục nhỏ nhất', () => {
    expect(coveringNote(m(['big', 0, 100], ['small', 10, 20]), { start: 11, end: 15 })).toBe('small');
  });
});

describe('uncoveredSpans (cắt phần đã tô)', () => {
  const covered = [{ start: 10, end: 20 }];
  it('kéo dài sang phải', () => {
    expect(uncoveredSpans(covered, { start: 15, end: 25 })).toEqual([{ start: 20, end: 25 }]);
  });
  it('kéo dài sang trái', () => {
    expect(uncoveredSpans(covered, { start: 5, end: 15 })).toEqual([{ start: 5, end: 10 }]);
  });
  it('bao ngoài cả hai phía', () => {
    expect(uncoveredSpans(covered, { start: 5, end: 25 })).toEqual([{ start: 5, end: 10 }, { start: 20, end: 25 }]);
  });
  it('nằm trọn trong', () => {
    expect(uncoveredSpans(covered, { start: 12, end: 18 })).toEqual([]);
  });
  it('trùng khớp', () => {
    expect(uncoveredSpans(covered, { start: 10, end: 20 })).toEqual([]);
  });
  it('cắt hợp các mục cũ chồng hoặc kề nhau và giữ thứ tự các khúc còn lại', () => {
    const spans = [{ start: 25, end: 28 }, { start: 19, end: 22 }, ...covered, { start: 22, end: 23 }];
    expect(uncoveredSpans(spans, { start: 5, end: 30 })).toEqual([{ start: 5, end: 10 }, { start: 23, end: 25 }, { start: 28, end: 30 }]);
    expect(uncoveredSpans(spans, { start: 12, end: 21 })).toEqual([]);
  });
});
