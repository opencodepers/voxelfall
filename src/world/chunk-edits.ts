/**
 * Clears a small area above the surface so the player never spawns inside a
 * tree. Wood and leaves are kept: removing only part of a tree would leave the
 * rest of its canopy hanging in the air. Built blocks are kept too, so a spawn
 * beside the village never wipes the campfire, the board or the well.
 */
export function clearSpawnIn(
  records: Records,
  edits: EditMap,
  worldX: number,
  worldZ: number,
  surfaceY: number,
  radius = 2,
  height = 4,
): void {
  const keep = new Set<number>([
    BlockIds.timber,
    BlockIds.cherrylog,
    BlockIds.canopy,
    BlockIds.cherryleaves,
    BlockIds.cactus,
    // Village life and houses: never clear a built block.
    BlockIds.planks,
    BlockIds.sandstone,
    BlockIds.glass,
    BlockIds.glowshard,
    BlockIds.torch,
    BlockIds.emberore,
    BlockIds.chest,
    BlockIds.craftingTable,
    BlockIds.bed,
    BlockIds.pillow,
    BlockIds.blanketRose,
    BlockIds.blanketSage,
    BlockIds.blanketAmber,
    BlockIds.rug,
    BlockIds.chain,
    BlockIds.chimney,
    BlockIds.pane,
    BlockIds.lantern,
    BlockIds.wheat,
  ]);
  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dy = 1; dy <= height; dy += 1) {
        const x = Math.floor(worldX + dx);
        const y = surfaceY + dy;
        const z = Math.floor(worldZ + dz);
        if (keep.has(getBlockIn(records, x, y, z))) continue;
        setBlockIn(records, edits, x, y, z, 0, false);
      }
    }
  }
}
