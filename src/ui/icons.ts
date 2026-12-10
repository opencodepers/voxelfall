/**
 * Pixel icons, 16x16, built from 2px rects on a 1px grid.
 * Stroke-free, square caps, currentColor. Do not mix icon styles.
 */

export type IconName = 'play' | 'settings' | 'credits' | 'close' | 'cube' | 'gauge';

const PATHS: Record<IconName, string> = {
  play: '<rect x="4" y="2" width="3" height="3"/><rect x="6" y="4" width="3" height="3"/><rect x="8" y="6" width="3" height="4"/><rect x="6" y="9" width="3" height="3"/><rect x="4" y="11" width="3" height="3"/>',
  settings:
    '<rect x="1" y="3" width="10" height="2"/><rect x="13" y="3" width="2" height="2"/><rect x="8" y="2" width="2" height="4"/><rect x="1" y="7" width="4" height="2"/><rect x="7" y="7" width="8" height="2"/><rect x="4" y="6" width="2" height="4"/><rect x="1" y="11" width="10" height="2"/><rect x="13" y="11" width="2" height="2"/><rect x="10" y="10" width="2" height="4"/>',
  credits:
    '<rect x="4" y="1" width="8" height="2"/><rect x="3" y="3" width="2" height="3"/><rect x="11" y="3" width="2" height="3"/><rect x="5" y="3" width="6" height="8"/><rect x="4" y="11" width="8" height="2"/><rect x="3" y="13" width="10" height="2"/><rect x="6" y="5" width="2" height="2"/><rect x="9" y="5" width="2" height="2"/><rect x="6" y="8" width="4" height="1"/>',
  close:
    '<rect x="3" y="3" width="2" height="2"/><rect x="5" y="5" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="9" y="9" width="2" height="2"/><rect x="11" y="11" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="9" y="5" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="5" y="9" width="2" height="2"/><rect x="3" y="11" width="2" height="2"/>',
  cube: '<rect x="6" y="1" width="4" height="2"/><rect x="4" y="3" width="2" height="2"/><rect x="10" y="3" width="2" height="2"/><rect x="12" y="5" width="2" height="2"/><rect x="12" y="9" width="2" height="2"/><rect x="10" y="11" width="2" height="2"/><rect x="6" y="13" width="4" height="2"/><rect x="4" y="11" width="2" height="2"/><rect x="2" y="9" width="2" height="2"/><rect x="2" y="5" width="2" height="2"/><rect x="4" y="3" width="8" height="10"></rect>',
  gauge:
    '<rect x="5" y="2" width="6" height="2"/><rect x="3" y="4" width="2" height="2"/><rect x="11" y="4" width="2" height="2"/><rect x="2" y="6" width="2" height="4"/><rect x="12" y="6" width="2" height="4"/><rect x="4" y="10" width="2" height="2"/><rect x="10" y="10" width="2" height="2"/><rect x="6" y="12" width="4" height="2"/><rect x="7" y="5" width="2" height="4"/>',
};

export function icon(name: IconName, size = 16): string {
  return `<svg class="vf-icon" viewBox="0 0 16 16" width="${size}" height="${size}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`;
}
