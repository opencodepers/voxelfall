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
/**
 * Eye height above the fire's floor. The ray is tested at the height the camera
 * really sits at, so the frame and the check are the same ray.
 */
const FIRE_EYE = 1.62;
/** Stand distances for the board, tried in order until the label fits. */
const BOARD_STANDS = [3, 4, 5, 6];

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
 * What a stepped ray from the eye to the target passes through. Only the cells
 * strictly between the two count: the eye cell and the target cell are skipped,
 * so a pane in front of the ember is a blocker and the ember is not one.
 */
async function rayBlockers(page, eye, target) {
  return page.evaluate(
    (q) => {
      const re = new RegExp(q.clear);
      const span = Math.hypot(q.target.x - q.eye.x, q.target.y - q.eye.y, q.target.z - q.eye.z);
      const steps = Math.max(2, Math.ceil(span / 0.2));
      const blockers = [];
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        // Stop half a block short of the target face, so the sample never
        // lands in the cell behind the subject.
        if (t * span > span - 0.5) continue;
        const x = Math.floor(q.eye.x + (q.target.x - q.eye.x) * t);
        const y = Math.floor(q.eye.y + (q.target.y - q.eye.y) * t);
        const z = Math.floor(q.eye.z + (q.target.z - q.eye.z) * t);
        if (x === Math.floor(q.eye.x) && y === Math.floor(q.eye.y) && z === Math.floor(q.eye.z)) continue;
        if (x === Math.floor(q.target.x) && y === Math.floor(q.target.y) && z === Math.floor(q.target.z)) {
          continue;
        }
        const name = window.__vf.blockAt(x, y, z);
        if (name && !re.test(name) && !blockers.includes(name)) blockers.push(name);
      }
      return blockers;
    },
    { eye, target, clear: CLEAR_SOURCE },
  );
}

/**
 * The first stand on a ring 3-8 blocks around the target whose stepped ray to
 * the target runs through air and plants only. Every rejected stand prints its
 * blockers, so a bad frame names the pane or the chest in the way.
 */
export async function pickSightLine(page, target, eyeY, label) {
  const tried = [];
  for (let radius = 3; radius <= 8; radius += 1) {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const angle = (degrees * Math.PI) / 180;
      const eye = {
        x: target.x + 0.5 + Math.cos(angle) * radius,
        y: eyeY,
        z: target.z + 0.5 + Math.sin(angle) * radius,
      };
      const blockers = await rayBlockers(page, eye, { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 });
      if (blockers.length === 0) return { eye, radius, blockers, tried };
      tried.push(`${label} ${radius}@${degrees} blocked by ${blockers.join('+')}`);
    }
  }
  return { eye: null, radius: 0, blockers: [], tried };
}

/** Wait for the built record: the fire cell must read as the ember block. */
async function waitForEmber(page, cell, tries = 30) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const name = await page.evaluate((c) => window.__vf.blockAt(c.x, c.y, c.z), cell);
    if (name === 'emberore') return true;
    console.log(`[village] fire try ${attempt}/${tries}: ${cell.x},${cell.y},${cell.z} is ${name}`);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  }
  return false;
}

/** The campfire frame: a clear ray to the ember at the frame's eye height. */
async function fireFrame(page, ctx) {
  const { site, plazaY, stand, grab, sleep, lookAt } = ctx;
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
  for (let attempt = 0; attempt < 30 && !fire; attempt += 1) {
    const embers = await page.evaluate(
      (s) => window.__vf.findBlocks(['emberore'], s.x, s.z, 12),
      site,
    );
    fire = embers[0] ?? null;
    if (!fire) {
      console.log(`[village] ember search ${attempt + 1}/30 found nothing`);
      await sleep(1000);
    }
  }
  if (!fire) {
    console.log('[village] no ember block near the plaza, the fire frame is skipped');
    return;
  }
  const fireBase = fire.y - 1;
  const ready = await waitForEmber(page, fire);
  console.log(`[village] fire at ${fire.x},${fire.y},${fire.z} ember ${ready}`);
  if (!ready) {
    console.log('[village] the fire cell never read as emberore, the frame is skipped');
    return;
  }

  // A stand whose ray to the ember runs through air and plants only, at the
  // frame's own eye height, with every rejected stand named.
  const sight = await pickSightLine(page, fire, fireBase + FIRE_EYE, 'fire');
  if (!sight.eye) {
    console.log(`[village] no clear fire stand after ${sight.tried.length} tries:\n  ${sight.tried.join('\n  ')}`);
    return;
  }
  const feet = { x: sight.eye.x, y: fireBase, z: sight.eye.z };
  console.log(
    `[village] fire stand ${feet.x.toFixed(1)},${feet.y},${feet.z.toFixed(1)} r ${sight.radius} ` +
      `eye ${sight.eye.y} | clear after ${sight.tried.length} tries`,
  );
  await stand(feet, lookAt(sight.eye, { x: fire.x + 0.5, y: fire.y + 0.5, z: fire.z + 0.5 }));

  // Wait for the flame and smoke, then confirm the ember is under the crosshair.
  let onTarget = false;
  let particles = 0;
  for (let attempt = 0; attempt < 80 && !onTarget; attempt += 1) {
    const probe = await page.evaluate(
      (f) => {
        const hit = window.__vf.target();
        const count = window.__vfParticles ? window.__vfParticles.count() : 0;
        const aimed = Boolean(
          hit && hit.stored && Math.abs(hit.stored.block.x - f.x) <= 1 && Math.abs(hit.stored.block.z - f.z) <= 1,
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
  console.log(`[village] flame probe 3 blocks ${JSON.stringify(await page.evaluate(() => window.__vfFlame))}`);
  await grab('village-fire');

  // A close frame at 1.5 blocks: if the plume is drawn at all, it shows here.
  const closeFeet = {
    x: sight.eye.x + (fire.x + 0.5 - sight.eye.x) * 0.5,
    y: fireBase,
    z: sight.eye.z + (fire.z + 0.5 - sight.eye.z) * 0.5,
  };
  const closeEye = { x: closeFeet.x, y: closeFeet.y + 1.62, z: closeFeet.z };
  await stand(closeFeet, lookAt(closeEye, { x: fire.x + 0.5, y: fire.y + 1.2, z: fire.z + 0.5 }));
  await sleep(800);
  console.log(`[village] flame probe 1.5 blocks ${JSON.stringify(await page.evaluate(() => window.__vfFlame))}`);
  await grab('village-fire-close');
}

/** The board frame: aim at the label's own anchor and keep the text centred. */
async function boardFrame(page, ctx, fireBase) {
  const { stand, grab, lookAt } = ctx;
  const label = await page.evaluate(() => (window.__vf.boardLabel ? window.__vf.boardLabel() : null));
  if (!label) {
    console.log('[village] the board label is not in the scene, the board frame is skipped');
    return;
  }
  console.log(
    `[village] board label anchor ${label.anchor.x.toFixed(2)},${label.anchor.y.toFixed(2)},${label.anchor.z.toFixed(2)} ` +
      `normal ${label.normal.x.toFixed(2)},${label.normal.y.toFixed(2)},${label.normal.z.toFixed(2)}`,
  );
  const lines = await page.evaluate(() => window.__vf.boardLines());
  console.log(`[village] board lines ${JSON.stringify(lines)}`);

  for (const back of BOARD_STANDS) {
    const feet = {
      x: label.anchor.x + label.normal.x * back,
      y: fireBase,
      z: label.anchor.z + label.normal.z * back,
    };
    const eye = { x: feet.x, y: feet.y + 1.5, z: feet.z };
    const aim = lookAt(eye, label.anchor);
    await stand(feet, aim);
    const checked = await page.evaluate(() => (window.__vf.boardLabel ? window.__vf.boardLabel() : null));
    const corners = checked ? checked.corners.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ') : 'none';
    console.log(
      `[village] board stand ${feet.x.toFixed(1)},${feet.y},${feet.z.toFixed(1)} eye ${eye.y} ` +
        `aim ${aim.yaw.toFixed(2)},${aim.pitch.toFixed(2)} | corners ${corners} | inside ${checked ? checked.inside : false}`,
    );
    if (checked && checked.inside) {
      await grab('village-board');
      return;
    }
  }
  console.log('[village] the label never sat inside the centre third, the board frame is skipped');
}

/** The trade frame: stand by a villager in daylight and open the panel. */
async function tradeFrame(page, ctx) {
  const { stand, grab, sleep, lookAt } = ctx;
  await page.evaluate(() => window.__vf.setTime(10.5));
  const list = await waitForVillagers(page);
  if (list.length === 0) {
    console.log('[village] no villager for the trade frame');
    return;
  }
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

export async function captureLifeFrames(page, ctx) {
  await fireFrame(page, ctx);
  await tradeFrame(page, ctx);
  await boardFrame(page, ctx, ctx.plazaY + 1 - 1);
}
