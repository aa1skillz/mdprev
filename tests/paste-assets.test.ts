import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { assetBlob, finishPastedAssets, putPastedAsset } from '../src/lib/studio/assets';

test.each([false, true])('hai lượt dán dùng cùng ID, giữ ảnh khi lượt còn lại chèn = %s', async (inserted) => {
  const file = new File([String(inserted)], 'photo.png', { type: 'image/png' });
  const [id, other] = await Promise.all([
    putPastedAsset(file, 'first', () => true),
    putPastedAsset(file, 'second', () => true),
  ]);
  expect(id).toMatch(/^[a-z0-9]+\.png$/);
  expect(other).toBe(id);
  await finishPastedAssets([id!], 'first', false);
  expect(await assetBlob(id!)).not.toBeNull();
  await finishPastedAssets([id!], 'second', inserted);
  expect(!!await assetBlob(id!)).toBe(inserted);
});
