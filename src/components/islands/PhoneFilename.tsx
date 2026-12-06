export function PhoneFilename({ name }: { name: string }) {
  const basename = name.replace(/\.[^./]+$/, '');
  const stem = Array.from(basename);
  const split = Math.max(0, stem.length - 4);
  return <span class="pv-phone-filename" dir="auto">
    <span>{stem.slice(0, split).join('')}</span><bdi>{stem.slice(split).join('') + name.slice(basename.length)}</bdi>
  </span>;
}
