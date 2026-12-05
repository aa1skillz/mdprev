import { describe, expect, it } from 'vitest';
import { anchorAt, anchorOfLine, lineOfAnchor, minsFor, minsLeft, readPct, topFor, type Row } from '../src/lib/studio/reading';
import { MAX_READ, docSig, parseReadMap, pruneRead, putRead, usableRead } from '../src/lib/studio/read-store';

// h1 (dòng 1), đoạn 3, danh sách 5 với li lồng cùng dòng, đoạn dài 9 (nhiều dòng nguồn), khối code 14
const rows: Row[] = [
  { line: 1, top: 32, h: 40 },
  { line: 3, top: 100, h: 60 },
  { line: 5, top: 180, h: 90 }, // ul
  { line: 5, top: 180, h: 28 }, // li đầu, cùng dòng và cùng top với ul
  { line: 6, top: 212, h: 28 },
  { line: 7, top: 244, h: 26 },
  { line: 9, top: 300, h: 120 },
  { line: 14, top: 460, h: 200 },
];

describe('anchorAt / topFor', () => {
  it('trên khối đầu tiên là đỉnh tài liệu (dòng 0), và topFor trả 0', () => {
    expect(anchorAt(rows, 10)).toEqual({ line: 0, frac: 0 });
    expect(topFor(rows, { line: 0, frac: 0 })).toBe(0);
  });
  it('nội suy giữa khối và khối kế', () => {
    const a = anchorAt(rows, 340); // trong đoạn dòng 9 (300 → 460)
    expect(a.line).toBe(9);
    expect(a.frac).toBeCloseTo(40 / 160, 5);
    expect(topFor(rows, a)).toBeCloseTo(340, 5);
  });
  it('khối lồng cùng dòng không làm gãy nội suy (li đầu thay ul)', () => {
    const a = anchorAt(rows, 195);
    expect(a.line).toBe(5);
    expect(a.frac).toBeCloseTo(15 / 32, 5); // li đầu 180 → li dòng 6 ở 212
    expect(topFor(rows, a)).toBeCloseTo(195, 5);
  });
  it('khối cuối: dùng chiều cao của chính nó, kẹp ở 1', () => {
    expect(anchorAt(rows, 560)).toEqual({ line: 14, frac: 0.5 });
    expect(anchorAt(rows, 9999).frac).toBe(1);
    expect(topFor(rows, { line: 14, frac: 0.5 })).toBe(560);
  });
  it('layout dịch (Mermaid cao hơn) nhưng dòng nguồn không đổi: cùng anchor, toạ độ mới', () => {
    const a = anchorAt(rows, 340);
    const shifted = rows.map((r) => (r.line >= 9 ? { ...r, top: r.top + 150 } : r)); // một sơ đồ 150px chen trước khối 9
    expect(topFor(shifted, a)).toBeCloseTo(340 + 150 + 0, 5);
  });
  it('anchor có dòng lớn hơn mọi khối: bám khối cuối', () => {
    expect(topFor(rows, { line: 999, frac: 0 })).toBe(460);
  });
  it('không có khối: không vỡ', () => {
    expect(anchorAt([], 100)).toEqual({ line: 0, frac: 0 });
    expect(topFor([], { line: 3, frac: 0.5 })).toBe(0);
  });
});

describe('anchorOfLine / lineOfAnchor', () => {
  it('dòng con trỏ giữa một đoạn nhiều dòng → phần của khoảng tới khối kế', () => {
    const a = anchorOfLine(rows, 11); // đoạn 9, khối kế là 14
    expect(a.line).toBe(9);
    expect(a.frac).toBeCloseTo(2 / 5, 5);
    expect(lineOfAnchor(rows, a)).toBeCloseTo(11, 5);
  });
  it('khứ hồi dòng → y → dòng', () => {
    for (const line of [3, 5.5, 6, 8, 9, 12.5, 14]) {
      const y = topFor(rows, anchorOfLine(rows, line));
      expect(lineOfAnchor(rows, anchorAt(rows, y))).toBeCloseTo(line === 5.5 ? 5.5 : line, 4);
    }
  });
  it('dòng trước khối đầu hay ≤ 0 là đỉnh tài liệu', () => {
    expect(anchorOfLine(rows, 0)).toEqual({ line: 0, frac: 0 });
    expect(anchorOfLine(rows, 0.5)).toEqual({ line: 0, frac: 0 });
  });
  it('dòng sau khối cuối bám khối cuối với frac 0', () => {
    expect(anchorOfLine(rows, 80)).toEqual({ line: 14, frac: 0 });
  });
});

describe('tiến độ và số phút còn lại', () => {
  it('readPct: null khi trang quá ngắn, kẹp 0..100, làm tròn như Zen cũ', () => {
    expect(readPct(0, 500, 500)).toBeNull();
    expect(readPct(0, 508, 500)).toBeNull(); // max = 8: chưa đủ
    expect(readPct(0, 1500, 500)).toBe(0);
    expect(readPct(500, 1500, 500)).toBe(50);
    expect(readPct(333, 1500, 500)).toBe(33);
    expect(readPct(2000, 1500, 500)).toBe(100);
    expect(readPct(-20, 1500, 500)).toBe(0);
  });
  it('minsFor làm tròn, tối thiểu 1 (số của Zen); minsLeft làm tròn lên', () => {
    expect(minsFor(0)).toBe(1);
    expect(minsFor(299)).toBe(1);
    expect(minsFor(300)).toBe(2);
    expect(minsLeft(1000, 0)).toBe(5);
    expect(minsLeft(1000, 50)).toBe(3);
    expect(minsLeft(1000, 100)).toBe(0);
    expect(minsLeft(50, 20)).toBe(1);
  });
});

describe('read-store', () => {
  const doc = '# Title\n\nbody\n\nmore\n';
  it('docSig: cùng đầu bài thì cùng dấu, đầu bài khác thì khác', () => {
    const long = '# Title\n\n' + 'word '.repeat(100);
    expect(docSig(long)).toBe(docSig(long + 'tail'.repeat(400)));
    expect(docSig(long)).toBe(docSig(long.slice(0, 300) + 'EDIT' + long.slice(304)));
    expect(docSig(doc)).not.toBe(docSig('# Other\n\nbody'));
  });
  it('parseReadMap bỏ mục hỏng và kẹp frac', () => {
    const m = parseReadMap({ a: { l: 5.9, f: 3, k: 'x' }, b: { l: -1, f: 0, k: 'x' }, c: 'no', d: { l: 1, f: 0 } });
    expect(m).toEqual({ a: { l: 5, f: 1, k: 'x' } });
    expect(parseReadMap(null)).toEqual({});
    expect(parseReadMap([1, 2])).toEqual({});
    expect(parseReadMap('x')).toEqual({});
  });
  it('putRead đẩy lên cuối và giữ tối đa MAX_READ (bỏ cái cũ nhất)', () => {
    let m = {};
    for (let i = 0; i < MAX_READ + 5; i++) m = putRead(m, 't' + i, { l: i, f: 0, k: 'k' });
    const ids = Object.keys(m);
    expect(ids.length).toBe(MAX_READ);
    expect(ids[0]).toBe('t5');
    m = putRead(m, 't5', { l: 99, f: 0.5, k: 'k' });
    expect(Object.keys(m).at(-1)).toBe('t5');
    expect((m as Record<string, { l: number }>)['t5']!.l).toBe(99);
  });
  it('pruneRead chỉ giữ tab còn tồn tại', () => {
    const m = { a: { l: 1, f: 0, k: 'k' }, b: { l: 2, f: 0, k: 'k' } };
    expect(Object.keys(pruneRead(m, new Set(['b'])))).toEqual(['b']);
  });
  it('usableRead: đúng tài liệu thì dùng, kẹp theo số dòng; trống hoặc khác tài liệu thì bỏ', () => {
    const rec = { l: 3, f: 0.25, k: docSig(doc) };
    expect(usableRead(rec, doc)).toEqual({ line: 3, frac: 0.25 });
    expect(usableRead({ ...rec, l: 500 }, doc)).toEqual({ line: 6, frac: 0.25 }); // 5 xuống dòng → 6 dòng
    expect(usableRead(rec, '')).toBeNull();
    expect(usableRead(rec, '   \n')).toBeNull();
    expect(usableRead(rec, '# Another doc\n\nx')).toBeNull();
    expect(usableRead(undefined, doc)).toBeNull();
  });
});
