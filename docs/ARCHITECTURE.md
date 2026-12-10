# VOXELFALL architecture

Phase 4: a streamed voxel world with structures, items/crafting, mobs,
procedural audio, save/load, touch/gamepad input, persistent settings, cascaded
shadows, cross-chunk light, a separate water pass, atmospheric sky, wind, post
FX, four shader packs and four quality presets. The seams from phase 1 still
hold: everything plugs into `src/contracts.ts`, generation and meshing stay in
workers, and the renderer only uploads meshes and draws.

## Module layout

| Path | Owns |
| --- | --- |
| `src/main.ts` | Boot: theme, app start, fatal error banner. |
| `src/app/voxel-app.ts` | Screen order (menu → loading → playing), RAF loop, input, pointer lock, day clock, spawning. |
| `src/contracts.ts` | Blocks, chunks, meshes, renderer API, game state, events, worker messages. |
| `src/world/blocks.ts` | 26-block catalogue, ids 1–16 stable from phase 1, `SEA_LEVEL`, hotbar and placeable list. |
| `src/world/block-registry.ts` | Strict id/name registry implementation. |
| `src/world/chunk.ts` | Chunk allocation, local get/set, heightmap rebuild. |
| `src/world/worldgen.ts` | Deterministic continents, hills, rivers, mountains, biomes, caves, ravines, ores, trees, flowers, structures, spawn search. |
| `src/world/structures.ts` | Deterministic site grid and seven structure builders; writes every crossing chunk. |
| `src/game/items.ts` | Item catalogue, stacks, 36-slot model, 14 recipes, tools/durability. |
| `src/game/crafting.ts` | Recipe book view model and craft checks. |
| `src/game/drops.ts` | Dropped item physics, bobbing, pickup and render states. |
| `src/game/mobs.ts` | Passive/hostile spawn, wandering, flight, chase, flee, hit and damage. |
| `src/game/save.ts` | IndexedDB world save and localStorage settings, validation and corrupt handling. |
| `src/audio/audio.ts` | Web Audio synthesis, ambient beds and volume buses. |
| `src/input/touch-controls.ts` | Pointer-based touch stick, look pad and action buttons. |
| `src/input/gamepad.ts` | Standard-mapping gamepad polling and input-mode detection. |
| `src/ui/crafting-view.ts` | Recipe book panel used by the inventory. |
| `src/world/light.ts` | Padded 3×3-chunk sky/block BFS, including diagonals. |
| `src/world/mesher.ts` | Greedy meshing, face culling, AO, smoothed sky/block light, cross plants, water arrays, sway/roughness/specular attributes. Worker-safe. |
| `src/world/chunk-manager.ts` | Streaming, bounded generation/meshing queues, upload budget, eight-neighbour relight/remesh, edits. |
| `src/workers/chunk-worker.ts` | Worker entry: `generate`, `mesh` (with optional relight), `ping`. |
| `src/workers/chunk-worker-pool.ts` | Round-robin pool, request ids, transferable results. |
| `src/player/player.ts` | AABB physics: walk, sprint, sneak, jump, swim, fly, camera and head bob. |
| `src/player/raycast.ts` | DDA voxel ray. |
| `src/player/interaction.ts` | Mining time by hardness/tool, cracks, placement preview and player-overlap rule. |
| `src/art/palette.ts` | The only colours in the project: 48 hex values. |
| `src/art/atlas-layout.ts` | 28 tile keys, 16×16 tiles, 2 px gutter, atlas dimensions. Shared with workers. |
| `src/art/atlas.ts` | Paints every atlas pixel in code, water alpha, preview canvases for UI. |
| `src/render/voxel-renderer.ts` | Three.js renderer behind the `Renderer` contract: terrain, water, sky, petals, selection, cracks, mobs, dropped items, cascaded shadows, post chain, presets and packs. |
| `src/render/mob-models.ts` | Box-built, palette-driven bird/herd/firefly/shade models and local animation. |
| `src/render/shadows.ts` | Custom 1–3 cascade sun shadow maps with texel-snapped fitting. |
| `src/render/quality.ts` | Four quality presets and GPU auto-detection. |
| `src/render/shader-packs.ts` | One registry for Stylized, Painterly, Flat/Vibrant and Retro/Pixel. |
| `src/render/shaders/*` | Terrain, water, sky, petal, grade and god-ray shaders. |
| `src/ui/*` | Plain DOM views (menu, loading, HUD, inventory, settings, credits) and the CSS token installer. |
| `src/styles/*` | Layout and UI CSS. No colour literals and no colour hex. |

Dependency rule: `contracts.ts` imports nothing local. `art/palette.ts` imports
nothing. `world/*` and workers import contracts, atlas-layout and palette only.
`render/*` imports contracts, palette and Three. UI imports contracts and art
previews only. Nothing imports `app/*` except `main.ts`.

## Contracts and the phase 2 extensions

Existing fields were not renamed or repurposed. Additions are optional:

- `BlockDefinition.light?: number` (0–15 emission) and `.shape?: 'cube' | 'cross'`.
- `ChunkData.skyLight?` and `.blockLight?` (0–15 per block).
- `ChunkMesh.skyLight?` and `.blockLight?` (0–1 per vertex).
- `RenderFrame.timeOfDay?`, `.underwater?`, `.cherryBlossom?`.
- `BlockSelection`, `Renderer.setBlockSelection?`.
- Mesh request `relight?`.
- Optional movement fields on `PlayerState` and clock/inventory/tool on `GameState`.

Phase 4 additions are optional: `ItemId`, `ItemStack`, `InventoryState`,
`MobKind`, `MobRenderState`, `EntityKind`, `EntityRenderState`, `InputMode`,
optional `GameSettings.masterVolume`/`.musicVolume`/`.sfxVolume`/`.inputMode`,
optional `GameState.inventory`/`.health`/`.maxHealth`, and optional
`Renderer.setMobs`/`.setEntities`. The old block hotbar and tool fields remain
for compatibility; the item hotbar is the live path.

Phase 3 additions are optional too: `QualityPreset` gained `potato`/`ultra`
(`medium` remains an alias for high), `ShaderPackId` gained painterly/vibrant/
retro (`flat` aliases vibrant), `AntialiasMode`, optional `ChunkMesh.sway`,
`.roughness`, `.specular`, `.water`, `ChunkMeshWater`, eight-way
`ChunkNeighbours`, optional `GameSettings.antialias`/`.ssao`, and optional
renderer `setAntialias`/`setSSAO`.

`CHUNK_HEIGHT` changed from 16 to 64. The field shapes, index layout and mesh
format are unchanged; the change makes one chunk a full world column, so
streaming, saving and lighting have one vertical unit. This is documented as a
size change, not a repurposed field.

## Data flow

1. `main.ts` installs theme tokens and builds the app.
2. The app paints the atlas, creates the registry and renderer.
3. Play reads the seed, calls `findSpawn`, creates a `ChunkManager`, and waits
   for a 2-chunk ring via `ensureReady` while the loading screen reports progress.
   After 60 s it starts once 80% of the ring is ready, so one slow column cannot
   hard-fail the load.
4. The spawn glade is cleared (leaves/logs above the surface) and the `Player`
   is placed. Pointer lock is requested from the Play click, then again on a
   click if the browser refused.
5. Each frame: player physics → `ChunkManager.update` → raycast/mining/place →
   selection → `renderer.renderFrame` → HUD at 4 Hz.
6. Generation and meshing run in the pool. The manager keeps at most
   `workerCount * 2` requests in flight, generates one ring wider than it renders,
   and uploads at most two chunk meshes per frame to avoid movement hitches.

## Worker protocol

```
main → worker   { type: 'generate', requestId, payload: { seed, cx, cy, cz } }
worker → main   { type: 'generated', requestId, payload: { chunk } }        // transfers blocks + heightmap + light
main → worker   { type: 'mesh', requestId, payload: { chunk, neighbours?, relight? } }  // up to 8 neighbours
worker → main   { type: 'meshed', requestId, payload: { mesh } }           // transfers all mesh arrays
main → worker   { type: 'ping', requestId }
worker → main   { type: 'pong', requestId }
worker → main   { type: 'error', requestId, payload: { message } }
```

Workers build the same registry from `world/blocks.ts`; they never see atlas
pixels. The mesher writes a tile **index** per vertex (`ChunkMesh.layers`), and
the shader resolves the index against atlas layout uniforms. The manager sends
all eight `ChunkData` neighbours to the mesher so border faces cull and AO/light
averages cross the seam.

## Generation, lighting and meshing

- Terrain: continent/hill/detail fBm, two warped river fields, mountain bands
  with ridged noise, sea floor shelves, beaches. Heights are clamped to the
  64-block column.
- Biomes: ocean, shore, meadow, forest, cherry, desert, snow, mountain, peak.
  Cherry forest has pale bark and pink leaves. Trees use rounded crowns;
  deserts get cacti; meadows, forest and cherry get wildflowers.
- Underground: 3D-value caves, narrow ravines, basalt/deeprock floor, coal,
  ferrite and ember ore by depth.
- Sky light is seeded from the top of each column; block light comes from
  torches, glowshard, ember ore and lava. The worker assembles a padded
  3×3-chunk volume, runs sky and block BFS across all eight neighbours, then
  writes the centre chunk. The 16-block margin equals maximum light travel.
  Edits mark all eight neighbours dirty and remesh with `relight=true`.
- The mesher merges coplanar faces when layer, AO and rounded sky/block light
  match. Six face directions, per-vertex AO, cross plants for torches and
  flowers. UVs are tile-local and extend past 1 on merged quads; the shader uses
  `fract` inside the tile, preserving phase 1's atlas rule.

## Player and interaction

- AABB 0.6 × 1.8, eye 1.62. Gravity 26, jump 8.15 (peak ≈ 1.3 blocks when
  measured in the browser). No auto-step.
- Walk 4.5, sprint 6.8 with +6 FOV kick, sneak 1.7 with edge guard, swim 3.2 in
  liquid, creative fly 12 (19.2 with sprint) toggled by two Space presses within
  330 ms. Pointer lock gives instant look; small sine head bob.
- Ray reach 5.5. Mining time = hardness × tool multiplier; the right tool is
  much faster. Five crack stages are generated into a 16×80 data texture.
- Placement targets the adjacent cell, refuses liquids/cross plants only when
  replaceable, and rejects any cell that intersects the player AABB.
- The selected hotbar item sets the tool family and tier. Tools lose durability
  as they mine and break when empty. `T` advances the hotbar slot.

## Rendering

- Terrain: one `ShaderMaterial`, sampled atlas, `fract` UV wrapping, per-vertex
  sky/block light, AO, sun direction, cascaded shadow lookup, wind sway,
  roughness/specular and fog.
- Water: separate unmerged faces with per-vertex depth, transparent material,
  depth write off, polygon offset, back-to-front render order, animated waves,
  depth-based turquoise/cobalt, foam, sun glitter, sky reflection and underwater
  tint/fog.
- Sky: procedural dome with zenith/horizon gradient, sun disc and glow, moon,
  stars, two scrolling cloud layers with sunset tint and a sun gap. Colours come
  from palette uniforms.
- Petals: up to 150 round points drifting around the camera in cherry biomes,
  tinted `blossomLight`.
- Selection: white outline for the target, ember outline for the placement cell,
  and a crack cube whose texture offset selects the mining stage.
- Day/night: `timeOfDay` 0..1 (0.25 sunrise, 0.5 noon, 0.75 sunset, 0 night).
  A 7-minute day drives sun direction, ambient/sun colours, sky gradient, fog,
  cloud tint and star fade.
- Post: RenderPass/TAA → SSAO (optional) → god rays → bloom → OutputPass (ACES)
  → display-space grade → FXAA. Potato/low skip the expensive passes; high and
  ultra enable bloom/god rays, ultra adds SSAO.
- Shadows: 1/2/3 cascades by preset, depth-only cameras on layer 2, chunk meshes
  on layer 1, RGBADepthPacking, texel-snapped centres and 3×3 PCF.
- Packs: one registry drives terrain, sky and water uniforms; switching is live.

## Input and UI flow

- `WASD`, Shift sprint, Ctrl sneak, Space jump/double-tap fly, mouse look,
  LMB mine, RMB place, wheel/1–9 hotbar, E inventory, T next slot, Esc releases the
  pointer. Chunk streaming continues while paused; physics and the clock pause
  when the pointer is unlocked.
- Menu seed field (numeric or text hashed to a uint32), settings with quality,
  shader pack, sensitivity, FOV, render distance, volumes and Reset; credits.
  Default seed 36657 is selected for a built village spawn.
- HUD: FPS/triangles/chunks/seed, clock, coordinates, biome, tool, mode, hotbar,
  controls, notices. Inventory lists the 23 placeable blocks and assigns the
  chosen block to the selected hotbar slot for the session.

## Phase 4 systems

- **Structures** live on a deterministic 48-block site grid. `writeStructures`
  runs after trees and flowers and writes every block that intersects the
  chunk, with foundations that fill down to solid ground. A guaranteed spawn
  village anchors the first view. Seven builders share the existing block ids.
- **Items** use `block:<name>` ids for block items. The 36-slot
  `InventoryModel` owns stacks, tools and durability. Mining adds the block item
  and damages the selected tool; a full inventory spawns a drop instead.
  `DropManager` applies gravity, bobbing and pickup radius. The recipe book
  checks ingredients, removes them and adds the output.
- **Mobs** are plain data in `MobManager`. Spawn rates depend on time and biome.
  Birds steer over water, herds wander/flee, fireflies orbit at dusk, shades
  chase and damage the player. The renderer maps `MobRenderState` to box models
  and animates them locally.
- **Audio** is one `AudioEngine` singleton. It starts on the first user gesture,
  keeps a bounded node set, synthesises material footsteps, mining, break/place,
  splash, wind/water beds, birds/crickets and UI/mob sounds, and applies master,
  music and SFX gains.
- **Save/load** stores the seed, player, sparse edits, inventory, clock and
  settings in IndexedDB. The manager records edits by world coordinate and
  reapplies them when a chunk regenerates. Settings use localStorage. Every
  read validates the payload; a bad save returns a reason.
- **Input** keeps pure modules. Touch owns only its DOM overlay and pointer
  state; gamepad is polled once per frame. The app maps both into the same
  `PlayerInput`/mining/place path as the keyboard and mouse.

## Phase 4 data flow

1. The menu asks `hasSave()` and shows Continue when a valid save exists. A
   preview `ChunkManager` orbits the default village world.
2. Play either reuses that preview manager or builds a new one, applies saved
   edits, clears a small spawn glade, creates the player and inventory, and
   starts the HUD, touch overlay and gamepad poll.
3. Each frame: input merge → player physics → chunk streaming → mining/placing →
   mob hit/update → drop update → audio ambient → renderer → HUD at 4 Hz.
4. Break/place events update the inventory and tool durability, emit events and
   schedule a debounced save. A 30-second timer and tab hide also save.
5. `WorldSave` is validated before write and after read. Corrupt data never
   enters the game loop.

## Known phase 4 limits

- All measurements use software WebGL; hardware 60 FPS is not measured.
- Touch and gamepad code is wired but was not tested on physical devices.
- Audio is synthesised but was not audible in the headless VM.
- The default spawn frames a village shelf, not an ocean-plus-snow panorama.
- A few distant tree crowns look detached at the streamed menu edge.
- There is no distant chunk LOD, multiplayer or survival mode.
