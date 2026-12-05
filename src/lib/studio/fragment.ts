/** Giải mã fragment một lần. Dấu % trần hoặc escape không hợp lệ không làm hỏng điều hướng. */
export function decodeFragment(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return raw; }
}
