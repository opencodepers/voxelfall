# VOXELFALL style

Art direction: **stylized voxel at golden hour**. The owner's references show a
saturated yellow-green valley with a turquoise river, snow-capped ranges, a
cherry-blossom forest with petals in the air, a pink-orange cloud sky and warm
hand-built architecture. VOXELFALL copies that *feeling* with original art.

## Palette

- Exactly 48 colours, defined as hex in `src/art/palette.ts`.
- Nothing else defines colour: not CSS, not shaders, not scene code.
- Use **palette keys**, never ad-hoc blending. Dither between palette colours
  with a 2x2 check pattern or scattered single pixels instead of gradients.
- Groups: ink/neutrals, sky/sun/cloud, grass/foliage, cherry blossom, timber,
  earth/sand, stone/snow, water, accent/ore.
- Key anchors: `grass` / `grassBright` (yellow-green turf), `water` /
  `waterShallow` / `waterDeep` / `foam` (turquoise to cobalt), `blossom` /
  `blossomLight` / `petal` (cherry), `sunsetOrange` / `sunsetPink` / `cloudPink`
  (golden hour), `snow` / `snowShadow` (peaks).
- Warm accent (`ember`) is for interactables, the placement preview, torches and
  the UI accent. Keep it rare: about one accent element per screen.

## Textures

- 58 tiles, 16x16 pixels each, in one 58-cell atlas layout
  (`src/art/atlas-layout.ts`).
- Default look: the Pixel Perfection Fidelity pack (CC BY 4.0), copied into the
  layout by `src/art/pack-atlas.ts` from `public/pack/pixel-perfection.png`.
  Cells the pack has no tile for (crystal, ember ore) keep the code-drawn pixels.
- Grass tops and oak leaves are greyscale masks in the pack. The terrain
  shader multiplies them by a biome colour from `src/art/biome-tint.ts`, the way
  the pack's own game does, and the small wide tint ramp stays on top at 0.15.
- Every variant is normalised to its family's mean brightness, so no block
  stands out from its neighbours.
- Alternative look: the Handcrafted atlas, painted in code from
  `src/art/palette.ts` by `src/art/atlas.ts`. Both atlases share the layout, so
  switching never rebuilds a chunk mesh.
- Deterministic: same seed and code produce the same pixels.
- Ten repeating families (grass top and side, soil, stone, sand, bark, planks,
  leaves, cherry leaves, cherry bark) carry four variants each. The mesher picks
  the variant and a mirror or quarter turn from a hash of the block's world
  position, so two neighbours almost never share a look.
- 8 px gutter of copied edge pixels in the atlas. UVs inset by half a texel.
  Nearest magnification and a mip chain built cell by cell, so mip levels never
  mix a neighbouring tile into an edge.
- No tile draws a border, a bevel or a full-height stripe at its edge. A block
  edge must leave no line on flat ground or on a plank wall.
- Meadow turf takes a slow tint: the shader blends block albedo toward the
  `leafDeep` / `grass` / `grassBright` / `fern` ramp from `TINT_RAMP` with a
  field about thirty blocks wide, plus a small per-block jitter. Strengths are
  deliberately low now that pack tiles carry their own colour: 0.15 grass,
  0.12 foliage, 0.08 earth.
- Readable silhouettes beat detail. Use clusters, not noise on every pixel.
- Alpha is allowed for cutout and water tiles (leaves, glass, flowers, water).
  The shader cuts alpha below 0.35; water is blended at about 0.8.

## World look

- Saturated green turf with lighter blades and small flowers. Paths are soil.
- Water reads as shallow turquoise to deep cobalt with foam flecks. Banks are
  sand or grass, not stone walls.
- Cherry trees use pale `cherryBark` trunks and layered pink leaves. Petals are
  small drifting points around the player in cherry biomes.
- Snow caps appear above y≈48; mountain stone is exposed on steep faces.
- Caves are dark stone with lava and glowing ores; torches are warm points of
  light that reach the mesh.
- Block edges stay sharp. No smooth normals, no bevels. AO is baked per vertex,
  softly, never black.
- Golden hour is the default mood: warm sun, pink-orange horizon, blue zenith.
  Night keeps a readable blue moonlit floor and a strong star field.

## Phase 3 look rules

- Golden hour is the hero: warm amber sun, orange-pink horizon, lavender-blue
  zenith, layered pink-orange clouds and a clear glow around the sun. Night is
  deep blue with a bright moon and stars; clouds go dark, never white.
- Shadows are soft and coloured, not black. They darken the ambient fill as well
  as the sun term, so canopy shade reads on grass.
- Water is turquoise in the shallows and cobalt in the deep, with animated
  ripples, a little sun glitter and foam only where it is shallow. Underwater is
  a blue tint with fog, never a flat screen wash.
- Saturation is pushed toward the references after ACES, with a sky-biased lift
  so orange and blue deepen without turning grass neon.
- Four packs keep the same palette but change the treatment: Stylized (default),
  Painterly (soft bands), Flat/Vibrant (loud blocks) and Retro/Pixel (low-res,
  limited steps).
- Quality is a player choice, not a hidden switch: potato, low, high and ultra
  change scale, shadows, post, water, sway and view distance live.

## One light

- Texture light still comes from the **top-left** in every tile.
- The world has one sun that moves with the clock. Sunset light is warm and low;
  night is cool moonlight; block light is warm orange.
- No second world light source. Fog and sky fill the distance with cool colour.

## UI

One decision per rule, exposed as CSS variables from `src/ui/theme.ts`.

| Rule | Value |
| --- | --- |
| Font pair | Display: Trebuchet MS stack. Text: Segoe UI / system UI stack. |
| Corner radius | 4 px, every corner (`--vf-radius`). |
| Spacing scale | 4 / 8 / 12 / 16 / 24 / 32 / 48 px (`--vf-space-1..7`). |
| Accent | `ember` (`--vf-color-accent`), used once per screen. |
| Icon style | 16 px pixel icons, 1 px grid, square caps, currentColor. |
| Type scale | 12 / 14 / 18 / 28 / 64 px, display font only for the title. |
| Borders | 1 px `--vf-color-line`, panels use `--vf-panel-bg` and a soft shadow. |

Additional UI rules:

- Dark UI over the world. Panels are translucent ink with a 1 px line.
- Uppercase labels with wide letter spacing. Short, plain sentences.
- No gradients other than a flat scrim over the world.
- Buttons: full-width in menus, left-aligned text, accent fill only for the
  primary action.
- Motion is short (120–220 ms) and never bouncy. Respect reduced motion.
- The crosshair is a 2 px plus with a 1 px dark outline, `chalk` colour.
- The HUD may use only `--vf-*` tokens. CSS must not name a raw hex value.
- Hotbar and inventory icons are atlas previews on `image-rendering: pixelated`.
- Settings exposes shader pack, quality, antialias and SSAO as plain pickers;
  changes apply live and never reload the world.
