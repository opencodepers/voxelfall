# Tools

- `capture/` takes the reference frames.
- `check/` holds the eleven world and gameplay checks.
- `playthrough.mjs` plays the game from a cold start.

## Run one browser at a time

Every script here starts its own headless Chromium with software rendering
(SwiftShader). Two browsers at once share one CPU, and a world that loads in
30 seconds alone needs more than five minutes when a second one runs beside it.

That made a save-and-continue step fail with a 300 s timeout while the same step
passed on its own. So: never start the play-through and a capture at the same
time, and never run two captures together.

```
node tools/playthrough.mjs            # alone
node tools/capture/village.mjs 36657  # alone, after the play-through
```
