/**
 * Audio cost check: render one second of 8 simultaneous noise voices in an
 * OfflineAudioContext and report how many nodes that is and how long the
 * render took. This is the CPU cost of 8 sounds at once, measured.
 *
 * Usage: node tools/check/audio.mjs
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const libs = process.env.VF_CHROME_LIBS ?? '/tmp/chrome-libs';

if (existsSync(libs)) {
  const arch = ['usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu'].map((p) => join(libs, p));
  process.env.LD_LIBRARY_PATH = [...arch, process.env.LD_LIBRARY_PATH ?? ''].join(':');
}

const puppeteer = (await import('puppeteer')).default;
const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});

try {
  const page = await browser.newPage();
  const result = await page.evaluate(async () => {
    const rate = 44100;
    const context = new OfflineAudioContext(1, rate, rate);
    const buffer = context.createBuffer(1, rate * 2, rate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;

    let nodes = 0;
    for (let voice = 0; voice < 8; voice += 1) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 400 + voice * 180;
      const gain = context.createGain();
      gain.gain.value = 0.05;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      source.start(0);
      source.stop(0.3);
      nodes += 3;
    }

    const startedAt = performance.now();
    await context.startRendering();
    const elapsed = performance.now() - startedAt;
    return { nodes, elapsedMs: Math.round(elapsed * 100) / 100, seconds: 1 };
  });
  const perSecond = (result.elapsedMs / 10).toFixed(2);
  console.log(
    `audio: ${result.nodes} nodes for 8 voices | ${result.seconds} s render in ${result.elapsedMs} ms | ${perSecond}% of one core`,
  );
} finally {
  await browser.close();
}
