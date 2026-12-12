# Tools

Helper scripts that drive the built game in headless Chromium. None of them ship
in the game bundle.

- `tools/capture/` — frames and measurements (views, chest panel, screens,
  recipes, title, column probe).
- `tools/check/` — the fifteen fast checks, run together before a push.
- `tools/playthrough/` — the end-to-end play-through and its steps.

## Rules

1. **Kill stray node processes before a play-through.** A leftover capture still
   holds a `vite preview` port and a browser, and the run then fails on a step
   that is fine, for example `look did not change yaw and pitch`. Check with
   `ps -eo pid,args | awk '$2=="node"'` and kill what you did not start this
   minute.
2. **Never leave the worktree dirty at the end of a turn.** `git status
   --porcelain` and `git diff origin/main` must both be empty, apart from files
   this turn adds and commits. Test output folders (`shots/`, `.check/`) are
   scratch: delete them before you finish.
3. Run the play-through alone, at 1280×720, and let it reach the end. Do not
   stop it early and do not call a partial run green.
