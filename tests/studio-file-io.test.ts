import { afterEach, expect, it, vi } from 'vitest';
import { createStudioFileIO } from '../src/components/islands/studio-file-io';
import { addSnapshot } from '../src/lib/studio/history';
import { download } from '../src/components/islands/studio-clipboard';

vi.mock('../src/lib/studio/history', () => ({ addSnapshot: vi.fn() }));
vi.mock('../src/components/islands/studio-clipboard', () => ({ download: vi.fn() }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

function setup() {
  const current = vi.fn(() => true);
  const sameTarget = vi.fn(() => true);
  const stream = { write: vi.fn(async (_text: string) => {}), close: vi.fn(async () => {}), abort: vi.fn() };
  const handle = { name: 'copy.md', getFile: vi.fn(), createWritable: vi.fn(async () => stream) };
  const picker = vi.fn(async () => handle);
  vi.stubGlobal('window', { showSaveFilePicker: picker });
  const opts = {
    file: { current: null }, fh: { current: null }, fileName: 'draft.md', src: 'draft', load: vi.fn(),
    say: vi.fn(), readOnlyHere: () => false, captureImport: () => () => undefined, attachHandle: vi.fn(),
    captureSave: () => ({ text: 'draft', current, sameTarget, recordAfterSwitch: vi.fn() }), setSaved: vi.fn(), setBaseline: vi.fn(),
    closeMenu: vi.fn(), importExportMore: vi.fn(),
  };
  const unchanged = () => {
    for (const fn of [opts.attachHandle, opts.setSaved, opts.setBaseline, addSnapshot]) expect(fn).not.toHaveBeenCalled();
  };
  return { ...createStudioFileIO(opts), ...opts, picker, handle, stream, current, sameTarget, unchanged };
}

it.each(['picker', 'createWritable', 'write', 'close'] as const)('Save as báo lỗi ở %s và giữ trạng thái', async (stage) => {
  const io = setup();
  const failure = { picker: io.picker, createWritable: io.handle.createWritable, ...io.stream }[stage];
  failure.mockRejectedValueOnce(new DOMException('failed', stage === 'picker' ? 'SecurityError' : 'AbortError'));
  await io.saveAs();
  io.unchanged();
  expect(io.say).toHaveBeenCalledWith(expect.stringContaining('SAVE FAILED'));
});

it.each(['picker', 'createWritable', 'write', 'close'] as const)('Bỏ kết quả khi mất quyền hoặc đổi tài liệu trong %s', async (stage) => {
  const io = setup();
  const invalidate = () => { io.current.mockReturnValue(false); io.sameTarget.mockReturnValue(false); };
  if (stage === 'picker') io.picker.mockImplementationOnce(async () => { invalidate(); return io.handle; });
  if (stage === 'createWritable') io.handle.createWritable.mockImplementationOnce(async () => { invalidate(); return io.stream; });
  if (stage === 'write' || stage === 'close') io.stream[stage].mockImplementationOnce(async () => invalidate());
  await io.saveAs();
  io.unchanged();
  expect(io.say).not.toHaveBeenCalled();
  if (stage === 'picker') expect(io.handle.createWritable).not.toHaveBeenCalled();
  if (stage === 'createWritable' || stage === 'write') {
    expect(io.stream.abort).toHaveBeenCalledOnce();
    expect(io.stream.close).not.toHaveBeenCalled();
  }
});

it('Download copy dùng nội dung hiện tại khi thiếu picker', async () => {
  const io = setup();
  vi.stubGlobal('window', {});
  await io.saveAs();
  expect(download).toHaveBeenCalledWith('draft.md', 'text/markdown', 'draft');
  io.unchanged();
});

it('Huỷ picker giữ nguyên handle và không báo thành công hoặc lỗi', async () => {
  const io = setup();
  io.picker.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'));
  await io.saveAs();
  io.unchanged();
  expect(io.say).not.toHaveBeenCalled();
  expect(io.handle.createWritable).not.toHaveBeenCalled();
});

it('Chỉ gắn handle, đánh dấu đã lưu và snapshot sau khi close thành công', async () => {
  const io = setup();
  io.stream.close.mockImplementationOnce(async () => {
    expect(io.stream.write).toHaveBeenCalledWith('draft');
    io.unchanged();
  });
  await io.saveAs();
  expect(io.attachHandle).toHaveBeenCalledWith(io.handle);
  expect(io.setSaved).toHaveBeenCalledWith('draft');
  expect(io.setBaseline).toHaveBeenCalledWith('draft');
  expect(addSnapshot).toHaveBeenCalledWith('draft', 'saved', 'copy.md');
});

it('Close thành công ghi nhận bản đã ghi dù Undo đổi nội dung trong khi chờ', async () => {
  const io = setup();
  let finish!: () => void;
  io.stream.close.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const saving = io.saveAs();
  await vi.waitFor(() => expect(io.stream.close).toHaveBeenCalledOnce());
  io.current.mockReturnValue(false);
  io.unchanged();
  finish();
  await saving;
  expect(io.attachHandle).toHaveBeenCalledWith(io.handle);
  expect(io.setSaved).toHaveBeenCalledWith('draft');
  expect(io.setBaseline).toHaveBeenCalledWith('draft');
});
