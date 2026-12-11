/**
 * The life frames: the campfire at dusk, the trade panel by a villager, and the
 * message board. Each one is checked before it is taken, so a frame that misses
 * its subject is visible in the capture log.
 *
 * Called by village.mjs, which owns the page, the camera helper and the output.
 */

const POLL_MS = 150;
const WAIT_MS = 12000;

/** Poll the published villagers once the plaza chunk is loaded. */
async function villagersNear(page, fire, radius) {
  const villagers = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
  return {
    all: villagers,
    near: villagers.filter((v) => Math.hypot(v.x - fire.x, v.z - fire.z) < radius),
  };
}

async function waitForVillagers(page) {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    const list = await page.evaluate(() => (window.__vfVillagers ? window.__vfVillagers.list() : []));
    if (list.length > 0) return list;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  return [];
}

/**
 * The heavy quality setting runs a frame every second or two, so waiting for
 * the life update is counted in frames, not in wall time.
 */
async function waitForFire(page, maxMs) {
  const start = await page.evaluate(() => (window.__vfCampfire ? window.__vfCampfire.life.frames : 0));
  const deadline = Date.now() + maxMs;
  let life = null;
  while (Date.now() < deadline) {
    life = await page.evaluate(() => (window.__vfCampfire ? window.__vfCampfire.life : null));
    if (life && life.fire && life.frames > start + 1) return life;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  return life;
}

export async function captureLifeFrames(page, ctx) {
  const { site, plazaY, stand, grab, sleep, lookAt } = ctx;

  // Campfire at dusk. Load the plaza first, so the ember block is in memory.
  await page.evaluate(() => window.__vf.setTime(19.6));
  const plazaEye = { x: site.x + 1.5, y: plazaY + 1, z: site.z + 1.5 };
  await stand(plazaEye, lookAt(plazaEye, { x: site.x - 2.5, y: plazaY + 2, z: site.z + 3.5 }));
  console.log('[village] plaza stand done');

  let fire = null;
  for (let attempt = 0; attempt < 4 && !fire; attempt += 1) {
    const embers = await page.evaluate(
      (s) => window.__vf.findBlocks(['emberore'], s.x, s.z, 12),
      site,
    );
    fire = embers[0] ?? null;
    if (!fire) await sleep(400);
  }
  if (!fire) fire = { x: site.x - 3, y: plazaY + 2, z: site.z + 3 };
  console.log(`[village] fire at ${fire.x},${fire.y},${fire.z}`);

  // Three blocks from the fire, on the plaza side, at eye height, aimed at the
  // ring so the flame, the smoke and the keeper all fit in the frame. The eye
  // height comes from the fire block itself, never from a guessed plaza level.
  const fireBase = fire.y - 1;
  const cx = site.x + 0.5 - (fire.x + 0.5);
  const cz = site.z + 0.5 - (fire.z + 0.5);
  const len = Math.hypot(cx, cz) || 1;
  const eye = {
    x: fire.x + 0.5 + (cx / len) * 3,
    y: fireBase + 1,
    z: fire.z + 0.5 + (cz / len) * 3,
  };
  await stand(eye, lookAt(eye, { x: fire.x + 0.5, y: fire.y + 0.3, z: fire.z + 0.5 }));
  const life = await waitForFire(page, 60000);
  console.log(`[village] fire stand life ${JSON.stringify(life)}`);
  await waitForVillagers(page);

  // Wait for the flame and smoke, then confirm the fire is under the crosshair.
  let onTarget = false;
  let particles = 0;
  for (let attempt = 0; attempt < 80 && !onTarget; attempt += 1) {
    const probe = await page.evaluate(
      (f) => {
        const hit = window.__vf.target();
        const count = window.__vfParticles ? window.__vfParticles.count() : 0;
        const aimed = Boolean(
          hit &&
            hit.stored &&
            Math.abs(hit.stored.block.x - f.x) <= 1 &&
            Math.abs(hit.stored.block.z - f.z) <= 1,
        );
        return { aimed, count };
      },
      fire,
    );
    onTarget = probe.aimed;
    particles = probe.count;
    if (!onTarget || particles < 10) {
      onTarget = onTarget && particles >= 10;
      await sleep(100);
    }
  }
  const seen = await villagersNear(page, fire, 10);
  const info = await page.evaluate(() => window.__vf.info());
  console.log(
    `[village] fire frame: crosshair ${onTarget} | particles ${particles} | ` +
      `villagers ${seen.near.length}/${seen.all.length} near | camera ${info.x.toFixed(1)},${info.y.toFixed(1)},${info.z.toFixed(1)}`,
  );
  await grab('village-fire');

  // Trade: stand by a villager in daylight and open the panel.
  await page.evaluate(() => window.__vf.setTime(10.5));
  const list = await waitForVillagers(page);
  if (list.length === 0) {
    console.log('[village] no villager for the trade frame');
  } else {
    const villager = list[0];
    const eyeBy = { x: villager.x + 1.5, y: villager.y, z: villager.z + 1.5 };
    await stand(eyeBy, lookAt(eyeBy, { x: villager.x + 1.5, y: villager.y + 1.1, z: villager.z - 1.5 }));
    await page.evaluate(
      (v) => window.__vf.aimAt(Math.floor(v.x), Math.floor(v.y) + 1, Math.floor(v.z)),
      villager,
    );
    const opened = await page.evaluate(() => window.__vf.talk());
    const panel = await page.evaluate(() => window.__vf.panel());
    console.log(`[village] trade panel ${opened} | ${JSON.stringify(panel)}`);
    await sleep(600);
    await grab('village-trade');
    await page.evaluate(() => window.__vf.closePanel());
  }

  // Board: three blocks from the post, at eye height, aimed at the three lines.
  const boardEye = { x: site.x + 0.6, y: fireBase + 1, z: site.z + 0.6 };
  const board = { x: site.x + 3.13, y: fireBase + 3.5, z: site.z + 3.13 };
  await stand(boardEye, lookAt(boardEye, board));
  const boardLines = await page.evaluate(() => window.__vf.boardLines());
  console.log(`[village] board lines ${JSON.stringify(boardLines)}`);
  await grab('village-board');
}
