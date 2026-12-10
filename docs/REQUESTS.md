# Requests

Chronological log of build requests. Newest last.

## 2026-12-09 · Phase 1 foundation

**Asked**

- Browser voxel sandbox, working title VOXELFALL, phase 1 of a larger build.
- Locked stack: TypeScript + Vite + Three.js on WebGL2, custom shaders and post
  passes, plain DOM/CSS UI, Web Workers for generation and meshing, static build.
- Scaffold with `npm install && npm run build` passing.
- Architecture doc, style doc, shared contracts, palette, procedural atlas,
  styled shell UI, runnable stub scene.
- Original art only. No borrowed names, textures, sounds or logos.
- No deploy, no push.

**Done**

- kebab-case modules, PascalCase classes, camelCase functions.
- Contracts cover blocks, chunks, meshes, renderer, state and events.
- Atlas: 18 tiles, 48-colour palette, 2 px gutter, half-texel inset.
- Scene: 3x3 worker-generated terrain and a 16-block atlas plinth.
- UI: menu, settings placeholder, credits, loading screen, HUD.

**Open**

- Gameplay, streaming, saving, audio and transparent sorting are later phases.
