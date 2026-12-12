# Changelog

## Build 2026-12-12

### Added

- Chests are real storage: 27 stacks per chest, keyed by block position, with a
  panel in the inventory style, click and shift-click moves, contents in the
  save, and debug hooks (`openChest`, `chestAt`, `moveItem`). A new chest still
  holds the starter gift. (`28e6934`)
- Capture tools: `tools/capture/chest-panel.mjs`, `column-probe.mjs`,
  `screens.mjs`, `panels.mjs`, `recipes.mjs`, `title-shots.mjs`.
- The play-through now has six chest steps: craft, place, shift-click in, click
  one out, save, reload, and a second chest that stays empty. (`5f908e4`)

### Fixed

- Chest placement steps no longer trust `place()`: they watch the aimed cell
  with `blockAt` and report what the cell holds. (`5f908e4`, `27a269c`)
- The cheat panel read `NaN,NaN,NaN` as a chest key because the probe passed
  three numbers where a position object was expected. (`5f908e4`)
- The title menu could come up blank: it held the invisible first frame of its
  entrance animation. (`3aa5ac6`)
- Chest panel fits a phone: nine equal columns, 520 px panel on a desktop, no
  clipped column, smaller counts under 480 px. (`7460491`)
- HUD: the held-item badge no longer sits on the hint text on a desktop, and the
  stats chip no longer collides with the info card on a phone. (`27a269c`)
- Recipe list has its own scroll box: 240 px on a desktop, 120 px on a phone.
  (`37a3836`)
- Campfire plume blends normally with a capped warm colour, so it reads as
  embers instead of a cream column. (`4591e47`)
- Cave generation is wider, and the water gate is memoised per column, which cut
  reload time. (`bc7a08d`)
- Test harness runs at 1280×720; the 800×600 default let the menu footer cover
  the play button. (`dfd3a63`)

### Measured

- Play-through: 22 steps green, 288.1 s total, reloads 12.3 s and 10.1 s.
- 15 check scripts, 0 failures.
- The pale column in the dusk frame is the cream face of the `emberore` block at
  `-3,32,-61`, one block face wide (96 px at 5.35 blocks). (`7f11b75`)
