/**
 * The life frames: the campfire at dusk, the trade panel by a villager, and the
 * message board. Each one is checked before it is taken, so a frame that misses
 * its subject is visible in the capture log.
 *
 * Called by village.mjs, which owns the page, the camera helper and the output.
 */

const POLL_MS = 150;
const WAIT_MS = 12000;
/** A ray sees through air and plants; a plant name never blocks a frame. */
const CLEAR_SOURCE = 'air|flower|grass|fern|wheat|sapling|sprout|reed';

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

/** What a stepped ray from the eye to the target passes through. */
async function rayBlockers(page, eye, target) {
  return page.evaluate(
    (q) => {
      const re = new RegExp(q.clear);
      const span = Math.hypot(q.target.x - q.eye.x, q.target.y - q.eye.y, q.target.z - q.eye.z);
      const steps = Math.max(2, Math.ceil(span / 0.25));
      const blockers = [];
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const x = Math.floor(q.eye.x + (q.target.x - q.eye.x) * t);
        const y = Math.floor(q.eye.y + (q.target.y - q.eye.y) * t);
        const z = Math.floor(q.eye.z + (q.target.z - q.eye.z) * t);
        // The target cell itself is the subject, not a blocker.
        const isTarget =
          x === Math.floor(q.target.x) && y === Math.floor(q.target.y) && z === Math.floor(q.target.z);
        if (isTarget) continue;
        const name = window.__vf.blockAt(x, y, z);
        if (name && !re.test(name) && !blockers.includes(name)) blockers.push(name);
      }
      return blockers;
    },
    { eye, target, clear: CLEAR_SOURCE },
  );
}

/**
 * The first stand point on a ring around the target whose stepped ray to the
 * target runs through air and plants only. Returns the spot and the ray.
 */
export async function pickSightLine(page, target, floorY) {
  const tried = [];
  // Start at 3, then step back: the plaza rim has a rail and posts that hide
  // the fire from a close stand.
  for (let radius = 3; radius <= 8; radius += 1) {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const angle = (degrees * Math.PI) / 180;
      const eye = {
        x: target.x + 0.5 + Math.cos(angle) * radius,
        y: floorY + 1.62,
        z: target.z + 0.5 + Math.sin(angle) * radius,
      };
      const blockers = await rayBlockers(page, eye, { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 });
      if (blockers.length === 0) return { eye, radius, blockers, tried: tried.length };
      tried.push(`${radius}@${degrees}:${blockers.join('+')}`);
    }
  }
  return { eye: null, radius: 0, blockers: [], tried: tried.slice(0, 8) };
}

/** The ember block as a point on the screen, so a miss is visible in numbers. */
async function screenPoint(page, target) {
  return page.evaluate((t) => {
    const hit = window.__vf.target();
    if (!hit) return null;
    return { yaw: hit.yaw, pitch: hit.pitch };
  }, target);
}

export async function captureLifeFrames(page, ctx) {
  const { site, plazaY, stand, grab, sleep, lookAt } = ctx;

  // Campfire at dusk. Load the plaza first, so the ember block is in memory.
  await page.evaluate(() => window.__vf.setTime(19.6));
  const plazaEye = { x: site.x + 1.5, y: plazaY + 1, z: site.z + 1.5 };
  await stand(plazaEye, lookAt(plazaEye, { x: site.x - 2.5, y: plazaY + 2, z: site.z + 3.5 }));

  // Ask the game to build the village through its own path, then read the spot
  // it returns. No guessing at timings: the call says what it did.
  const waited = await page
    .evaluate(async (s) => {
      const cells = [
        [s.x, s.z],
        [s.x - 16, s.z],
        [s.x + 16, s.z],
        [s.x, s.z - 16],
        [s.x, s.z + 16],
      ];
      const done = [];
      for (const [x, z] of cells) {
        try {
          const r = await window.__vfWorld.waitBuilt(x, z, 120000);
          done.push(`${r.x},${r.z} ${r.ms} ms`);
        } catch (error) {
          done.push(`${x},${z} failed: ${error.message}`);
        }
      }
      return done;
    }, site)
    .catch((error) => [`failed: ${error.message}`]);
  await sleep(1200);
  const built = await page.evaluate(() =>
    window.__vfCampfire && window.__vfCampfire.build ? window.__vfCampfire.build(12) : null,
  );
  console.log(`[village] waitBuilt ${JSON.stringify(waited)} | build ${JSON.stringify(built)}`);
  let fire = built && built.spot ? built.spot : null;
  if (!fire) {
    console.log('[village] the build returned no ember block, the fire frame is skipped');
    return;
  }
  const fireBase = fire.y - 1;
  const ember = await page.evaluate((f) => window.__vf.blockAt(f.x, f.y, f.z), fire);
  console.log(`[village] fire at ${fire.x},${fire.y},${fire.z} cell ${ember}`);

  // A spot on the ring whose ray to the fire runs through air and plants only.
  const sight = await pickSightLine(page, fire, fireBase);
  if (!sight.eye) {
    console.log(`[village] no clear stand for the fire: ${sight.tried.join(' | ')}`);
    return;
  }
  const feet = { x: sight.eye.x, y: fireBase, z: sight.eye.z };
  console.log(
    `[village] fire stand ${feet.x.toFixed(1)},${feet.y},${feet.z.toFixed(1)} r ${sight.radius} after ${sight.tried} tries`,
  );
  await stand(feet, lookAt(sight.eye, { x: fire.x + 0.5, y: fire.y + 0.5, z: fire.z + 0.5 }));
  console.log(`[village] fire aim ${JSON.stringify(await screenPoint(page, fire))}`);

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
    onTarget = probe.aimed && probe.count >= 10;
    particles = probe.count;
    if (!onTarget) await sleep(100);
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

  // Board: find its planks, then take a stand whose ray to them is clear.
  const planks = await page.evaluate(
    (s) => window.__vf.findBlocks(['planks'], s.x + 3, s.z + 3, 4),
    site,
  );
  const board = planks[0] ?? null;
  if (!board) {
    console.log('[village] no board planks found, the board frame is skipped');
    return;
  }
  const boardSight = await pickSightLine(page, board, fireBase);
  console.log(
    `[village] board at ${board.x},${board.y},${board.z} planks ${planks.length}` +
      (boardSight.eye
        ? ` stand ${boardSight.eye.x.toFixed(1)},${boardSight.eye.z.toFixed(1)} r ${boardSight.radius}`
        : ` no clear stand: ${boardSight.tried.join(' | ')}`),
  );
  const boardFeet = boardSight.eye
    ? { x: boardSight.eye.x, y: fireBase, z: boardSight.eye.z }
    : { x: site.x + 0.6, y: fireBase, z: site.z + 0.6 };
  const boardAim = lookAt(
    { x: boardFeet.x, y: boardFeet.y + 1.62, z: boardFeet.z },
    { x: board.x + 0.5, y: board.y + 0.5, z: board.z + 0.5 },
  );
  await stand(boardFeet, boardAim);
  const boardLines = await page.evaluate(() => window.__vf.boardLines());
  console.log(`[village] board lines ${JSON.stringify(boardLines)}`);
  await grab('village-board');
}
