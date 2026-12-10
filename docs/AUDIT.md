# Phase 4 audit

Date: 2026-12-10. Scope: the phase 4 brief against the code and the browser runs
recorded in PROGRESS. Contracts gained optional fields only.

## Verdict

VOXELFALL now reads as a small finished game: a real menu world, a built spawn,
structures, items and crafting, mobs, procedural audio, save/load, touch and
gamepad input, persistent settings and a player README. The build is green and
the final browser runs had zero console, page and request errors.

The largest gaps are hardware frame rate and real-device input. Only SwiftShader
was available, and no phone or gamepad was connected.

## Spec checklist

| # | Requirement | Result |
| --- | --- | --- |
| 1 | Deterministic structures, 6+ types, stream normally, never float/half-sink, near spawn | **Pass.** Seven types on a site grid, written into every crossing chunk, foundations, guaranteed spawn village. The spawn shelf and village were screenshotted. |
| 2 | Stacks, drops, 12+ recipes, recipe book/grid, tools with tiers and durability | **Pass.** 36 slots, 14 recipes, recipe book, block drops, falling/bobbing pickup entities, tiered tools with durability and mining speed. Crafting changed planks 16→14 and sticks 8→12 in the browser. |
| 3 | 3 passive critters + 1 night hostile, boid-ish, low-poly, code-generated | **Pass.** Bird, herd, firefly and shade. Behaviour and models are code. Combat was not screenshotted against a live shade; the hit path is wired and compiled. |
| 4 | Web Audio only, footsteps/break/place/splash/ambient/birds/crickets/UI, persistent volumes | **Pass with gap.** All requested synth sounds exist and volumes persist. Audio could not be heard in the headless VM. |
| 5 | IndexedDB seed/player/edits/inventory/clock/settings, timer and quit save, Continue, corrupt-safe | **Pass.** Timer, hidden tab, Save & menu, Continue and reload were exercised. Corrupt saves return a reason instead of throwing. |
| 6 | Touch stick + look/action pad, gamepad map, input detection and hints | **Pass with gap.** Both modules are wired through the app and touch visibility follows input mode. No physical device test. |
| 7 | Quality, pack, AA, SSAO, sensitivity, FOV, distance, volume sliders, Reset, persistence | **Pass.** All controls are in the settings panel, apply live and save. |
| 8 | Menu over a cinematic orbit of a real world, loading into a hero spawn, screenshots | **Pass with gap.** Menu orbits the generated village world; spawn looks back at the village. The default view is a village shelf, not an ocean-plus-snow-peak panorama. |
| 9 | Stronger god rays, steep-coast foam, TAA/SSAO check, distant skyline | **Partial.** Wider god-ray mask and wider foam band; TAA/SSAO were toggled live; fog hides the streamed edge. No distant LOD. |
| 10 | Perf pass, cut allocations/draw calls, potato playable, 1–2 GB | **Partial.** Shared mob geometry, cached entity materials, two uploads/frame, auto-detect now reaches potato. Draw calls remain two per chunk. No hardware measurement. |
| 11 | Player README with controls, presets, packs, browser, local run, CREDITS | **Pass.** `README.md` covers all requested sections. |

## Gaps, in priority order

1. **Hardware 60 FPS (P1).** Only SwiftShader was available. The final 960×600
   run measured 10 FPS at about 70k triangles and 22 chunks; this is not a
   hardware result.
2. **Real-device input (P1).** Touch and gamepad code is wired but untested on a
   real phone or pad.
3. **Audio audibility (P2).** Headless Chromium produced no audible output; only
   the code path and persistence were checked.
4. **Hero composition (P2).** The default seed shows a village shelf. Water and
   snow peaks are in the world but not framed by the first shot.
5. **Distant tree crowns (P3).** A few canopy blobs look detached at the
   streamed edge in the menu orbit. Likely a composition/LOD edge, not a crash.
6. **God rays/foam (P3).** Both were widened, but there is still no volumetric
   shaft or shore-distance mask.
7. **Bundle size (P3).** One 706 kB Three.js chunk (186 kB gzip) triggers the
   Vite warning.

## Verification caveat

All runs used SwiftShader. Frame times are not representative of a hardware GPU.
Functional claims come from page state, screenshots and console/network capture,
not from mocks.

# Phase 3 audit

Date: 2026-12-09. Scope: the phase 3 graphics brief against the code and the
browser runs recorded in PROGRESS. Contracts were extended with optional fields
only; the renderer still does not own world state, and streaming keeps pool
lifetime and neighbour AO.

## Verdict

The world now has the phase 3 look: golden-hour sky with layered pink-orange
clouds, a visible sun and moon, stars, cascaded shadows, a separate animated
water pass with depth colour and underwater fog, swaying foliage, bloom/ACES/
grade, four live shader packs and four live quality presets. The build is green
and the reviewed runs had no console errors or failed requests.

The largest gaps are hardware performance (unmeasured), the subtle god-ray
shafts, foam on steep coasts and the visual quality of TAA/SSAO.

## Spec checklist

| # | Requirement | Result |
| --- | --- | --- |
| 1 | 2–3 cascaded sun shadows, stable player fitting, soft edge, no popping | **Pass.** Custom 1/2/3-cascade system, texel-snapped centres, normal offset, 3×3 PCF, ambient-fill darkening. Depth readback and a shadow-factor view confirmed canopy shadows. |
| 2 | Block + sky BFS across chunk borders, no seams, dark caves, smooth six-face light/AO, keep mask | **Pass.** Padded 3×3-chunk volume, eight-neighbour BFS, relight on every mesh and all eight neighbours on edits. No seam was visible in reviewed shots; deep-cave darkness was not separately captured. |
| 3 | Atmospheric sky, sun/glow, haze, stars/moon, layered scrolling pink-orange clouds, low-sun god rays | **Pass with gap.** All elements are present and reviewed; god rays are subtle in the canopy shot. |
| 4 | Separate sorted water pass, waves/normals, turquoise→cobalt by depth, foam, reflection, underwater tint/fog, no z-fighting | **Pass with gap.** Separate transparent pass, world-space waves, depth colour, foam, sky reflection, underwater tint/fog, polygon offset. No z-fighting or chunk grid was seen after the wave-phase fix. Foam needs a shallow shelf. |
| 5 | Vertex sway for grass/flowers/leaves/canopy with per-chunk phase | **Pass.** Shader sway with quality-scaled density and per-chunk phase; motion was not measured frame by frame. |
| 6 | Bloom, ACES, grade, vignette, grain, FXAA default, TAA option, SSAO toggle | **Pass.** Display-space grade after ACES, FXAA final, TAA and SSAO selectable. TAA/SSAO ran without errors; quality not audited. |
| 7 | Emissive torch/glowshard/ember/lava, PBR-lite from roughness/specular | **Pass.** Emissive atlas tiles and bloom-friendly light; terrain uses roughness/specular. No dedicated close-up was captured. |
| 8 | Four presets changing scale/shadows/post/SSAO/AA/water/sway/view, GPU auto-detect, live settings | **Pass.** Potato/low/high/ultra, auto detection, live settings. Software FPS 11–30; hardware target unverified. |
| 9 | Four runtime packs, no reload/leaks, one registry, world+sky+water change | **Pass.** Stylized, Painterly, Flat/Vibrant, Retro/Pixel; all switched live and screenshotted. |
| 10 | UI on `--vf-*` only, pack and quality pickers in settings | **Pass.** Pickers added; CSS still uses tokens only. |

## Gaps, in priority order

1. **Hardware 60 FPS (P1).** Only SwiftShader was available. The high preset
   cannot be claimed at 60 FPS on a real GPU from these runs.
2. **God rays (P2).** The screen-space pass is gated and subtle; it does not yet
   produce strong shafts through the canopy.
3. **Shore foam (P2).** Foam is depth-based, so steep coasts without a shallow
   shelf show little or none. A water-edge/shore attribute would fix it.
4. **TAA/SSAO quality (P2).** Both run, but ghosting and AO noise were not
   reviewed closely.
5. **High-preset startup on software (P3).** The 60 s / 80% fallback prevents a
   hard failure; the final high run loaded in 20.5 s. A single stuck column can
   still stream after play starts.
6. **Emissive close-up (P3).** Torch/glowshard/ember/lava bloom was not captured
   in a dedicated night shot.
7. **Mountain hero composition (P3).** The spawn view is cherry/ocean; a clear
   snow-range silhouette still needs a deliberate viewpoint or LOD.
8. **Bundle size (P3).** One Three.js chunk still triggers the size warning.

## Defects found and fixed during phase 3

- Grading before ACES desaturated the sunset into beige. Moved the grade after
  OutputPass and lowered exposure.
- FXAA tiled the screen because its resolution uniform was set to pixel size;
  fixed to inverse scaled resolution.
- Water wave phase included the chunk origin, drawing a grid at chunk borders;
  removed the chunk term.
- Night clouds stayed white because the cloud colour never lerped to the night
  horizon; fixed and reduced night coverage.
- Petals rendered near-white; tinted with `blossomLight` so they read as blossom.
- Shadows were invisible because they only affected the small sun term; ambient
  fill now darkens in shadow and the strength was tuned.
- Water sun glitter produced large white blobs; raised the specular exponent and
  cut its intensity.
- The initial ring could time out on one slow column; added the 60 s / 80%
  fallback.

## Verification caveat

All runs used SwiftShader. Frame times are not representative of a hardware GPU.
Functional assertions come from page state, screenshots and console/network
capture, not mocks.

# Phase 2 audit

Date: 2026-12-09. Scope: the phase 2 brief against the code and the browser runs
recorded in PROGRESS. The six phase 1 decisions and the contract rule (optional
extensions only) were treated as fixed.

## Verdict

The build is green and the game is playable: stream, walk, sprint, sneak, jump,
swim, fly, mine, place, use the hotbar/inventory, and watch the day turn to
night. The art direction is recognisably the owner's: saturated yellow-green
turf, turquoise water, cherry blossom forest with petals, pink-orange sky and
snow-capable peaks.

The largest remaining gap is polish at chunk seams (light) and in the water
pass. Neither blocks play.

## Spec checklist

| # | Requirement | Result |
| --- | --- | --- |
| 1 | Endless streaming, bounded pool, no hitching; greedy meshing in workers; same ChunkMesh/UV rules; smooth light + AO on six faces | **Pass.** Ring streaming, 2 uploads/frame, one ring of prefetch, workers only, greedy merge keyed by layer/AO/light, six faces. Light is per-chunk; see gap 1. |
| 2 | Biomes, rivers, oceans/shelves, mountains, caves/ravines, trees/ores, deterministic seed from UI | **Pass.** All present. Seed field works; default 54321 frames water and cherry at spawn. |
| 3 | AABB physics, walk/sprint FOV/sneak guard/jump ≈1.25/swim/fly, no auto-step, pointer lock, head bob | **Pass**, with 1.348 measured jump. Fly verified via the handler; software input latency required synthetic double-tap. |
| 4 | Ray break/place, outline, preview, player-intersection rule, tool-varied crack overlay | **Pass.** Break to air confirmed, place 0→2, outlines seen, preview rejects the player AABB. Five crack stages. |
| 5 | 20+ blocks incl. water/lava/torch/ores; hotbar wheel/keys; inventory | **Pass.** 26 blocks; 23 placeable; 9-slot hotbar with 1–9 + wheel; inventory assigns the selected slot. |
| 6 | Day/night clock, sun direction, sky gradient, block light into mesh | **Pass.** 7-minute day, sun/ambient/sky/cloud/star response, torch/glow/ore light in `aLight`/`aBlock`. |
| 7 | Palette-only colours, UI only through `--vf-*` | **Pass.** 48 palette values; CSS has no raw hex; old palette keys removed from CSS. |

## Gaps, in priority order

1. **Cross-chunk light seams (P1).** Sky/block light is computed per chunk with
   no cross-border BFS. The mesher smooths using neighbour arrays, so most seams
   are soft, but a torch or cave mouth exactly on a border can show a line.
2. **Water pass and underwater (P1).** Water shares the terrain transparent
   material with depth writes. Blending order between chunks is not sorted;
   underwater has no tint (`RenderFrame.underwater` is unused); waves and shore
   foam are static texture pixels.
3. **No structures/architecture (P2).** References include houses, bridges and
   terraced walls. The block set supports them, but generation has no villages.
4. **No save/load or settings persistence (P2).** Edits, seed, quality and
   inventory choices last for the session only.
5. **Tools are a shortcut (P2).** `T` cycles hand/pick/axe/shovel/shears; there
   are no item stacks, counts, durability or drops. Logged in BACKLOG.
6. **Spawn hero shot lacks a clear snow silhouette (P2).** Water/cherry are
   framed; the 58-block peak is within ~80 blocks but is not in the spawn view.
   The peak biome and snow blocks are present.
7. **No audio, mobs, weather, particles beyond petals (P3).**
8. **Bundle size warning (P3).** Three.js makes one 564 kB JS chunk; consider
   `manualChunks` in a later phase.

## Defects found and fixed during phase 2

- `chunk.ts` used `CHUNK_SIZE` (16) as the Y bound, silently dropping every block
  above y=16. This produced a bare stone plane, missing trees and an empty spawn
  column. Fixed to `CHUNK_HEIGHT`.
- Trees emitted 7×7×4 leaf slabs. Replaced with rounded, ragged crowns.
- Spawn sat under a canopy and then against a dirt bank. Added tree avoidance,
  an 8-block glade clear, local-rise scoring and a water-facing spawn yaw.
- Double-tap fly was skipped when both keydowns landed in one slow frame. Moved
  detection to `event.timeStamp`, and app-level toggle plus jump buffering.
- Mouse down was bound to the canvas; under pointer lock some synthetic events
  target `window`. Listener moved to `window`.
- Water-water internal faces were emitted because `!neighbour.solid` was checked
  before the same-id rule. Reordered.
- Sun disc was oversized; stars appeared during sunset; night ambient was too
  dark. Tuned sky and ambient.

## Verification caveat

The only available browser here uses SwiftShader. Frame times were 0.5–2 s at
times, so timings (mining, double-tap, teleport streaming) are not
representative of a real GPU. All functional assertions above come from actual
page state or screenshots, not from mocks.
