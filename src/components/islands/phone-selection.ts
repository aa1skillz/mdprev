import { selectLines, selectNext } from '../../lib/studio/lineops';

let graphemes: Intl.Segmenter | undefined;
let fallback: RegExp | undefined;

function fallbackGraphemes(): RegExp {
  const leading = /[\u1100-\u115f\ua960-\ua97c]/u.source;
  const vowel = /[\u1160-\u11a7\ud7b0-\ud7c6]/u.source;
  const trailing = /[\u11a8-\u11ff\ud7cb-\ud7fb]/u.source;
  // Âm tiết Hangul dựng sẵn không có phụ âm cuối nằm cách nhau 28 mã Unicode.
  const lv = Array.from({ length: 399 }, (_, i) => String.fromCharCode(0xac00 + i * 28)).join('');
  const hangul = `${leading}*(?:${vowel}+|[${lv}]${vowel}*|[가-힣])${trailing}*|${leading}+|${trailing}+`;
  return new RegExp(String.raw`\p{Regional_Indicator}{2}|(?:${hangul}|[^\p{M}\u200d])[\p{M}\p{Emoji_Modifier}]*(?:\u200d[^\p{M}\u200d][\p{M}\p{Emoji_Modifier}]*)*|.`, 'gu');
}

function moveGrapheme(text: string, offset: number, direction: -1 | 1): number {
  const index = direction < 0 ? offset - 1 : offset;
  if (index < 0 || index >= text.length) return offset;
  if (text[index] === '\n') return offset + direction;
  // Phân đoạn dòng nguồn thay vì toàn bộ tài liệu.
  const from = index ? text.lastIndexOf('\n', index - 1) + 1 : 0;
  const newline = text.indexOf('\n', index);
  const line = text.slice(from, newline < 0 ? text.length : newline);
  const local = index - from;
  if (typeof Intl.Segmenter === 'function') {
    graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const span = graphemes.segment(line).containing(local);
    if (span) return from + span.index + (direction > 0 ? span.segment.length : 0);
  }
  fallback ??= fallbackGraphemes();
  for (const span of line.matchAll(fallback)) {
    const end = span.index + span[0].length;
    if (end > local) return from + (direction < 0 ? span.index : end);
  }
  return offset;
}

const previousWord = /(?<![\p{L}\p{M}\p{N}_])[\p{L}\p{M}\p{N}_]+[^\p{L}\p{M}\p{N}_]*$/u;
const nextWord = /^[^\p{L}\p{M}\p{N}_]*[\p{L}\p{M}\p{N}_]+/u;

/** Thay đổi vùng chọn mà không chạm vào native Undo. */
export function phoneSelection(id: string, t: HTMLTextAreaElement): boolean {
  const { value, selectionStart: start, selectionEnd: end, selectionDirection: direction } = t;
  const at = direction === 'backward' ? start : end;
  const collapse = (pos: number) => t.setSelectionRange(pos, pos);
  switch (id) {
    case 'left': collapse(start < end ? start : moveGrapheme(value, start, -1)); break;
    case 'right': collapse(start < end ? end : moveGrapheme(value, end, 1)); break;
    case 'all': t.setSelectionRange(0, value.length, direction); break;
    case 'line': {
      const range = selectLines(value, start, end);
      t.setSelectionRange(range.start, range.end, direction);
      break;
    }
    case 'word': {
      const range = selectNext(value, at, at);
      if (range) t.setSelectionRange(range.start, range.end, direction);
      break;
    }
    case 'lineStart': collapse(at ? value.lastIndexOf('\n', at - 1) + 1 : 0); break;
    case 'lineEnd': {
      const next = value.indexOf('\n', at);
      collapse(next < 0 ? value.length : next);
      break;
    }
    case 'prevWord': collapse(previousWord.exec(value.slice(0, at))?.index ?? 0); break;
    case 'nextWord': collapse(at + (nextWord.exec(value.slice(at))?.[0].length ?? value.length - at)); break;
    default: return false;
  }
  return true;
}
