import { decodeFragment } from '../../lib/studio/fragment';

/** Đọc hash chia sẻ thường (#d) hoặc có mật khẩu (#e). */
export function readShareHash() {
  return /^#([de])=([A-Za-z0-9_-]+)$/.exec(decodeFragment(location.hash));
}

/** Bỏ hash khỏi URL hiện tại mà không tạo mục mới trong lịch sử. */
export function clearShareHash() {
  history.replaceState(null, '', location.pathname + location.search);
}
