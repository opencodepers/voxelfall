# VOXELFALL

**Live game:** https://opencodepers.github.io/voxelfall/

VOXELFALL is a small voxel sandbox that runs in the browser. Walk a painted
valley, climb snow peaks, follow a turquoise river, mine blocks, craft tools,
meet wildlife and build in a cherry village.

The world, the structures and the audio are generated in code. Block art comes
from an open-source texture pack, with a code-drawn atlas you can switch to in
Settings under **Texture pack**.

## Play

1. Open the game.
2. Keep the seed or type your own.
3. Click **New world**. If a save exists, click **Continue** instead.
4. Click the world once to capture the mouse.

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
| `E` | Inventory and recipe book |
| `O` or `Esc` | Settings |
| `Esc` in inventory | Close inventory |

### Touch

Phones and tablets show a left move stick, a right look pad and buttons for
jump, mine, place, inventory and settings.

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

## Shader packs

- **Stylized**: the default painted look.
- **Painterly**: softer colour and brush-like contrast.
- **Flat / Vibrant**: clean colour blocks and strong saturation.
- **Retro / Pixel**: limited colour steps and a pixel look.

## Items, crafting and tools

Mining fills your 36-slot inventory. Dropped items fall, bob and are picked up
when you walk over them. Tools have tiers and durability. The recipe book has 14
recipes, including planks, sticks, wooden and stone tools, torches, glass, stone
bricks, fences, an iron blade and a glow lantern.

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

A fresh domain starts with no save. The game saves the seed, player position,
block edits, inventory, clock and settings in your browser. It saves on a timer, when the tab is hidden and when
you choose **Save & menu**. Settings live in `localStorage`; the world save lives
in IndexedDB. A corrupt save returns to the menu instead of crashing.

## Browser requirements

- A browser with **WebGL2** enabled.
- A keyboard and mouse, a touch screen or a standard gamepad.
- IndexedDB and `localStorage` for saving. The game still runs if storage is
  blocked, but progress will not persist.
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
