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
3. Build the files you are about to push against `main`, not against your own
   folder: a file that only compiles because of an unpushed change breaks the
   Pages build.

```
git diff --cached --stat && git diff --cached
for f in <pushed files>; do
  curl -s "https://raw.githubusercontent.com/opencodepers/voxelfall/main/$f" -o /tmp/r
  cmp -s /tmp/r "$f" && echo "same $f" || echo "DIFF $f"
done
```

## The build must be green on main's tree

The Pages workflow (`.github/workflows/deploy.yml`) builds with Node 22, so this
project pins Node 22 in `.nvmrc`. Run `nvm use` before a build.

Build a clean copy of `main` with the files you mean to push, then push:

```
git worktree add /tmp/vfci origin/main
ln -s "$PWD/node_modules" /tmp/vfci/node_modules
cp <pushed files> /tmp/vfci/        # same paths
cd /tmp/vfci && npm run build        # must exit 0
```

## After every push: confirm the deploy

1. Wait for the Pages run of that commit to finish.
2. Fetch the site and read the bundle name in `index.html`. It must differ from
   the name you saw before the push.
3. If the name did not change, read the run log before doing anything else. Do
   not re-run the workflow blindly.

A push of `src/app/frame-loop.ts` failed its Build step with `Module
'"./frame-life"' has no exported member 'fireSpot'`: the file imported an export
that was never pushed. The log said so in one line, and re-running could not have
fixed it.

```
curl -s "https://api.github.com/repos/opencodepers/voxelfall/actions/runs/<id>/jobs" -o /tmp/jobs.json
# then read the annotation of the failing step
curl -s "https://api.github.com/repos/opencodepers/voxelfall/check-runs/<job id>/annotations"
curl -s "https://opencodepers.github.io/voxelfall/" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'
```
