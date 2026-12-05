import { useLayoutEffect, useRef } from 'preact/hooks';

/** Nhật ký số từ viết mỗi ngày ở tab Checks. Bỏ qua lần đếm đầu và số từ chưa cập nhật của tài liệu dài. */
export function useWritingLog(words: number, current: boolean) {
  const previous = useRef(-1);
  useLayoutEffect(() => {
    if (!current) return;
    const delta = words - previous.current;
    if (previous.current >= 0 && delta > 0) {
      void import('../../lib/studio/writing-log').then((m) => m.bumpToday(delta));
    }
    previous.current = words;
  }, [words, current]);
  return previous;
}
