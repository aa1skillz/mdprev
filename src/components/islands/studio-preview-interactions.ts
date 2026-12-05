// Đổi checkbox trong dòng nguồn tương ứng, giữ nguyên marker và phần còn lại của dòng.
export function togglePreviewTask(src: string, ln: number): string | null {
  const lines = src.split('\n'), cur = lines[ln - 1] ?? '';
  const nx = cur.replace(/^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/, (_m, a1: string, c: string, z: string) => a1 + (c === ' ' ? 'x' : ' ') + z);
  if (nx === cur) return null;
  lines[ln - 1] = nx;
  return lines.join('\n');
}
