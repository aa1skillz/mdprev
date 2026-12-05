import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { themeForStorageEvent } from '../../lib/prefs';
import { POPOUT_CHANNEL, type PopMsg } from '../../lib/studio/popout';
import type { ThemeState } from '../../lib/studio/theme';
import { PAD } from './useEditorOverlays';

export type PreviewSnapshot = Omit<Extract<PopMsg, { t: 'html' }>, 't'>;

interface PopoutChannelOptions {
  channel: RefObject<BroadcastChannel | null>;
  latest: RefObject<PreviewSnapshot>;
  ta: RefObject<HTMLTextAreaElement | null>;
  lh: number;
  html: string;
  fm: PreviewSnapshot['fm'];
  title: string;
  docStyle: string;
  dtx: ThemeState | null;
}

export function usePopoutChannel({ channel, latest, ta, lh, html, fm, title, docStyle, dtx }: PopoutChannelOptions) {
  const lhRef = useRef(lh);
  lhRef.current = lh;
  latest.current = { html, fm, title, doc: docStyle, dt: dtx ? { vars: dtx.vars, doc: dtx.doc } : undefined };
  const sendPop = () => channel.current?.postMessage({ t: 'html', ...latest.current } satisfies PopMsg);
  useEffect(() => {
    const bc = new BroadcastChannel(POPOUT_CHANNEL);
    channel.current = bc;
    bc.onmessage = (e: MessageEvent<PopMsg>) => {
      if (e.data.t !== 'hello') return;
      sendPop();
      const t = ta.current;
      if (t) bc.postMessage({ t: 'scroll', line: (t.scrollTop - PAD) / lhRef.current + 1 } satisfies PopMsg);
    };
    const theme = (e: StorageEvent) => {
      const t = themeForStorageEvent(e.key, e.newValue, matchMedia('(prefers-color-scheme: dark)').matches);
      if (t) document.documentElement.dataset['theme'] = t;
    };
    window.addEventListener('storage', theme);
    return () => {
      bc.close();
      channel.current = null;
      window.removeEventListener('storage', theme);
    };
  }, []);
  useEffect(() => { sendPop(); }, [html, fm, title, docStyle, dtx]);
}
