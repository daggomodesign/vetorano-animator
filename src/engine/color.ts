import { clamp } from '../core/util';

const NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500',
  purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', cyan: '#00ffff', magenta: '#ff00ff', brown: '#a52a2a',
  lime: '#00ff00', navy: '#000080', teal: '#008080', silver: '#c0c0c0', gold: '#ffd700', maroon: '#800000', olive: '#808000',
  aqua: '#00ffff', fuchsia: '#ff00ff', transparent: 'none', crimson: '#dc143c', coral: '#ff7f50', indigo: '#4b0082', violet: '#ee82ee',
  beige: '#f5f5dc', ivory: '#fffff0', khaki: '#f0e68c', salmon: '#fa8072', tan: '#d2b48c', skyblue: '#87ceeb', darkgray: '#a9a9a9', lightgray: '#d3d3d3',
};

export function hex2rgb(h: string): [number, number, number] {
  let s = h.replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (s.length < 6) return [0, 0, 0];
  const n = parseInt(s.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgb2hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');

export function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}
export function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
export const hsl2hex = (h: number, s: number, l: number) => rgb2hex(...hsl2rgb(h, s, l));

export const rgbHex = (color: string) => rgb2hex(...hex2rgb(normColor(color)));
export const colorAlpha = (color: string) => {
  const c = normColor(color);
  return c === 'none' ? 0 : c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1;
};
export const withAlpha = (rgb: string, alpha: number) => rgb.slice(0, 7) + (alpha >= 1 ? '' : Math.round(clamp(alpha, 0, 1) * 255).toString(16).padStart(2, '0'));

/** Normaliza cores CSS comuns, sem descartar o canal alfa. */
export function normColor(c: string | null | undefined): string {
  if (!c) return 'none';
  c = c.trim().toLowerCase();
  if (c === 'none' || c === 'transparent') return 'none';
  if (c.startsWith('#')) {
    const s = c.slice(1);
    if (/^(?:[0-9a-f]{3}|[0-9a-f]{4})$/.test(s)) return '#' + s.split('').map((x) => x + x).join('');
    if (/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return c;
    return '#000000';
  }
  const alpha = (p?: string) => p === undefined ? 1 : parseFloat(p) / (p.endsWith('%') ? 100 : 1);
  const units = (p: string, scale: number) => parseFloat(p) * (p.endsWith('%') ? scale / 100 : 1);
  let m = c.match(/^rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, a] = m[1].split(/[ ,/]+/).filter(Boolean);
    if (r && g && b && [units(r,255), units(g,255), units(b,255),alpha(a)].every(Number.isFinite)) return withAlpha(rgb2hex(units(r,255), units(g,255), units(b,255)), alpha(a));
  }
  m = c.match(/^hsla?\(([^)]+)\)/);
  if (m) {
    const [h, s, l, a] = m[1].split(/[ ,/]+/).filter(Boolean);
    if ([parseFloat(h),parseFloat(s),parseFloat(l),alpha(a)].every(Number.isFinite)) return withAlpha(hsl2hex(parseFloat(h),parseFloat(s),parseFloat(l)),alpha(a));
  }
  return NAMED[c] ?? '#000000';
}

export function isColor(v: any): v is string {
  return typeof v === 'string' && (v === 'none' || v.startsWith('#'));
}
export function lerpColor(a: string, b: string, t: number): string {
  if (a === 'none' || b === 'none') return t < 0.5 ? a : b;
  const A = hex2rgb(a), B = hex2rgb(b);
  const aa = colorAlpha(a), ab = colorAlpha(b);
  return withAlpha(rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t), aa + (ab-aa)*t);
}

export const PALETTES: Record<string, string[]> = {
  'Neon Tóquio': ['#ff2e93', '#00e5ff', '#ffe14d', '#7c4dff', '#1a1033', '#ff7a00', '#39ff88', '#f5f5ff'],
  'Pele': ['#ffe0c7', '#f5c9a0', '#e0a878', '#c68642', '#8d5524', '#5a3a1e'],
  'Básico': ['#000000', '#ffffff', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#af52de'],
  'Terra': ['#3d2b1f', '#7b5b3a', '#b98b5c', '#e5c9a0', '#6b8e4e', '#2f4f3a', '#c4553b', '#f2ead3'],
  'Noite': ['#0b1026', '#1b2350', '#34408a', '#5b6fd6', '#a5b4ff', '#f6e7a1', '#d96a8c', '#2a1b3d'],
};
