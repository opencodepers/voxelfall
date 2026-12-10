# Progress

## 2026-12-10 · Phase 4 complete: feel and polish

**Built**

- Structures: seven deterministic types on a world-space site grid — blossom
  house, blossom village, watchtower, shrine, seaside ruin, terrace ruin and
  bridge. The spawn village is guaranteed near the origin. Structures write into
  every chunk they cross, so they stream and mesh with normal terrain. Spawn is
  a short walk from the village, on a clear grassy shelf that looks back at it.
- Items: 36 slots with stacks, a 9-slot hotbar, tool tiers and durability,
  block drops, dropped item entities that fall/bob/spin and are picked up.
  Fourteen recipes in a recipe book: planks, sticks, wood/stone picks, axes and
  shovels, torches, glass, stone bricks, fences, iron blade and glow lantern.
- Mobs: birds over water, wandering herd animals that flee, fireflies at dusk,
  and night shades that chase, hit and can be defeated. Low-poly palette models
  are built in code. Mob manager owns behaviour; renderer consumes plain states.
- Audio: Web Audio synthesis only. Material footsteps, mining ticks, break and
  place, splash, wind/water beds, day birds, night crickets, UI clicks, mob hit
  and player hurt. Master/music/SFX volumes persist.
- Save/load: IndexedDB world save (seed, player, edits, inventory, clock,
  settings), localStorage settings, a timer save, save on hidden tab and on
  **Save & menu**, plus a Continue button when a valid save exists. Corrupt or
  old saves return a reason and never throw into the game loop.
- Input: touch overlay with left stick, look pad and action buttons; standard
  gamepad polling with edge-triggered jump/place/inventory/settings. Input mode
  selects the HUD hint and touch visibility.
- Settings: quality, shader pack, AA, SSAO, sensitivity, FOV, render distance,
  master/music/SFX sliders and Reset. All persist.
- First impression: the menu renders a slow orbit around a real generated
  village world; the default seed 36657 spawns beside that village. The loading
  screen streams the first ring and clears a small spawn glade.
- Polish: a wider, stronger low-sun god-ray mask, a wider coast foam band so
  steeper shores show foam, TAA and SSAO rechecked live, and a longer fog shelf
  that hides the streamed edge so far ridges read as a skyline.
- Perf: draw calls remain one opaque and one water call per chunk; mobs and
  dropped items use shared geometry and cached materials. Mesh uploads stay at
  two per frame. The quality auto-detect now actually runs when no settings are
  stored, so software WebGL starts on potato.
- README for players with controls, presets, packs, browser requirements,
  local run steps and a CREDITS section that states every asset is procedural.

**Checks**

- `npx tsc --noEmit` and `npm run build` exit 0. The only warning is the Three.js
  bundle size (706 kB, 186 kB gzip).
- Browser runs in headless Chromium with WebGL2/SwiftShader: menu, spawn,
  inventory, crafting, settings, save, Continue and reload were exercised.
  Crafting sticks changed planks 16→14 and sticks 8→12. The Continue button
  appeared after save, and reload returned to the same position and inventory.
  Zero console errors, page errors and failed requests in the final runs.
- Screenshots reviewed: `screenshots/menu-final2.png`, `spawn-final.png`,
  `inventory-final.png`, `crafting-final.png`, `settings-final.png` and
  `settings-bottom.png`.
- Software frame rate: 10 FPS at 960×600 with a fully streamed high-detail scene
  (about 70k triangles, 22 chunks). This is SwiftShader, not a hardware GPU.

**Not fully verified**

- Real-GPU 60 FPS. Only SwiftShader was available.
- Touch and gamepad were wired and compiled, but no physical phone or pad was
  connected to this VM. Their code paths were reviewed, not played.
- The menu orbit shows the generated village and terrain, but the default seed
  frames a village shelf rather than an ocean-plus-snow-peak panorama.
- A few distant tree crowns can look detached at the streamed edge; this is a
  chunk-boundary composition issue, logged in BACKLOG.

**Next**

- Hardware performance pass, stronger volumetric shafts, shore foam on vertical
  cliffs, distant chunk LOD and a real-device input pass.

## 2026-12-09 · Phase 3 complete: graphics pass

**Built**

- Cascaded sun shadows: 2 cascades on high, 3 on ultra, one on low, none on
  potato. Custom depth cameras follow the player, snap their centres to shadow
  texels, use RGBADepthPacking and a 3×3 PCF lookup with normal offset. Chunk
  meshes render on layer 1; sky, water, petals and selection stay out of the
  maps. Shadow strength also darkens the ambient fill so shadows read in sunlit
  grass instead of only on the sun term.
- Cross-chunk light: the worker builds a padded 3×3-chunk 48×64×48 volume, runs
  sky and block BFS across all eight neighbours, then writes the centre chunk.
  Every mesh request relights, and edits mark all eight neighbours dirty. The
  16-block margin equals the maximum light travel.
- Sky: sun-height gradient, warm horizon haze, sun disc and glow, moon, stars,
  two scrolling cloud layers with a sunset tint, a clear gap around the sun and
  a screen-space god-ray pass at low sun. Night clouds are dark, not white.
- Water: removed from the opaque mesh and drawn as its own transparent pass with
  depth write off, polygon offset, back-to-front render order, animated waves,
  distorted normals, depth-based turquoise → cobalt colour, shore foam, sun
  glitter, sky reflection approximation and an underwater tint/fog. Wave phase
  is world-space, so chunk borders no longer show a grid.
- Wind: vertex sway for grass, flowers, leaves and blossom canopies, with a
  per-chunk phase and quality-scaled density.
- Post: SSAO (optional), god rays, bloom, ACES tone mapping, display-space grade
  (saturation, contrast, warm golden-hour tint, sky-biased chroma), vignette,
  film grain, dither and FXAA as the default final AA. TAA is selectable and
  accumulates only while the camera is still.
- Materials: torch, glowshard, ember ore and lava emit bloom-friendly light;
  terrain uses the roughness/specular fields for a light PBR response.
- Quality: potato, low, high and ultra set render scale, shadow distance and
  cascades, post chain, SSAO, AA, water quality, sway and view distance. Auto
  detection starts software renderers on potato, coarse pointers on low, Intel
  on low, strong GPUs on ultra and everything else on high. Settings changes
  apply live. Fog now ends before the streamed edge so the ocean does not show a
  hard chunk boundary.
- Four shader packs behind one registry: Stylized (default), Painterly,
  Flat/Vibrant and Retro/Pixel. Each changes terrain, sky and water; switching
  is live and does not reload or leak.
- Settings has shader-pack and quality pickers, plus AA and SSAO. The UI still
  uses only `--vf-*` tokens.
- Loading waits for the first ring but starts once 80% is ready after 60 s, so a
  slow software renderer cannot hard-fail on one straggling column.

**Checks**

- `npx tsc --noEmit` and `npm run build` exit 0. The only build warning is the
  Three.js bundle size.
- The game ran in headless Chromium with WebGL2/SwiftShader. Golden hour, noon,
  night, underwater, deep water, a canopy view and a long-shadow view were
  captured and reviewed. The sunset sky, pink clouds, cherry forest, turquoise
  water, night moon/stars and underwater tint are visible.
- Shadow depth maps contained data (1024/1024 non-zero samples in a 32×32 centre
  readback); a temporary shadow-factor view showed clean canopy shadows, and the
  normal render shows them on grass after the ambient-fill change. The debug view
  and both `window.__vf*` handles were removed before the final build.
- All four packs were switched live and screenshotted; each visibly changes the
  world, sky and water. Potato/low/high/ultra were switched live; high showed two
  cascades and 1536² maps, ultra three cascades and SSAO. TAA and SSAO were
  enabled at runtime without console errors.
- Zero console errors, page errors or failed requests in the final visual runs.
- Final smoke with high selected before Play: loaded in 20.5 s, 35 FPS at
  640×400, zero console/page/network errors, and both `window.__vfApp` and
  `window.__vfRenderer` undefined. Switching to Painterly + low live also worked.
- Software frame rate at 800×500: roughly 11–30 FPS across potato/low/high/ultra
  (SwiftShader, not a hardware GPU). This is not evidence for the 60 FPS target.

**Not fully verified**

- Real-GPU 60 FPS on high. Only SwiftShader was available here.
- God rays are implemented and gated to low sun, but the reviewed canopy shot
  showed only a subtle shaft; the effect needs a stronger volumetric pass.
- Shore foam is visible only where the water is shallow; steep coasts have no
  beach shelf to foam against.
- TAA and SSAO ran without errors but their image quality was not audited frame
  by frame.
- Emissive/PBR-lite materials were not captured in a dedicated night close-up.

**Next**

- Phase 4: structures and architecture, real items/drops, save/load, audio,
  stronger volumetric light shafts, water-edge foam and a hardware performance
  pass.

## 2026-12-09 · Phase 2 complete: playable voxel world

**Built**

- Full-column chunks: 16 × 64 × 16, one chunk per column. Worldgen now fills
  the whole column; caves, ores and trees live above the old 16-block cap.
- `ChunkManager`: streams a render ring around the player forever, generates one
  ring further out, bounds in-flight work, uploads at most 2 meshes per frame,
  prunes far chunks, handles edits/relight and waits on a starting ring.
- Worldgen: continents, rolling hills, two warped rivers, ocean shelves, beaches,
  mountain bands and snow peaks, nine biomes including cherry forest, caves,
  ravines, coal/ferrite/ember ores, oak/cherry/cactus trees, wildflowers.
  Deterministic from the menu seed (default 54321).
- Greedy meshing in the worker pool: six faces, per-vertex AO and smoothed sky /
  block light, cross plants, tile-local UVs. Vertex count drops sharply on flat
  ground.
- Per-chunk sky/block lighting. Torches, glowshard, ember ore and lava emit and
  reach the mesh light attribute.
- Player: AABB collision, walk, sprint with FOV kick, sneak with edge guard,
  jump, swim, double-Space creative flight, pointer lock, head bob. No auto-step.
- Block interaction: voxel ray, target outline, placement preview, player-overlap
  refusal, five-stage crack overlay, tool-dependent mining times, break/place
  events.
- 26 blocks (ids 1–16 stable, 17–26 appended), including water, lava, torches,
  three ores, cherry logs/leaves, glass and snow turf. Hotbar with wheel/1–9 and
  an inventory of the 23 placeable blocks.
- Day/night clock (7 real minutes per day, starts at 16:48) driving sun direction,
  sky gradient, clouds, stars, ambient/sun colour and fog. Cherry petals drift
  around the camera in cherry biomes.
- New UI: seed field, HUD clock/coordinates/biome/tool/mode, inventory screen,
  render-distance setting. Palette retuned to 48 colours for the reference art.

**Checks**

- `npm install` was already done; `npm run build` (`tsc --noEmit && vite build`)
  exits 0. The only warning is the Three.js bundle size (≈564 kB, 147 kB gzip).
- `npm run dev` serves the game and the menu/loading/playing flow runs in headless
  Chromium with WebGL2 (SwiftShader).
- Zero console errors, page errors or failed requests in the final runs.
- Spawn (seed 54321, quality low, render distance 4): cherry biome, water 6 blocks
  away, visible turquoise surface, blossoms and petals, 33–37 chunks and 86–92k
  triangles shortly after load. A screenshot was reviewed.
- Chunk streaming: chunk count climbed from 33 to 69 while walking/flying; no
  hitch was visible in the HUD or console. Render distance 5 is the default.
- Movement: walk changed x by 2.26 in 1.2 s; sprint raised FOV from 68 to 72.5;
  jump rose 1.348 blocks from 31.000 to 32.349; sneak mode showed SNEAK.
- Flight: two Space presses toggled fly (`mode=FLY`) and holding Space climbed
  from y=31.0 to y=35.7. Real Playwright key events were 2.7 s apart under the
  software renderer, so the 330 ms double-tap was also verified with two
  synthetic keydowns; the real path is the same handler.
- Mining: synthetic LMB hold raised progress, cycled crack texture stages
  0.2 → 0.8, broke blocks to air and chained into the next block. Target and
  placement outlines were visible in the night screenshot.
- Placing: right-click changed the adjacent cell from air (0) to Meadow turf (2).
- Swimming: teleporting into the river set `inWater=true`; the player swam.
- Day/night: clock advanced during play, screenshots were taken at sunset and
  22:05; night kept stars, silhouettes and outlines readable.
- Inventory: 23 items listed; clicking one closed the screen and assigned it to
  the selected hotbar slot; wheel and number keys changed the selection.

**Not fully verified**

- A clean snow-mountain-range hero shot. The peak biome was reached (y=58–62)
  and snow blocks exist, but arriving by teleport outran chunk streaming in the
  software renderer, so the screenshot showed fog and partial chunks.
- Real-GPU frame rate. All measurements above are SwiftShader.

**Next**

- Cross-chunk light propagation and a dedicated water pass/underwater tint.
- Structures, real items/durability, sounds, save/load and settings persistence.
