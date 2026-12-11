/**
 * GL draw counters for the debug hook.
 *
 * Three's own info block is reset by every render call and the composer makes
 * many calls per frame, so its triangle count only holds the last pass. These
 * patched entry points add up every draw of the frame instead.
 */

import type { FrameStats } from './debug-api';

export function installFrameCounter(chunks: () => number): () => FrameStats {
  let lastFrameAt = performance.now();
  let frameMs = 16.7;
  let drawCalls = 0;
  let triangles = 0;
  let lastCalls = 0;
  let lastTriangles = 0;

  let counting = false;
  const patch = (
    proto: { [key: string]: unknown } | undefined,
    name: string,
    trianglesFrom: (first: number, count: number) => number,
  ): void => {
    if (!proto || typeof proto[name] !== 'function') return;
    const original = proto[name] as (...args: number[]) => unknown;
    proto[name] = function patched(this: unknown, ...args: number[]): unknown {
      if (counting) {
        drawCalls += 1;
        triangles += trianglesFrom(args[1] ?? 0, args[2] ?? 0);
      }
      return original.apply(this, args);
    };
  };
  const context = (
    globalThis as unknown as {
      WebGL2RenderingContext?: { prototype: { [key: string]: unknown } };
    }
  ).WebGL2RenderingContext?.prototype;
  // drawElements(mode, count, type, offset): the count is the second argument.
  patch(context, 'drawElements', (count) => count / 3);
  patch(context, 'drawElementsInstanced', (count) => count / 3);
  // drawArrays(mode, first, count): here the count is the third argument.
  patch(context, 'drawArrays', (_first, count) => count / 3);
  patch(context, 'drawArraysInstanced', (_first, count) => count / 3);
  counting = true;

  const tick = (): void => {
    const now = performance.now();
    frameMs = now - lastFrameAt;
    lastFrameAt = now;
    lastCalls = drawCalls;
    lastTriangles = triangles;
    drawCalls = 0;
    triangles = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  return () => ({
    chunks: chunks(),
    drawCalls: Math.max(lastCalls, drawCalls),
    triangles: Math.max(lastTriangles, triangles),
    frameMs: Number(frameMs.toFixed(2)),
    fps: Number((1000 / Math.max(0.01, frameMs)).toFixed(1)),
  });
}
