import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (file: string) => readFileSync(new URL(`../src/styles/${file}.css`, import.meta.url), 'utf8');
const rules = (file: string) => Array.from(css(file).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g));
const declarations = (rule: string) => Object.fromEntries(rule.split(';').map((line) => line.trim().split(/:(.*)/s, 2).map((value) => value.trim())));
function property(file: string, selector: string, key: string) {
  const values = rules(file)
    .filter((rule) => rule[1]!.trim() === selector || rule[1]!.trim().split(/,\s+(?![^()]*\))/).includes(selector))
    .map((rule) => declarations(rule[2]!)[key]).filter(Boolean);
  const value = values.at(-1);
  if (!value) throw new Error(`Missing ${key} in ${file}.css for ${selector}`);
  return value;
}

type RGB = [number, number, number];
type Color = { rgb: RGB; alpha: number };
const encode = (c: number) => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
const decode = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function fromOklch(value: string): Color {
  const match = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(value);
  if (!match) throw new Error(`Expected OKLCH, got ${value}`);
  const [, lightness, chroma, hue, alpha = '1'] = match;
  const l = Number(lightness), h = Number(hue) * Math.PI / 180;
  const a = Number(chroma) * Math.cos(h), b = Number(chroma) * Math.sin(h);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const rgb: RGB = [
    +4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.7076147010 * z,
  ];
  return { rgb: rgb.map((channel) => encode(Math.min(1, Math.max(0, channel)))) as RGB, alpha: Number(alpha) };
}

function over(foreground: Color, background: RGB): RGB {
  return foreground.rgb.map((c, i) => foreground.alpha * c + (1 - foreground.alpha) * background[i]!) as RGB;
}
function luminance([r, g, b]: RGB) {
  return 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
}

const welcomeButton = ".wc-btns button:is(.wc-new, [data-wact='open'], .wc-paste)";
const pressed = ".pv-seg button[aria-pressed='true']";
const tokenFrom = (file: string, selector: string, key: string) => {
  const value = property(file, selector, key);
  const token = /var\(--([\w-]+)\)/.exec(value)?.[1];
  if (!token) throw new Error(`Expected color token, got ${value}`);
  return token;
};
const text = (file: string, selector: string) => tokenFrom(file, selector, 'color');
const border = (file: string, selector: string) => tokenFrom(file, selector, 'border');
const color = (file: string, selector: string) => tokenFrom(file, selector, 'background');
const active = color('mobile-documents', '.mds-row[data-active]');

const pairs = [
  ['Muted on background', 'dim', 'bg', 4.5],
  ['Document metadata', text('mobile-documents', '.mds-name small'), 'bg', 4.5],
  ['Active metadata', text('mobile-documents', '.mds-name small'), active, 4.5, 'bg'],
  ['Sample tag', text('welcome', '.pv-sample-tag'), 'hover', 4.5],
  ['Filter placeholder', text('base', 'input::placeholder'), 'surface', 4.5],
  ['Save error in header', text('studio', '.pv-compact-title small'), 'bg', 4.5],
  ['Save status in Documents', text('mobile-documents', '.mds-status'), 'bg', 4.5],
  ['Output secondary label', text('mobile-output', '.pv-output-body button small'), 'surface', 4.5],
  ['Document Filter border (inside)', border('mobile-documents', '.mds input'), 'surface', 3],
  ['Document Filter border (outside)', border('mobile-documents', '.mds input'), 'bg', 3],
  ['Outline Filter border', tokenFrom('studio', 'dialog.pv-insp .pv-railq', 'border-color'), 'surface', 3],
  ['Entry Open and Paste border', border('welcome', welcomeButton), 'paper', 3],
  ['Empty clipboard status', text('welcome', '.wc-paste-status'), 'paper', 4.5],
  ['Paste text', text('welcome', '.wc-btns button.wc-paste'), color('welcome', '.wc-btns button.wc-paste'), 4.5],
  ['Disabled Documents actions', text('mobile-documents', '.mds button:disabled'), active, 4.5, 'bg'],
  ['Disabled More formatting actions', text('studio', '.pv-key-grid button:disabled'), 'surface', 4.5],
  ['Selected Edit/Read text and underline', text('studio', pressed), color('studio', pressed), 4.5, 'bg'],
  ['Selected Inspector tab', tokenFrom('studio', ".pv-insp-tabs [role='tab'][aria-selected='true']", 'border-bottom-color'), 'surface', 3],
  ['Focus on light/dark surfaces', tokenFrom('base', 'a:focus-visible,button:focus-visible', 'outline'), 'surface', 3],
  ['Focus on selected document', tokenFrom('mobile-documents', '.mds input:focus-visible', 'outline'), active, 3, 'bg'],
  ['Focus on Entry', tokenFrom('welcome', '.wc-b:focus-visible', 'outline'), 'paper', 3],
] as const;

describe.each(['light', 'dark'] as const)('Mobile contrast · %s', (theme) => {
  const tokenRules = rules('tokens');
  const tokens = { ...declarations(tokenRules[0]![2]!), ...(theme === 'dark' ? declarations(tokenRules[1]![2]!) : {}) };
  const token = (name: string): Color => {
    const value = tokens[`--${name}`];
    if (!value) throw new Error(`Missing --${name}`);
    const alias = /^var\(--(.+)\)$/.exec(value);
    return alias ? token(alias[1]!) : fromOklch(value);
  };
  it.each(pairs)('%s', (label, fg, bg, minimum, base?) => {
    const background = base ? over(token(bg), token(base).rgb) : token(bg).rgb;
    const lum = [luminance(over(token(fg), background)), luminance(background)];
    const ratio = (Math.max(...lum) + 0.05) / (Math.min(...lum) + 0.05);
    if (process.env['REPORT_MOBILE_CONTRAST']) console.log(`${theme}\t${label}\t${ratio.toFixed(2)}`);
    expect(ratio).toBeGreaterThanOrEqual(minimum);
  });
});
