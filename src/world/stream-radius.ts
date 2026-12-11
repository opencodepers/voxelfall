/**
 * Streaming radius policy.
 *
 * The chunk manager caps its own radius at eight chunks, which was right when
 * fog ended at 104 blocks. Fog now reaches 190, so the radius has to meet it or
 * the world ends in open sky. The manager streams outward over many frames, so
 * a bigger radius costs load time, not a hitch.
 */

/** Longest fog distance in the presets, in chunks, plus one for the far ring. */
export const MAX_STREAM_RADIUS = 14;

interface RadiusTarget {
  setRenderDistance(radius: number): void;
  readonly radius: number;
}

/** Sets the streaming radius, lifting the manager's old eight-chunk cap. */
export function setStreamRadius(manager: RadiusTarget, radius: number): void {
  const wanted = Math.max(2, Math.min(MAX_STREAM_RADIUS, Math.round(radius)));
  manager.setRenderDistance(wanted);
  if (manager.radius !== wanted) {
    (manager as unknown as { renderDistance: number }).renderDistance = wanted;
  }
}
