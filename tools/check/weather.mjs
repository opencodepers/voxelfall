/**
 * Weather checker, no browser. Bundles the weather rules and the rain column
 * scan, then proves: the four states exist and the cycle reaches all of them,
 * rain starts above a roof and never inside a room, the wind stays inside its
 * range and never jumps over a minute, and the wet tint is zero unless it
 * rains. Run: node tools/check/weather.mjs
 */

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = '/tmp/vf-weather-check.mjs';

await build({
  entryPoints: [resolve(here, 'weather-entry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: bundlePath,
  logLevel: 'warning',
});

const { Weather, WEATHER_STATES, WIND_MIN, WIND_MAX, rainSpot, puddleSpot } = await import(
  `${bundlePath}?t=${Date.now()}`
);

let failed = false;

function fail(message) {
  failed = true;
  console.log(`FAIL | ${message}`);
}

// 1. The four states exist.
const wanted = ['clear', 'cloudy', 'rain', 'storm'];
for (const state of wanted) {
  if (!WEATHER_STATES.includes(state)) fail(`weather state ${state} is missing`);
}
if (WEATHER_STATES.length !== 4) fail(`weather has ${WEATHER_STATES.length} states, want 4`);

// 2. A long run reaches every state, and the cycle is slow.
const cycle = new Weather();
const seen = new Set();
let changes = 0;
let last = cycle.state;
for (let step = 0; step < 7200; step += 1) {
  cycle.update(0.5);
  seen.add(cycle.state);
  if (cycle.state !== last) {
    changes += 1;
    last = cycle.state;
  }
}
for (const state of wanted) {
  if (!seen.has(state)) fail(`an hour of weather never reached ${state}`);
}
if (changes < 3) fail(`weather changed only ${changes} times in an hour`);

// 3. Wind stays in range and never jumps over a minute of play.
const wind = new Weather();
let low = Infinity;
let high = -Infinity;
let jump = 0;
let previous = wind.wind;
for (let step = 0; step < 600; step += 1) {
  wind.update(0.1);
  low = Math.min(low, wind.wind);
  high = Math.max(high, wind.wind);
  jump = Math.max(jump, Math.abs(wind.wind - previous));
  previous = wind.wind;
}
if (low < WIND_MIN - 1e-6) fail(`wind fell to ${low.toFixed(3)}, below ${WIND_MIN}`);
if (high > WIND_MAX + 1e-6) fail(`wind rose to ${high.toFixed(3)}, above ${WIND_MAX}`);
if (jump > 0.02) fail(`wind jumped ${jump.toFixed(3)} in one step`);
if (high - low < 0.05) fail(`wind barely moves: ${low.toFixed(3)}..${high.toFixed(3)}`);

// 4. Rain starts above a roof and never inside the room under it.
const GROUND = 30;
const ROOF = 40;
const room = (x, y, z) => {
  if (x !== 0 || z !== 0) return y === GROUND ? 1 : 0;
  if (y === GROUND || y === ROOF) return 1;
  return 0;
};
const roofed = rainSpot(room, 0, GROUND + 1, 0);
if (!roofed) fail('no rain spot above a roofed room');
else {
  if (roofed.y <= ROOF) fail(`rain starts at y ${roofed.y}, inside the room under the roof ${ROOF}`);
  if (roofed.y < ROOF + 1) fail(`rain starts below the roof top: y ${roofed.y}`);
}
const open = rainSpot((x, y) => (y === GROUND ? 1 : 0), 4, GROUND + 1, 4);
if (!open) fail('no rain spot over open ground');
else if (open.y <= GROUND) fail(`rain over open ground starts at y ${open.y}`);

// 5. A puddle needs flat, open ground.
const flat = (x, y, z) => (y === GROUND ? 1 : 0);
if (!puddleSpot(flat, 2, GROUND, 2)) fail('no puddle on flat ground');
const step = (x, y, z) => (y === GROUND ? 1 : y === GROUND + 1 && x === 3 ? 1 : 0);
if (puddleSpot(step, 2, GROUND, 2)) fail('a puddle formed on a step');
if (puddleSpot((x, y, z) => (y === GROUND ? 1 : 0), 2, GROUND + 1, 2)) fail('a puddle formed in the air');

// 6. The wet tint is applied only while it rains.
const tint = new Weather();
tint.force('clear');
if (tint.wet !== 0) fail(`clear weather has a wet tint of ${tint.wet}`);
tint.force('cloudy');
if (tint.wet !== 0) fail(`cloudy weather has a wet tint of ${tint.wet}`);
tint.force('rain');
if (tint.wet <= 0.4) fail(`rain has a wet tint of only ${tint.wet}`);
tint.force('storm');
if (tint.wet <= 0.4) fail(`storm has a wet tint of only ${tint.wet}`);
tint.force('clear');
if (tint.wet !== 0) fail(`the wet tint stayed at ${tint.wet} after the rain`);

// 7. A storm is darker and windier than rain, and it rumbles.
const storm = new Weather();
storm.force('storm');
const rain = new Weather();
rain.force('rain');
if (storm.gloom <= rain.gloom) fail('a storm is not darker than rain');
if (storm.wind <= rain.wind) fail('a storm is not windier than rain');
let rumbles = 0;
for (let step = 0; step < 400; step += 1) {
  storm.update(0.1);
  if (storm.takeThunder()) rumbles += 1;
}
if (rumbles < 1) fail('a storm never rumbles');

console.log(
  `weather: ${failed ? 'see above' : 'PASS'} | states ${WEATHER_STATES.join('/')} | ` +
    `wind ${low.toFixed(2)}..${high.toFixed(2)} | rumbles ${rumbles}`,
);
process.exit(failed ? 1 : 0);
