/**
 * F3 performance overlay, phase 9.
 *
 * Draws a small readout and a frame-time graph on a 2D canvas. It reads no
 * globals and holds no game state: the caller passes everything in, and only
 * calls it when the debug flag and the F3 key are both on.
 */

export interface PerfOverlayData {
  /** Mean frame time over the last second, in milliseconds. */
  readonly averageMs: number;
  /** Mean of the slowest hundredth of the last second, in milliseconds. */
  readonly low1PercentMs: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly chunks: number;
  /** Chunk columns generated and meshed around the player. */
  readonly loaded: number;
  /** Short preset label, for example "High". */
  readonly preset: string;
  /** Recent frame times, oldest first. The graph uses the last 120. */
  readonly frames: readonly number[];
}

const WIDTH = 232;
const HEIGHT = 108;
const GRAPH_PAD = 6;
const GRAPH_HEIGHT = 34;
const GRAPH_SAMPLES = 120;

function formatMs(value: number): string {
  return `${value.toFixed(1)} ms`;
}

function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  return String(Math.round(value));
}

/**
 * Draws the overlay into a 2D context, top left. The canvas is expected to be
 * at least WIDTH by HEIGHT and is cleared each call.
 */
export function drawPerfOverlay(
  context: CanvasRenderingContext2D,
  data: PerfOverlayData,
  scale = 1,
): void {
  const width = WIDTH * scale;
  const height = HEIGHT * scale;
  context.clearRect(0, 0, width, height);
  context.save();
  context.scale(scale, scale);

  context.fillStyle = 'rgba(12, 18, 24, 0.74)';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  context.lineWidth = 1;
  context.strokeRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1);

  context.font = '11px ui-monospace, monospace';
  context.textBaseline = 'top';
  context.fillStyle = 'rgba(255, 255, 255, 0.92)';
  context.fillText(`${formatMs(data.averageMs)}  1% ${formatMs(data.low1PercentMs)}`, 8, 7);
  context.fillStyle = 'rgba(255, 255, 255, 0.66)';
  context.fillText(
    `${Math.round(data.drawCalls)} draws  ${formatCount(data.triangles)} tris  ` +
      `${Math.round(data.chunks)} vis  ${Math.round(data.loaded)} loaded`,
    8,
    23,
  );
  context.fillStyle = 'rgba(255, 255, 255, 0.92)';
  context.fillText(data.preset, 8, 39);

  // Frame-time graph: one column per frame, tallest bar is the slowest frame.
  const frames = data.frames.slice(-GRAPH_SAMPLES);
  const graphTop = HEIGHT - GRAPH_HEIGHT - GRAPH_PAD;
  const graphWidth = WIDTH - GRAPH_PAD * 2;
  let peak = 16.7;
  for (const frame of frames) peak = Math.max(peak, frame);
  const step = graphWidth / GRAPH_SAMPLES;
  context.fillStyle = 'rgba(255, 255, 255, 0.10)';
  context.fillRect(GRAPH_PAD, graphTop, graphWidth, GRAPH_HEIGHT);

  for (let index = 0; index < frames.length; index += 1) {
    const value = frames[index] ?? 0;
    const barHeight = Math.max(1, Math.min(1, value / peak) * GRAPH_HEIGHT);
    const x = GRAPH_PAD + index * step;
    // Frames over 33 ms (below 30 fps) are drawn warm, so a hitch shows.
    context.fillStyle = value > 33 ? 'rgba(240, 144, 85, 0.95)' : 'rgba(168, 196, 122, 0.95)';
    context.fillRect(x, graphTop + GRAPH_HEIGHT - barHeight, Math.max(1, step - 0.5), barHeight);
  }

  context.restore();
}

/** Pixel size the overlay needs at a given scale, for canvas setup. */
export function perfOverlaySize(scale = 1): { width: number; height: number } {
  return { width: Math.ceil(WIDTH * scale), height: Math.ceil(HEIGHT * scale) };
}
