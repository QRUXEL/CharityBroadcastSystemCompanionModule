## CharityBroadcastSystem

Live totals, popups and moderation, trains & timers, goals, votes and the studio of a
[CharityBroadcastSystem](https://github.com/qruxel-productions/charitybroadcastsystem) production (Streamhjälpen),
drawn with Companion 5's layered buttons: rings that fill up for goals, clocks that turn red in
the last 30 seconds, and keys that light up when a donation is on screen or something is held.

Needs **Companion 5.0 or later**.

### Setting up

1. **Server address**: the internal server (the admin), e.g. `http://10.8.1.10:8080`. Companion must be on a
   network the server allows (`ALLOWED_CIDRS`).
2. **Production**: leave empty to follow the live production (recommended), or give its slug, e.g. `streamhjalpen-2026`. A wrong slug shows as a config error that lists the real ones.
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
- **Show: templates, auctions, chess, cards & TVs**: start a new train, 8-tåget, countdown, counter, lowest-unique
  competition or raffle from a template (1 s hold), feature an auction in the studio (⭐ while featured) and the latest
  bid, chess (what the hosts should do, blinking when it's their move; undo, draw, resign), the host queue (messages
  to read on stream: tap marks the next one read, skip), donation cards on the site (show/hide, marked HIDDEN or
  PAUSED) and what each studio TV shows (chat wall, donations, top donations …).
- **Studio**: photo frame moods, schedule next/end, up next, wand messages, the donation train, blackboard spells.
- **Soundboard**: every sound in its own colour with its picture or emoji; it lights up while it plays. Stop all and
  master volume (with a level bar).
- **Soundboard by position**: one key per place on each soundboard page (row 1 column 1 … row 4 column 8). Lay them
  out like the soundboard and the deck mirrors it: each key shows and plays whatever sits in its place, and follows
  when sounds are moved, swapped or added. An empty place shows its page and number.
- **Music**: background play/pause (with the track), next/previous, event music (finish, stop, play a track or group),
  a key per playlist, and volume −/+ and mute for each layer (sound effects, event music, background music).
- **Modes**: a key per mode and moment showing its real name, icon and admin colour, lit while it's on; a press
  toggles it. To point a key at another mode, edit the key's **mode** local variable and pick the mode from the
  dropdown: the name, colour and press all follow. Keys stay on their mode when it's renamed. _Modes by position_
  (1 · 🎄 Julfest, 2 · …) use "By place" instead and follow the admin's order. _End all_ needs a 1 s hold.
- **Lighting**: every scene per room (lit while it plays), effects as toggles (smoke needs a 1 s hold), room and grand
  masters with level bars, blackout (1 s hold), smoke burst and stop all effects.
- **Overlays**: tap to put an overlay on air, tap again to take it down. The key says **PREVIEW** while it waits on the
  preview output and **● ON AIR** while it's on. _Take_ sends everything on preview to air; _Clear_ (1 s hold) is the
  panic button. A key per overlay rotation runs a round now.
- **Frames, screens & devices**: a key per guest (their media onto the frames), back to normal, release; TV brightness,
  identify and reload; the assistant's talk key (hold while speaking); the money dispenser.

Per-item presets appear once the item exists in the admin (they refresh by themselves).

### Text overlays

Quests, big messages, "now"/"up next"/"later" texts read Companion **custom variables**, so the text can be typed
before the key is pressed (Variables → Custom): `quest_title`, `quest_body`, `big_message`, `now_text`,
`up_next_text`, `later_text`. Any overlay can also be shown with your own content: the _Overlays: show_ action takes
JSON, e.g. `{"text": "$(custom:my_text)"}`, and can send it to the preview output first.

### Lighting

Lighting goes through CharityBroadcastSystem (it passes the calls on to the lighting engine), so the same server
address and token work. The server needs `LIGHTING_URL` (and `LIGHTING_TOKEN`) set; until then the lighting presets
don't appear.

### Building your own keys

Every value is a variable, e.g. `$(cbs:total_fmt)`, `$(cbs:held_count)`, `$(cbs:goal_1_percent)`,
`$(cbs:event_1_time)`, `$(cbs:last_name)`. Numbers are real numbers, so they work in gauges and expressions.

For one specific item, add a **feedback-based local variable** to the key with _Trains & timers / Goals / Votes /
Donations: a value_ — e.g. a countdown's time left as `$(local:time)`.

The element list also has **CBS: Stat tile**, **CBS: Goal ring** and **CBS: Progress bar** for your own layouts.

### Actions

Show: pause/resume popups · release/hold/skip the oldest held or next donation · release all held · test donation ·
control a train/timer/competition (start, stop, resume, ± time, ± count, reveal/hide, show/hide on the overlay,
reset, raffle draw — the _draw_ action returns the winner's name) · goals (start, extend, cancel, achieve) ·
votes (open, close, show result) · schedule (next, start, end) · up-next text · frame moods · cast a spell ·
wand message · break the donation train · acknowledge alerts.

Studio: play/stop a sound (by key or position), soundboard volume · background music play/pause/next/previous,
switch playlist, play/finish/stop event music, volume/mute per layer · start/end/toggle a mode, end all · lighting:
go to a scene, layer a scene on top, a scene's level, start/stop/toggle an effect, stop all effects, room and grand
masters, blackout, smoke · overlays: show (on air or to preview), take down, toggle, take from preview, clear,
run/stop a rotation · frames: a guest's media, back to normal, release · TVs: brightness, reload, identify ·
assistant talk key · money dispenser: drop notes, clear · soundboard and modes by position.

Show extras: start a train/timer/competition from a template · feature an auction · chess (start, undo, draw,
resign) · host queue (read, skip) · donation cards (show, hide, pause, resume) · what a TV shows.
