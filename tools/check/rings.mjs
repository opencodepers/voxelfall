/**
 * Three world starts in a row, in the same page: a new world, then a reload of
 * the save, then a second reload. Each one must finish its ring and report
 * ready, and the ring counters must stay at one ring per manager.
 *
 * Run: npm run build && node tools/check/rings.mjs [seed]
 */

import puppeteer from 'puppeteer';
import { launchBrowser, newWorld, openGame, startServer } from '../playthrough/harness.mjs';

const port = 4201;
const seed = process.argv[2] ?? '36657';
const server = await startServer(port);
const browser = await launchBrowser(puppeteer);
const results = [];

try {
  const page = await openGame(browser, port);
  await newWorld(page, seed);
  results.push(await report(page, 'new world'));
  await page.evaluate(async () => {
    await window.__vf.save();
  });

  for (const pass of [1, 2]) {
    await page.reload({ waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => Boolean(window.__vf), { timeout: 120000 });
    await page.waitForFunction(
      () => {
        const button = document.querySelector('[data-action="continue"]');
        return Boolean(button && !button.hasAttribute('hidden'));
      },
      { timeout: 120000 },
    );
    await page.click('[data-action="continue"]');
    await page.waitForFunction(() => window.__vf && window.__vf.ready(), { timeout: 300000 });
    results.push(await report(page, `reload ${pass}`));
  }

  const bad = results.filter((entry) => !entry.ready || entry.done !== entry.total || entry.total === 0);
  console.log(`rings: ${results.length} starts, ${bad.length} bad`);
  for (const entry of results) {
    console.log(
      `  ${entry.label}: ring ${entry.done}/${entry.total} | stage ${entry.stage} | ` +
        `rings ${entry.started} started, ${entry.finished} finished, ${entry.abandoned} abandoned | ready ${entry.ready}`,
    );
  }
  if (bad.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}

/** The ring state and readiness, read from the manager that built the world. */
async function report(page, label) {
  const state = await page.evaluate(() => ({
    ready: window.__vf.ready(),
    seed: window.__vf.seed(),
    chunks: window.__vf.info().chunks,
  }));
  const ring = await page.evaluate(async () => {
    const probe = window.__vfRing;
    return probe ? probe() : null;
  });
  return {
    label,
    ready: state.ready,
    seed: state.seed,
    chunks: state.chunks,
    done: ring ? ring.done : 0,
    total: ring ? ring.total : 0,
    stage: ring ? ring.stage : 'none',
    started: ring ? ring.started : 0,
    finished: ring ? ring.finished : 0,
    abandoned: ring ? ring.abandoned : 0,
  };
}
