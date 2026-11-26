## CharityBroadcastSystem

Live totals, popups and moderation, trains & timers, goals, votes and the studio of a
[CharityBroadcastSystem](https://github.com/qruxel-productions/charitybroadcastsystem) production (Streamhjälpen),
drawn with Companion 5's layered buttons: rings that fill up for goals, clocks that turn red in
the last 30 seconds, and keys that light up when a donation is on screen or something is held.

Needs **Companion 5.0 or later**.

### Setting up

1. **Server address**: the internal server (the admin), e.g. `http://10.8.1.10:8080`. Companion must be on a
   network the server allows (`ALLOWED_CIDRS`).
2. **Production**: its slug, e.g. `sh26`. Leave empty to follow the live production.
3. **Companion token**: only when admin sign-in is on (`ADMIN_AUTH=true`). Set `COMPANION_TOKEN` on the
   server to a long random value (`openssl rand -hex 32`) and paste the same value here. Changes then
   appear in the audit log as _Companion_. Without sign-in, the name below is used instead.

Live values arrive over WebSockets, so keys update the moment something happens.

### Presets

- **Overview**: total raised (turns green while a donation is on screen), latest donation, what's on screen,
  leaderboard position, schedule, connection.
- **Popups & moderation**: held donations (tap releases the oldest; the strip pulses while something
  waits), pause/resume popups, skip the next popup and release everything (both need a 1 s hold),
  alerts (tap acknowledges), and test donations (never counted) for 50 to 10 000 kr.
- **Trains, timers & competitions**: a group for every countdown, train, counter, lowest-unique competition
  and raffle in the production: a live tile (tap starts it when it's ready) and controls (+/−1 minute,
  +/−1, reveal, draw, show on the overlay, stop). The _Whatever is running_ slots follow the active ones.
- **Goals**: a ring per goal, coloured orange → gold → green, with time left for time-limited goals; start and
  +5 min keys.
- **Votes**: the leader and its share as a bar (tap opens/closes), and a key to show the result.
- **Studio**: photo frame moods, schedule next/end, up next, wand messages, the donation train, blackboard spells.

Per-item presets appear once the item exists in the admin (they refresh by themselves).

### Building your own keys

Every value is a variable, e.g. `$(cbs:total_fmt)`, `$(cbs:held_count)`, `$(cbs:goal_1_percent)`,
`$(cbs:event_1_time)`, `$(cbs:last_name)`. Numbers are real numbers, so they work in gauges and expressions.

For one specific item, add a **feedback-based local variable** to the key with _Trains & timers / Goals / Votes /
Donations: a value_ — e.g. a countdown's time left as `$(local:time)`.

The element list also has **CBS: Stat tile**, **CBS: Goal ring** and **CBS: Progress bar** for your own layouts.

### Actions

Pause/resume popups · release/hold/skip the oldest held or next donation · release all held · test donation ·
control a train/timer/competition (start, stop, resume, ± time, ± count, reveal/hide, show/hide on the overlay,
reset, raffle draw — the _draw_ action returns the winner's name) · goals (start, extend, cancel, achieve) ·
votes (open, close, show result) · schedule (next, start, end) · up-next text · frame moods · cast a spell ·
wand message · break the donation train · acknowledge alerts.
