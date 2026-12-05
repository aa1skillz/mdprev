import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { KEYS, writeStringOk } from '../../lib/storage';
import { deleteTabRecord, hydrate as hydrateTabs, loadTabRecord, saveTabRecord, toMeta, type Tab, type TabsState } from '../../lib/studio/tabs';
import type { useTabUndo } from './useTabUndo';

export function useTabRecords(
  canPersist: () => boolean,
  undo: Pick<ReturnType<typeof useTabUndo>, 'drop' | 'prune'>,
  pruneReadingData: (ids: ReadonlySet<string>) => void,
  say: (message: string) => void,
) {
  const persisted = useRef(new Map<string, Tab>());
  const seenIds = useRef(new Set<string>()); // id đã thấy, để xoá bản ghi bị đẩy khỏi ngăn đóng
  const [metadataFailed, setMetadataFailed] = useState(false);
  const [recordFailures, setRecordFailures] = useState(() => new Set<string>());
  const markRecord = (id: string, failed: boolean) => setRecordFailures((previous) => {
    if (previous.has(id) === failed) return previous;
    const next = new Set(previous);
    if (failed) next.add(id); else next.delete(id);
    return next;
  });

  /** Ghi metadata (đồng bộ) + nội dung các tab chưa ghi vào IndexedDB; xoá bản ghi của tab đã bị đẩy khỏi ngăn đóng. Chỉ cửa sổ giữ khoá soạn mới ghi. */
  const persistTabs = (s: TabsState) => {
    if (!canPersist()) return;
    const all = [...s.tabs, ...s.closed];
    const ids = new Set(all.map((t) => t.id));
    const metadataOk = writeStringOk(KEYS.mdTabs, toMeta(s));
    setMetadataFailed(!metadataOk);
    for (const id of seenIds.current) {
      if (!metadataOk || ids.has(id)) continue; // metadata trên đĩa có thể vẫn trỏ vào tab này
      seenIds.current.delete(id);
      persisted.current.delete(id);
      markRecord(id, false);
      void deleteTabRecord(id).catch(() => undefined);
      undo.drop(id); // tab gỡ hẳn: bỏ luôn nhật ký undo (chứa chữ đã gõ/xoá)
    }
    undo.prune(ids); // lần đầu: dọn nhật ký mồ côi
    pruneReadingData(ids);
    for (const id of ids) seenIds.current.add(id);
    for (const t of all) {
      if (t.text === null || persisted.current.get(t.id) === t) continue;
      persisted.current.set(t.id, t);
      void saveTabRecord(t).then(() => {
        if (persisted.current.get(t.id) === t) markRecord(t.id, false);
      }, () => {
        if (persisted.current.get(t.id) !== t) return;
        persisted.current.delete(t.id); // giữ văn bản trong TabsState để lần flush sau ghi lại
        markRecord(t.id, true);
      });
    }
  };

  // Bản vừa đọc từ IndexedDB coi như đã lưu, tránh đè bản mới hơn của cửa sổ khác.
  const hydrateBackground = (tabsRef: RefObject<TabsState>, setTabs: (state: TabsState) => void, ready: () => void) => {
    if (tabsRef.current.tabs.length < 2 && !tabsRef.current.closed.length) { ready(); return; }
    let live = true;
    void hydrateTabs(tabsRef.current).then((hydrated) => {
      if (!live) return;
      const fill = (tab: Tab) => {
        if (tab.text !== null) return tab;
        const record = hydrated.tabs.find((t) => t.id === tab.id) ?? hydrated.closed.find((t) => t.id === tab.id) ?? tab;
        if (record.text !== null) persisted.current.set(record.id, record);
        return record;
      };
      setTabs({ ...tabsRef.current, tabs: tabsRef.current.tabs.map(fill), closed: tabsRef.current.closed.map(fill) });
      ready();
    });
    return () => { live = false; };
  };

  /** Chưa nạp thì đọc IndexedDB, thử lại một lần. Chỉ gọi onReady khi có nội dung để tránh ghi đè bản thật bằng tab rỗng. */
  const withText = (tab: Tab, onReady: (tab: Tab) => void) => {
    if (tab.text !== null) { onReady(tab); return; }
    const get = () => loadTabRecord(tab.id).catch(() => undefined);
    void get()
      .then((record) => record ?? new Promise<Tab | undefined>((resolve) => setTimeout(() => void get().then(resolve), 400)))
      .then((record) => {
        if (record && typeof record.text === 'string') {
          onReady({ ...tab, ...record });
        } else say('COULD NOT LOAD THAT TAB · TRY AGAIN');
      });
  };

  return { persistTabs, hydrateBackground, withText, tabSaveFailed: (id: string) => metadataFailed || recordFailures.has(id) };
}

export function listenForTabSave(flush: () => void) {
  const id = setTimeout(flush, 600);
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  return () => {
    clearTimeout(id);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
  };
}
