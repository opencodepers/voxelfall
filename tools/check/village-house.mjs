/**
 * Per-house village rules, used by tools/check/village.mjs.
 *
 * Each house must have: a two block doorway and a walkable lane, two framed
 * window panes and a flower box, a bed with pillow and planned blanket, a rug,
 * chest, two torches, a chain and a hanging light, a sandstone ceiling over
 * cool beams, timber corner posts and a top beam inside, a timber eave and a
 * roof overhang on every layer, a stone chimney cleared to the ridge with a
 * smoke top, a closed fence with one gate, and no hanging block on the plot.
 *
 * Running this file alone only prints a note: it is a helper, not a check.
 */

export const PLOT_PAD = 2;
export const WALL_HEIGHT = 3;

/** Footprint of a plan, relative to its centre; door in the middle of X. */
export function extents(plan) {
  const minX = -(plan.width >> 1);
  const maxZRel = -(plan.depth >> 1) + plan.depth - 1;
  return {
    minX,
    maxX: minX + plan.width - 1,
    minZ: -(plan.depth >> 1),
    maxZ: maxZRel,
    front: plan.facing > 0 ? maxZRel : -(plan.depth >> 1),
  };
}

/** Levels a plot the way the builder does: tallest ground, never below base. */
export function plotBase(query, hx, hz, ext, minBase) {
  let base = minBase;
  for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
    for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
      base = Math.max(base, query.sample(hx + dx, hz + dz).height);
    }
  }
  return base;
}

export function checkHouse(ctx) {
  const { seed, plan, hx, hz, base, get, fail, solid, rules } = ctx;
  const { BlockIds, TREE, ROOM_OK, LIQUID, ridgeHeight, findChimneyTops, CHIMNEY_BLOCK, SMOKE_SIZE, SMOKE_PER_PUFF } = rules;
  const ext = extents(plan);
  const doorZ = hz + ext.front;
  const label = `house ${hx},${hz}`;

  if (!solid(get(hx, base, doorZ))) fail(seed, `door ${hx},${base},${doorZ} has no floor`);
  if (get(hx, base + 1, doorZ) !== 0) fail(seed, `${label} door low block is ${get(hx, base + 1, doorZ)}`);
  if (get(hx, base + 2, doorZ) !== 0) fail(seed, `${label} door high block is ${get(hx, base + 2, doorZ)}`);

  for (let step = 1; step <= PLOT_PAD; step += 1) {
    const z = doorZ + plan.facing * step;
    if (get(hx, base + 1, z) !== 0) fail(seed, `${label} approach ${z} is blocked at ${base + 1}`);
  }
  let previous = base;
  let walked = 0;
  for (let step = 1; step <= 4; step += 1) {
    const z = doorZ + plan.facing * (PLOT_PAD + step);
    let top = -1;
    for (let y = previous + 2; y >= 1; y -= 1) {
      if (solid(get(hx, y, z))) {
        top = y;
        break;
      }
    }
    if (top < 0) break;
    if (top < previous - 1) fail(seed, `${label} lane drops ${previous - top} blocks at ${z}`);
    if (get(hx, top + 1, z) !== 0) fail(seed, `${label} lane blocked at ${hx},${z}`);
    previous = top;
    walked += 1;
  }
  if (walked < 2) fail(seed, `${label} has no lane beyond the gate`);

  let panes = 0;
  for (let dx = ext.minX; dx <= ext.maxX; dx += 1) {
    if (get(hx + dx, base + 2, doorZ) !== BlockIds.pane) continue;
    panes += 1;
    if (get(hx + dx, base + 1, doorZ) !== BlockIds.timber) fail(seed, `${label} window ${dx} has no sill`);
    if (get(hx + dx, base + 3, doorZ) !== BlockIds.timber) fail(seed, `${label} window ${dx} has no lintel`);
    if (get(hx + dx - 1, base + 2, doorZ) !== BlockIds.timber) fail(seed, `${label} pane ${dx} has no left jamb`);
    if (get(hx + dx + 1, base + 2, doorZ) !== BlockIds.timber) fail(seed, `${label} pane ${dx} has no right jamb`);
  }
  if (panes !== 2) fail(seed, `${label} has ${panes} window panes, want 2`);
  const boxZ = doorZ + plan.facing;
  const box = get(hx - 2, base + 1, boxZ) === BlockIds.planks && get(hx - 2, base + 2, boxZ) === BlockIds.wildflowers;
  if (!box) fail(seed, `${label} window box is missing at ${hx - 2},${boxZ}`);

  let pillows = 0;
  let blankets = 0;
  let torches = 0;
  let chains = 0;
  let lights = 0;
  let beds = 0;
  let chests = 0;
  for (let dz = ext.minZ + 1; dz <= ext.maxZ - 1; dz += 1) {
    for (let dx = ext.minX + 1; dx <= ext.maxX - 1; dx += 1) {
      for (let y = base + 1; y <= base + 3; y += 1) {
        const id = get(hx + dx, y, hz + dz);
        if (!ROOM_OK.has(id) && !TREE.has(id)) fail(seed, `unexpected block ${id} in ${label} at ${dx},${y - base},${dz}`);
        const nearBed = (side) => get(hx + dx, y, hz + dz + side) === BlockIds.bed;
        if (id === BlockIds.bed) beds += 1;
        else if (id === BlockIds.pillow) {
          pillows += 1;
          if (!nearBed(plan.facing)) fail(seed, `${label} pillow at ${dx},${dz} has no mattress beside it`);
        } else if (id === BlockIds.blanketRose || id === BlockIds.blanketSage || id === BlockIds.blanketAmber) {
          blankets += 1;
          if (id !== plan.blanket) fail(seed, `${label} blanket ${id} is not the planned ${plan.blanket}`);
          if (!nearBed(-plan.facing)) fail(seed, `${label} blanket at ${dx},${dz} has no mattress beside it`);
        } else if (id === BlockIds.chest) chests += 1;
        else if (id === BlockIds.torch) torches += 1;
        else if (id === BlockIds.chain) chains += 1;
        else if (id === BlockIds.glowshard) lights += 1;
        else if (TREE.has(id)) fail(seed, `tree block ${id} inside ${label}`);
      }
    }
  }
  let rug = 0;
  for (let dz = ext.minZ + 1; dz <= ext.maxZ - 1; dz += 1) {
    for (let dx = ext.minX + 1; dx <= ext.maxX - 1; dx += 1) {
      if (get(hx + dx, base, hz + dz) === BlockIds.rug) rug += 1;
    }
  }
  if (beds !== 2) fail(seed, `${label} has ${beds} bed blocks, want 2`);
  if (pillows !== 2) fail(seed, `${label} has ${pillows} pillows, want 2`);
  if (blankets !== 2) fail(seed, `${label} has ${blankets} blankets, want 2`);
  if (rug !== 2) fail(seed, `${label} has ${rug} rugs, want 2`);
  if (torches < 2) fail(seed, `${label} has ${torches} torches inside, want 2`);
  if (chests !== 1) fail(seed, `${label} has ${chests} chests, want 1`);
  if (chains !== 1) fail(seed, `${label} has ${chains} chains, want 1`);
  if (lights !== 1) fail(seed, `${label} has ${lights} hanging lights, want 1`);
  if (get(hx, base, hz) !== BlockIds.planks) fail(seed, `${label} floor is ${get(hx, base, hz)}`);

  // Ceiling: sandstone with cool beams, and the frame reads from inside too.
  const ceilingY = base + WALL_HEIGHT + 1;
  if (get(hx, ceilingY, hz) !== BlockIds.sandstone) fail(seed, `${label} ceiling is ${get(hx, ceilingY, hz)}`);
  let beams = 0;
  for (let dz = ext.minZ + 1; dz <= ext.maxZ - 1; dz += 1) {
    for (let dx = ext.minX + 1; dx <= ext.maxX - 1; dx += 1) {
      if (get(hx + dx, ceilingY, hz + dz) === BlockIds.basalt) beams += 1;
    }
  }
  if (beams < 4) fail(seed, `${label} ceiling has ${beams} cool beam blocks`);
  for (const [dx2, dz2] of [[ext.minX, ext.minZ], [ext.minX, ext.maxZ], [ext.maxX, ext.minZ], [ext.maxX, ext.maxZ]]) {
    if (get(hx + dx2, base + 1, hz + dz2) !== BlockIds.timber) fail(seed, `${label} corner post ${dx2},${dz2} is ${get(hx + dx2, base + 1, hz + dz2)}`);
    if (get(hx + dx2, base + 3, hz + dz2) !== BlockIds.timber) fail(seed, `${label} top beam ${dx2},${dz2} is not timber`);
  }

  // Roof: a timber eave board under the first layer, and every layer hangs one
  // block past the wall.
  const roofBase = base + WALL_HEIGHT + 2;
  const eaveZ = hz + (plan.facing > 0 ? ext.maxZ + 1 : ext.minZ - 1);
  if (get(hx, ceilingY, eaveZ) !== BlockIds.timber) fail(seed, `${label} has no eave board at ${hx},${eaveZ}`);
  const ridge = ridgeHeight(plan, base);
  for (let y = roofBase; y <= ridge; y += 1) {
    if (!solid(get(hx + ext.minX - 1, y, hz))) fail(seed, `${label} roof layer ${y - roofBase} does not hang past the wall`);
  }
  const halfD = Math.max(-ext.minZ, ext.maxZ);
  if (!solid(get(hx, roofBase, hz + halfD + 1))) fail(seed, `${label} eave is not one block out`);
  if (solid(get(hx, roofBase, hz + halfD + 2))) fail(seed, `${label} eave hangs more than one block out`);

  // Chimney and smoke.
  const cx = hx + plan.chimneyDx;
  const cz = hz + plan.chimneyDz;
  let topY = -1;
  for (let y = base + WALL_HEIGHT + 12; y >= base + WALL_HEIGHT + 1; y -= 1) {
    if (get(cx, y, cz) === CHIMNEY_BLOCK) topY = y;
  }
  if (topY < 0) {
    fail(seed, `${label} has no chimney top at ${cx},${cz}`);
  } else {
    if (topY <= ridge) fail(seed, `${label} chimney top ${topY} is not above the ridge ${ridge}`);
    for (let y = base + WALL_HEIGHT + 1; y < topY; y += 1) {
      if (get(cx, y, cz) !== BlockIds.stone) fail(seed, `${label} chimney gap at y ${y} (${get(cx, y, cz)})`);
    }
    if (SMOKE_SIZE <= 0.3) fail(seed, `smoke size ${SMOKE_SIZE} is not above the old 0.3`);
    if (SMOKE_PER_PUFF < 3) fail(seed, `smoke stacks ${SMOKE_PER_PUFF} puffs, want 3`);
    const tops = findChimneyTops((x, y, z) => get(x, y, z), hx, base + WALL_HEIGHT + 4, hz, 6);
    for (const t of tops) {
      if (t.y <= ridge) fail(seed, `${label} smoke starts at y ${t.y}, not above the roof ${ridge}`);
    }
    if (!tops.some((t) => t.x === cx && t.y === topY + 1 && t.z === cz)) {
      fail(seed, `${label} smoke emitter misses the chimney top ${cx},${topY + 1},${cz}`);
    }
  }

  // Fence: a closed timber ring, open only at the three block gate.
  const gateZ = doorZ + plan.facing * PLOT_PAD;
  let posts = 0;
  for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
    for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
      const edge = dx === ext.minX - PLOT_PAD || dx === ext.maxX + PLOT_PAD || dz === ext.minZ - PLOT_PAD || dz === ext.maxZ + PLOT_PAD;
      if (!edge) continue;
      const id = get(hx + dx, base + 1, hz + dz);
      const gate = hz + dz === gateZ && Math.abs(dx) <= 1;
      if (gate) {
        if (id !== 0) fail(seed, `${label} gate at ${dx},${dz} is blocked (${id})`);
        if (get(hx + dx, base + 2, hz + dz) !== 0) fail(seed, `${label} gate header at ${dx},${dz} is blocked`);
        continue;
      }
      if (id !== BlockIds.timber) fail(seed, `${label} fence gap at ${hx + dx},${base + 1},${hz + dz} (${id})`);
      else posts += 1;
    }
  }
  if (posts < 20) fail(seed, `${label} fence has only ${posts} posts`);

  // No hanging block in or on the plot.
  for (let dz = ext.minZ - PLOT_PAD; dz <= ext.maxZ + PLOT_PAD; dz += 1) {
    for (let dx = ext.minX - PLOT_PAD; dx <= ext.maxX + PLOT_PAD; dx += 1) {
      for (let y = base + 1; y <= base + 14; y += 1) {
        const id = get(hx + dx, y, hz + dz);
        if (id <= 0 || LIQUID.has(id)) continue;
        if (get(hx + dx, y - 1, hz + dz) !== 0) continue;
        if (solid(get(hx + dx + 1, y, hz + dz)) || solid(get(hx + dx - 1, y, hz + dz))) continue;
        if (solid(get(hx + dx, y, hz + dz + 1)) || solid(get(hx + dx, y, hz + dz - 1))) continue;
        fail(seed, `${label} hangs a block at ${dx},${y - base},${dz}`);
      }
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith('village-house.mjs')) {
  console.log('village-house.mjs is a helper module. Run: node tools/check/village.mjs');
}
