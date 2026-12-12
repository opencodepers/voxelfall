# VOXELFALL

VOXELFALL is a voxel sandbox you play in the browser: one seed grows a painted
valley with caves, a cherry village and weather, and you mine, craft, trade and
build in it. The terrain, structures, mobs, particles and audio are all
generated in code.

## Play it now

### ▶ <https://opencodepers.github.io/voxelfall/>

## Screenshots

All frames are taken from this build with the capture tools in `tools/capture`.

![Village at noon: a cherry village, its houses and the campfire under a blue sky](docs/screens/village-noon.png)

*Village at noon — standing six blocks from the campfire on the plaza side, face in view, houses you can walk into.*

![Golden hour in the forest: low sun through timber on a hillside](docs/screens/forest-golden.png)

*Forest at golden hour — low sun through a timber cluster, camera six blocks back from the trunk.*

![A cave pocket at night with a lit torch on the wall](docs/screens/cave-torch.png)

*Cave interior at night — a torch placed on a wall cell at `40,9,-140`, read back with `blockAt` before the shot.*

![The village at night with the campfire burning on the plaza](docs/screens/village-night.png)

*Village at night — the campfire is the deeper orange light; the torch amber stays paler.*

![The chest panel with a full 27 slots, hotbar below](docs/screens/chest-panel.png)

*Chest panel at 1280×720 — all 27 slots full, counts in the corner, hotbar below.*

![The same chest panel on a 390 by 844 phone screen](docs/screens/chest-panel-phone.png)

*Chest panel on a 390×844 phone — nine equal columns, nothing clipped.*

## Features

- **World.** Seed-based terrain with meadows, forest, snow peaks, a turquoise
  river and twelve-chunk view distance.
- **Caves.** Tunnels and rooms under the surface, checked on twenty seeds by
  `tools/check/caves.mjs`.
- **Village with interiors.** The spawn village has houses you can enter, a
  campfire, a notice board and villagers to trade with.
- **Weather.** Clear, rain and snow, with sky, fog and light changes.
- **Animals.** Birds, herd animals, fireflies at dusk, and shades that chase you
  in the dark.
- **Crafting.** Thirteen recipes on a 3×3 grid that needs a crafting table for
  the bigger items. Tools have tiers and durability.
- **Chests.** Every chest holds 27 stacks, keyed by its block position, and its
  contents are saved. A new chest still carries the starter gift.
- **Trade.** Villagers trade logs for blankets, one trade per visit.
- **Sound.** Procedural ambience and effects, started by your first click.
- **Save.** One `localStorage` key with autosave every 60 seconds; a corrupt save
  returns to the menu instead of crashing.
- **Touch controls.** A move stick, a look pad and buttons, on by default for
  coarse pointers.

## Play

1. Open the game. The title screen shows the live world, the controls and the
   menu.
2. Type a world name and a seed, or keep the default seed `36657`.
3. Click **New world**. If a save exists, **Continue** loads it instead.
4. Click the world once to capture the mouse. Press `Esc` for the pause menu.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` | Walk |
| `Shift` | Sprint |
| `Ctrl` | Sneak |
| `Space` | Jump. Double-tap for creative flight. |
| Mouse | Look |
| Left mouse | Mine or hit a mob |
| Right mouse | Place the selected block |
| `1`–`9`, wheel | Select a hotbar slot |
| `T` | Next hotbar slot |
| `E` | Inventory and crafting grid |
| `Esc` | Pause menu: Resume, Settings, Save world, Back to title |
| `Esc` in inventory | Close inventory |
| `O` | Settings |
| `M` | Mute or unmute sound |
| Touch | Left stick moves, right side looks, buttons jump, mine (hold), place, bag and gear. The small top strip picks a hotbar slot. |

### Touch

Phones and tablets show a left move stick, a right look pad, a top hotbar strip
and buttons for jump, mine (hold), place, inventory and settings. Turn them on
for any device in Settings under **Touch controls**. Automatic on coarse
pointers.

### Gamepad

Standard mapping: left stick moves, right stick looks, `A`/Cross jumps, `RT`
mines, `LT` places, `Y`/Triangle opens the inventory, `Start` opens settings.

## Quality presets

- **Potato**: 60% render scale, no shadows, short view distance. Best for weak
  laptops and software WebGL.
- **Low**: 85% scale, one shadow cascade.
- **High**: full scale, two cascades, bloom and god rays.
- **Ultra**: three cascades, SSAO, the longest view distance.

The game picks a starting preset from the GPU. You can change it at any time.
Settings also sets render distance (4 to 12 chunks), field of view, mouse speed,
volume and touch controls. The panel shows live frame time and drawn and
visible chunk counts next to the distance slider.

## Shader packs

- **Stylized**: the default painted look.
- **Painterly**: softer colour and brush-like contrast.
- **Flat / Vibrant**: clean colour blocks and strong saturation.
- **Retro / Pixel**: limited colour steps and a pixel look.

## Items, crafting and tools

Mining fills your 36-slot inventory. Dropped items fall, bob and are picked up
when you walk over them. Tools have tiers and durability. The crafting grid has
13 recipes: planks, sticks, a crafting table, torches, a chest, and wooden and
stone picks, axes, shovels and swords.

## Mobs

- **Birds** glide above water and open ground.
- **Herd animals** wander in small groups and run from you.
- **Fireflies** swarm at dusk and night.
- **Shades** spawn in the dark, chase you and can be defeated with a blade.

## World features

Seven deterministic structure types appear from the seed: blossom houses,
blossom villages, watchtowers, shrines, seaside ruins, terrace ruins and
bridges. The default seed 36657 starts you beside a blossom village.

## Saving

A fresh domain starts with no save. The title screen shows **Continue** only when
a readable save exists. The world save is one `localStorage` key,
`voxelfall:world:v2`, with a version number and a size readout. It holds the
world name and seed, player position and look, time of day, hotbar and
inventory, changed blocks, and each animal's kind and position. Settings use
their own `localStorage` key.

The game autosaves every 60 seconds. It also saves when the tab is hidden, after
block changes, from **Save world** in the pause menu, and when you go **Back to
title**. A corrupt save returns to the menu instead of crashing.

## Browser requirements

- A browser with **WebGL2** enabled.
- A keyboard and mouse, a touch screen or a standard gamepad.
- `localStorage` for saving. The game still runs if storage is blocked, but
  progress will not persist.
- Audio starts after your first click or tap, because browsers block sound before
  a user gesture.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL that Vite prints. To make a production build:

```bash
npm run build
npm run preview
```

## Licence

- **Code:** MIT, copyright (c) 2026 Cudic. The full text is in [LICENSE](LICENSE).
- **Block art:** Pixel Perfection Fidelity by XSSheep, CC BY 4.0. The MIT licence
  does not cover the art; see [NOTICE.md](NOTICE.md) and the credit below.

Everything else — terrain, structures, mobs, particles, audio, the interface and
the Handcrafted atlas — is generated or drawn for this project.

## Repo topics to set on GitHub

`voxel` · `minecraft-like` · `threejs` · `webgl2` · `typescript` ·
`browser-game` · `procedural-generation` · `sandbox` · `vite`

## Art credits

**Pixel Perfection Fidelity** by **XSSheep** is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Original pack: <https://modrinth.com/resourcepack/pixel-perfection-fidelity>.

VOXELFALL ships only the block tiles it uses, composited into its own 58-cell
atlas (`public/pack/pixel-perfection.png`). Changes: tiles were cropped to 16x16,
animated strips use their first frame, grass sides were composited with their
grass overlay, wildflowers combine `short_grass` and `poppy`, every variant was
matched to its family's mean brightness, and the tiles were re-packed into the
VOXELFALL atlas layout. Grass tops and oak leaves stay grey, as the pack ships
them: the game colours them by biome at run time, the same way the pack's own
game does. No Mojang or Minecraft jar content is included; every file here comes
from that pack under CC BY 4.0.

The **Handcrafted** option in Settings uses the code-drawn atlas in
`src/art/atlas.ts` instead.

## Credits

Terrain, structures, mobs, particles and audio are generated procedurally in
code, and VOXELFALL uses Three.js for rendering. The pixel icons, interface and
Handcrafted atlas are made for this project. No Minecraft or Mojang texture,
logo, sound or UI asset is included.
