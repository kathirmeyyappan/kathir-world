# Filming

`npm run film -- <scene>` films a scene: a script in `packages/client/film/scenes/` that seats
actors in the world, moves them, puts the camera and takes shots. For video, decide
[what drives the cut](#what-drives-the-cut) before scripting. By default, stills are shot at
1x pixels (1600 × 900, each doubled to 3200 × 1800 as a Retina screen shows it), with nothing drawn
over the world, left in `packages/client/film/out/<scene>/` (not committed).

```bash
npm run film -- krusty-krab                           # film/scenes/krusty-krab.ts
npm run film -- krusty-krab --size 800x450 --scale 1  # a quick look at the framing
npm run film -- krusty-krab --day tundra              # the same scene on a tundra day
npm run film -- war --day grassland --hour night      # or at night
```

`--day` holds any scene in a scenery (a day by name, at `--hour day` unless it's `night`) and
writes its shots to `film/out/<scene>-<day>-<hour>/`, so a scene filmed in each scenery keeps them
all; a scene that sets a scenery of its own (`places`, `tour`, `scenery`) goes by its own. `--port`
is Vite's, for two films at once. Don't edit anything under `packages/client` while one runs: Vite
reloads the page, which ends the take.

## What drives the cut

Read the brief for the effect Kathir wants. Separate where the video will play from what
sets its pace. A vertical skit and a music edit can share a screen and need very different
shots. Consider the same kart jump three ways.

| Project | What sets the timing | How to shoot the jump |
| --- | --- | --- |
| [Music-led Instagram edit](#cutting-to-music) | The groove, vocal phrasing and visual energy | Start alongside the kart in motion. Time the trick or the landing to the accent that feels strongest. |
| Comedy skit | Setup, expectation, pause and reaction | Show the driver's confidence, let the kart miss the ramp and hold on the passenger's face until the joke lands. Try the pause a few frames longer and shorter. |
| Narrative film | What the audience knows, whose perspective matters and what changes | Establish the gap and the pursuer. Keep travel direction clear across angles. Reveal whether the pursuer made it when the driver looks back. |

For a performance-led scene, try a pass with just dialogue, action and room sound. Check
that eyelines connect, lines can be heard and reactions have time to register. For a hybrid,
decide by sequence. A trailer might hold through a spoken setup, then let the track take
over for a chase. Choose the format for the destination and the timing for the scene.

## How it works

`film/film.ts` starts Vite and opens the game offline (`?offline`, the Room hosted in the page) in
headless Chromium. Four things make every frame as good as the game can draw it:

- **Pixels pinned at 1x** (`world.pixels` in localStorage, `render/Picture.ts`). Left on auto,
  software GL falls behind and auto backs off to 2.5 or 3, which is why screenshots taken the
  ordinary way are soft.
- **A stopped clock** (`film/clock.ts`). Time stands still between the script's steps: each step
  runs every timer due in it (the Room's ticks among them) and draws one frame, so the world runs
  exactly the time the script says however slowly the machine draws.
- **Nothing floating about** (`?film`: the room has no pickups and no cubes), so nothing strays into
  a shot, and **the dead lie** until the script takes them away (`Actor.leave`, which draws the poof
  and leaves the body's heart, as in the game), so no body goes in the middle of a shot unasked.
- **Settling before capture.** `take.shoot()` settles by default. Video needs an explicit
  [check before recording](#before-recording), as does a still taken with `{ now: true }`.

In the page, `src/film/Director.ts` (`window.__film`, dev builds, offline only) seats the actors
(`LocalConnection.seat`, as bots, so they stand where they're put in the look they're given),
sends their keys every tick, and hands the game a camera of its own (`Game.direct`). While the film
has the camera, the player's own body ("camera", the crew) and its hands aren't drawn, and the
world streams in round the camera.

## Writing a scene

A scene's default export is played on a `Take` (`film/take.ts`):

`film/scenes/krusty-krab.ts` is one to start from: Patrick ordering from Squidward under the menu, two at a
table behind them, and Mr. Krabs talking with SpongeBob in the corner.

- **Places.** World metres, yaw 0 facing +z. Place things in a landmark's own frame from its
  constants in `@world/shared` (`KRUSTY_KRAB_PLACEMENT`, `PINEAPPLE_PLACEMENT`, the profiles'
  boxes for where its tables and counters are), never coordinates read off a screenshot.
  `on(x, z, up, under)` is the ground there, on top of the highest thing under `under` metres
  (pass the ceiling's height indoors, or it finds the roof); `ahead(spot, yaw, metres, right)`
  walks out from a spot.
- **Actors.** `take.cast(name, { avatar, color }, feet, facing)` gives an `Actor`. Its look is fixed
  for the take, and any look on foot works. A body with nothing in its hands turns only the way it
  walks, so `cast` and `face` walk it one tick that way: leave it a step of room (a few tenths of a
  metre) the way it's to face, or it says it couldn't turn. `face`, `walk`, `stop`, `walkTo`, `jump` (`jump(true)`, a short hop), `tap` (one
  tick of an action: `pound`, `tongue`, `strike`...), `hold` (keys and actions held: `run`,
  `crouch`, `shoot`), `say` (a chat line, or a command: `/flamethrower`, `/kart`), `where`.
  To place a group without advancing the clock between actors, use `take.place(name, look, feet, yaw)`.
  For a rolling start, `window.__film.drive(id, feet, yaw, speed)` seats an actor in a kart.
- **Camera.** `{ from, at }` (each a spot, `{ actor, up }`, an actor's eyes, or `{ between, up }`,
  halfway between two actors') or `{ follow, back, up, right, at }` (behind an actor as it faces,
  or with `facing` behind it along that yaw, so the camera keeps its side of an actor that
  turns), each with `fov` in degrees
  (the game's own is about 65; 35 to 45 is a portrait lens, 50 to 60 a wide one) and `sight`, the
  metres it sees as far as the eye sees `SIGHT` (as far as a scope, `SCOPED_SIGHT`, for a landmark
  across the world). `null` hands it back to the player.
- **Time.** `take.wait(seconds)` runs the world on. Settling runs it on too, a second or more, so
  to catch motion (a stride, a jump) `take.settle()` first, set it going, `wait` to the moment and
  `shoot(name, { now: true })`. Standing bodies idle, and one breath in four a head glances
  aside: if someone is caught looking away, wait a second longer.

- **Panoramas.** `take.pan(name, { from, at, fov }, { shots, apart })` takes `shots` level frames
  from one spot, `apart` degrees of yaw from one to the next and centred on `at`, with the clock
  held so nothing moves between them, and lays them round a cylinder (`film/panorama.py`, numpy
  and Pillow): `shots × apart` degrees across, 200 by default. The camera knows exactly where each
  frame looks, so nothing is matched and no seam shows.
- **Video.** `take.roll(name, seconds, frame)` steps the world a frame at a time, calling `frame`
  with the seconds in before each (to drive the actors and move the camera, so a cut is a change of
  camera between two frames), and joins the frames into `<name>.mp4` with ffmpeg at 30 fps
  by default. Pass `{ fps: 60 }` as the fourth argument to draw and encode 60 frames per second
  at normal speed. Film at 1x (`--size 1920x1080 --scale 1`); `race-clip` is one. What the room said happened
  meanwhile (shots, hits, kills, a pound, a spray starting and stopping, a corpse's poof, each with
  where its players were and where the camera stood) goes in `<name>.json`. `take.scope(true)` draws a sniper's
  scope over the view until `take.scope(false)`, for a shot down one, and `take.black(true)` cuts
  to black. With `{ speed }` (a number, or a function of the world's seconds in) each frame is that
  share of a frame of the world, so 0.3 gives slow motion at the chosen output frame rate.
  Each event in the JSON carries the `frame` it fell in, for cutting to.
  `take.size(width, height)` changes the picture's shape between rolls (a strip across a face, say),
  and `alongRoad(road, lengths)` (`film/road.ts`) follows a road through the lengths of its middle
  named, which is how one strand of a split is driven. `duo` is one: every shot a roll of its own,
  upright (`--size 1080x1920 --scale 1`), for cutting together outside the harness, its action
  shots filmed at `DENSE` frames to the second of the world (a `speed` of 30 over it), so a cut
  can run them slow or fast with a frame of the world for each of its own. What cuts them to a
  song is beside the harness in `film/duo-edit/`: `shoot.sh` films every scene, `edl.py` writes
  the list of cuts and `cut.py` renders it.
- **Edits, with sound.** `take.edit(name, { clips, music, cues })` cuts rolls together into
  `<name>.mp4` (`film/mix.py`, numpy and ffmpeg) and mixes its sound: each clip's game sounds where
  they happened, as loud as the game plays them from the camera (`near` brings them closer), the
  music from its cut's segments (`public/music`, fetched from the lobby where they're missing),
  each piece placed and faded at seconds into the cut, and any other sound file laid over as a
  cue. Set an actor's hearts first (`actor.hearts(n)`) so a kill lands when the shot wants it.
  `war` is one: every shot staged afresh, the actors let go between them.

## Before recording

**Have the background fully loaded before the first recorded frame.** The world streams around
the camera, so settle the view you'll record, even if the cast has already loaded elsewhere.

1. Set the scenery, cast and opening camera, including the final lens and `sight`. Give the game
   time to apply the staging and let fog adjust before starting timed action. See
   [the tour](../packages/client/film/scenes/tour.ts) for a moving shot.
2. Call `await take.settle({ still: true })` at that view before `take.roll()`. This redraws until
   the loader is ready and requests have been quiet for 20 frames, without advancing the clock.
   Plain `take.settle()` advances the simulation. A fixed `wait` alone can't tell you when assets
   are ready. Repeat after reopening, relocating the camera or changing scenery for a cut.
3. Rehearse the full route. Inspect the first frame, the widest view and each new skyline at
   full size. Check roofs, walls, terrain, textures and distant actors. Increasing `sight`
   reduces fog but leaves the loading radius unchanged. If something appears late, visit that
   camera position and settle it before returning to the start. If the route unloads it again,
   split the roll at a cut and settle the new view separately. Check failed asset requests
   if anything stays missing. Reshoot and check the moving footage.

For a camera function of elapsed seconds, use the same starting view for loading and filming.
Keep one-time actions out of `cameraAt` so rehearsing the view can't trigger them twice.

```ts
await take.camera(cameraAt(0));
await take.settle({ still: true });
await take.roll('pass', 2, (t) => take.camera(cameraAt(t)), { fps: 60 });
```

## Choreography

Pass a list of cues to `take.roll` for a scripted shot. For example, slide alongside a runner,
then cut to a rising camera when the gun fires.

```ts
import { crane, smooth, track } from '../moves';

const side = track({ follow: runner.id, back: [3, -3], right: 8, up: 0, fov: 48 });
const rise = crane({ from: corner, rise: 4, at: { actor: runner.id } });
await take.camera(side(0));
await take.settle();
await take.roll('chase', 2, [
  { at: 0, run: () => runner.hold({ my: 1, actions: ['run'] }) },
  { at: 0, move: side, duration: 1.5, ease: smooth },
  { at: 0.8, run: () => shooter.tap({ actions: ['shoot'] }) },
  { on: (e) => e.t === 'shot' && e.id === shooter.id, move: rise, duration: 0.7 },
]);
```

- Times are world seconds, even during speed ramps. Each cue runs once, on the first frame at
  or past its time or after the first matching room event. Ties go in list order. A move takes
  over from the current one and holds its last view. Use actions that leave the clock alone
  (`hold`, `tap`, `jump`, `say`). For continuous steering or aiming keep the frame callback.
- A move takes progress from 0 to 1 and returns a camera. `track` rides with an actor,
  `orbit` circles a centre by yaw in radians, `dolly` goes from one spot to another, `crane`
  lifts by metres and `whipPan` swings between two yaws from one spot. A curve (like `back`
  above) takes a constant, a pair of endpoints or a function of progress. For longer moves,
  `spline(rows, frame)` interpolates camera parameters between keyframes. Put the frame number
  first in each row, then the parameters in the same order throughout. See `film/moves.ts`.
- FOV is vertical. To keep two people side by side across formats, use e.g.
  `fov: take.horizontalFov(48)` for 48 degrees across. Recompute after `take.size`.

## Cutting to music

For a music-led Instagram Reel, scout vertically (`--size 360x640 --scale 1`) and shoot native
`--size 1080x1920 --scale 1` with `{ fps: 60 }` unless the brief calls for another format.
Use [Trailer 2](#trailer-2) as a worked example. Choose the beats and choreography afresh for
each song.

### Plan the rhythm

Listen to the trimmed track before looking at a timeline. Tap the pulse, then listen again
for what catches your ear. A vocal pickup might carry one phrase, a drum pattern the next.
Mark where you feel a change coming and where it actually lands. Repetition lets the viewer
anticipate a switch. Holding through an expected cut can make the next reveal hit harder.

- **Tempo and pulse.** BPM gives the spacing. Anchor the grid to a beat you hear and check
  it against the recording across the phrase. Regular cuts can give a run weight and drive.
  Try half-time if the action needs room, or smaller subdivisions for a flurry of moves.
  Going from cuts on every quarter note to every eighth doubles the cut rate. That alone
  doesn’t create syncopation.
- **Syncopation.** Give a weaker beat or offbeat more visual weight than the strong beat
  the viewer expects. Try switching on the “and” of four with a vocal pickup and holding
  through one. The drums can keep the pulse clear even if the first cut is offbeat.
  Listen for swing or a laid-back delivery before snapping a syllable to the grid.
- **Spectrogram.** Use it to locate a sound you've chosen by ear. Time runs across, frequency
  runs up and brightness shows energy. A kick can have a sharp attack followed by a long
  low tail. Several bright patches can belong to one hit. Loop the passage to find the
  onset and decide whether the attack, swell or release suits the picture.

**Compare timings on the same footage.** Try cutting to a landing on the kick. Then try
cutting on the pickup so the viewer sees the fall and the feet hit on the kick. A third
option is to stay in the wide shot and let the impact carry the beat. Watch the whole
phrase at normal speed without effects. Which version builds anticipation, makes the
action easiest to follow and gives the strongest accent enough contrast to stand out?
Record a little extra on either side so you can try these variations.

For a steady tempo, beat zero is a chosen downbeat in the trimmed audio. Calculate each
frame as `round(fps * (downbeatSeconds + beatIndex * 60 / bpm))` to avoid cumulative
rounding drift. If the tempo moves, mark the beats from the performance.

### Carry motion across cuts

- **Open with a readable silhouette.** For an ensemble, space the cast far enough apart to
  see between them on a low, moving angle. Check the far side of the circle too. Hold the
  lighting through the move (`take.scenery('grassland', 'night')` for a night sky). Vary
  scenery, weather and light deliberately across cuts.
- **Make the runner feel continuous.** Plan one camera path across the whole sequence. Each
  new actor picks up the next part of the path. Match screen position, apparent height,
  direction and stride across the seam. Scale follow distance by the actor's eye height.
  Disable flashes and compare the last outgoing frame with the first incoming one.
- **Give a wide move a destination.** Pull back when something worth seeing enters the frame.
  In Trailer 2 the camera follows the dragon through open sky, closes on its head and cuts to
  Wario already airborne, his face in the same spot. Keep the sweep smooth through
  the turn. Keep the terrace and bright roads out of the way.
- **Show the result.** Start a ground pound already in the air. Time contact to the accent,
  widen to show who gets hit and hold through the reaction. For racing, stagger the pack,
  get alongside a drift, swing past the side tricks at the ramp crest and let the camera
  fall behind as the drivers land and drive away.

### Finish and review

Use a brief flash on a major switch or a few frames of shake, blur or high contrast at contact.
Let the effect decay fast enough to see the landing. Watch once muted for framing, pop-in and
motion continuity, then at phone size with sound for timing. Check the actual encoded MP4.

When the edit calls for the [animated end card](#end-card), bring it in on the closing cue.
Let the music continue under the readable logo and fade smoothly to silence. Check that Elizabeth
keeps walking. Deliver a playable H.264/AAC MP4 (`yuv420p`, fast start), clearly labelled for posting.

## Trailer 2

Film at 1080×1920 and 60 fps. The edit needs FFmpeg, NumPy, OpenCV (`opencv-python`) and
a local copy of Big Dawgs. It starts the song at 20.14 seconds and adds the animated end card.

The [cut](../packages/client/film/trailer2/cut.py) runs 26.2 seconds. On this track the
quarter-note switches make the runners feel like one continuous stride. At 90 BPM and
60 fps each lasts 40 frames. The contrast gives the dragon sweep room to unfold while
the beat keeps going. Frame numbers start at zero in the edit, after trimming the song.

| Frame | What to look for |
| ---: | --- |
| 308 | The low orbit gives way to eight runners, 40 frames each. |
| 628 | The dragon gets four beats for a single camera move. |
| 788 | The face match starts the ground pound. Contact lands at 858, leaving 90 frames for the aftermath. |
| 948 | Two beats of bridge combat bring back the pulse. The race cuts every beat from 1028. |
| 1148 | The ramp and drive-off play through several beats. The music starts fading at 1320. |
| 1350 | The walking end card fades in over the drive-off and holds through frame 1571. |

```sh
npm run film -- trailer2 --size 1080x1920 --scale 1
python3 packages/client/film/trailer2/cut.py /path/to/Big-Dawgs.mp3
python3 packages/client/scripts/gallery.py clip trailer2 packages/client/film/out/trailer2/trailer2.mp4 --still 20.1 --keep-source
```

To reshoot part of the edit, prefix the film command with `SHOTS=dragon,pound` or another
subset of `opening,run,dragon,pound,bridge,race,ramp`. The gallery command keeps the finished
MP4 and portrait poster at full size and crops the two landscape thumbnails.

## End card

`packages/client/film/outro.sh outro.mp4` makes the four-second silent end card at 1080×1920,
60 fps. Pass width and height after the filename for another size. It loops the site's
`elizabeth-walk.gif` at integer scale and downsamples `wordmark.png` (the URL in VT323, the
credit in Press Start 2P and the site's Modal logo, at 4× for 1080). Keep this lossless RGB
master for editing and convert to yuv420p on the final export.

## Filming as an agent

When Kathir asks for a scene, a skit, a music edit or a set of stills:

1. **Treatment.** Write the shot list in the chat: who is in it (their looks), where, what
   happens, and each shot (what's in frame, from where, how wide). Get his yes before filming.
   Say [what drives the cut](#what-drives-the-cut). For a music edit, include the audio window
   and key accents. For a skit or film, identify the setup, reaction or reveal to protect.
2. **Scout.** Find each spot from the content (the landmark's constants, `on`), [load the view](#before-recording)
   and film a small pass in the final aspect ratio. When which way someone faces is
   in doubt, a shot from straight above settles it.
3. **Look at every shot.** Read each PNG: is everyone in frame, facing the right way, unhidden by
   a wall, a fence or each other, nobody cut off at the edge, nothing stray (a floating pickup) in
   frame? A three-quarter view of each face reads better than a profile. Move the camera or the
   actors and film again until it's right.
4. **Final.** Film at full size and send him the shots or a downloadable edit. For a scene
   worth keeping, commit the script and any cut instructions so it can be filmed again after
   the world changes. Keep the footage out of git.

A frame at full size takes about 0.15 s on a cloud container's four cores, and a take's first
settle (the world loading) a minute or two; a small pass is a couple of minutes, a full-size one a
few.

## What it can't do yet

- **Sound of what isn't sent.** Footsteps, jumps and a kart's engine are the client's own and
  aren't in a roll's events; lay them as cues.
- **Online.** Only offline: the stopped clock has to hold the Room too.
- **Thinking actors.** Actors are puppets; the Modal bots don't play in films.
