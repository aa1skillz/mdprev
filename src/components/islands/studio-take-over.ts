import { KEYS, readString, removeKey, writeString } from '../../lib/storage';
import { EDITOR_LOCK } from '../../lib/workspace/active';

const TIMEOUT = 5000;
const accepted = (request: string) => 'accepted:' + request;
const live = (request: string | null): request is string => !!request && Number(request.split(':')[0]) > Date.now();

export async function requestHandoff(hold: (accept: () => void, signal: AbortSignal) => Promise<void>): Promise<void> {
  const request = (Date.now() + TIMEOUT) + ':' + Math.random();
  const controller = new AbortController();
  const cancel = () => {
    controller.abort();
    if (readString(KEYS.takeOver) === request) removeKey(KEYS.takeOver);
  };
  const timer = setTimeout(cancel, TIMEOUT);
  window.addEventListener('pagehide', cancel, { once: true });
  try {
    const queued = navigator.locks.request(EDITOR_LOCK, { signal: controller.signal }, () => {
      clearTimeout(timer);
      return hold(() => {
        if (readString(KEYS.takeOver) === request) writeString(KEYS.takeOver, accepted(request));
      }, controller.signal);
    });
    writeString(KEYS.takeOver, request);
    await queued;
  } finally {
    clearTimeout(timer);
    window.removeEventListener('pagehide', cancel);
    cancel();
  }
}

export async function offerHandoff(
  request: string | null, pause: () => false | Promise<boolean> | undefined, resume: () => void,
  release: () => void, reclaim: () => Promise<void>,
): Promise<void> {
  if (!live(request) || request !== readString(KEYS.takeOver)) return;
  const saved = await pause();
  const receiver = readString(KEYS.takeOver);
  if (saved === false || !live(receiver)) { resume(); return; }
  const fallback = new AbortController();
  const cancelIfReplaced = () => {
    const current = readString(KEYS.takeOver);
    if (current && current !== receiver) fallback.abort();
  };
  const onStorage = (event: StorageEvent) => { if (event.key === KEYS.takeOver) cancelIfReplaced(); };
  window.addEventListener('storage', onStorage);
  try {
    // Xếp hàng sau bên nhận trước khi nhả khoá. Huỷ lượt dự phòng khi bên nhận xác nhận.
    const queued = navigator.locks.request(EDITOR_LOCK, { signal: fallback.signal }, () => {
      cancelIfReplaced();
      window.removeEventListener('storage', onStorage);
      if (fallback.signal.aborted) return;
      if (readString(KEYS.takeOver) === receiver) removeKey(KEYS.takeOver);
      return reclaim();
    });
    release();
    await queued;
  } catch (error) {
    if (!fallback.signal.aborted) throw error;
  } finally {
    window.removeEventListener('storage', onStorage);
  }
}
