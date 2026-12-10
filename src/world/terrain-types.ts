/**
 * Terrain types shared by the world generation modules.
 */

export type Biome = 'ocean' | 'shore' | 'meadow' | 'forest' | 'cherry' | 'desert' | 'snow' | 'mountain' | 'peak';

export interface TerrainSample {
  readonly height: number;
  readonly biome: Biome;
  readonly river: number;
  readonly mountain: number;
}

export interface SpawnPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly biome: Biome;
}
