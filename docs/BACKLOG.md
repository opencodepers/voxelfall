# VOXELFALL backlog

Items deliberately deferred after phase 4. Each sits behind the current
contracts or can be added with optional fields.

## Performance and rendering

- **Hardware performance pass**: measure high/ultra on a real GPU, tune shadow
  map sizes, SSAO, bloom, mob count and upload budget for 60 FPS. All phase 4
  numbers are SwiftShader.
- **Distant chunk LOD**: far peaks still stop at the fog shelf. Add low-detail
  distant columns or a baked skyline mesh.
- **Volumetric god rays**: the screen-space mask is wider but still not a true
  volumetric shaft through canopy gaps.
- **Shore-distance foam**: foam is depth-based. A per-water-vertex shore flag or
  depth-gradient mask would put foam on vertical cliffs.
- **TAA/SSAO quality**: both run and toggle, but ghosting and AO noise were not
  audited frame by frame.
- **Detached canopy at the streamed edge**: a few menu-orbit tree crowns look
  isolated. Check the chunk prune/mesh edge and add a small fade.
- **`manualChunks` split** for Three.js (current bundle warning ≈706 kB).

## World and content

- **More structure types**: farms, docks, wells, gates, interior furniture,
  doors and ladders. Current seven types are exterior-focused.
- **Bridge banks**: a bridge deck can cut a high bank. Add bank-aware approach
  spans.
- **More mobs**: fish, butterflies with a day cycle, cave bats and a second
  hostile type. Current four cover the brief.
- **Mob combat feedback**: hit particles, knockback, death drops and a health
  bar over the target. Hits currently flash and show a HUD notice.
- **Weather**: rain, snow, cloud shadows and storms.
- **Block shapes**: slabs, stairs, walls, doors and wall-mounted torches.

## Systems

- **Hardware input pass**: test touch on iOS/Android and gamepad on Xbox,
  PlayStation and Switch layouts. Add remapping and deadzone tuning.
- **Survival mode**: hunger, fall damage, difficulty and beds.
- **Multiplayer**: authority, interest management and edit replication.
- **Save management UI**: multiple worlds, export/import and a delete button.
- **Seed gallery**: preview thumbnails for a few hand-picked seeds.
- **Accessibility**: remappable keys, larger UI scale and reduced motion.

## Audio

- **Mixer buses**: separate ambient, UI and world buses with per-bus ducking.
- **Underwater filter**: a low-pass on the master bus while submerged.
- **More material variants**: grass, gravel, snow and cherry bark currently share
  the nearest material family.

## Tooling

- **Automated browser smoke test** for menu → spawn → mine → craft → save →
  Continue, on a real-GPU CI runner.
- **Runtime perf HUD** with a frame-time graph and draw-call breakdown.
