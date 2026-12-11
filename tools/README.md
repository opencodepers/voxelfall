# Tools

- `capture/` takes the reference frames.
- `check/` holds the world and gameplay checks, one script each.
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

## Before every push

Two pushes of the app shell went out with a placeholder body, so a rule now
guards the push itself:

1. Stage the files, then run `git diff --cached --stat` and `git diff --cached`
   and read both. If a file's diff is one line, or a file lost its contents,
   stop and write the file again.
2. After the push, fetch every pushed file back from `main` and compare its size
   with the local copy. Say how many files you checked.

```
git diff --cached --stat && git diff --cached
for f in <pushed files>; do
  curl -s "https://raw.githubusercontent.com/opencodepers/voxelfall/main/$f" -o /tmp/r
  cmp -s /tmp/r "$f" && echo "same $f" || echo "DIFF $f"
done
```
