/** IndexedDB tuần tự hoá transaction readwrite giữa các tab. Dùng DB riêng để phần tạo
 * workspace vẫn ghi được trong khi giữ khoá, và để trình duyệt tự nhả khi tab bị đóng. */
export async function withInspectorLock<T>(action: () => Promise<T>): Promise<T> {
  const name = 'mdprev-inspector-lock';
  const unavailable = () => new Error('storage-unavailable');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('lock'); };
    open.onsuccess = () => resolve(open.result);
    open.onerror = open.onblocked = () => reject(unavailable());
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('lock', 'readwrite');
      const store = tx.objectStore('lock');
      let done = false;
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? unavailable());
      const keepAlive = () => {
        if (!done) store.get(0).onsuccess = keepAlive;
      };
      store.get(0).onsuccess = () => {
        keepAlive();
        void Promise.resolve().then(action).then((value) => { result = value; done = true; }, (e) => { done = true; reject(e); });
      };
    });
  } finally { db.close(); }
}
