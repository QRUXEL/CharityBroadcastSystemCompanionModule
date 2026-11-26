# CharityBroadcastSystemCompanionModule

A [Bitfocus Companion](https://bitfocus.io/companion) module (`qruxel-cbs`) for **CharityBroadcastSystem** (Streamhjälpen):
live totals, popups and moderation, trains & timers, goals, votes and the studio — on Stream Deck keys
drawn with Companion 5's layered buttons.

Requires **Companion 5.0+** (`@companion-module/base` 2.1).

![Presets](docs/presets.png)

<details><summary>The same keys in other states: offline, popups paused, an urgent alert, an achieved goal, a train ready to start</summary>

![Presets, other states](docs/presets-alt.png)

</details>

The previews are drawn by Companion's own renderer from the module's real presets.

## What it does

- **Live over WebSockets**: the module joins the same Socket.IO room as the overlays, so keys change the
  moment a donation lands, a timer is extended or a vote moves.
- **Presets built from the production**: every countdown, train, counter, lowest-unique competition, raffle,
  goal, vote and blackboard spell gets its own keys. Each key carries feedback-based local variables, so it shows
  its own item without using up a numbered slot. The presets refresh by themselves when items are added in the admin.
- **Companion 5 graphics**: goal rings (gauges) that fill orange → gold → green, progress bars, colour by type,
  clocks that blink red in the last 30 seconds, a pulsing strip while donations are held. _Test donation_ and
  _frame mood_ keys are template groups.
- **Composite elements** for your own layouts: _CBS: Stat tile_, _CBS: Goal ring_, _CBS: Progress bar_.
- **Safe by design**: skip, release-all, stop and raffle draw need a 1 s hold.

See [companion/HELP.md](companion/HELP.md) for the setup, presets, variables and actions.

## Server side

When admin sign-in is on (`ADMIN_AUTH=true`), set `COMPANION_TOKEN` on the internal server and paste the
same value into the module. See `docs/COMPANION.md` in the CharityBroadcastSystem repository.

## Development

```bash
npm install
npm run build      # tsc → dist/
npm test           # build + unit tests (formatting, state → variables, preset consistency)
npm run package    # companion-module-build → qruxel-cbs-<version>.tgz, importable in Companion
```

To try it in Companion, point Companion's _developer modules_ folder at the parent of this checkout, or
import the packaged `.tgz` under **Modules → Import module package**.

| File                                 | What                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `src/client.ts`                      | REST (bearer token, `X-Actor`) and Socket.IO; finds the live production; keeps the lists for dropdowns |
| `src/model.ts`, `src/format.ts`      | state → values ("1 234 567", "12:34", percentages)                                                     |
| `src/variables.ts`                   | variable definitions and values                                                                        |
| `src/actions.ts`, `src/feedbacks.ts` | actions and feedbacks                                                                                  |
| `src/graphics.ts`, `src/palette.ts`  | element builders shared by the presets and the composite elements                                      |
| `src/presets.ts`                     | layered presets                                                                                        |
