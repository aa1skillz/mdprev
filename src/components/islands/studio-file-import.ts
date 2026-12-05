import { putAsset } from '../../lib/studio/assets';
import type { FsHandle, LocalFile, PendingFile } from './studio-file-io';

export async function openLocalFile(
  entry: LocalFile,
  writable: boolean,
  blocked: (sameDocument: boolean) => string | undefined,
  load: (text: string, message: string, opts: { handle?: FsHandle; name?: string }) => void,
  say: (message: string) => void,
  importExportMore: () => Promise<typeof import('../../lib/studio/export-more')>,
) {
  const pack = /\.textpack$/i.test(entry.name);
  const canOpen = () => {
    const reason = blocked(pack);
    if (reason) say('COULD NOT OPEN ' + entry.name + ' · ' + reason);
    return !reason;
  };
  if (!canOpen()) return;
  const handle = 'getFile' in entry ? entry : undefined;
  const file = 'getFile' in entry ? await entry.getFile() : entry;
  if (!canOpen()) return;
  const opened = 'OPENED ' + entry.name;
  if (pack) {
    const [m, bytes] = await Promise.all([importExportMore(), file.arrayBuffer()]);
    if (!canOpen()) return;
    const canStore = () => !blocked(true);
    const text = await m.importTextPack(new Uint8Array(bytes), async (blob, name) => canStore() ? putAsset(blob, name, canStore) : null);
    if (!canOpen()) return;
    if (text === null) say('NOT A TEXTPACK FILE · ' + entry.name);
    else load(text, opened, { name: file.name.replace(/\.textpack$/i, '.md') });
    return;
  }
  const text = await file.text();
  if (canOpen()) load(text, opened, handle && writable ? { handle } : { name: file.name });
}

export async function openLocalFiles(
  entries: PendingFile[],
  open: (entry: LocalFile, report: (message: string) => void) => Promise<void>,
  say: (message: string) => void,
) {
  const failures: string[] = [];
  for (const pending of entries) {
    const entry = await pending;
    if (entry) await open(entry, (message) => failures.push(message));
  }
  // Toast thành công của file sau có thể đến trước khi toast lỗi kịp hiện.
  if (failures.length) say(failures.join(' · '));
}
