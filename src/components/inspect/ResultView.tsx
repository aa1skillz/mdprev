import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CollectionReport, Vfs } from '../../lib/skills/types';
import { url } from '../../lib/url';
import { filesOfSkill } from '../../lib/skills/vfs';
import type { Workspace } from '../../lib/workspace/model';
import { CollectionView } from './CollectionView';
import { FileTree } from './FileTree';
import { FileViewer } from './FileViewer';
import { ReportView } from './ReportView';

type Nav = { n: 'collection' } | { n: 'report'; dir: string } | { n: 'files'; dir: string; path: string | null; line?: number | undefined };
interface Props { source: string; vfs: Vfs; report: CollectionReport; onHome(): void }

/** Kết quả: bộ sưu tập (nếu nhiều skill) → báo cáo một skill → cây file và xem file. Nút Back của trình duyệt đi lùi từng màn. */
export function ResultView({ source, vfs, report, onHome }: Props) {
  const first: Nav = report.skills.length === 1 ? { n: 'report', dir: report.skills[0]!.dir } : { n: 'collection' };
  const [nav, setNav] = useState<Nav>(first);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(report.skills.map((s) => s.dir)));
  const stack = useRef<Nav[]>([first]);
  const multi = report.skills.length > 1;

  useEffect(() => {
    history.replaceState({ ixn: 0 }, '');
    const pop = (ev: PopStateEvent) => {
      const i = (ev.state as { ixn?: number } | null)?.ixn;
      if (typeof i === 'number' && stack.current[i]) { setNav(stack.current[i] as Nav); window.scrollTo(0, 0); }
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);

  const go = (to: Nav) => {
    const cur = stack.current;
    const at = (history.state as { ixn?: number } | null)?.ixn ?? cur.length - 1;
    stack.current = [...cur.slice(0, at + 1), to];
    history.pushState({ ixn: stack.current.length - 1 }, '');
    setNav(to);
    window.scrollTo(0, 0);
  };

  // "Inspect another": tua lại các mục lịch sử của kết quả này để nút Back không đi qua các màn đã bỏ.
  const leave = () => {
    const at = (history.state as { ixn?: number } | null)?.ixn ?? 0;
    if (at > 0) history.go(-at);
    onHome();
  };

  const [copying, setCopying] = useState(false);
  const [copyErr, setCopyErr] = useState('');
  const editCopyButton = useRef<HTMLButtonElement>(null);
  const [copyAsk, setCopyAsk] = useState<{ id: string; rev: Workspace['rev']; writeId: Workspace['writeId']; draft: string | null } | null>(null);
  const keepCopy = () => { setCopyAsk(null); editCopyButton.current?.focus(); };
  /** "Edit a copy": ghi các file chữ của skill vào một workspace (IndexedDB) rồi mở editor. Ảnh và file nhị phân không được sao chép. */
  const editCopy = async (sk: { dir: string; name: string | null }, confirmed = false) => {
    setCopying(true); setCopyErr(''); setCopyAsk(null);
    try {
      const [M, S, A] = await Promise.all([import('../../lib/workspace/model'), import('../../lib/workspace/store'), import('../../lib/workspace/active')]);
      const prev = confirmed ? copyAsk?.id : A.getActiveId();
      await S.withEditorLock(async (writable) => {
        if (!writable || A.getActiveId() !== prev) {
          setCopyErr(writable ? 'The open copy changed. Try again.' : 'The current copy is open for editing in another tab. Close that tab before replacing the copy.');
          return;
        }
        const old = prev ? await S.getWorkspace(prev) : undefined;
        if (A.getActiveId() !== prev) throw new S.WorkspaceConflict('workspace-changed');
        if (prev) {
          const draft = S.storedDraft(prev), rev = old?.rev, writeId = old?.writeId;
          if ((draft !== null || (old && M.statusOf(old).size > 0)) &&
              (!confirmed || copyAsk?.id !== prev || copyAsk.rev !== rev || copyAsk.writeId !== writeId || copyAsk.draft !== draft)) {
            setCopyAsk({ id: prev, rev, writeId, draft });
            return;
          }
        }
        const id = A.newId();
        const nm = (sk.name ?? (sk.dir ? sk.dir.slice(sk.dir.lastIndexOf('/') + 1) : 'skill')).replace(/[^\w.-]+/g, '-').slice(0, 64) || 'skill';
        const next = M.fromVfs(vfs, { id, name: nm, label: source, dir: sk.dir, now: Date.now() });
        if (prev) await S.replaceWorkspace(next, prev, S.revisionOf(old));
        else await S.putWorkspace(next);
        if (A.getActiveId() !== prev) {
          await S.deleteWorkspace(id, S.revisionOf(next));
          throw new S.WorkspaceConflict('workspace-changed');
        }
        A.setActiveId(id);
        location.assign(url('/app/'));
      });
    } catch (e) {
      console.error('edit a copy failed', e);
      const code = (e as { code?: string }).code, message = (e as Error)?.message;
      const load = /dynamically imported|Failed to fetch/i.test(String(message ?? e));
      setCopyErr(message === 'workspace-changed' ? 'The open copy changed. Try again.' : code === 'too-big' ? 'This skill is larger than 10 MB of text, too big to keep as a copy.' : load ? 'The copy tools are not loaded yet. Open the editor once while online, then try again.' : 'Could not keep a copy in this browser (storage may be blocked or full).');
    } finally { setCopying(false); }
  };
  const skill = nav.n === 'collection' ? undefined : report.skills.find((s) => s.dir === nav.dir);
  const skillMd = (dir: string): string => (dir === '' ? 'SKILL.md' : `${dir}/SKILL.md`);

  if (nav.n === 'collection' || !skill) {
    return (
      <div class="ix-res">
        <CollectionView source={source} report={report} selected={selected}
          onToggle={(d) => setSelected((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; })}
          onAll={(on) => setSelected(on ? new Set(report.skills.map((s) => s.dir)) : new Set())}
          onOpen={(dir) => go({ n: 'report', dir })} />
      </div>
    );
  }

  return (
    <div class="ix-res">
      <header class="ix-sh">
        {multi && <button type="button" class="ix-link" onClick={() => go({ n: 'collection' })}>← {report.skills.length} skills</button>}
        <div class="ix-tabs" role="group" aria-label="Skill view">
          <button type="button" aria-pressed={nav.n === 'report'} onClick={() => go({ n: 'report', dir: skill.dir })}>Report</button>
          <button type="button" aria-pressed={nav.n === 'files'} onClick={() => go({ n: 'files', dir: skill.dir, path: null })}>Files</button>
        </div>
        <span class="ix-sp" />
        <button type="button" class="ix-btn" ref={editCopyButton} title="Keep an editable copy of this skill in this browser and open it in the editor" disabled={copying} onClick={() => void editCopy(skill)}>Edit a copy</button>
        <button type="button" class="ix-btn" onClick={leave}>Inspect another</button>
      </header>
      {copyErr && <p class="ix-fine" role="alert" style="padding:8px 20px;color:var(--err)">{copyErr}</p>}
      {copyAsk && <div class="ix-fine" role="alertdialog" aria-labelledby="ix-replace-title" aria-describedby="ix-replace-description" style="padding:8px 20px"
        onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); keepCopy(); } }}>
        <p><strong id="ix-replace-title">Replace the edited copy?</strong> <span id="ix-replace-description">Download its zip in the editor first to keep your edits.</span></p>
        <button type="button" class="ix-btn" onClick={() => void editCopy(skill, true)}>Replace copy</button>{' '}
        <button type="button" class="ix-btn" ref={(el) => el?.focus()} onClick={keepCopy}>Keep copy</button>
      </div>}
      {nav.n === 'report'
        ? <ReportView source={source} skill={skill} vfs={vfs} onOpen={(path, line) => go({ n: 'files', dir: skill.dir, path, line })} />
        : <FilesView skillDir={skill.dir} vfs={vfs} report={report} path={nav.path ?? skillMd(skill.dir)} line={nav.line}
            onPick={(path, line) => go({ n: 'files', dir: skill.dir, path, line })} />}
    </div>
  );
}

function FilesView({ skillDir, vfs, report, path, line, onPick }: { skillDir: string; vfs: Vfs; report: CollectionReport; path: string; line: number | undefined; onPick(path: string, line?: number): void }) {
  const skill = report.skills.find((s) => s.dir === skillDir)!;
  const files = useMemo(() => filesOfSkill(vfs, skillDir).map((f) => ({ path: f.path, size: f.size, binary: f.binary || f.text === undefined })), [vfs, skillDir]);
  const flags = useMemo(() => new Map(skill.files.map((f) => [f.path, f.flags])), [skill]);
  const file = vfs.get(path);
  const rel = skillDir === '' ? path : path.slice(skillDir.length + 1);
  return (
    <div class="ix-files">
      <h1 class="ix-sr">Files of {skill.name ?? (skillDir || 'this skill')}</h1>
      <FileTree dir={skillDir} files={files} flags={flags} current={path} onPick={(p) => onPick(p)} />
      {file
        ? <FileViewer file={file} rel={rel} line={line} findings={skill.findings.filter((f) => f.file === path)} onJump={(l) => onPick(path, l)} />
        : <p class="ix-nofile">That file is not in this skill.</p>}
    </div>
  );
}
