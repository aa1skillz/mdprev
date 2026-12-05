import type { ComponentChildren } from 'preact';
import { url } from '../lib/url';
import { Icon } from './islands/icons';

/** Cùng markup cho khung tĩnh và editor thật. Host xử lý data-wact; link Inspector điều hướng trực tiếp. */
export default function WelcomeCard({ recent, locked }: { recent?: ComponentChildren; locked?: boolean }) {
  const title = <>Write in Markdown. <em>See it take shape.</em></>;
  return (
    <div class="welcome" data-welcome role="group" aria-label="Welcome to mdprev">
      <div class="wc-layout">
        <div>
          <p class="wc-title">
            <button type="button" class="wc-go" data-wact="start" aria-label="Write in Markdown. See it take shape. Start writing">
              {title}
            </button>
            <span class="wc-title-mobile">{title}</span>
          </p>
          <p class="wc-intro">Open, edit and export Markdown. Private, in this browser.</p>
          <p class="wc-hint"><span class="wc-keys">Type to begin.</span><span class="wc-touch">Tap to start writing.</span></p>
        </div>
        <div class="wc-margin">
          <p class="wc-paste-status" role="status" />
          <div class="wc-btns">
            <button type="button" class="wc-b wc-new" data-wact="start"><Icon n="pen" />Start writing</button>
            <button type="button" class="wc-b wc-paste" data-wact="paste" disabled={locked}><Icon n="paste" />Paste</button>
            <button type="button" class="wc-b" data-wact="open"><Icon n="folder" />Open a file…</button>
            <button type="button" class="wc-b" data-wact="sample"><Icon n="fdoc" />Try a sample</button>
            <a class="wc-b" href={url('/app/inspect/')}><Icon n="scan" />Inspect a skill</a>
          </div>
          {recent}
          <figure class="wc-proof" aria-hidden="true">
            <div class="wc-source">
              <p class="wc-label">Markdown</p>
              <pre>{'# Better meetings\n- [x] Agenda\n- [ ] Notes'}</pre>
            </div>
            <div class="wc-preview">
              <p class="wc-label">Preview</p>
              <p class="wc-preview-title">Better meetings</p>
              <ul>
                <li><span class="wc-check">✓</span>Agenda</li>
                <li><span class="wc-check"></span>Notes</li>
              </ul>
            </div>
          </figure>
        </div>
      </div>
    </div>
  );
}
