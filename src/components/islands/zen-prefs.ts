export type ZDim = 'off' | 'soft' | 'strong';
export type ZFace = 'sans' | 'mono' | 'openmono';
export type ZSize = 's' | 'm' | 'l';
export type ZCol = 'narrow' | 'normal' | 'wide';
export type ZCopy = 'md' | 'rich' | 'plain';
export type ZCopyKind = ZCopy | 'sel';
export type ZChrome = 'auto' | 'always' | 'hidden';
export type ZFocus = 'paragraph' | 'sentence';
export type ZTw = 'center' | 'third' | 'free';
export interface ZPrefs { face: ZFace; dim: ZDim; goal: number; size: ZSize; col: ZCol; copy: ZCopy; focus: ZFocus; tw: ZTw; chrome: ZChrome; pin: boolean; hinted: boolean }
export const GOALS = [0, 300, 500, 800, 1500] as const;
export const DEFAULT_ZPREFS: ZPrefs = { face: 'sans', dim: 'soft', goal: 0, size: 'm', col: 'normal', copy: 'md', focus: 'paragraph', tw: 'center', chrome: 'auto', pin: false, hinted: false };
export const CHROMES: ZChrome[] = ['auto', 'always', 'hidden'];
