import './styles/base.css';
import './styles/ui.css';
import './styles/inventory.css';
import './styles/crafting.css';
import './styles/trade.css';
import { installDebugHook } from './app/debug-hook';
import { VoxelApp } from './app/voxel-app';
import { installTheme } from './ui/theme';

installTheme();

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
const uiRoot = document.querySelector<HTMLElement>('#ui-root');

if (!canvas || !uiRoot) {
  throw new Error('VOXELFALL shell markup is missing.');
}

const app = new VoxelApp(canvas, uiRoot);

// Test hook for tools/capture. Only mounted when the URL has ?debug=1.
if (new URLSearchParams(window.location.search).get('debug') === '1') {
  installDebugHook(app);
}

app.start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const banner = document.createElement('div');
  banner.className = 'vf-error';
  banner.setAttribute('role', 'alert');
  banner.textContent = `VOXELFALL could not start: ${message}`;
  uiRoot.append(banner);
});

window.addEventListener('pagehide', () => {
  app.dispose();
});
