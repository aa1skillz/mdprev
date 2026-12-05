export function download(name: string, mime: string, text: string | Uint8Array): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text as BlobPart], { type: typeof text === 'string' ? mime + ';charset=utf-8' : mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Chép HTML dạng rich text (dán vào Notion, Docs giữ định dạng). Không có Clipboard API (HTTP thường) thì chọn vùng rồi `copy`. */
export async function copyRich(html: string | Promise<string>, plain: string): Promise<boolean> {
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      // Truyền promise dữ liệu cho ClipboardItem để gọi write ngay trong thao tác người dùng.
      const data = typeof html === 'string' ? new Blob([html], { type: 'text/html' }) : html.then((h) => new Blob([h], { type: 'text/html' }));
      // Clipboard có thể từ chối trước khi đọc dữ liệu. Đường dự phòng vẫn nhận lỗi từ html.
      if (data instanceof Promise) void data.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': data, 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
      return true;
    }
  } catch { /* chuyển sang cách chọn vùng */ }
  const box = document.createElement('div');
  box.innerHTML = typeof html === 'string' ? html : await html;
  box.style.cssText = 'position:fixed;left:-9999px;top:0;white-space:pre-wrap';
  document.body.appendChild(box);
  const sel = getSelection();
  const r = document.createRange();
  r.selectNodeContents(box);
  sel?.removeAllRanges(); sel?.addRange(r);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* bỏ qua */ }
  sel?.removeAllRanges(); box.remove();
  return ok;
}
