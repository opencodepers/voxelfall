/**
 * UI design tokens. This is the only place UI values are defined.
 * Colours come from the art palette; CSS reads them as --vf-* variables.
 */

import { PALETTE } from '../art/palette';

const SPACING = [4, 8, 12, 16, 24, 32, 48] as const;

function toKebab(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

export function installTheme(root: HTMLElement = document.documentElement): void {
  const style = root.style;

  for (const [name, hex] of Object.entries(PALETTE)) {
    style.setProperty(`--vf-color-${toKebab(name)}`, hex);
  }

  style.setProperty('--vf-font-display', '"Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif');
  style.setProperty('--vf-font-text', '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", sans-serif');

  style.setProperty('--vf-radius', '4px');
  SPACING.forEach((value, index) => {
    style.setProperty(`--vf-space-${index + 1}`, `${value}px`);
  });

  style.setProperty('--vf-color-accent', 'var(--vf-color-ember)');
  style.setProperty('--vf-color-accent-deep', 'var(--vf-color-ember-deep)');
  style.setProperty('--vf-color-accent-light', 'var(--vf-color-ember-light)');
  style.setProperty('--vf-color-line', 'var(--vf-color-ash)');
  style.setProperty('--vf-color-text-dim', 'var(--vf-color-mist)');

  style.setProperty('--vf-icon-size', '16px');
  style.setProperty(
    '--vf-shadow-panel',
    '0 16px 40px color-mix(in srgb, var(--vf-color-void) 70%, transparent)',
  );
  style.setProperty(
    '--vf-panel-bg',
    'color-mix(in srgb, var(--vf-color-void) 82%, transparent)',
  );
  style.setProperty(
    '--vf-scrim',
    'color-mix(in srgb, var(--vf-color-void) 55%, transparent)',
  );
  style.setProperty('--vf-duration-fast', '120ms');
  style.setProperty('--vf-duration', '200ms');
}
