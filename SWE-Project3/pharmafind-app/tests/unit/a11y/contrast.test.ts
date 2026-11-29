import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Design-token contrast (plan T113, WCAG 2.2 AA): 4.5:1 for text, 3:1 for UI components and focus
 * indicators. Tokens are read from src/app/globals.css so a token change that breaks contrast fails here.
 */
const css = fs.readFileSync(path.resolve(__dirname, '../../../src/app/globals.css'), 'utf8');

function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m || !m[1]) throw new Error(`token ${name} missing`);
  return m[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS: Array<[string, string, string]> = [
  ['pf-fg', 'pf-bg', 'body text'],
  ['pf-fg', 'pf-surface', 'text on surface'],
  ['pf-muted', 'pf-bg', 'muted text'],
  ['pf-muted', 'pf-surface', 'muted text on surface'],
  ['pf-on-primary', 'pf-primary', 'button text'],
  ['pf-on-primary', 'pf-primary-hover', 'button text (hover)'],
  ['pf-primary', 'pf-bg', 'links and secondary buttons'],
  ['pf-primary-hover', 'pf-surface', 'secondary button hover text'],
  ['pf-danger', 'pf-bg', 'error text'],
  ['pf-danger', 'pf-danger-bg', 'error notice'],
  ['pf-success', 'pf-success-bg', 'success notice'],
  ['pf-warning', 'pf-warning-bg', 'warning notice'],
];
const UI_PAIRS: Array<[string, string, string]> = [
  ['pf-border', 'pf-bg', 'input and card borders'],
  ['pf-focus', 'pf-bg', 'focus indicator'],
  ['pf-primary', 'pf-bg', 'button border'],
];

describe('design tokens meet WCAG 2.2 AA contrast', () => {
  it.each(TEXT_PAIRS)('%s on %s (%s) is at least 4.5:1', (fg, bg) => {
    expect(ratio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(UI_PAIRS)('%s against %s (%s) is at least 3:1', (fg, bg) => {
    expect(ratio(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
  it('the danger button hover colour (#991b1b) keeps white text at 4.5:1', () => {
    expect(ratio('#991b1b', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });
});
