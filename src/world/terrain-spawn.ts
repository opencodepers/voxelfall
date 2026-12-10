/**
 * Spawn search: pick a dry shelf on open meadow with the village in view.
 */

import { SEA_LEVEL } from './blocks';
import { biomeAt, heightAt, sampleTerrain } from './terrain-height';
import { nearbyMountain, nearbyWater, treeNear } from './terrain-spawn-site';
import { findStructureSiteNear, spawnVillageSite, type StructureTerrainQuery } from './structures';
import type { Biome, SpawnPoint } from './terrain-types';

export function findSpawn(seed: number): SpawnPoint {
  const structureQuery: StructureTerrainQuery = { sample: (x, z) => sampleTerrain(seed, x, z) };
  const village = spawnVillageSite(seed, structureQuery) ?? findStructureSiteNear(seed, 0, 0, 160, structureQuery);
  let bestScore = -Infinity;
  let bestX = 8;
  let bestZ = 8;
  let bestHeight = heightAt(seed, 8, 8);
  let bestBiome = biomeAt(seed, 8, 8);

  const radius = 512;
  const step = 64;
  for (let x = -radius; x <= radius; x += step) {
    for (let z = -radius; z <= radius; z += step) {
      const sample = sampleTerrain(seed, x, z);
      if (sample.height < SEA_LEVEL + 2 || sample.height > 46) continue;
      if (sample.biome === 'ocean' || sample.biome === 'shore' || sample.biome === 'peak') continue;
      if (treeNear(seed, x, z, 2)) continue;

      let score = 0;
      if (sample.biome === 'cherry') score += 120;
      else if (sample.biome === 'forest') score += 55;
      else if (sample.biome === 'meadow') score += 35;
      else if (sample.biome === 'snow') score += 10;
      if (sample.river > 0.05) score -= 20;
      if (nearbyWater(seed, x, z)) score += 90;
      if (nearbyMountain(seed, x, z) > SEA_LEVEL + 20) score += 50;
      let low = sample.height;
      let high = sample.height;
      let sum = 0;
      for (let direction = 0; direction < 8; direction += 1) {
        const radians = (direction / 8) * Math.PI * 2;
        const neighbourHeight = heightAt(seed, x + Math.cos(radians) * 16, z + Math.sin(radians) * 16);
        low = Math.min(low, neighbourHeight);
        high = Math.max(high, neighbourHeight);
        sum += neighbourHeight;
      }
      score -= Math.max(0, high - low - 4) * 3;
      // Prefer a local rise: it gives the spawn a view over the valley.
      score += (sample.height - sum / 8) * 6;
      score -= Math.hypot(x, z) / 55;
      if (village) {
        score += Math.max(0, 160 - Math.hypot(x - village.x, z - village.z)) * 1.2;
      }

      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestZ = z;
        bestHeight = sample.height;
        bestBiome = sample.biome;
      }
    }
  }

  // Put the player just outside the guaranteed village footprint, on dry land.
  let yaw = 0;
  let villageView = false;
  if (village) {
    let villageSpawn: { x: number; z: number; height: number; biome: Biome } | null = null;
    let villageScore = -Infinity;
    for (let dx = -70; dx <= 70; dx += 3) {
      for (let dz = -70; dz <= 70; dz += 3) {
        const x = village.x + dx;
        const z = village.z + dz;
        const distance = Math.hypot(dx, dz);
        // Stand well back: 40 to 60 blocks out, so the first frame shows the
        // houses across open meadow instead of squeezing between two walls.
        if (distance < Math.max(village.radius + 18, 40) || distance > 70) continue;
        const height = heightAt(seed, x, z);
        const biome = biomeAt(seed, x, z);
        if (height <= SEA_LEVEL + 1 || biome === 'ocean' || biome === 'shore' || biome === 'peak') continue;
        let score = 100 - Math.abs(distance - 52) * 1.6;
        if (biome === 'cherry') score += 45;
        else if (biome === 'meadow') score += 36;
        else if (biome === 'forest') score += 26;
        else if (biome === 'snow') score += 4;
        else if (biome === 'mountain') score -= 30;
        score -= Math.abs(height - (SEA_LEVEL + 6)) * 0.35;
        if (nearbyWater(seed, x, z)) score += 32;
        if (nearbyMountain(seed, x, z) > SEA_LEVEL + 20) score += 34;
        // Keep the opening shot clear: no trunk or canopy on the spawn itself.
        if (treeNear(seed, x, z, 8)) continue;
        // A rough slope makes a bad footing; a flat shelf reads better.
        const slope = Math.max(
          Math.abs(height - heightAt(seed, x + 3, z)),
          Math.abs(height - heightAt(seed, x - 3, z)),
          Math.abs(height - heightAt(seed, x, z + 3)),
          Math.abs(height - heightAt(seed, x, z - 3)),
        );
        score -= slope * 2.2;
        // A hill between the player and the village hides the first impression.
        for (const step of [8, 16, 24]) {
          const t = step / Math.max(1, distance);
          const midX = x + (village.x - x) * t;
          const midZ = z + (village.z - z) * t;
          if (heightAt(seed, midX, midZ) > height + 4) score -= 18;
        }
        if (score > villageScore) {
          villageScore = score;
          villageSpawn = { x, z, height, biome };
        }
      }
    }
    if (villageSpawn) {
      bestX = villageSpawn.x;
      bestZ = villageSpawn.z;
      bestHeight = villageSpawn.height;
      bestBiome = villageSpawn.biome;
      // Look back at the village: the first frame should show a built world.
      yaw = Math.atan2(-(village.x - bestX), -(village.z - bestZ));
      villageView = true;
    }
  }

  // Face the nearest water if there is any: it opens the view toward the valley.
  let waterAngle = -1;
  let waterScore = -Infinity;
  for (let angle = 0; angle < 16; angle += 1) {
    const radians = (angle / 16) * Math.PI * 2;
    let waterDistance = 0;
    for (let distance = 6; distance <= 54; distance += 6) {
      const h = heightAt(seed, bestX + Math.cos(radians) * distance, bestZ + Math.sin(radians) * distance);
      if (h < SEA_LEVEL - 1) {
        waterDistance = distance;
        break;
      }
    }
    if (waterDistance === 0) continue;
    // Prefer water that opens toward a high ridge; it gives the best vista.
    const farHeight = heightAt(seed, bestX + Math.cos(radians) * 110, bestZ + Math.sin(radians) * 110);
    const score = -waterDistance + farHeight * 1.2 + (farHeight > SEA_LEVEL + 20 ? 40 : 0);
    if (score > waterScore) {
      waterScore = score;
      waterAngle = angle;
    }
  }

  if (villageView) {
    // Keep the village in the opening shot.
  } else if (waterAngle >= 0) {
    const radians = (waterAngle / 16) * Math.PI * 2;
    yaw = Math.atan2(-Math.cos(radians), -Math.sin(radians));
  } else {
    let highest = 0;
    for (let angle = 0; angle < 12; angle += 1) {
      const radians = (angle / 12) * Math.PI * 2;
      const h = heightAt(seed, bestX + Math.cos(radians) * 110, bestZ + Math.sin(radians) * 110);
      if (h > highest) {
        highest = h;
        yaw = Math.atan2(-Math.cos(radians), -Math.sin(radians));
      }
    }
  }

  return {
    x: bestX + 0.5,
    y: bestHeight + 1.1,
    z: bestZ + 0.5,
    yaw,
    biome: bestBiome,
  };
}
