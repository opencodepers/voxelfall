/**
 * VOXELFALL app entry.
 *
 * The shell builds the renderer, the world, the screens and the input. The
 * frame loop owns the per-frame update and draw order. This file only joins
 * them, and keeps the name every other module imports.
 */

import { FrameLoop } from './frame-loop';

export class VoxelApp extends FrameLoop {}
