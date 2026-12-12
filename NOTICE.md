# NOTICE

## Code

The source code of VOXELFALL is released under the **MIT License**. The full
text is in [LICENSE](LICENSE). Copyright (c) 2026 Cudic.

## Block art

The block textures are **Pixel Perfection Fidelity** by **XSSheep**, used under
the **Creative Commons Attribution 4.0 International (CC BY 4.0)** licence.

- Pack page: <https://modrinth.com/resourcepack/pixel-perfection-fidelity>
- Licence: <https://creativecommons.org/licenses/by/4.0/>

Changes made for VOXELFALL: tiles were cropped to 16x16, animated strips use
their first frame, grass sides were composited with their grass overlay,
wildflowers combine `short_grass` and `poppy`, variants were matched to their
family's mean brightness, and the tiles were re-packed into the game's own
58-cell atlas at `public/pack/pixel-perfection.png`. Grass tops and oak leaves
stay grey in the pack and are coloured by biome at run time.

The MIT licence covers the code only. It does not cover the block art, which
stays under CC BY 4.0 and keeps its attribution.

Everything else — terrain, structures, mobs, particles, audio, the interface and
the Handcrafted atlas in `src/art/atlas.ts` — is generated or drawn for this
project. No Mojang or Minecraft asset is included.
