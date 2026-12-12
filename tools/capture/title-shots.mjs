/**
 * Title screen shots at both widths, with the test font this VM needs.
 * Prints the menu content opacity and box, so an invisible menu is measurable.
 *
 * Usage: npm run build && node tools/capture/title-shots.mjs
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { launchBrowser, openGame, sleep, startServer } from '../playthrough/harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(resolve(here, '../..'), 'docs/frames/screens');
mkdirSync(outDir, { recursive: true });

const server = await startServer(4192);
const browser = await launchBrowser(puppeteer);
try {
  const page = await openGame(browser, 4192, 'debug=1&quality=high');
  // Capture-only: no aimed-block wireframe or hover outline in a frame.
  await page.evaluate(() => window.__vf.setSelectionVisible?.(false));
  const fontPath = join(homedir(), '.fonts/Roboto.ttf');
  if (existsSync(fontPath)) {
    const base64 = readFileSync(fontPath).toString('base64');
    await page.addStyleTag({
      content: `@font-face{font-family:"VF Test";src:url(data:font/ttf;base64,${base64}) format('truetype')}*{font-family:"VF Test",sans-serif !important}`,
    });
  }
  for (const [width, height, name] of [
    [1280, 720, '1280'],
    [390, 844, '844'],
  ]) {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await sleep(900);
    const state = await page.evaluate(() => {
      const content = document.querySelector('.vf-menu__content');
      const title = document.querySelector('.vf-title');
      const box = content ? content.getBoundingClientRect() : null;
      return {
        opacity: content ? getComputedStyle(content).opacity : null,
        rect: box ? [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)] : null,
        titleWidth: title ? Math.round(title.getBoundingClientRect().width) : null,
        buttons: document.querySelectorAll('.vf-menu__actions .vf-button').length,
      };
    });
    console.log(`[title] ${name} ${JSON.stringify(state)}`);
    await page.screenshot({ path: join(outDir, `title-${name}.png`) });
  }
} catch (error) {
  console.error(`[title] failed: ${error?.message ?? error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
