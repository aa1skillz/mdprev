import type { RefObject } from 'preact';
import { useRef } from 'preact/hooks';
import { altFromName, finishPastedAssets, isImage, putPastedAsset } from '../../lib/studio/assets';
import { insertTable, linkTo, tsvToRows, type Edit } from '../../lib/studio/edit';
import { cleanClipboardHtml, htmlToMarkdown } from '../../lib/studio/paste-html';
import { newId } from '../../lib/workspace/active';

interface EditorPasteOptions {
  ta: RefObject<HTMLTextAreaElement | null>;
  plainNext: RefObject<boolean>;
  documentVersion: RefObject<number>;
  canWrite: () => boolean;
  commit: (edit: Edit) => void;
  say: (message: string) => void;
  refreshAssets: () => void;
  beforeNativePaste: (text: string) => void;
}

export function useEditorPaste({ ta, plainNext, documentVersion, canWrite, commit, say, refreshAssets, beforeNativePaste }: EditorPasteOptions) {
  const images = useRef<{ version: number; tail: Promise<void> } | null>(null);
  const currentEditor = () => {
    const t = ta.current;
    if (!t || t.readOnly || !canWrite()) return null;
    const version = documentVersion.current;
    const isCurrent = () => ta.current === t && documentVersion.current === version && !t.readOnly && canWrite();
    return { t, version, isCurrent };
  };

  /** Ảnh dán/thả: lưu vào IndexedDB, chèn `![tên](asset:id)` tại vùng chọn hiện tại (một dòng mỗi ảnh). */
  const insertImages = (files: File[]) => {
    const target = currentEditor(); if (!target) return;
    const { t, version, isCurrent } = target;
    const ok = files.filter(isImage);
    if (!ok.length) { say(files.some((f) => f.type.startsWith('image/')) ? 'IMAGE TOO LARGE OR UNSUPPORTED (8 MB MAX)' : 'NOT AN IMAGE'); return; }
    const previous = images.current?.version === version ? images.current.tail : Promise.resolve();
    const tail = previous.then(async () => {
      if (!isCurrent()) return;
      const owner = newId();
      const stored = await Promise.all(ok.map(async (file) => ({ file, id: await putPastedAsset(file, owner, isCurrent) })));
      const assets = stored.filter((asset): asset is { file: File; id: string } => asset.id !== null);
      const ids = assets.map(({ id }) => id);
      if (!isCurrent()) {
        await finishPastedAssets(ids, owner, false);
        return;
      }
      const got = assets.map(({ file, id }) => `![${altFromName(file.name)}](asset:${id})`);
      if (!got.length) { say('COULD NOT STORE IMAGE'); return; }
      const s = t.selectionStart, e = t.selectionEnd;
      const ls = t.value.lastIndexOf('\n', s - 1) + 1;
      const pre = s > ls ? '\n' : ''; // giữa dòng thì xuống dòng trước cho ảnh đứng riêng
      const ins = pre + got.join('\n');
      commit({ text: t.value.slice(0, s) + ins + t.value.slice(e), start: s + ins.length, end: s + ins.length });
      say(got.length > 1 ? `ADDED ${got.length} IMAGES` : 'ADDED IMAGE · stored in this browser');
      await finishPastedAssets(ids, owner, true);
      refreshAssets();
    });
    images.current = { version, tail: tail.catch(() => { if (isCurrent()) say('COULD NOT STORE IMAGE'); }) };
  };
  const onPaste = (ev: ClipboardEvent) => {
    const target = currentEditor();
    if (!target) { ev.preventDefault(); return; }
    const { t, isCurrent } = target;
    const cd = ev.clipboardData; if (!cd) return;
    const files = [...(cd.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) { ev.preventDefault(); insertImages(files); return; } // ảnh chép từ trang web cũng kèm text/html: xét ảnh trước
    const text = cd.getData('text/plain'), htmlData = cd.getData('text/html');
    const s = t.selectionStart, e = t.selectionEnd;
    if (e > s && /^https?:\/\/\S+$/.test(text.trim())) { ev.preventDefault(); commit(linkTo(t.value, s, e, text.trim())); return; }
    let rows: string[][] | null = null;
    if (/<table[\s>]/i.test(htmlData)) {
      const d = new DOMParser().parseFromString(htmlData, 'text/html');
      rows = [...d.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()));
      if (!rows.length || Math.max(...rows.map((r) => r.length)) < 2) rows = null;
    }
    rows ??= tsvToRows(text);
    if (rows) { ev.preventDefault(); commit(insertTable(t.value, s, e, rows)); return; }
    // HTML có cấu trúc (từ trang web, Docs, Notion) → Markdown. Mọi bước cần clipboard phải xong trước khi await.
    if (plainNext.current || !htmlData) { beforeNativePaste(text); return; }
    const doc = cleanClipboardHtml(htmlData);
    if (!doc) { beforeNativePaste(text); return; }
    ev.preventDefault();
    const before = t.value;
    void (async () => {
      let md: string | null = null;
      try { md = await htmlToMarkdown(doc); } catch { /* không nạp được: dán chữ thường */ }
      if (!isCurrent()) return;
      const same = t.value === before;
      const ss = same ? s : t.selectionStart, ee = same ? e : t.selectionEnd;
      const ins = md ?? text;
      if (!ins) return;
      commit({ text: t.value.slice(0, ss) + ins + t.value.slice(ee), start: ss + ins.length, end: ss + ins.length });
      say(md ? 'PASTED AS MARKDOWN' : 'PASTED');
    })();
  };

  return { insertImages, onPaste };
}
