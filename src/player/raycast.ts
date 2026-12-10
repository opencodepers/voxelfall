import type { BlockId, Vec3 } from '../contracts';

export interface RayHit {
  readonly block: Vec3;
  readonly normal: Vec3;
  readonly adjacent: Vec3;
  readonly distance: number;
}

/** Voxel DDA ray march. Returns the first targetable block. */
export function raycastVoxel(
  origin: Vec3,
  direction: Vec3,
  maxDistance: number,
  getBlock: (x: number, y: number, z: number) => BlockId,
  targetable: (id: BlockId) => boolean,
): RayHit | null {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = direction.x > 0 ? 1 : -1;
  const stepY = direction.y > 0 ? 1 : -1;
  const stepZ = direction.z > 0 ? 1 : -1;

  const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
  const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
  const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);

  let maxX =
    direction.x === 0 ? Infinity : direction.x > 0 ? (x + 1 - origin.x) * deltaX : (origin.x - x) * deltaX;
  let maxY =
    direction.y === 0 ? Infinity : direction.y > 0 ? (y + 1 - origin.y) * deltaY : (origin.y - y) * deltaY;
  let maxZ =
    direction.z === 0 ? Infinity : direction.z > 0 ? (z + 1 - origin.z) * deltaZ : (origin.z - z) * deltaZ;

  let normal: Vec3 = { x: 0, y: 0, z: 0 };
  let distance = 0;

  for (let guard = 0; guard < 256; guard += 1) {
    if (targetable(getBlock(x, y, z))) {
      return {
        block: { x, y, z },
        normal,
        adjacent: { x: x + normal.x, y: y + normal.y, z: z + normal.z },
        distance,
      };
    }

    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }

    if (distance > maxDistance) return null;
  }
  return null;
}
