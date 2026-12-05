import { expect, it } from 'vitest';
import { createTokenCache, tokenizeLines } from '../src/lib/studio/tokenize';

it('giữ đúng token sau sửa đầu, giữa, cuối và qua checkpoint', () => {
  const tokenize = createTokenCache();
  const sample = ['---', 'key: x', '---', '| a | b', 'a | b', '| --- | --- |', '````js', 'const a = 2', '```', '', '````', '~~~markdown', '# [[note]]', '~~~', 'Tiếng **Việt**'];
  const lines = Array.from({ length: 401 }, (_, i) => sample[i % sample.length]!);
  let seed = 731;
  const random = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };
  for (let i = 0; i < 180; i++) {
    const src = lines.join('\n');
    expect(tokenize(src)).toEqual(tokenizeLines(src));
    const at = [0, lines.length, 63, 64, 129, random(lines.length)][i % 6]!;
    const insert = Array.from({ length: random(6) }, () => sample[random(sample.length)]!);
    lines.splice(at, random(6), ...insert);
  }
});

it('tái dùng suffix lệch một dòng sau khi trạng thái fence hội tụ', () => {
  const tokenize = createTokenCache();
  const lines = Array.from({ length: 512 }, (_, n) => 'row ' + n);
  lines[105] = '```js';
  lines[220] = '```';
  const old = tokenize(lines.join('\n'));
  lines.splice(90, 0, '~~~');
  lines.splice(179, 1, '~~~');
  lines[200] = '```js';
  const result = tokenize(lines.join('\n'));
  expect(result).toEqual(tokenizeLines(lines.join('\n')));
  expect(result[450]).toBe(old[449]);
});

// Golden sinh nguyên văn bằng tokenizeLines tại main 6cc4d51, trước refactor cache.
import golden from './fixtures/tokenize-6cc4d51.json';
for (const { name, src, tokens } of golden) {
  it(`khớp tokenizer cũ: ${name}`, () => {
    expect(tokenizeLines(src)).toEqual(tokens);
    const tokenize = createTokenCache();
    expect(tokenize(src)).toEqual(tokens);
    tokenize('# Tài liệu khác\n' + src);
    expect(tokenize(src)).toEqual(tokens);
  });
}
