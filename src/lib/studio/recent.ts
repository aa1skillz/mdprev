import { docTitle } from './display-text';
import type { Snap } from './history';

// Tên tệp chỉ là phương án cuối vì bản chụp 'saved' có thể mang tên tệp cũ.
const recentTitle = (text: string, name: string) => (docTitle(text) || name || 'untitled').slice(0, 40);

/** Tối đa 5 tài liệu khác nhau theo tiêu đề, mới nhất trước, bỏ bản đang mở và bản rỗng. */
export function recentDocuments(snapshots: readonly Snap[], currentText: string, currentName: string): { snap: Snap; title: string }[] {
  const seen = new Set([recentTitle(currentText, currentName)]);
  const documents: { snap: Snap; title: string }[] = [];
  for (const snap of [...snapshots].sort((a, b) => b.t - a.t)) {
    if (!snap.text.trim() || snap.text === currentText) continue;
    const title = recentTitle(snap.text, snap.name);
    if (seen.has(title)) continue;
    seen.add(title);
    documents.push({ snap, title });
    if (documents.length === 5) break;
  }
  return documents;
}

export function recentAge(time: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - time) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}
