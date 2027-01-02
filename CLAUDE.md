# kathir world

Babylon.js multiplayer 3D playground. `packages/shared` is the pure sim + protocol + Room,
`packages/client` the Vite renderer, `packages/server` the Node host, `infra/` the Modal deploy.
`AGENTS.md` is a symlink to this file, so every agent reads the same rules: edit this one.

## Pull requests

- Anything visual gets screenshots in the PR description. Push the images to the orphan
  `screenshots` branch under `pr-<number>/` and embed each one in the description as an image,
  `![alt](https://raw.githubusercontent.com/kathirmeyyappan/world/screenshots/pr-<number>/<file>.png)`,
  so it renders inline rather than as a bare link.
  Capture them headless (Playwright with the swiftshader flags; `window.__world.debug()` and
  `setLook()` are exposed for scripting) and include a mobile shot when the HUD changes.
- Architecture diagrams live in `docs/` with their SVG-in-HTML sources in `docs/src/`. When a flow
  changes, edit the source and re-render the PNG with headless Chromium at 2x (a 1560 px viewport,
  `deviceScaleFactor: 2`, full page).

## Filming

Read [Filming](docs/filming.md) before planning shots. For video, first decide
[what drives the cut](docs/filming.md#what-drives-the-cut) from the brief. Follow the track
for a music-led Instagram edit, the performance for a skit and the story for a film.
A skit posted as a Reel still needs room for the joke.
Script the actors and camera in `packages/client/film/scenes/` and use `npm run film -- <scene>`
at 1x pixels on the stopped clock.

Before recording, [load the whole shot](docs/filming.md#before-recording). `take.roll()` starts
immediately. Settle the actual camera view and check that buildings and other background assets
are fully drawn from frame one through the widest reveal. Reshoot any visible pop-in.

## Changelog

world.kathirm.com/changelog/ is written from `changelog.csv`, at the repo's root, as the client is
built (`renderChangelog` in `packages/client/src/changelog/render.ts`, called by the `changelog`
plugin in `vite.config.ts`), so a row merged to main is on the page with that deploy and the page
is served whole. A row is `date,type,content,prs,issues`: the day as `YYYY-MM-DD`; `feature`,
`bugfix` or `tweak`; one bullet's worth of words (in double quotes if it has a comma); and the pull
requests and the issues it cites, numbers with a space between, either list empty. The page lists
rows by week from its Sunday, newest first, a section to each type a week has, the rows in a
section oldest first, and the build fails on a row it can't read.

- **Ask only when it's a game change.** A change players would notice in the game may get a line:
  ask Kathir in the chat whether it does. Anything else (docs, tooling, a label, a fix to a fix)
  usually doesn't, so don't ask. Many that do get only their number added to a row that's already
  there, since one line often cites several PRs, so never add a row because a PR exists.
- **The content is Kathir's, always.** A row's content is written by him, or offered by you in the
  chat and approved by him there, and goes into the file exactly as he gave or approved it. Never
  put words of your own in `changelog.csv`, never reword his, and never add or edit a row he hasn't
  asked for. No exceptions: a row not vetted by him doesn't merge.
- Append the row at the end, in the PR it describes (opened first, so its own number can be cited)
  or in the last of the PRs it cites. A row's PRs may be from days before its date.
- **A PR that resolves an issue always cites it.** Put the issue's number in the issues column of
  the row, and for each issue the PR resolves, suggest an entry in the chat (for Kathir to approve,
  as above) so it shows up on the page, even when the PR is otherwise not worth a line.

## Writing for the long run

Write each change as if the code had been designed with it in mind from the start, not patched to
fit. When a fix or a feature doesn't fit the shape of the code, reshape the code (rename, split, or
merge two mechanisms that do the same job) rather than add a special case beside it, and leave each
file you touch at least as clear as you found it. A rule does what a player would expect of it, in
as little code as does that: where it could go either way (which of two bodies a tongue catches),
it goes the way that reads as right in play (the nearer), never the way the code happens to fall
(join order). Keep one mechanism per job: before adding a second way to load, cache, register or
configure something, extend the first. Prefer a name and a type that say what a thing is over a
comment that explains a confusing one. If doing it properly is much bigger than what was asked, do
the targeted change and say what the proper one would be.

## Game modes

A room has a game mode, chosen as it's created: freeplay, which is what every room was and what
`global` always is, or a game with rules of its own (shootout and racing first; issue 493).
`docs/game-modes.md` is what each mode does, how the code is laid out for them and how much of it
is built. Read it before changing a room's rules, a command, a spawn, death and respawn, a kart's
rescue, the menu, the roster, a map or a bot, and keep it true as the modes land. Two rules come
before everything in it, and they hold for every change to the game from here on, whichever part
of it the change is in.

**Every change is weighed in every mode.** Nothing in the game is freeplay's alone any more. A
command, an item, a pickup, a kart, a look, a move, a bot, a thing on the HUD or a map, a sound, a
way to be hurt or to be put somewhere: each is met in a lobby, in a game of every mode, over a
results screen, through the ceremony after it and by a ghost, and has to be right in all of them. So before the PR, answer these
for whatever the change adds or touches, and put the answers in it:

- **When:** what it does in a lobby, in each mode's game and over its results, and whether a mode
  refuses it (a race holds its karts and keeps their drivers in them: `Rules.held`, `Rules.seated`). A new command doesn't build until every mode says whether its game allows it (its
  `CommandKind` and each game's `Allowed`, `modes/rules.ts`).
- **Ghosts:** what a ghost (a spectator, a racer who's out) can do with it, and that a ghost doing
  it changes nothing in the world and isn't heard doing it. Whatever the world does to people it
  does to the Room's `bodies`, which leaves the ghosts out, and what a ghost's own step, shot or
  click would do is stopped where each is taken (`room.ts` `advance`, `applyActions`, `use`); a new
  kind of command says whether a ghost may ask for it (`GHOST_ALLOWS`, `modes/rules.ts`). On the
  client, whatever is heard of other players is heard of the frame's `heard` (`Game.ts`), which
  leaves the ghosts out, and whatever is drawn of a player's body is seen through on a ghost
  (`seeThrough`, `render/avatars/common.ts`).
- **Points:** if it can hurt or kill, that it goes through the Room's one `damage`, which tells
  the mode of every death (`GameMode.died`), so every mode scores it and says what the death means.
- **Place:** if it puts a body somewhere (a spawn, a teleport, a respawn, a rescue), that it goes
  through the Room's own placing, where the mode has its say.
- **Bounds:** if it asks where the world ends, that it asks for the floor in play, which a mode can
  narrow (a race's track: `Rules.track`, which a kart's rescue is held to as its `Course`).
- **Sight:** if it shows where someone is (a name, a pin, a mark on a map), that it asks who may
  see them: a mode can hide opponents. It draws from the players `shownTo` the viewer, in the colour
  each comes with (`ui/sight.ts`, which asks the mode's `Rules.sees` and `Rules.side`), never from
  everyone in the snapshot.
- **Room state:** if it leaves anything in a room (things lying about, a toggle, a count), what a
  game's start and end do with it, and what becomes of it when its player leaves mid-game.
- **Both sides:** a rule the client has to agree with (what's refused, what's in bounds, who's
  seen) is one pure function in `shared` that the Room and the client both call, never written
  twice.
- **Bots:** what the bots that play make of it. A game's own bots (a race's racers, a shootout's
  fighters) and the ones
  called from chat are players like any other, and know only what they were taught: a hazard is
  something they walk or drive into, an item or a pickup something they never use, a new move or
  boost something they lose by to everyone who has it. Say what each bot that meets it does about
  it, and teach the ones it matters to in the same PR, or say in it that they're still to be
  taught (Keeping the bots up with the game, below).

Until the part of the modes a question names is built (the doc's stack says how far it has got),
answer it against what stands in its place today: `damage`, `spawnPoint` and `respawn`,
`Structures.ground`.

**Neither a pile of special cases nor a framework.** The modes share most of what they are (the
lobby, the room master, the settings tab, the countdown, results, the way back to the lobby,
refused commands, ghosts, placing bodies), and each also has a great deal that is its own. The code
can go wrong both ways: everything copied per mode, with `if racing` scattered through the Room and
the client, or a framework so general that a mode is pages of answers to questions nobody asked.
Holding the middle comes first in any change here, ahead of getting it working, and a change that
only works by leaning one way isn't done:

- Freeplay is the Room as it stands. A mode changes the game only by answering one of the
  questions the Room and the client ask it (the mode's interface, `modes/mode.ts`), and freeplay
  answers none of them, so `global` behaves as it does whatever is added.
- Shared code never names a mode. Nothing outside `modes/<mode>/` asks whether this is racing: it
  asks the question and takes the answer. Inside its own directory a mode is plain code, as much as
  it needs, and its own HUD, settings and rules stay there.
- A question is asked only where shared code owns the thing and a mode needs it to go another way.
  Where modes differ by a value (which commands, how many seconds, who's on which team) the answer
  is data both sides read; a function only where they differ by a rule.
- The list of questions is not fixed, and is never grown to dodge a refactor. When a mode or a
  feature doesn't fit it, reshape it (merge two questions, split one, change what one is asked
  about) and every mode's answers with it, in the same PR, rather than add a flag, an optional
  argument or a second path beside the first. A question no two modes answer differently any more
  is deleted.
- What the modes being built both need is shared from the start. What only one needs is written in
  that mode, and moves into the shared flow when a second needs it: nothing is built for a mode
  that isn't being built, and nothing is copied into a second one.
- When something the game already has doesn't fit (it was written for a room with no phases, no
  ghosts and one kind of death), rewrite it to fit rather than build round it, and cut what the
  rewrite leaves unused.
- The measure: a new mode should be a directory and a row in the registry, and a change to one mode
  shouldn't show outside its directory. When it does, the shared part has the wrong shape, which is
  the thing to fix, and to say in the PR.

## Formatting and type checks

CI fails on any of these, so run them before pushing:

- `npm run format` (Prettier: TS, CSS, HTML, JSON) and `ruff format modal-bots infra pr-bot` (Python).
- `npm run lint` checks formatting and bans explicit `any` and `@ts-` comments; `npm run typecheck` is
  strict `tsc`. Type the thing instead of casting around it: no `as unknown as`.
- `mypy` from the repo root is strict over `modal-bots/` and `infra/`, and `mypy pr-bot/app.py` over the PR bot. `Any` is for JSON at the wire,
  nowhere else.

## Tests

Don't overtest; the suite is already near the point of bloat. Before adding a test:

- Test behavior that would break silently and isn't covered yet. One test per behavior, and
  extend an existing test or fixture before writing a new one.
- Skip tests for copy, styling, constants, and one-line wiring; check those by running the app.
- Measurement, load, and screenshot scripts are throwaway: keep them in the scratchpad, report
  their numbers in the PR, and don't commit them.
- If a change seems to need many new tests, the change is probably too big.

## Comments

Comments are welcome; the rule is about who they're written for. Write them for someone reading
the code cold, long after the conversation or PR that produced it: say what a function, constant or
block is and why it has to be that way (`// The middle of a node and everything under it, in world
space` is the kind to keep). Don't narrate the change or answer the request that prompted it.

- No history or contrast with the old behavior: "now", "instead of", "rather than just", "no longer",
  "used to", "on purpose", "as requested". That belongs in the commit message and PR description.
- Comment what the code can't say itself: units, invariants, constraints, and the reason behind a
  non-obvious choice. Skip comments that restate the line below them.

## Client loading

Weigh performance in every change, and put the player's experience first. Loading less is only
a win where nobody can tell: a line that goes missing, a sound that comes in late enough to be
heard as late, or anything that pops in where the player is looking costs more than the kilobytes
it saved. So fetch ahead, not at the last moment: send for a thing as soon as it becomes likely
(a look's lines when it's first seen worn, the next region before it's in view), keep on the
path everyone pays what has to be there the instant it's wanted, and when a saving and a smooth
experience pull apart, take the smooth one and tell Kathir what it costs.

What a client fetches without the player asking for it, every player pays for, on a phone's
connection and memory as much as a desktop's. Joining the world today fetches about 1.25 MB of code
(gzipped), 7 MB of assets and 0.9 MB of sounds. Know which of these a change adds to, and keep
anything that can wait off the path everyone pays:

- Code is one chunk (1.15 MB gzipped), mostly the engine. A dynamic `import()` takes something out
  of it, as every look's model is (below).
- Anything heavy that stands somewhere (a model's parts, a region's meshes) registers with
  `render/Loader.ts` and arrives nearest first. What's inside a building (the pineapple's rooms,
  about 1.3 MB; a storey's pictures) is fetched only once it's wanted: within 25 m, or seen through
  an open door within 125 m, 560 m scoped, and let go again once it's 200 m off and neither seen
  nor wanted for 30 s (`render/Interiors.ts`).
- A look's files (its model, 15 to 60 KB of code on foot and 260 to 300 KB a dragon, and its
  atlases, about 100 KB on foot and 600 KB a dragon) are fetched the first time someone is seen
  wearing it, as a skin's command is pointed at or sent, or as it's picked on the home screen
  (`LOOKS` and `wantLook` in `render/avatars/index.ts`), so a look's cost is paid only by the
  clients that meet it. Until a look on foot is here the player keeps the body they had, or has none
  drawn (where that was a dragon, or for someone first seen in it), never a look they aren't
  wearing; a dragon rises and roars at once and its body fills in as it lands. A look that comes
  in colours (Yoshi's nine) has an atlas a colour, 70 to 100 KB each, and only the one it's seen
  worn in is fetched (`atlasOf`).
- A kart's files (its model's parts and pictures, about 110 KB for the Standard Kart) are fetched
  as its command is pointed at or sent, or else the first time a kart of that model is drawn
  (`wantKart` in `render/vehicles/KartMesh.ts`); every livery is the same picture painted on the
  client, and only its emblem (about 5 KB) is fetched per livery. Nothing of a kart is drawn until
  its files are here, and a fetch that fails is tried again by the next frame that wants it
  (`render/fetchOnce.ts`, as a look's is).
- Lakitu's files (his body with his rod, his hook and their picture, about 80 KB) are fetched the
  first time a driver is seen waiting on him within `SCOPED_SIGHT`, two seconds before he comes
  (`wantLakitu` in `render/lakitu/Lakitu.ts`; in a race, where that's a fifth of one, they're
  already here with the starting lights below). A rescue never waits on them: until they're here
  the kart is hoisted and set down with nobody holding it. The starting lights he hangs at a
  race's start (a part and its picture, about 75 KB) are fetched with him as he first comes to
  start one (`wantStartLights`, `render/lakitu/StartLights.ts`), five seconds before the grid is
  let go; the count never waits on them, and until they're here he isn't drawn.
- Music is streamed from the music volume (`audio/music.ts`, see Music), a piece's first
  two segments sent for as it becomes likely and the rest as it plays, a few seconds of it decoded
  at a time and let go once it has faded; nothing of it is up front, its cuts (`audio/cuts.json`)
  included, fetched with the first piece wanted, so the catalogue costs nothing however long it gets.
- A sound is fetched by everyone up front unless it's `lazy` in `SOUNDS` (`Sfx.soon`, `Sfx.want`).
  Every look's voice is lazy: an intro is fetched as it's said within earshot, and a look's jumps,
  long jumps, hurts and kills (with its death for its own player) as it's first seen worn, and its theme
  (see Music) as its player takes it or, where everyone hears it, as it's first seen worn
  (`Game.wantVoice`); a jump not here yet is the swoosh. A step in a day's cover is lazy too
  (snow's four, 19 KB), sent for as the room's day is one with a cover, a night ahead on a clock.

Fetch on demand whatever only some players will see or hear, so long as it can arrive a moment
late, and say what stands in until it arrives and if it never does (a `lazy` sound late is left
out; nothing may wait on a fetch to work). In the PR, give what a change adds up front, in files
and KB, and why it can't wait.

Flag it to Kathir, before building on it, when a change adds more than about 100 KB up front, or
when something paid by everyone grows with each thing added. That pattern is the one that gets out
of hand, and the fix is to fetch each thing the first time someone meets it, as a look's body and
voice are.

A model is only as detailed as it's seen. A rip or a Sketchfab model comes with what its own game
or scene needed, so its script simplifies it to what reads at the size and distance it's drawn
here: thin its meshes (decimate, or rebuild what doesn't thin, as `krusty-krab-model.py` does),
drop whatever is too small to see at that size, and scale its textures down to the pixels it
covers on screen. Look at it beside the source from the distances it's seen at, and give the
triangles and KB before and after in the PR.

An interior is let go past 200 m once it's been neither seen nor wanted for 30 s, well past
`SIGHT` (125 m) where it's wanted unscoped, so walking back and forth across one line can't load
and unload it over and over; coming back fetches it again from the browser's cache, through the
loader's budget, and one part is begun or let go a frame at most, so neither costs a frame.

Everything else heavy that stands somewhere streams by distance through the loader
(`render/Loader.ts`): a chunk of the ground's slab, a region's structure meshes, a model's parts
outside. Each is wanted within `REACH` (600 m) of the player, nearest first, and let go past 700 m
(`SLACK` further out, so walking back and forth across one line can't load and unload it over and
over), one a frame at most, coming back through the loader's budget as it comes back within reach:
built again from the content for a slab chunk or a region, fetched again from the browser's cache
for a model's part. 600 m is past `SCOPED_SIGHT`, so a scope never sees anything go. A landmark
drawn from a model (the pineapple, the Krusty Krab) has a shell (`render/models/Models.ts`): a mesh
of a few thousand triangles in its own colours, made at once from the shape the content already
has and kept for good, that keeps its outline against the sky wherever its parts aren't all here,
and they're drawn only once every one of them is, all at once in the shell's place, so the two
never overlap. Everything else that's too far to be loaded still stands against the sky, as the
skyline (`render/Skyline.ts`): the world's whole shape in the fog's colour, the floor's slab part
by part, the roads' risen lengths and every built piece 8 m or more some way, made from the
content with no texture, a mesh to each 960 m square (`TILE`), through the loader with a reach of
its own (`SKYLINE_REACH`, 2,400 m, about where a deck is down to a pixel; today's whole world is
4 tiles, 26,900 triangles and about 1 MB, built in about 40 ms across the loader's frames, and however big
the world grows only the tiles within that reach are kept). Each of its shapes stands 0.3 m inside
the real thing, which covers it wherever that's loaded, and anything far enough off to be let go is
all fog, the skyline's own colour, so nothing shows where one takes over from the other (the floor
too: its shader fades it, its kerb and its risen roads to the fog's colour, and the ground past
the edge to a grey haze a little lighter, which the sky takes up at the horizon,
`render/shaders.ts`, so far off the world is one dark shape lying on ground that reads as ground). A new
landmark of structures is in it with nothing to do. With its roads the world is about 1,300 m by 1,050 m, the buildings toward its east: from them
everything east of the west island is within reach, and the roads' far west (the west island, the
world's end, the lookouts) is let go and comes back as it's driven toward, as the buildings are
from out there.

The distances that decide what's fetched, drawn and let go are one system, and each is set
against the others, scoped and unscoped alike. Whenever one changes or a new one is added, audit
it against all of them for an order that would read as wrong in play (rooms fetched inside a
shell, something let go while it's still in view, a fetch and a let-go on either side of one
line, a door the scope shows clearly with nothing behind it) and say in the PR how each clash
was settled. As they stand:

| Distance | Unscoped | Scoped | What it decides |
| --- | --- | --- | --- |
| `NEAR` | 25 m | 25 m | an interior wanted whatever's in view, unless its building has a `near` of its own |
| `SIGHT`, `SCOPED_SIGHT` | 125 m | 560 m | the fog nine tenths thick (`BASE_FOG_DENSITY` and `SCOPED_FOG_SCALE` are worked out from them); an interior wanted through an open opening in view (scoped, within the scope's circle and a little round it); a footprint or a tire's track left (`Environment.marksSeen`), scoped as unscoped: a scope sees whoever is past 125 m leave none, where a track is a pixel or two wide |
| `TOY_SHOWN` (`game/toys.ts`) | 20 m | 20 m | what a toy set off shows (the foghorn's bubbles) drawn; inside `NEAR`, so its room is always there |
| `CRISP_RANGE` | 45 m | 45 m | a wall frame's picture drawn crisp rather than as a texture |
| `LET_GO`, `FORGET` | 200 m, 30 s | same | an interior let go, neither seen nor wanted for `FORGET`; past every unscoped fetch, so no line flaps |
| `HAZE.carries` (`mines/lights.ts`) | 440 m | 1,960 m | the light of the YAML Mines' name through the fog, nine tenths gone: short of `REACH` unscoped, so all that could stand before it is here to hide it; a scope past that has the skyline to hide it |
| `REACH`, `SLACK` (`Loader.ts`) | 600 m, 700 m | same | what stands somewhere (a slab chunk, a region, a model's parts) wanted, and let go; past where a scope sees, so nothing is seen go and no rooms inside a shell are seen |
| `FOGGED` (`shaders.ts`) | about 195 m | as much further as a scope sees | the ground drawn as fog alone, its own look not worked out: half again past `SIGHT`, where a pixel of it is fog to within a shade, so nothing seen changes there |
| `COVER_REACH` (`scenery/Cover.ts`) | 220 m | same | a day's cover (tundra's mounds) built, and let go `SLACK` further out: past `FOGGED`, so unscoped it comes and goes in fog; a scope sees the floor past it flat, painted as the mounds are, where 10 cm of height is a pixel or so |
| `near` (a building's own; the YAML Mines' is 160 m past their hill's reach) | 160 m | 160 m | an interior wanted whatever's in view, for one that's built rather than fetched and is driven straight into: short of `LET_GO`, so it never flaps, and far enough that a boosted kart, 8 s from the way in there, finds the cave built. The hill is drawn whole from the same line, its mouth and lights with it, and as a coarse hill past it: past `FOGGED`, so unscoped one gives way to the other in fog; a scope sees the coarse one, its arches dark |
| `sight` (an interior's own; the YAML Mines' is 60 m) | 60 m | 60 m | how far into a place dark inside anything shows through its openings; past it each is rock in shade, the colour the inside has come down to by there |
| `SKYLINE_REACH` (`Skyline.ts`) | 2,400 m | same | a tile of the skyline kept (let go `SLACK` further out): what's past `REACH` is still seen, as its outline in the fog's colour; `REACH` is twice past where the fog is whole, so the outline and the thing itself are one colour wherever one gives way to the other |

Known and accepted: an interior a scope fetched past 200 m is let go 30 s after it's last seen and
fetched again from the browser's cache if it's scoped again. `SIGHT` and `SCOPED_SIGHT`
(`sim/constants.ts`) are the one measure of how far anyone sees; anything new that reaches as far as
the eye does reads them rather than keeping its own.

## World geometry

Buildings, walls, platforms, ramps and terrain are structures: plain data listed in
`packages/shared/src/content/structures.ts`, with kinds and authoring helpers (`wall`, `ramp`,
`stairs`, `building`, `terrain`, and the round pieces `roundWall`, `spiralStairs`, `roundFloor`) in
`packages/shared/src/sim/structures.ts`. The sim collides with them through
`sim/collision.ts` (standing, walls, ceilings, line of sight) and the client draws the same list
(`render/Structures.ts`), so adding an entry is the whole job. Nothing about structures goes over the
wire: server and client both build the world from that file.

### Adding structures

- Use the helpers rather than hand-computing yaw and centres: `wall(a, b, h)` runs between two floor
  points, `ramp(low, high, h, w)` rises from `low` to `high`, `ladder(foot, y, top, yaw)` stands a
  ladder on `foot` up to `top` (see Ladders below), `stairs(bottom, top, h, w)` is solid
  steps players walk up without jumping (the camera eases over each; with `thickness` and `rail`,
  a railed flight in the air, like the staircases up to the terrace), `building({...})` is four
  walls, a doorway and a roof, and `terrain({ height })` samples a function. The round pieces:
  `roundWall` (straight segments at any base height, with gaps for doors and windows), `spiralStairs`
  (with an optional inner rail so players can't step off the inside) and `roundFloor` (gap-free rings,
  with an optional hole for a stair coming up from below, ending exactly where the stair does, and
  with `inner` only the ring outside it, for a balcony or a roof open in the middle). Write raw `{ kind: 'box', ... }` only for simple platforms
  and pillars.
- A landmark gets its own content file exporting its list (Tung Tung Tower is `content/tower.ts`,
  `TUNG_TUNG_TOWER`), with its dimensions as named constants at the top and a comment per group of
  pieces; `content/structures.ts` just spreads the landmarks together. Tung Tung Tower and Buildings
  2 to 4 (`content/buildings.ts`) are all one round keep (`content/keep.ts`): a layout of four
  floors (each one's doors and where its flight starts), stacked from the ground and turned to face
  the way in. The tower stacks all four and a building stands one of them alone (Building 2, the
  Welcome Building, the ground floor with the Spotify widget; Building 3, the Anime Building, the first
  with the anime list; each named in `BUILDING_NAMES` by its floor), so a floor is the same room in both, stair and murals alike;
  change a floor there and both follow. Building 4 stands a bare keep until it gets a structure of
  its own.
  Building 1 is SpongeBob's house (`content/pineapple.ts`), two models the client draws (see Models
  below) on a dune of sand: the pineapple outside and, behind a door you click, the rooms of the
  game inside (living room, closet, kitchen, bathroom, the bedroom upstairs, the library on top; the
  living room's side door, painted shut in the model, is dug through to the dune), joined by a stair
  of the sim's round the back of the house (out of the kitchen's back door, clear of the shell with
  rails both sides, up to a balcony at the hall's door); upstairs a corridor runs from that door
  along the bedroom and round the bathroom, walled off from the rest of the hall, the ground
  floor's closet and bathroom are copied off the bedroom, and a straight stair of solid steps
  climbs from the corridor's end through the hall's ceiling to a hole in the library's floor, open
  along the corridor and walled both sides and roofed over from where the corridor's wall meets it
  (`house_interior.py` lays it out, the sim stands its steps); high in the library's wall a round
  hatch opens onto a railed platform, with a slide curving down from it along the wall to the floor,
  as the show has them (the generator cuts the wall, builds the tube, the door, the platform and the
  slide's trough, and gives the sim the slide as ramps);
  through it a brick lobby outside the wall, where a flight winds up each way to a gallery round
  the plastered cylinder standing on the library's ceiling, with doorways into it, and inside the
  attic stair spirals up through the crown to a railed deck on top (`content/pineapple.ts` stands
  all of that from the profile, in the hollow top of the shell);
  the sim collides with boxes cut from every surface of the rooms, hidden rings for the shell,
  walls along the flat faces carved round its doors, and the path's flagstones as ramps lying with
  the dune.
  The Krusty Krab (`content/krustyKrab.ts`) stands on grounds of its own across the main disc
  from the tower, between Buildings 2 and 3, its door facing the middle: a model the client draws
  (see Models below), a barrel of timber between two arches, 36 m long, 24 m deep and 18 m tall,
  glazed along the front, with a double glass door that swings as one; inside, the dining room
  (tables and barrels to stand on, the cashier's boat) in front of the kitchen, a solid block with
  a loft on top. Its size is one rule: Squidward, standing in the boat, has the top of his head a
  third of the way up the order window. To the sim it is the boxes and wedges of its profile
  (`content/krustyKrabProfile.ts`), all hidden.
  The YAML Mines (`content/yamlMines.ts`) are a cave in a hill on the north island, not a building:
  see YAML Mines below.
  The terrace (`content/terrace.ts`) is reached from the keeps:
  the tower's sky bridge, and a staircase from each keep's roof. A piece you'll reuse (a
  staircase, a round wall) is a function returning `Structure[]` in `sim/structures.ts`.
- Coordinates are world metres, yaw 0 facing +z. The playable outline is `WORLD_OUTLINE` in
  `sim/outline.ts`, the ground (`WORLD_GROUND`, `sim/ground.ts`) that every part of the game asks
  where the floor ends, through `Structures.ground` in the sim: its parts indexed by `CHUNK` (48 m)
  square, so a question about a spot looks only at the parts near it. Its parts: the main disc (r 50 at the origin), the annex
  (r 30 at x 112) and the bridge between them (16 m wide), the four buildings' grounds (discs the
  annex's size round the main disc at 70°, 125°, 235° and 290°, the keeps' 100 m out and SpongeBob's house's further out, at 124 m, on much wider grounds, r 52, so its dune and the sand round it sits on
  the floor with room round it), the Krusty Krab's grounds between Buildings 2 and 3 (r 32 at 180°,
  100 m out, so the five sites are 55° apart), a road 20 m wide straight out from behind it, 200 m
  past its grounds, to the hub of an island at its end, the crossroads the roads beyond meet at (`KRUSTY_KRAB_ROAD`, `ROAD_PLATEAU`), the islands
  and roads out past them all (`ISLANDS`, `ROADS`, see Roads below), the four podiums
  (`PODIUM_FLOORS`, see below), and the fan
  between the buildings, a slice of the main
  disc's middle out to the keeps' from the first building's bearing round to the last's, its two
  straight sides held 10 m out, parallel to those bearings, by a strip of floor along each (`FAN_SIDES`),
  so the bridge to the tower is the only corridor and everything between the buildings is open floor. A part is a disc,
  a straight `bridge` (its ends round, or `square`: cut straight across), a `bend` (a corridor round
  an arc, its ends square), a pie-slice `sector` or a `hexagon`. A part's floor is at its `y` (0
  unless given, `topOf`), and the ground is a slab to each height its parts are at (`Ground.slabs`,
  a `Slab`): floor is floor at any height, in bounds, drawn, mapped and stood on alike, and
  whatever asks where the floor is asks for the one a body could be on (`Ground.height`, the
  highest floor over a spot; `edge` and `pushOut` with the height asked from, so a body down on a
  low floor is held off the face of a higher one beside it). A podium (`PODIUM_SITES`,
  `content/podiums.ts`) is the one kind of low floor there is: a hexagon 14 m out to its corners,
  5 m under the world's floor, standing apart off the buildings' floor with the drop all round
  it, where a game's winners are shown off (`docs/game-modes.md`, The ceremony); its blocks are
  `hidden` boxes the client draws in a look to each scenery (`render/Podiums.ts`: one mesh of
  blocks and one of the plates on their faces to each podium, through the loader, a painted
  material to each scenery made the first time it shows, a day's drawn over night's by as much as
  the day's ground shows, `Lighting.shown`, so the look turns as the ground does). The ground is a solid slab: its top the floor, its
  sides a drop to `OUTSIDE_HEIGHT` (10 m under the world's floor), the ground past the edge, all three of them solid to
  bodies and to rays (`Structures` stands bodies on it, holds a body below the floor off the drop's
  face as a wall, and stops shots and sprays on it). Nothing keeps a walker on the floor: one walks
  off the edge, falls down the drop, and for every half second (`OUT_OF_BOUNDS_SECONDS`) it stands
  on the grey ground past it (`onOutsideGround`) loses a heart, time to jetpack out, or dies there
  (an `out`, `room.ts` `outOfBounds`), its heart dropped where it lies as anywhere; the red box
  (`ui/Alert.ts`) tells a walker stood there they're out of bounds. Nothing bounds the world
  past that: a dragon or a jetpack can go as far out as it likes, over ground past the edge that
  follows the camera (`render/Environment.ts`), and a kart is fished back by Lakitu. Keep
  structures inside the outline.
  The slab is drawn a `CHUNK` at a time (`render/Floor.ts`, one mesh each, streamed in by the
  loader): its floor, and along its edge a bold kerb (`KERB_WIDTH` across inside it, `KERB_HEIGHT`
  up, its top lit) whose outer face drops to the ground past the edge, with a toe as bold along its
  foot (both rims of the drop lit grey, the kerb's top green, so the border reads from the drop
  too), `OUTSIDE_HEIGHT` (10 m) down, so where the floor ends reads from afar. Each chunk's edge is
  traced from the ground's distance to it, sampled every metre on one grid for the whole world, so
  neighbouring chunks meet without a seam and nothing about the outline reaches a shader. The ground
  past the edge is one plane under everything (`render/Environment.ts`). The grid carries on down
  the drop, each face gridded across the two axes its normal lies furthest from
  (`surfaceGridLine`, so one family of lines runs over any surface, terrain included). The floor
  ends under the kerb, so every edge in sight is real geometry rather than a shader's cut. The kerb is only drawn:
  the sim's floor is flat to the edge, and a foot sinks its 8 cm into it unseen. While the room's
  game has a track in play (`Rules.track`, see Game modes) the same shader draws whatever of the
  floor and the risen roads is off it grey, as the ground past the edge is, and a bold line of the
  grid along the track's sides, from a picture of the track made as it's set
  (`render/RoadMasks.ts`, `Environment.setTrack`: a texel to 4 m, a deck and the road under it
  apart, about 6 ms and 150 KB a track); `render/FinishLine.ts` lays the checkered line across
  its finish, and every map dulls all but the track (`MinimapFrame.track`). A dragon can fly
  down into the drop, where the floor's rim is a wall it climbs before coming back in
  (`dragon.ts`), and a walker it turns back into there, or anywhere out over the void, falls where
  it is. The camera follows it down. An island's open ground is a little uneven
  (`content/islands.ts`, `ISLAND_GROUND`): up to 0.6 m (`RISE`) of smooth noise over tens of metres,
  gone short of the floor's edge, its hub, every road laid on the floor and the YAML Mines' hill, so
  whatever is driven is level. It's the floor itself risen, a hidden `terrain` marked `floor` to each `CHUNK` square with
  any of it (140), its heights at the corners of 6 m cells (`UNEVEN_CELL`), and the floor's chunk is
  drawn to those heights in the same triangles, shaded by how it lies. To whatever asks it's bare
  floor (`isUnevenFloor`: ice, a cover and prints lie on it), and `Structures.floor(x, z)` is how
  high the floor is at a spot, uneven or not. The bots' ground map stands its nodes a metre inside the edge, and
  the circle bot, which strafes rather than following that map (it never loads it), asks the
  solids for ground as far ahead as it walks in `EDGE_REACTION` (time enough for a snapshot that
  arrives late) and tightens its ring where there's none, turning back where no ring has any and
  sliding along the edge where neither way round has.
- Size things to the player: eyes at 1.7 m, head at 2.0 m, radius 0.35 m, steps up to 0.5 m climb on
  their own, and a running jump at the standard jump power lands on tops up to about 1.9 m (make
  anything meant to stop a jump 2.1 m or taller; Sulley's 1.2 rises 1.92 m, and may get over it). Doorways at least 1.2 m wide and 2.2 m tall; ramps no steeper than about 30°;
  walls at least 0.3 m thick. That body is every look's to the structures but the smaller ones' (`buildOf`,
  `sim/avatars.ts`): Plankton, Gary and Mike are as tall and as wide as their hitbox (Plankton a little wider, for his view's sake), so they go under a
  sign or a table and right up to a wall, and a change into a bigger look is refused where it has no
  room (`ClassSpec.room`). A bigger look is no bigger to them than the standard body, so it fits wherever a player does.
- A person first comes in in `SPAWN_AREAS` (`content/regions.ts`: the middle of the main disc and
  its side facing the tower), and back from the dead (see Death and respawn) in
  `RESPAWN_AREAS` (half the time the main disc, otherwise the ground floor inside a building), each
  area by its `weight`, standing on its floor (or anything within a step of it) with headroom, so a
  building's ground floor can be a spawn point and roofs, decks and wall tops never are. Info cubes wander a ring round the middle (34 to 70 m out) at about 3 m and
  pass through structures, so tall pieces there will have cubes floating through them. To a body
  on foot each is a solid box, stood on, bumped into and bonked on like any structure
  (`Structures.placeCubes`, by the Room each tick and by the client from each snapshot; met only
  in a walker's own step, `Structures.as`, so a ghost, a rider, a kart, a dragon and every ray
  pass through it), and it holds still, bob, wander and turn, while anyone touches it
  (`stepCubes`), so it never moves into a body: one bobbing down onto a head stops on it.
- Seal what players walk on: a floor with gaps drops people through it, and a body stands wherever
  its middle is, so a hair's gap between two tops is a gap (overlap pieces that meet edge to edge,
  as the Krusty Krab's roof boards do). Give each floor a single
  hole where its stair arrives (`roundFloor`'s `hole`), and leave headroom over the flight below it:
  the hole has to cover the stretch where the stair is within about 2.7 m of the floor above.
- Terrain: keep edge heights at 0 so it meets the floor (no side walls are drawn), and keep sample
  grids modest (the default is one sample every 2 m); every sample is a vertex. Between samples it's
  two flat triangles to a cell, to the sim (`heightAt`), the drawing and the bots alike, so feet are
  on what's drawn. Given `undersides`, heights at the same samples that it starts at, it's rock with
  room under it, and there's none of it wherever the two meet, so two of them on one grid are a
  cave's floor and its roof. Terrain is a wall by how it slopes, never by its footprint: a body is
  held off the nearest of it that's too high to step onto or too low to walk under, square to the
  slope there (`collision.ts` `pushOutOfRock`), so running into a cave's side slides along it, and a
  ray meets it exactly (`entersTerrain`).
- Going below the floor: a `Hollow` (`sim/ground.ts`) is ground dug away, a convex outline and how
  deep (`WORLD_GROUND`'s are listed in `sim/outline.ts`). Inside it there's neither floor nor the
  ground past the edge, the slab is a wall to it all round, and whatever is built in it is all there
  is to stand on, so cover all of it. Whatever asks the ground where the floor is has it for
  nothing; whatever draws a flat piece of floor leaves it out with `dugOut` (`render/hollows.ts`).
  `Ground.beyond(feet)` is whether someone is on the ground past the edge, which a height alone
  can't say.
- Looks: set `material` to a pixel texture (`brick`, `wood`, `red-tile`, `flagstone`, `sand`,
  `plaster`, `steel`; each is a painter in `packages/client/src/render/structureMaterials.ts`, and a
  new one is another painter there). `color` is a flat fallback. Structures are unlit and shaded by face direction, so
  they look the same inside and out; don't reach for lights. `hidden` pieces are collided with but
  never drawn: the shape of something the client draws its own way. A day cakes their open tops
  (see Scenery, Caps), so a new look's material is made as the others are (`material`, which
  marks it `capped`).
- Coplanar faces: two faces that overlap in the same plane and point the same way z-fight, and the
  flicker shows wherever they paint different pixels. Structure textures are mapped from the world
  origin, so pieces of one look (with `worldTop` for their tops) paint identical pixels there, which
  is what lets the helpers overlap their joints. A round wall's pieces carry their `ring`, and
  their long sides map round it by arc, so the bricks run on across the joints. Anywhere else (two looks, or tops mapped in each
  piece's frame) keep faces out of one plane: drop one piece a couple of centimetres (a door sill
  under a floor, a stair's landing step, a bridge deck under a balcony, a wall or flight under a
  floor of another look stopping inside its slab) or stand it on the other rather than beside it
  (a stair's rail posts); where pieces of a plank look have to overlap (the deck's sectors), set
  `worldTop: true` on them so their tops map alike. The same goes for anything else the client
  draws: never lay a decal, glow or second mesh exactly on a surface.
- Client cost: the renderer merges pieces with the same look in the same 48 m square into one mesh,
  so draw calls stay in the tens however many pieces there are. The world's 16,606 pieces (5,820
  drawn; the house's rooms and shell are 7,516 hidden pieces, the Krusty Krab 175, the YAML Mines 263, the islands' uneven
  ground 140 and the roads' 2,703: their risen banks, a block and a wedge to each 4 m of a graded
  climb, their decks and their boost pads) render as
  about 90 meshes (about 15 in view at once; the roads' built ramps are 12 pieces in 9 of them, a
  road's lengths of risen road are one mesh, 1,147 lengths in 20, the roads' paint one more, and its boost pads a mesh of their
  frames and a panel each, 39 pads in 64, and the floor is 342 chunks), and a raycast tries the pieces a stretch of grid cells at a
  time, so one across open floor costs a few µs, one through the Krusty Krab about 10 µs and one
  through the house about 130 µs. The sim's grid has height bands as well as cells, so a walker's
  tick pays only for the pieces at its own height (about 70 µs inside the house, 27 µs inside the
  Krusty Krab). Check both numbers in the PR when a landmark adds a lot.
  Everything heavy is streamed in through `render/Loader.ts` (see Models below).

### YAML Mines

The YAML Mines (`content/yamlMines.ts`) are a cave in a hill on the north island's far half, its
mouth of three arches facing the roads. From the mouth a throat goes down round a bend to the main
hall, 14.4 m under the floor and 18 m high; a tunnel goes out of each side of the hill at its back
(the right one from the top of a railed walk up the hall's back wall), and a way down out of the
hall doubles back under the mouth to the Deep, 24 m down.

All of it is worked out from a plan (`atMines(u, v)`, `onMinesPlan`: `u` along the hill's flat
front, `v` back into it) on one grid of 1.6 m cells (`MINES_GRID`): the hill risen in ledges inside
`HILL_FOOT` (`hillTop`), and two levels of rooms, each a `chamber`, a `tunnel` along a `way`, or a
shape of its own, saying how far in from its wall a spot is and how high its floor and roof are
there (`Room`). `rockAt` is all of that at a corner of the grid. The sim is given it as three
hidden terrains (the rock under both levels, between them, and over them), standing in the ground
dug away under it (`MINES_HOLLOW`), and the client draws the same samples, so a room is moved,
widened or added on the plan alone. Spikes grow from the roofs and by the walls (`MINES_SPIKES`,
407, seeded, longer the deeper), clear of the ways and the lounge and none hanging within 4 m of a
floor, and crystals of the minerals, all that glows in there but the lamps and screens, stand in
clusters off its floors, its walls and its roofs (`MINES_CRYSTALS`, each on the rock that's one way from a spot in the room);
a spike or a crystal off a floor is to the sim blocks one on another up the middle of it, as wide as it's drawn there (`blocksUp`). What's built in it (the timber frames, the walk, the
board over the middle arch) is structures like any other; the two signposts to the way down
(`MINES_SIGNPOSTS`) are hidden boxes that the client draws (`signposts.ts`). It's all worked out as the module loads,
so keep what's done to a spot of the grid cheap (about 110 ms in Node; time it when it changes).
`MINES_ROOMS` is each room again as a line, its floor's height along it and its size, for the maps and the
guide's floor plans to draw.
After changing the plan, walk every way through it with `stepPlayer` in a scratch script and look
for spots of the hollow with nothing under them.

The main hall is furnished (`content/yamlMinesFurniture.ts`): a lounge in the middle of a carpet (an
L of a couch across from two lawn chairs, a table between them and a television at the end, all of it
`LOUNGE.size` times life size and the chairs a little more), computers along one wall and racks along the other. `MINES_FURNITURE` is where each
piece is, the way it faces and its size, and `BULK` the boxes each kind is to the sim, hidden; what it's
drawn as is the client's (`render/mines/furniture.ts`, a kind's boxes and what its screens show, each let into its box's front with none of the box behind it, which would come through it from afar). None
of what it shows is live: the television's diagram (`render/mines/sessions.ts`) and what's scribbled
on the walls are strokes and letters drawn by code (`render/mines/pen.ts`) into one 1024² picture as
the inside is built (`render/mines/art.ts`), 5 MB with its mips, let go with it. The television has
a line typed out over it while it's looked at (`MINES_TELEVISION`), as a wall frame has.

The scribbles (`SCRIBBLES`, `render/mines/scribbles.ts`) are this repo's own code, most of it its
Modal apps' and the rest its rules' sums, and the odd creature. Each is a row, its lines of writing or
a drawing, in one of three pigments (chalk, ochre and the mineral's own colour), 74 of the 84 the
picture has cells for (a cell in its red, one in its green and one in its blue). What's written is
lines as they stand in the repo, broken to fit, never made up. `render/mines/scatter.ts`
deals 180 over the walls all through the cave, seeded, so everyone has them in the same places: each
where the rock is flat enough to have all of it, clear of the spikes and crystals, fewer the higher up, and never
two alike within 24 m. `rock.ts` cuts the walls into bands (`BAND`) so there's room for more than one
up them. How many and how big is `MANY` and `PIXEL` there. Once the cells are full a new one takes
another's row, or a bigger picture.

It's drawn by `render/mines/`, in the ground's own shader with `MINES` defined
(`Environment.hillGround`), so the hill is the scenery's ground risen, by night, by day and with a
track in play. `rock.ts` lays the rock in flat facets, each corner moved a little within the
surface it's on; `facets.ts` bakes how much daylight, lamplight (the lanterns' and the lounge's), the
crystals' light and shade reaches each corner, and says what each facet is of (`OF`), so nothing in there is
a light (`MINES_LANTERNS` are where those hang); `look.ts` paints it, rock in dark beds that nothing
shines out of but the crystals, whose colour drifts across the cave and, slowly, with time, in a swell
of light that goes from end to end of it, and what they light with them (`minesShine`). In the dark everything
fades to the cave's own air rather than the sky's (`Lighting.under`, by `minesDepth`, metres past
the nearest way in). It comes in three: from afar one coarse hill with the lights over its mouth (about 1,300 triangles in 2 meshes, let go past
`SKYLINE_REACH`), within `near` (160 m) the hill and its mouth as they are (9,600 triangles in 4 meshes),
and past a plane across each way in, the inside, an interior (19,000 triangles in 3 meshes, furniture and all, and the timber
marked as its) built from as far off and drawn only from inside or through one. Building it is about half a
second's work, a yield every few ms: 2 s of the loader's budget at 60 frames a second and 4 s at 30, so whatever
asks what's near a spot of the plan as it's built goes through `filed` (`nearby.ts`) rather than everything there
is. The inside's rock is drawn before anything else (`Engine.drawEarly`), since it hides the rest of the world. The name over the mouth
is lost in the fog as anything is, and from there on what's seen of it is its light alone, a dim green haze hung before it (`hangHaze`, `lights.ts`: a quad
that comes up as the fog takes the letters and carries `HAZE.carries` times as far, all but gone by 440 m), so the way in shows from the roads and isn't read until it's near. Its bots' map is the solids alone:
the ground they walk by doesn't cover the island, so no bot finds its way in.

### Roads

A road (`sim/roads.ts`) is a strip of floor laid through the points it's given: straight from each
to the next, and round a bend at each one between (left without a radius, the two runs just meet,
as they do in the middle of a disc). The floor under a road is flat like all the floor, so its
height is its bank, structures stood on that floor: a wedge under a stretch that climbs or drops, a
block under one that runs level up off the floor, each a `SHOULDER` in from the floor's edge so its
sides rise out of the kerb, or where the stretch is `open` (`span`) a deck `DECK` thick with
nothing under it, not even floor (a deck lays none: under it is the floor of whatever road it
goes over, or the drop), for another road to pass beneath (with `HEADROOM` clear under it, or the
road won't lay; one that climbs is as thick all along, its underside drawn sloping with its top,
and to the sim a run of short wedges, each flat underneath, never more than `STEP` thicker). A bend up off the floor is level: on a bank, or with its run `open` a deck the
same, so a road can go over others the whole sweep of a bend. A stretch of deck can split
(`split(length, Split)`): the road forks into two strands that swing `out` to either side, run on
side by side, the left one climbing and the right one dropping once they're clear of each other,
each eased up and back (`grade`), and come together again at the stretch's end, back at the road's height. Each strand is laid as
part of the road, a road of its own up on the deck at both ends (`RoadSpec.joins`); from the
fork until their inner sides part, and again into the meeting, the two are one level surface,
each `bare` along the side they share (no wall and no kerb's line there, and no line on the
maps), so which strand a kart takes is where it is across the road. Where a strand forks from
the road and comes back into it, the two are cut to meet edge to edge (`Meets`, `stripEnds`,
which the drawn road and the maps both cut by): each half of an end mitred on the line halfway
between its way and the way of what runs on from it, the road's end a V (its left half to the
left strand, its right to the right) and each strand's one line across, so their sides meet on
those lines and nothing of one lies over another's line; the dashes down the middle stop where
the road forks and start on each strand as they part (`roadsMask`); and a risen length has a wall
across an end only where that end shows (`Caps`: all of it where the road stops there, under a
deck that carries on from a bank, and none between two lengths that run on into each other), so
none stands edge-on in a surface. Two things drawn in one plane flicker wherever they differ. A bank looks one of two ways: under a padded stretch that climbs it's a ramp built
on the floor, of stone, drawn as the structures it is; anywhere else (a level stretch up off the
floor with a pad lying on it too) it's the floor itself risen,
its pieces `hidden` and marked `floor` (whatever draws or follows the floor, as a dragon's ripple
does, takes a piece so marked as more of it), and the client draws the road there in the floor's own look
(`render/RaisedGround.ts`, from the road's `raised`, `ROAD_RAISED`, a road's lengths one mesh: the grid carried on up over
what faces up with a bold green line down each side, and walls of the drop's grey face with a bold
line along their top, so a road's border reads all the way over a hill; a bend is drawn round,
whatever blocks its bank is to the sim, and a deck with its underside). A road lying on the floor
is painted on it in the same look (`render/RoadPaint.ts`, from each road's `floor` and a disc of
its width round each of its ends, so a road ends round): one mesh for all the roads, 8,600
triangles, built in 4 ms and kept for good, drawn after everything solid and writing no depth, so
each of its triangles covers the ones before it, and a pixel's slope of depth toward the eye
(`nudge`), since no two meshes in one plane come to quite the same depth; whatever lies flat on a
road within centimetres of it (a boost pad, the finish line) is nudged twice as far, or the paint
would cover it from afar. The line along both sides of every part is
painted first and then every part's surface, a line's width narrower, which covers whatever of
another part's line lies inside it: what's left of the lines is the outline of all the roads
together, sharp to the point where two of them part, and it runs on into a bank's own as the road
rises. The floor under a road is drawn as any floor is. A gap is a stretch with neither floor nor bank, to be jumped; `jump(run,
rise, across)` is one with a ramp either side, so it's jumped both ways. A boost pad is a stretch
`padded`: to the sim a sliver of its own shape lying a hair over it, four fifths of the road
across, hidden, whose surface (`boost`) boosts a kart rolling forward over it (see Surfaces and
frost, and Karts); the client draws it (`render/BoostPads.ts`, from the road's `Pad` marks, `ROAD_PADS`) as a panel let into a frame that stands proud of the
road (a road's frames one mesh, and a panel each, since a halo is thinned by how far off its own
mesh is): lanes of rainbow arrowheads pointing up a climb, or along a level stretch the way the road
runs, running that way, with a halo of their colours that swells and falls (`Engine.glow`, which the fog
thins as it thins whatever glows, so nothing far off has a halo but the YAML Mines' name). The
frame's rim is only drawn, as the floor's kerb is. A road is authored as runs, each cut into stretches (`level`, `climb`, `gap`, `span`, any of them
`padded`; one with no length takes an even share of what the others leave; `grade(length, rise)` is
a climb that eases in and out, level at both ends, as a run of 4 m lengths along an S, one slope to
the maps: each a length of deck with `'all'`, or with `'clear'`, for a climb between the floor and a
deck, those with `HEADROOM` under them, so the road is a bank only as far up as nothing could pass
beneath), and `layRoad` turns it
into its floor (square bridges and bends, for the outline), its bank with its pads (for
`content/roads.ts`), what of it is the floor risen (`raised`), its `middle` (the line it runs
along with its height, each strand of a split apart, for the bots' roads map) and its marks, each
with the height of its top (for the maps, which draw each slope as arrowheads pointing up it, each pad as a
rainbow and each deck over the road that passes under it; `content/landmarks.ts` lists them from
the highest down and the maps lay them in that order, each under the last, so a deck covers
whatever lies on the road beneath it and what lies on the deck shows on it). It throws on a road that can't be laid: stretches that don't fill their
run, a bend too tight, an end left up off the floor.

The world's roads and islands are in `sim/outline.ts` (`ROADS`, `ISLANDS`), every road 20 m across
(`ROAD_WIDTH`), room to drift a bend on: 25 roads, 10 km of them (2 km of that deck), mostly west of the buildings.
One main circuit (`CIRCUIT`) runs round the west of the world, from Building 2's grounds by the
north, northwest, west, southwest and south islands to Building 3's, closing across the floor
between the keeps: a lap of about 2.5 km. Every road but the Krusty Krab's and three short
straights with a jump is wound (`wound` in `outline.ts`): a list of `Turn`s, each a bend with where
it stands (a spot, or how far along and off the straight way between its two discs), its
radius, and the height it's level at, with the straights between easing from one height to the
next (`grade`), so no climb of it is a flat ramp; a turn can carry a boost pad round it, and a
level straight a jump, a pad or a split in its middle (`carries`). No two roads wind alike, and a
new one should be another kind again. The circuit's: two wide sweepers, low; a climb to a plateau
20 m up, held through two wide bends, and a plunge off it; six quick chicanes along a level
causeway; a double dip, 15 m, down to 3 and up to 17; a straight on the floor with a jump into a
right-angle bend and a climb round the next; a long climb to a hairpin and a flick down. A wound
road throws where a straight is too short for its climb (the steepest of a graded climb is half
again its mean, kept to 0.4), which says what to change. Inside it a web (`WEB`): the Krusty Krab's road itself,
laid over the floor the home has there for the pad on it, and carried
on west from the crossroads at its end to the west island, a spoke from the crossroads to each of
the northwest and southwest islands, and an inner ring from the north island by two small islands
to the south one. Those wind low where a deck goes over them and climb where none does: the west
road an S that rises to 7 m once the flyover is behind it, the northwest spoke an S that passes
under the high road three times, the southwest spoke three sweepers over a hill 14 m up, the
ring's roads a bend or two each. Over them go three roads up on decks, a triangle between the west
island and the ring's two small ones, each a wound road `decked`: its first straight a ramp up
from just clear of the hub of the island it leaves, its last a ramp down to the one it reaches, each a bank
only until there's `HEADROOM` under it, and deck all between, round every bend. A deck has no
floor of its own under it, so an overpass is over the roads it crosses and otherwise over the
drop. Along one long straight each splits in two, as Rainbow Road does (`SPLIT`): the strands
part, run side by side 14 m apart, the left one climbing 3.6 m and the right one dropping as far,
with a pad each, and come together again, so the two are at heights that change against each
other, and a kart off the high one's inner side at speed comes down on the low one. The flyover
(13 m up, 17 at its top) is an S over the world's long straight, the west road and the Krusty
Krab's: up from the west island beside the west road, north over it at a slant, split, over the
west road's own S; round over the crossroads' north side and the roads into it; south again over
the Krusty Krab's road, dropping, and through a kink down to the south small island. The high
road goes from the west island round to the east, splits along its straight, 13 m up, turns north
over the northwest spoke and climbs to a hairpin 22 m up, the world's highest road, and comes
down to the north small island from the northwest, the spoke winding under its loop. The skyway,
12 m up, goes from one small island to the other east of the flyover's way in, split down its
straight, its strands over the Krusty Krab's road.
Outside it (`REACHES`) a road out to a small island at each of three corners of the world: the
world's end and two lookouts. Round the east (`EAST`) goes one road, from the north island by the
east island to the south, with a way out to it from the tower, from SpongeBob's house and from
Building 4, each of those an S or a run of sweepers over hills; the south road straightens onto
the floor before Building 4's road meets it. An island (`Island`, a disc with a `hub`) is far
wider than where its roads meet: they're level right across its hub (r 22 to 44, `hubOf`, which a
wound road is wound from and to, a track's start and finish lines are measured from, and the dashes
down a road's middle stop at), and past it each goes its own way over the island's floor, on its bank or its
deck, with open ground between them, a little uneven (see World geometry). The big islands (r 85 to 100, and the crossroads' 80) are
each a site for a building to come, the small ones (the inner ring's, 65, and the ends of the
reaches, 44 to 50) places to pull off; the south lookout's stops short of the gap in its road.
`HOME_OUTLINE` is the floor without them, where people mostly are, which the info cubes
keep over. A walker can't cross a gap: the south lookout, past one, is a kart's alone, and
everywhere else is reached on foot some way round. A deck is walked like any floor, with the
drop either side of it.

Size a road to the karts (see Karts): a ramp no steeper than about 0.4 (a kart rolls up what's
within a kerb's height each quarter of its width), a gap the Standard Kart clears well short of
its top speed (`JUMP` is cleared from 16 m/s of its 20, and flat out it lands at the far ramp's
foot) with a pad on the ramp either side of it (`hop`), so a kart that rolls onto one however
slowly leaves the lip boosted, about 1.4 s in the air, time for a trick, and comes down some 20 m
past the far ramp's foot (so keep 50 m of straight road past a jump; a `kicker` is a hill as
steep with a pad up each side, flown off the same with floor under the whole flight), a bend no
tighter than about 22 m along its middle (a kart's own circle is 15 m; the high road's hairpin is
24), and where one road crosses another between islands, a deck over it (a `decked` wound road; a
bend doesn't climb, so a deck's ups and downs are on its straights, eased). A wound road's pad
lies halfway round a bend a boosted kart holds: never on a hairpin or a tight bend up on a deck,
where a boost throws it off. What passes under a deck is kept low there, with `HEADROOM` clear
over it at the least and no lip a kart could fly off up into the deck; check the room under every
deck's marks, and that no bank stands on another road's floor, in a scratch script after moving
either.
A slope's top a sixth or more steeper than what
follows is left in the air at a kart's speed (`LIFT` in `chassis.ts`), so a hill with a sharp top is
flown off and a gentle ridge, or a graded climb, isn't. After changing one, drive every road both ways
with `stepKart` in a scratch script, flat out and boosted, and check nothing is hit and no landing
costs a wrench.

### Ladders

A ladder (`sim/structures.ts` `ladder(foot, y, top, yaw, { material, width, girth, lean, hidden })`, kind
`ladder`) is a frame of two rails and rungs, `LADDER_WIDTH` across unless given a width, and
`LADDER_GIRTH` through unless given a girth (its rails drawn as stout as it; the keeps' and the
tower's are `WALL_LADDER`, half again both), climbed from either of its faces (its local ±z); to everything else it is
a thin box, and it never frosts. With a `lean` (radians from upright, `MAX_LADDER_LEAN`, 45°, at
most, further over being a ramp with rungs) its top is over toward its local +z, as a ladder stood
against a wall there leans: the climb keeps to the rails (the climber's speed
along them, the body moving over as it rises, the face it reaches for and the spot it swaps to at
its feet's height, the step over the top where the top is), the avatar leans with it, and the
drawn frame tips over; a jump is still straight up, and gravity still straight down. Where it leans
it is the wedge under its rails to everyone else (a ramp over its footprint, in the sim and the
bots' map), so a body never fits under it: lean one against something, and only the face it leans
away from is climbed. A walker holding forward (W) within
`LADDER_REACH` of a face, between the rails, facing it, takes hold (`walker.ts` `takeHold`,
`PlayerState.climb`: the piece and the face, ±1) and climbs at `CLIMB_SHARE` of its walk on W and S, nothing
pulling it down; one holding back (S) beside a ladder's top (its feet up to `OVER_TOP` under it, so
from the floor beyond a rail it tops out at), looking away, backs onto it by its far face a body's
height down it (so the first steps up don't step it straight back over), to climb down: holding up at the top steps it over onto whatever is beyond the ladder there (so
the library's ladder, against the hatch platform's rail, tops out at the rail's top and lands you
on the rail), holding down at the foot, or onto anything under the feet, steps it off, a jump is
straight up and off (hold forward on the way down to take hold again), and A or D (the `swap-left`
and `swap-right` actions; the touch SWAP button is A's) goes round to the other face by the
ladder's left or its right, where a body fits there (where it doesn't, a rail at the top say,
taking hold from that side goes through to the face with room); `climb.way` keeps which way, for
the swing. Fitting is the whole body, its width and all (`Structures.fits` with the body's
radius), and the climb itself goes only as far as the body fits, so a face under a floor is climbed
only up to the floor's underside and no swap goes through a rail standing against the ladder.
Weapons work as on the ground. The look is client-authoritative, so the client holds it within a
quarter turn of facing the ladder while climbing and turns it round with a swap (`Game.holdLook`),
the camera swinging after it; every avatar on foot squares up to the rungs, steps them with
whatever legs it has and reaches up with its free hand, points its weapon arm where the look goes,
and swings half a turn round the ladder on a swap (`render/avatars/Walker.ts`). Its limbs are placed
by how far up the ladder its feet are, never by time (`holding`): each stays on its rung while the
body climbs past it, then goes up to the rung two above, a hand and then the foot across from it,
so they run backward on the way down and hold still when it stops. Bots' map treats a
ladder as a wall.
Two ladders stand in the house (`content/pineapple.ts`): the library's, upright from the floor to
the hatch's platform, since the slide is no way up, and the bedroom's, up the end of SpongeBob's
bunk to the top bunk. A ladder a model draws, like the bunk's, is a `hidden` one stood on the
model's rails with their lean, and the rooms' boxes cut from its rails and rungs are left out
where a climber's body goes (up its face and over its top), since they were cut a cell round them.

The foghorn alarm clock by that bunk is an easter egg, and a toy (`sim/toys.ts`): something
standing in the world that a click sets off for everyone near, and that is nothing to the game, with
no state and no collision of its own. A toy is its id (`ToyId`), the box a look has to land on, its
`reach` along the look and its `rest`, the seconds from being set off until it can be again;
`content/toys.ts` lists them (`TOYS`), and `TOYS.at` is the toy a look lands on with nothing of the
structures in the way, which the Room and the client both ask. It's used as a door is: the prompt
under the crosshair says what a click would do, the click sends `InputFrame.use` with the toy's id,
and the Room (`setOff`), for anyone a door would swing for (so never a ghost, the dead or someone
eaten), checks the look and the rest and broadcasts `toy`. What it does then is the client's
(`TOY_PLAYS`, `game/toys.ts`, a row to each toy, which the compiler asks for): its prompt's words,
its sound, heard from the toy's middle like any sound in the world (sent for as the crosshair first
comes onto it, and played as it arrives for someone who hears it set off before that), and what it
shows, drawn only within `TOY_SHOWN` (20 m). The foghorn (`PINEAPPLE_HORN` in `content/pineapple.ts`) sounds
the boat horn and blows bubbles out of its bell (`render/Bubbles.ts`, from `PINEAPPLE_HORN_MOUTH`,
measured off the model). A new toy is a name in `ToyId`, its row where it stands, listed in
`content/toys.ts`, and its row in `TOY_PLAYS`. Bots know nothing of toys.

### Surfaces and frost

A structure's `material` is its look; its `surface` (`sim/surfaces.ts`) is what it's like underfoot:
`hard`, `sand`, `ice` or `boost`, named on the piece (a boost pad's is) or implied by its material
(`MATERIAL_SURFACES`: sand is sand, everything else hard; the bare floor is hard). A
`SurfaceSpec` is its `grip` (m/s², how fast the feet can change the walk's velocity; `Infinity` is a
sure footing, where the walk goes exactly where the keys send it, as every surface did before), its
`footfall` (what a step on it sounds like: `thud` or `crunch`; `snow` is a day's cover's, see
Scenery) and whether it `boosts` a kart on it
(a boost pad, hard to a walker; frosted over it's ice like any top, and boosts nothing). On a footing with finite grip the walker keeps its momentum
(`PlayerState.vx`, `vz`): the feet push toward the keys at the grip, never past the walk's speed,
slow it at that rate with none held, and gravity pulls it down any slope harder than they can hold
(`walker.ts` `slide`, capped at `SLIDE_SPEED`), so an icy 15° slope can't be climbed and the
library's slide is ridden. The keys steer the walk in the air as on the ground, unless it was
thrown (`PlayerState.thrown`, `walker.ts` `throwWalker`): a throw joins a velocity to the walk's
and, until it lands, leaves the keys only the throw's grip to bend the flight with. Ice throws:
it pushes back only square to itself, so a jump off it goes along the ice's normal (straight up
on the flat, partly downhill on a slope) with what the walk had, stepping off it is a throw too,
and both leave the keys the ice's grip, so a hop up a steep icy slope is thrown back down while a
shallow one can be hopped up. A weapon's knockback or a bounce is a `throwWalker` call with the
grip it leaves. A jetpack's thrust is something to push against, so it steers through any throw. `Structures.footing(x, z, reach)` is the ground, its piece, its surface
and its slope at a spot, and the client's `Footsteps` asks it at each footfall for the sound
(`FOOTFALLS` there maps a footfall to its recordings; a gait with sounds of its own keeps them).
The legs, footsteps and head bob are paced by `PlayerState.walk`, how fast the feet walk: the
keys' walk on a slippery footing (feet scrabbling on ice at full pace while the body crawls, and
standing still while it slides), the body's own anywhere else (none against a wall).
A new surface is a row in `SURFACES`, and with a new footfall, its sounds in the client. On a
slippery footing a tick the server runs without a frame (one arriving late) moves the walk too,
so `correction` can show a tick's worth of slide there; on a sure footing it stays 0. A footing
is ice two ways besides a piece's own surface: frosted (below), or under the ice an icy day lays
(see Scenery), which `footing` asks of `Structures.ice`.

Frost (`sim/frost.ts`) is ice laid over surfaces by an ice spray and melted by fire, kept by the
Room like the doors (`Structures.frost`, its own per room) and sent to every client (`welcome.frost`,
then `frost` messages with the cells that turned). It lies in `FROST_CELL` squares on a grid from
the corner of each face of a piece (its top, underside and four sides, numbered 0 to 5; the floor
from the origin, as piece `FLOOR`), a cell on the wire as `[piece, face, i, j]`. A frosted top is ice
underfoot whatever the piece is made of, under the spot or under any of the body's width round it,
so a hole smaller than a body doesn't catch a slide, and on whichever of the pieces whose tops meet
in one plane there the spray landed on (the house's hidden floor boxes lie in the dune's sand). On every shot of a hold weapon with an
element the Room casts `sprayFrost`: a dozen rays spread over the cone (a low-discrepancy sequence,
each shot's between the last ones'), each landing (`Structures.touch`, which says which face)
turning the cells under its blot on that face (`Blot`: `SPLAT` across at the least, `SPREAD` of
the spray's width where it lands, and drawn out along the ray where it meets the face at a glancing
angle, as a spray skimming the floor does), so a shot or two frosts the patch in front of you
solid and a level spray lays a long tongue along the ground. Doors never frost (they swing); hidden
pieces do, so the house's rooms frost where the model draws them, and no top does where something
flat lies on it (`bare`: a carpet, a boost pad, up to `SHEET` thick), since a crust there would come
up through it. Frost never thaws by itself; past
`MAX_FROST` cells the oldest melt. The client draws every cell as a crust a hair off its face
(`render/Frost.ts`, from `frostQuad`, a mesh to each region with a slot to each cell,
`render/liveQuads.ts`, so a cell that turns costs that cell alone however much ice there is): a translucent glaze with crystals that glint and twinkle, the surface showing
through it, pulled toward the eye in depth (`zOffset`) so a far-off floor's depth, coarse across a
big triangle, can't swallow a crust a hair over it.

### Models and doors

A landmark too shapely for boxes is a model: a mesh the client draws from files in
`packages/client/public/assets/models/<model>/`, its meshes and textures together, written by a
script in `packages/client/scripts/` (`house-model.py` makes the pineapple from two Sketchfab
GLBs: the outside turned afresh as a smooth lathe through one model's rings, flattened into an
upright face round each door, with a steel vestibule behind the front doorway and its door a flat
slab on a pin at its edge; and inside, the other model's rooms at half scale, in their own textures packed
into one atlas, with the hall round the bedroom and the stairwell up into the library built to join
them, `house_interior.py`; both written out mirrored in x, glTF's frame being right-handed and
Babylon's left-handed) along with a profile of its shape for the sim (`content/pineappleProfile.ts`:
the shell's rings, the levels, the stairs and every door) and the boxes the rooms are cut into on a
quarter-metre grid (`content/pineappleInterior.ts`, floors, walls and furniture alike). The sim never
sees a mesh: the content stands those as `hidden` structures (`content/pineapple.ts`, with rings for
the solid shell round the rooms) and the renderer skips them, so what you bump into is the
generator's to keep true to the models. `render/models/Models.ts` fetches each part listed in
`render/models/pineappleParts.ts` (generated too) and hangs it where the content's placement says,
a door's on a node at its pin. The rooms are written a part per floor (`interior-ground`,
`-upstairs`, `-library`, each triangle the floor's whose storey its middle is in), and each inside
part carries its `floor` (see Interiors below); the profile's `doorways` through the shell name the
door each holds.

`krusty-krab-model.py` makes the Krusty Krab from one Sketchfab GLB of 4.2 million triangles (176
MB) by rebuilding rather than thinning it, since the model's bevelled meshes don't thin: anything
cut from a board (the roof's staves, the arches, the plinth, the kitchen's doors, the rope nets,
the flags) is its silhouette traced and pushed through again (`prism`), anything convex (crates,
barrels, rivets, the chimney) the hull of its outermost points (`hull`), and the boat a hull lofted
through its outline at each plank's edge (`boat`); what's too small to see is dropped (the floor's
nails, the rivets round the doors), and the bolts along the kitchen wall's plates are kept as their
heads alone, a square each. The timber gets plank textures painted in the script and wrapped over
it in metres, and everything else a plain colour from one small atlas (the model's own colours,
but the kitchen's wall darker and greyer, as steel), which also carries the menu and the ORDER HERE
sign. It comes to about 9,300 triangles and 260 KB in nine parts, all lit like the pineapple's
outside, and a profile (`content/krustyKrabProfile.ts`) of 167 boxes, the roof's
four leaning staves as ramps (each run on a few centimetres into its neighbours, so no seam is left
between them to drop through), and the door's two leaves. A model's parts list is all `Models.ts`
needs of it, with its shell: a new model is a script, its files, and a row in `MODELS` there,
whose `shell` is its outline in a few thousand triangles or fewer, built from what the content
already has (the pineapple's profile turned on a lathe, the Krusty Krab's hidden boxes and
wedges), in its own colours, in its vertices. Its `caps` are the parts open to the sky and the heights a day cakes them over (see Scenery).

Nothing is fetched at startup. `render/Loader.ts` streams the world in: anything heavy that stands
somewhere (a region's structure meshes to build, a chunk of the ground's slab, a model part to
fetch) registers with where it is,
and the nearest things not yet begun are begun first, so the player is in the world at once and it
fills in round them nearest first, the far side within a second or two. Within `REACH` (600 m)
nothing outside waits on distance (a scope sees the far side as sharp as the near) and the loader
only sets the order; past it, things are let go and wait to come back within reach (see Client
loading). What's inside a building waits until it's wanted (see Interiors). No frame waits on loading: each thing's
load is a job, a generator that yields between pieces of its work (a region yields after every
piece it places) or yields a fetch to wait on (`yield* wait(promise)`), and each frame the loader
steps the jobs that are ready only until `BUDGET_MS` of it is spent, the rest carrying on the next.
A region is built as plain vertex data (`VertexData`, each piece placed where it stands and all of
them joined) and only then made one mesh, so nothing is made and thrown away per piece. Register a
new model or any big build with the loader as a job that yields, rather than loading it in the
constructor or in one go.

A door (`sim/doors.ts`) is a slab on a hinge, shut or swung open, kept by the Room for everyone:
`doorPieces` makes its two hidden structures (where it stands shut, where it stands open), each
marked with the door and its state, and `Structures.setDoor` turns them on and off, so collision
and line of sight follow the door and prediction agrees. A click on a door within `DOOR_REACH`
sends `InputFrame.use`; the Room checks the look reaches that door, swings it, and broadcasts
`door`, which clients apply to their `WORLD_STRUCTURES` and to the model's door node (the swing
plays over `DOOR_SWING_SECONDS`). Bots' map walks as if every door stood open and lists each
door's slab; a bot's way keeps out of doorways unless it opens doors (the sniper), whose route
stops at a shut one in its way, turns to it and sends the same `use`. A Room keeps its own `Structures` for this; the client's `WORLD_STRUCTURES` is its page's.
A ghost (see Game modes) swings no door and walks through any, shut or open: its step is taken with
no door's pieces standing (`Structures.as`, in `stepPlayer`).

### Interiors

What's inside a building that only its openings show is an interior (`sim/interiors.ts`): a
floor of the pineapple's rooms, or a storey of a keep (the tower's four, a building's one). A
building lists its own (`InteriorBuilding`, gathered in `content/interiors.ts`): the upright
cylinder a camera is inside it within, and each interior's openings (a flat rectangle facing out:
`wallOpening` for a gap in a round wall, `roofOpening` for a hole facing up, each reaching
`MARGIN` past the gap, with the sim door that shuts it, if one does) and the others it `shows`
through it (a stair's hole, a net ceiling). The client (`render/Interiors.ts`) loads an interior
while it's wanted, draws it only while it could be seen, and lets it go once it's far off and long
out of mind. Seen: all of a building's from
inside it, and from outside, one with an opening in view, the camera on its outer side and its door
open or swinging, with what it shows; once loaded, seeing waits on no distance. Wanted:
from inside its building or within `NEAR` (25 m, or the building's own `near`) of its round (or, for one that `holds` only some
spots of it, as a cave in a hill does, of its nearest opening) whatever's in view, so a door swung
open in front of you shows rooms already there, and while it's seen through an opening within
`SIGHT` (125 m, where a doorway is all but fog), `SCOPED_SIGHT` (560 m) through a scope. Let go:
loaded, more than `LET_GO` (200 m) from its building, and neither seen nor wanted for `FORGET` (30
s). Whatever is part of one registers with `Interiors.add`, with a `load` begun whenever it's
wanted and not here and an `unload` that lets all of it go (neither for what's there from the
start), and a `show`: a model's part by its `floor` (interior
`<model>:<floor>`), fetched through the loader then, and a wall frame by its room's
(`RoundRoom.interior`, a keep's storeys named `<name>:<floor>`), its picture fetched then, and a
structure by its own (`interior`: the timber in the YAML Mines), merged apart from the rest of its
region; let go,
a part's mesh is disposed with its material and texture, and a picture's panels are taken back
(`CrispPanels.remove`). The doors
in the pineapple's shell are drawn from outside with the outside, so they're painted from an atlas
of their own (`doors.png`), the rooms' (`interior.png`) waiting with the rooms. A keep's stair and floors aren't split from its walls (about 13k triangles
across the tower's four storeys), and the Krusty Krab has none: its glazed front shows the dining
room from anywhere before it. A shut door's outline is a pixel either way of its edge, where what's
behind it shows, so there the culling isn't pixel-exact. Check a new opening or interior by
rendering viewpoints all round it with `Interiors.everything` on and off and comparing them.

### Wall frames

Murals hung inside a round room (the tower's floors) are listed per floor in
`packages/shared/src/content/towerFrames.ts`, and each floor's hang in both the tower's room
(`TUNG_TUNG_TOWER_ROOMS`) and the building that is that floor alone (`BUILDING_ROOMS`). Each is an
`angle` in degrees from the main entrance (to your right as you stand in the middle facing it), a `height` in
metres, and what it `show`s (an image's path, or a live `widget` by name; its aspect; and the
`line` typed out while you look at it, `render/captions.ts`), with `crt: true` to play it like an old screen (faint bands
rolling down it and a little static, a shader pass over the picture, `render/OldScreen.ts`, that
costs no memory whatever the picture's size; the two widgets have it). The width is height times aspect, and every frame is centred halfway up its storey (the
room's `middle`: 10 m up on the ground floor).
`layoutWallFrame` (`sim/wallFrames.ts`) lays one out as a flat panel per wall segment it crosses, a
few centimetres off the brick, and throws if it doesn't fit between floor and ceiling, comes down
over a doorway, or crosses the stair (whose steps must pass well under it or over it);
a test hangs every listed frame, so a bad one fails CI. Only the client draws them
(`render/WallFrames.ts`, picture on a wood border); nothing collides with them and they're not
structures, so the bots' maps don't change. The browser draws each frame's picture at full
resolution (and without the scene's tone mapping) in a layer under the 3D view, one slice per wall
panel, seen through a hole the frame's mesh cuts in the depth buffer (`render/CrispPanels.ts`), so
it stays sharp while walls and players still cover it. A frame is drawn, and its widget fed, only
while its room could be seen (see Interiors).

A widget is a copy of one at widgets.kathirm.com that the client draws itself
(`packages/client/src/widgets/`): it fetches the same data the web widget does and paints the same
layout onto a canvas, fetching and animating only while its frame is in view. One longer than its
frame (the anime activity list, floor to ceiling on the tower's first floor and in Building 3)
lays out as a page and scrolls with the mouse wheel while you look at it (`Widget.scroll`). A new
one is a name in `WidgetName` (`sim/wallFrames.ts`) and a factory in `WIDGETS`; its data source has
to allow the game's origin (CORS), and any image it paints has to come with CORS headers too, or
the canvas can't become the frame's texture from afar.

### Regions and pickups

- A region (`sim/regions.ts`) is a disc, a ring (a disc with a hole) or an axis-aligned rectangle on a
  floor at height `y`.
  Landmarks export theirs (a keep's `levels`: each floor inside its stair and its roof, so the
  tower's `TUNG_TUNG_TOWER_LEVELS` and the buildings' `BUILDING_LEVELS`; the terrace's
  `TERRACE_DECK`) and `content/regions.ts` names the ones the game uses (`MIDDLE`, `TERRACE`,
  `TOWER_LEVELS`, `BUILDING_LEVELS`, `SPAWN_AREAS`, `RESPAWN_AREAS`). Anything that spawns somewhere picks its spot with `randomPointInRegion`, so
  reshape a place where it's defined, never at the spawner.
- Pickups (`sim/pickups.ts`) float in the pickup areas listed in `content/pickups.ts`: a region, a
  kind, how many, and how often one comes back. What's where is that list alone, plus drops:
  `dropPickup` leaves one at a spot, in no area, where it stays until taken or for `DROP_SECONDS` (a
  minute), going in a poof, and never comes back. A
  dead player's body leaves `CORPSE_DROP` (a big heart, two and a half times the size, back to full health) on
  whatever it was lying on as it goes (its player brought back, or its seat dropped), each kept as theirs (`from`, how they
  appeared), which the client draws in their livery (see Liveries).
- A new kind is a row in `PICKUPS` (float height, reach, and `heals`, the hearts it gives back, a
  full life at `Infinity`; one at full health leaves it where it is, and the red box, `ui/Alert.ts`,
  tells them so for as long as they touch it) plus a shape in `render/Pickups.ts`; the
  `Record<PickupKind, …>` there makes the compiler ask. The Room, the wire and the Python mirror
  already carry every kind.
- Pickups pass through structures like cubes, so keep a region clear of stairs and walls at the
  pickup's height. Test a new kind's effect once in `room.test.ts`; content changes need no test.

### Loading a landmark

Every landmark, and every change to one, is weighed for how it loads and is drawn from near and
far, as every look is audited in every state (see Avatars): before the PR, answer each of these
and put the answers in it.

- **Up front:** what every player fetches for it at join, in files and KB (structures cost nothing
  to fetch; a model's outside parts do), and that it registers with `render/Loader.ts` as jobs
  that yield, nearest first.
- **Inside:** what of it only its openings show is an interior (`content/interiors.ts`): its
  openings, the doors that shut them, what each `shows`, and that its parts register with
  `Interiors.add` with a `load` and an `unload`, so it's fetched when wanted and let go far off.
  Render viewpoints all round it with `Interiors.everything` on and off and compare them.
- **Far off:** whatever of it stands somewhere registers with the loader with an `unload`, so it's
  let go past 700 m and comes back within 600 m; a model landmark has a shell in its `MODELS` row
  (see Models and doors), and its structures are in the skyline as they are (`render/Skyline.ts`:
  check its outline from past 700 m). Look at the shell beside the full model from the same spot (lower the
  loader's `reach` to see it close), from the front, the side and above.
- **The distance table:** where it sits against every distance in Client loading, scoped and
  unscoped: nothing of it let go while it can be seen, no fetch and let-go either side of one line,
  no doorway a scope shows clearly with nothing behind it, no rooms inside a shell. Any new
  distance goes in the table.
- **Cost:** triangles, meshes and textures it adds near and far, and the client's per-frame cost
  of whatever watches it (`Interiors.update`, `Loader.update`), measured, with the numbers in the
  PR.

### Checking a change

Structures are content, so don't add a test per structure. Run `npm run dev`, walk the new pieces in
a browser, and put screenshots in the PR. Headless, `window.__world.debug()` gives your position, and
in dev `window.__game.correction.length()` should stay at 0 while you walk over them (anything else
means prediction and the server disagree). A new kind is different: add a case in `surfaceOf` and in
the client's `build` (the compiler asks for both), a check in `validateStructure` for any new fields,
and one test of its surface in `packages/shared/test/sim.test.ts`.

Bots read the world from maps in `modal-bots/common/map/`, each kind a file of its own that
`npm run bot-map` builds with the real sim (`sim/botMap/`, a builder each) beside the Python module
that reads it, and a bot loads only the ones it needs. Each carries a fingerprint of what it was
built from, so a change rebuilds only the maps it touches:

- **The solids** (`solids.ts`, `solids.py`): the floor's parts and every structure, the whole
  world's, for line of sight and for where there's ground to stand on. Built at once. Python works
  both out from the shapes, the ground's hollows and rock with room under it among them, and the map
  carries the sim's own answers to a few of each, a quarter of them drawn in the cave, which a test
  holds it to.
- **The ground** (`ground.ts`, `ground.py`): the walkable graph, a spot every metre round whatever
  stands and the open floor between as a few rectangles, with the standard body's jumps, the
  lookouts and the insides. It covers the floor the buildings stand on alone (`BUILDINGS_OUTLINE`):
  nothing more than 30 m past that floor is in the sim it's walked in or in its fingerprint, so a
  road laid or moved out beyond rebuilds nothing, and a building on an island to come is a part
  added to that list. Under a minute on four cores, after a structure near that floor is added or
  changed, the floor there, or the player's body or movement constants.
- **The moves** (`ground.ts`, read with the ground): the jumps of each way a look on foot moves,
  each distinct walk and jump power simulated over the whole graph once; a look that moves as one
  already there adds nothing, and one that moves its own way only its own jumps. A few minutes.
- **The roads** (`roads.ts`, `roads.py`): the roads' middles as a graph, from the road layer's own
  `middle`: a node at every end of a length of road (each short length of a graded climb has its
  own, so the nodes tell how the road's slope changes) and no more than 20 m apart along one (8
  round a bend), with the road's height there, each stretch with no road under it marked a gap
  and each with a boost pad on it marked so; roads that meet share a node. It lists each road end
  to end, and every race track (`sim/tracks.ts` `routes`, in the order a race names them by) as
  the roads it takes, with a few spots of the sim's own tracks that a test holds a reading of it
  to, the road's width, and how far from the middle of any place a track turns at its floor
  reaches (`junction`, the least of them: what a line that cuts a corner there has to cut
  across). Built at once, and it throws where the sim's ground isn't the road's top under a node.
- **The bodies** (`bodies.ts`, `bodies.py`): every avatar's hitbox, eyes, walk, way of moving and
  full life. Built at once.
- **The karts** (`karts.ts`, `karts.py`): how each kart drives, as much of it as a driver plans
  by (its speed, plain and boosted, its turn, what its tires hold, what lifts it off a crest, a
  drift's turns and the seconds to its sparks), from its row, `kart.ts` and `chassis.ts`. Built at once.
- **The ice** (`ice.ts`, `ice.py`): the numbers an icy day's ice is worked out from (the clock's
  hours, the days and which are icy, `ICE`, the lattice, the road's width and what a kart's tires
  hold on ice), so Python lays the ice by the sim's own rule (`sim/ice.ts`), with a few hundred of
  the sim's answers that a test holds it to. Built at once.

Nearly all of the time is each spot's walks and jumps, worked out apart from every other spot's,
so the ground's and the moves' are cut into shares (`Share` in `botMap/ground.ts`, which stays
plain sim code) and done on every core at once (`scripts/botMapHands.ts`, a worker thread a core,
each taking the next share as it finishes its last): about three and a half minutes on four cores
as the world stands, and what it writes is what one thread would. Run it and commit what it writes
with the change whenever any of those inputs move; a test in `sim.test.ts` fails until you do. The
ground and the moves also carry `code`, a hash of the sim files their builder runs
(`scripts/botMapCode.ts`), which no test holds them to, so a change to how a body walks or collides
needs no rebuild from you: `deploy.sh` runs `npm run bot-map` too, building either when its source
or code is off, and CI keeps what a deploy built for the next one.

Start `npm run bot-map` in a shell of its own, in the background, as soon as what it's built from
is final, and carry on with whatever doesn't wait on it (the other checks, the docs, the PR's
description) rather than sitting on it. It's one command for every map, and a shell a map wouldn't
be faster: the three built at once are written in about a second between them, and the ground and
then the moves each take every core, the moves over the ground just built, so a second build beside
it only slows both. Finish the files `code` hashes before it starts: an edit to one while it runs,
even to a comment, leaves the committed `code` behind.

Cubes don't know about structures. Every map (the HUD's minimap, the menu's and the guide's) draws
through `ui/MapCanvas.ts`, which reads the outline (`WORLD_GROUND`) and `content/landmarks.ts` itself
(a road's marks among them: each climb drawn as arrowheads pointing up it, each boost pad as a rainbow),
drawing only the parts, landmarks and grid lines its view covers (`Ground.partsIn`), so a frame
costs what's on the map however big the world is, and they all show one world and a map change is a
change there: footprints grey on the floor (a disc's
`rings` drawn inside it: Tung Tung Tower has one per floor above the ground), SpongeBob's house as
itself (a `PineappleMark`: the fruit hatched, its leaves in the middle, on the sand of its dune), the
Krusty Krab as itself (a `KrustyKrabMark`: its plinth, the barrel of its roof, its arches), the
YAML Mines as the jagged rock of their hill, and from near enough (`INDOORS`) the two levels in it, seen
through one over the other (a `MinesMark`, painted once each as a picture), none
of a road drawn under whatever stands on it, and
with your feet past `HIGH_UP` (35 m) `HIGH_LANDMARKS` too: the terrace, the sky bridge and the
staircases. List a landmark's there when it's worth navigating by.

A named place is a row in `AREAS` (`content/areas.ts`), the one list of them: its `name`, its
`grounds`, and its `arrival`, the region a teleport there lands in. The title across the screen as
you move into it, its name on every map (`MapCanvas.drawNames`: tiny, in one line or two, under the
middle of its grounds or at its `sign` (the YAML Mines' is before their mouth), and only
while its grounds are drawn wide enough for it, one up high (`above`: the terrace) only with your
feet past `HIGH_UP` or the heights showing, and one that `covers` others, the Main Area, only until
all of theirs fit), its card in the guide and what `/teleport` calls it
(`wordFor`: SpongeBob's House is `spongebobs-house`) all come from that row, so a place is renamed,
moved or added there alone (a building's name is in `BUILDING_NAMES`). `/teleport` takes a player's
whole name in any case, one at random of those sharing it, before a place's. A spot inside
something solid lands its player the shortest move out of it, straight up, straight down or out
beside it (`Structures.clearOf`).

## Scenery

The clock sets the time of day. Each scenery belongs to a cycle (`NIGHT_IDS` or `DAY_IDS`).
Retro is the night scenery (`render/scenery/retro.ts`): a party on an old poster. The floor is dark under a grid of neon whose
colour travels out from the world's middle in bands (green through mint to azure and back, 400 m
from one green to the next and 50 s to travel that), a tile of the grid in a dozen glowing in one
of mint and azure, each swelling and dying on a beat of its own; a road is plain dark between lit
side lines, gold dashes down its middle and only a ghost of the grid on it, all of it lit in
lights of its own (orange through pink to violet, the bands travelling in as the floor's travel out, so a road
never matches the floor beside it), out to the kerb along a road's floor (`Surface.road`); and
the sky is all but black over a dim violet horizon: stars in three sizes, each tinted and
twinkling on a beat of its own (points a texel each, fewer a little bigger, and a few bright ones,
a soft glow with a glint out to four sides that now and then flares, the glint reaching out
further, and is still again), a drift of far-off dust and now and then a shooting star.

Every four in-game hours of room time, even on a held clock, `retroLightsAt` uses the scenery seed and
block number to pick aurora (half), moving disco lights low on the horizon (a quarter) or just
stars (a quarter). The lights fade at block boundaries and with the stars in daylight.

Every kind of day (`DAY_IDS`, the shared package's `modes/scenery.ts`: grassland, tundra and desert) is the
same world painted as a place. One gives way to the other in a moment
halfway through dusk and dawn, never one over the other: as the light goes the day's ground dims
with the sky, then goes dark, and only then do Retro's lights come on (`dark` and
`lamps` in the ground's shader, a few seconds between them of the fifty a dusk takes), the sky
carrying on slowly either side. Scenery is colour, and no distance changes with it (the fog is as
thick by day). A rule that differs by day is a rule of the sim's that says so, read from the
scenery the room is in and never off what's drawn: an icy day's ice (below) is the one there is.

**What a room is in** is its game's to say, as its music is (`GameState.scenery`, a
`RoomScenery`): the `pick` its master set (`SCENERY_PICKS`: `dynamic`, `retro` or a day by name)
and what that was dealt as, a `day`, a `seed` (a number of its own, which whatever a day lays
over the world is placed by) and a `time`, which is held (`{ at }`, the seconds into a turn it's
held at) or is a clock (`{ from }`, the tick its night began). The clock's day is 24 hours, a turn of ten minutes,
25 s to the hour (`HOURS`: night from 7pm to 5am, dawn to 7am, day to 5pm, dusk to 7pm), and
`daylightAt(scenery, tick)` is the one reading of its light, for the Room, the client and anything
to come: `light` from 0 at night to 1 by day, and `sun` and `moon`, how far through its time up
each is (0 rising to 1 setting, and 0 while it's down). The two are half a turn of the clock apart
and each is up through both twilights, the sun from 5am to 7pm and the moon from 5pm to 7am, so at
twilight one is going down in the west as the other is as far up in the east;
`hourAt(scenery, tick)` is the hour on it, which the client shows to the quarter hour beside a sun or a moon (`ui/RoomClock.ts`: in the
menu's head, and on a mouse device in the corner over the music playing). `clockAt(seconds, tick)` is the clock that
reads that many seconds into its turn now, which is how a time is set. `dealScenery` deals a
`SceneryChange` (a pick and the half hour a held one is held at): `dynamic` a moment of the clock
at random and a kind of day for its first, anything else itself, held at its hour, by the Room's `stagingRandom`: dice apart from the room's own, so a deal changes
nothing else that's thrown for, and seeded as they are, since a scenery can move the world. A clock's days are each of
a kind of its own: `dayAt(scenery, tick)` is the kind of the day it's at or next comes to, the
one it was dealt through its first turn and one the clock picks each turn after, changed at
nightfall, when no day shows. It's dealt as the room is made, as its master
picks another (the ROOM tab's SCENERY and the TIME under it, under every mode's own settings,
`modes/scenery.ts` in the client; in a game only in its lobby), and as a game begins and each of its rounds does
(`Game.stage`, with the soundtrack), so every game and every race of a series has a time of its
own, the lobby after it carrying on with that clock, and a room fixed to one scenery stays in it.
A held pick's hour is the master's: a night scenery is picked at midnight and a day at noon (`picked`), and
the TIME's < and > step it half an hour round the clock (`stepTime`, `TIME_STEP`), greyed under `dynamic`, a step
into the day's hours picking the first kind of day and one out of them turning a day
into the first night scenery, by where the world is drawn as night (`DAYBREAK`: from 6pm to 6am held), which
`isSceneryChange` holds every change to. A freeplay room's is picked as it's created too (the home
screen's SCENERY and TIME, there for the modes whose `GameModeSpec.setup` names it; `?scenery=`
and `?hour=`, `sceneryIn`, kept by the lobby and handed on as the game mode is,
`RoomOptions.scenery`); `global` is always `dynamic`.

**Drawing it** is `render/scenery/` on the client. `Daytime` follows the room's scenery no faster
than the eye takes: a clock's dawn and dusk as they come, a change all at once (a game beginning)
eased over a couple of seconds, and one kind of day into another by way of night, where no day's
ground shows, so nothing is seen to swap. `Lighting` is every colour that follows from the day
and the light (`days.ts`: Retro's `Palette`, and each day's at noon and at twilight), set
once a frame and handed to `Environment.light`: the sky's colours, the sun and the clouds, the
ground's light, the engine's three lights, and the scene's fog colour, which is the one colour
everything fades to; and where the sun and the moon stand (`sunDir`, `moonDir`), which cross the
sky by one arc (`arcAt`), the sun's leaning south and the moon's north. Whatever fades into the distance reads `scene.fogColor` (the skyline, frost,
the ground's shader), never a colour of its own, so it's right at any hour with nothing to do.

The ground's shader (`GROUND_FRAGMENT`, `render/shaders.ts`) knows no scenery's look. It works
out, once for every scenery alike, what the pixel is (`Surface`: where it is, its `part` (the
grounds, a road, the wild ground nobody is meant on, the kerb, the drop's face, a risen road's
wall), how far across a road it is, whether it's on a dash of the line down the middle or the
line along the side, and the bold lines of the world's border: the kerb's rims, a road's
sides, the track's in play) and asks the scenery's own function for its colour: Retro's
(`retroGround(Surface s, float lamps)`, GLSL in `scenery/retro.ts`), the day's
(`<id>Ground(Surface s)`, GLSL in the day's file, `scenery/grassland.ts`, `scenery/tundra.ts`,
`scenery/desert.ts`), or through the moment
of the swap both, crossed by the light, so at night nothing of a day costs or shows and by day
nothing of night. The sky's shader is the same: its gradient, then Retro's sky
(`retroSky`, GLSL in `retro.ts`) by how much of it is there (`Lighting.stars`), then the clock's moon and sun
and clouds. A road is drawn by its own meshes (risen, or painted on the floor: see Roads), with
the line along its sides, and the floor under it is the grounds like any. The dashes down its
middle come from a picture of every road from above (`roadsMask`, `render/RoadMasks.ts`, made
once as the world is: a texel to 4 m, a deck and the road under it apart, each saying how far
from the nearest middle it is, with a second picture of where along each middle a dash falls and
which side of it a texel is; 45 ms and 0.9 MB), read as the track in play's is. A day's ground is
painted in 0.2 m texels (`TEXEL`, `scenery/colours.ts`) from hashes of where it is (`hash21`,
`vnoise`, `fbm`), so it's the same for everyone, every visit, with nothing fetched. What days
share is said once: a road's asphalt and the line along its sides (`scenery/asphalt.ts`), which
every day's roads are, tundra's under patches of snow and the desert's under drifts of sand that
are only drawn; and the shading of whatever lies on a day's ground in low banks
(`scenery/banks.ts`, `banked`: lit up the slope that faces the light, in shade down the other,
with a shadow past its foot), which tundra's snow and the desert's sand both are, and where each
has drifted over the roads (`Drifts` there, lattice noise that says it in GLSL and in code alike,
since a mark is left in one). The desert's
ground is sand rippled across its wind, pans of pale dry ground cracked into plates where the
sand lies thin (`desertPlates`, the cells of a scatter of points, nine hashes a texel), and past
the edge the same cracks dark and wide.

**Ice.** An icy day (`ICY`, `modes/scenery.ts`: tundra) lays ice over the ground while it's light
(`sim/ice.ts`): real ice, the surface a frosted top is (see Surfaces and frost), to a walker and
a kart alike, in every room and mode. None of it is kept or sent. `iceAt(scenery, tick)` is the
day's ice at a tick, or null (by night, through twilight, on any other day): its `cover`, none
until the day's ground shows at dawn (the light at 0.6) and whole a few seconds on, going the
same way at dusk; its `time`, where in a 60 s breath its patches are; and its `shift`, where in
the noise it lies, from the scenery's `seed` and which turn of the clock it is, so every day's
ice lies somewhere else (`iceShift`, which says it by night too, for whatever keeps clear of
where the ice will be). `iced(ice, x, z, off)` is whether a spot has ice: smooth noise over a
lattice of 101 cells whose hash is whole numbers small enough to be exact in a shader's floats
(a cell's number cubed, modulo 101: `latticeNoise`, `sim/lattice.ts`, and the same in GLSL,
`scenery/lattice.ts`), so the sim and the shader agree to the texel; anything else a shader
paints that code has to know the place of (a day's cover, below) is that noise too. On a road
(`offRoad`, `sim/roadMiddles.ts`: metres from the middle of the road whose top is at that
height, from an index of every road's middle, a deck apart from the road under it) the noise is
9 m to a cell and being at the road's side adds to it by the square of the way out, so ice keeps
to a road's sides (about 30% of the outer metre and a half iced at full cover, 1% of the
middle) and reaches across only here and there; on the bare floor it's 34 m to a cell, a few
big ponds (about 7% of the floor). Each patch swells and shrinks through the breath, at a pace
of its own from the same cells. It lies only on the bare floor and on a road's top (a risen
road's or a deck's too, hard surfaces alone: never on sand, a boost pad or anything built), and
`Structures.footing` is where it's read (`Structures.ice`, set by the Room each tick from
`GameMode.ice` and by the client each frame from the game's scenery, so prediction agrees): a
footing costs about 1 µs more while there's ice. Nothing melts it and no spray adds to it;
frost is apart and lies over it as over any floor. The ground's shader draws it by the same
rule in GLSL (`scenery/ice.ts`, `icedOver`, its numbers read from `ICE`; the uniform `ice`,
`Environment.ice`): a streaked sheet with a rime at its edge, what it lies on showing through,
drawn only while the day drawn is the day the room is in. A day to come with something of its
own underfoot (mud, say) is a rule beside this one, read in `footing` alike.

**Cover.** A day can lay something over the grounds with height of its own (its `cover`,
`days.ts`: tundra's snow, heaped in mounds up to 10 cm deep over about three fifths of the
grounds, `MOUNDS` in `tundra.ts`; the desert's sand, in dunes up to 12 cm deep, long across its
wind, over about two fifths of them, `DUNES` in `desert.ts`, lying flat over a quarter more and
leaving the rest bare as pans). It's only drawn: the sim's floor runs on under it, nothing is
kept or sent, and whoever stands on a mound stands in it, their feet sunk. A cover is its
`height`, `lies(x, z)` (how much of that at a spot, in lattice noise, which the day's ground
paints its slopes from in GLSL, so the shading is on a real slope) and `covers(x, z)` (whether it
lies there at all, heaped or flat), `drifted(x, z, across)` (whether it has blown over a road
there), its `print`, the colour of a mark left in it, and its `footfall`, what a step in it sounds
like in the place of the floor's own (`Footsteps`' `lying`; snow's is `snow`, four steps cut from a recording
of a walk through deep snow, each as long as a step on the floor and level with them, `lazy` and
sent for as the room's day is one with a cover, `Footsteps.expect`; the desert's is `crunch`,
sand's own). `scenery/Cover.ts` draws it (`CoverField`, made the first
time its day is drawn and shown only while `Lighting.kind` is that day): the floor bulged, a mesh
to each `CHUNK` with a vertex every 2 m, each as high as the ground and the cover on it come to
(and how much of that is ground, and its slope), through the loader within `COVER_REACH`
(220 m), in the ground's own shader as the floor (a vertex shader of its own, `worldCover`),
after everything solid and writing no depth, so what's drawn on the floor after it (frost, a
ring) shows through as on the flat. It keeps off whatever isn't open floor (within a metre of
the edge, a road, anything built, a building's plot, `PLOTS`), and its vertex shader holds it flat
wherever the day's ice may come to lie (`ponds`, from `iceShift`) and never higher than 8 cm
under the camera, so Plankton's eye sees over it and a camera on the floor is never inside it.
`Environment.heaped(x, z)` is how high it's drawn at a spot, from the heights each chunk keeps:
a body's shadow is laid that high (`placeShadow`), and so is a mark left in it (below).
Known and accepted: a mound's top hides the lower third of Plankton from others (he's 28 cm), and with
no depth written a far slope can be drawn over a near crest, which at this height is under a
pixel or two.

**Marks.** What's soft underfoot takes the mark of what goes over it (`Environment.trodden`, the one
rule, for a foot, a tire and what a step sounds like alike: a `Soft`, its `print`, the colour of a
mark in it, and its `footfall`): a day's cover wherever it's drawn, on the bare floor, drifted over
a road (a deck's too) or caked on the top of something built (Caps, below: the terrace, a keep's
roof), and the sand of SpongeBob's dune on any day and by night. Nothing on ice, frost, a boost
pad or grass, nor on what only a model draws (the Krusty Krab's roof), whose top the sim has only
roughly. Prints (`render/Prints.ts`) are left at each footfall the footsteps report (`Footsteps`'
`treads`, so never a ghost's nor a gait that's a loop; `Environment.tread`): a boot's print sized
to the body, left out where it would hang off a step. Tracks (`render/TireTracks.ts`) are left by a
kart's back tires where they're drawn, for as long as the kart is down on the ground
(`KartEffects`), so a hop is a gap in them: strips of tread, each stretched along with its tire
while it goes straight, and the next begun where it ends as the tire bends. Both are `Marks`
(`render/Marks.ts`): one mesh, made as the first is left (0.3 MB for tracks), of the newest 384
prints or 2,048 strips, each lit as its ground is, fading out over its last 8 of 25 s. They're each
client's own, and none is worked out further than `SIGHT` from the camera; nearer, what's under a
tire is looked up each 12 cm it rolls, about 4 µs a time.

**Caps.** A day can cake whatever is open to the sky (its `caps`, `days.ts`, a colour: tundra's
snow), for as much of the day's ground as shows (`Lighting.shown`). It's paint, on the materials
things already have (`scenery/Caps.ts`: a material that takes it is `capped`, a few lines the
plugin adds to its shader, and `cake` says once a frame what's laid and how much), so a cap is
no mesh, no texture and no draw. A structure's vertices carry where each is under a cap (in their
colour's fourth number, `underCap`, `UNCAPPED` anywhere else), from what of the piece the sky is
open over (`render/Structures.ts` `skyOver`, asked of the sim as its region is built): its top,
for a box whose top is `ROOF`, 2.5 m, or more up with the sky clear over it, and each side of one
`WALL`, 2 m, or taller with the sky clear beside it all the way down the drift. The shader
paints the top, a lip down the sides from it, hanging in 0.2 m columns of three depths, never
more than two fifths of a thin piece's side (`lipOn`), and down an open side dashes of it that
thin out over `DRIFT` (5 m), as snow clings to a wall under its top: a keep's wall under its
battlements has it, and the tower's lower storeys, each under a balcony, don't. A model's row
says which of its parts are open to the sky and the `Span` of heights it's caked over (`MODELS`'
`caps`): those parts, with its shell, take what faces up from the span's `from`, and more and
more of what leans as they climb to its `sheer`, where an upright face is caked too, so the
pineapple is caked over its shoulders with a ragged fringe, and the Krusty Krab, whose `sheer`
is well over its roof, on what faces up alone (an upright face inside it would be caked as one
outside is). Which way a face points is read off the side of it that's seen, since a model's
normals may point in. A lit material's colour is taken as the eye sees it and the ground's own
as light, so the cap's colour is handed over turned to match (`toGammaSpace`). Nothing inside a
building is caked but what's under a hole in its roof (a round of the tower's top floor, the last
steps up to a keep's), nor the floor, a road or the top of anything under 2.5 m. A caked top is
drawn 1 cm low (`SUNK`), so where it overlaps a bare one in the same plane the bare one covers it,
and a mark is left only where what's drawn is caked.

**Air.** A day can have something in its air (its `air`, `days.ts`: tundra's snow, the
desert's sand), each client's own, never kept, sent or the same on two screens, and nothing to the sim
(`scenery/Air.ts`, an `AirField` made the first time its day's ground shows): flecks `falling`
round the camera, one mesh whose vertex shader wraps them in a box 36 m across and 24 m high
that goes where the camera does, each carried by the `wind` and never under a pixel, always or
in `spells` (`Spells`, `spellAt` in the shared package's `modes/scenery.ts`: of every `every` of
the clock's hours since the room began, one spell of `lasts`, begun wherever in them the
scenery's seed has it, so two can run back to back and everyone in the room sees it come on and
clear together, over 12 s; the share `hard` of them, by the same seed, come down hard, with the
count, the speed and the wind of the day's `falling.hard`; tundra's snow falls 3 hours in every
4, one spell in four of them four times as thick, over twice as fast and blown well aslant, and
the air is clear between); `whisks`, a gust of flecks blown low across the ground now and then, each a particle
system of its own that's stopped between its gusts, one in four from upwind so it blows past the
camera (tundra's one at a time, every 6 to 14 s, a second or two long, within 22 m; the
desert's up to three at once, every 2.5 to 6 s each, 2.5 to 5 s long, of flecks up to half a
metre across in a paler sand, out to 55 m, so sand is seen blowing in the distance); and
`tumblers` (`scenery/Tumblers.ts`: the desert's dust bunnies, four round the camera), big airy
balls of tangled strands, most of each a gap to see through, tumbled downwind in gusts over
whatever ground is under them, bouncing as they go, off a ledge and down it, and stopped by
whatever stands in their way, where one dwindles to nothing and another starts somewhere else
within 60 m: thin instances of one mesh, 80 triangles each, alpha tested, which meet nothing and
that nothing meets. All are lit as the ground is. Flecks and whisks aren't
drawn under a roof: the camera with anything within `SKY` (25 m) over it sees none, eased in
and out, and a whisk or a tumbler starts only over ground with the sky clear over it. Known and
accepted: from indoors none is seen falling outside, from outside flecks show through a building
the camera can see into, and a tumbler rolls through a body or a kart as if it weren't there.

**Props.** A day can stand things of its own in the world with a place and a hitbox (its
props, `sim/props.ts`: tundra's icicles, the first), which are never structures: nothing stands
on one, no ray stops at one and no map lists one. Where each is, is worked out, by the Room and
by every client alike, from the scenery and the world: `growthAt(scenery, tick)` is what stands
at a tick (`Growth`: its `seed`, the scenery's and which turn of its clock it is, so every day's
stand somewhere else, and how far `grown`, with the day's ice, none by night or on another day),
and `Props` (the Room's, `room.props`, and the client's `Game.props`) lays them from it
(`follow`), so nothing of where they are is kept or sent. Icicles hang from the world's eaves
(`sim/eaves.ts`, `findEaves`: each edge of a box's underside 4 m or more up with 2.5 m of air
under it and the sky clear beside it, found piece by piece, 2 ms a call, about 290 ms over the
world, 3,044 of them, 5.5 km; a `hidden` piece only where the content says its shape is what's
drawn, `EAVED.shaped` in `content/eaves.ts`: the roads' banks and decks, the Krusty Krab and the YAML Mines' arches, an
eave only a model has listed there, `EAVED.more`: the pineapple's pipe, and none out over the air
inside a building, `EAVED.indoors`, where the sky shows only through a hole in its roof): a fifth
of the eaves bare, the rest hung every 0.3 to 1.3 m with one 0.6 to 2.4 m long (`ICICLE`), about 5,000 a
day. What's kept is which are broken and since when: the Room's one call a tick (`touchProps`,
on its `bodies`, so never a ghost) breaks every one a living body's hit shape touches
(`Props.touch`, with nothing standing between the two, so never through the wall or the floor it hangs under; a body in a mouth or an egg aside), tells the room (`broke`, and
`welcome.broken` to whoever joins) and takes the kind's `hurts` (`PROPS`, a heart) off a walker
through the Room's `damage`, once a tick however many they touch, a death by it a `spiked`; a kart's driver and a dragon break them
unhurt. One broken is gone `ICICLE.gone` (45 s) and grows back over `regrows` (20 s); a new day
or a game's new scenery lays them afresh, whole. The client draws them (`render/Props.ts`): one
spike of 5 triangles, a thin instance to each, lit and fogged as anything is, each eased to the
length the sim has it at, with splinters (`Poof.ts` `splinters`) and its sound (`PROP_SOUNDS`,
`lazy`, sent for as an icy day's props stand) where one breaks. A new kind is a name in
`PropKind`, its row in `PROPS`, how it's laid in `Props.lay`, and its shape, sound and words on
the client, which the compiler asks for. Bots know nothing of props (see Keeping the bots up
with the game): the lowest eaves are 4 m up, so only the longest come down to a head, and most are met in a jump or a flight.

**What it costs.** Scenery is paint: each pixel of the ground and the sky is worked out from
where it is and what time it is, in its own shader, so nothing of it is kept (no list of lit
tiles, no stars), nothing is sent and the Room knows none of it, and nothing is fetched. Which
tiles glow is a hash of the tile and of the beat it's on; a band's colour is the distance from the
world's middle less the time; a star is a cell of the sky whose hash says so. What it costs is
fill, the thing this game spends on (see the picture's settings, Menu), so each part is worked
out only where it could show, and anything added to a ground or a sky says where that is:

- The ground past where the fog is whole (`FOGGED`: about 195 m off unscoped, half again as far
  as `SIGHT`, and as much further as a scope sees) is drawn as fog alone, by night and by day.
- The roads' picture is read only on a road, never on the floor: five times, and the picture of
  its dashes (four more) only near the road's middle, where something is drawn from it; on
  the kerb and the drop's face, to tell one along a road's floor; off the track in play only
  while there's ice, which is all that's drawn from it there.
- The day's ice only while there is any (the uniform's cover), on the floor and a road's top:
  four cells of its lattice a pixel, place and pace from one reading, and its streaks' noise
  only on ice. The
  track in play's is read once where no track is near (`CLEAR`, most of the floor) and four times
  more on it and beside it.
- At night nothing of a day's ground or sky is run, and by day nothing of night's: both only
  through the few seconds of the swap.
- A day's cover only within `COVER_REACH`, only where it has height, and only while its day
  shows. The floor under it is drawn too, so it's paid for as fill: of the frames below, a
  tundra day's mounds are about 2 ms from the main disc, 7 over an island, 12 straight down on
  one and 4 from the air (up to 29,400 triangles in 88 meshes, about 1 MB).
- A day's caps are a branch on a uniform in each capped material while nothing is caked, and a
  hash and a mix a pixel on what's within a lip of an open top while something is, with two
  readings of noise more on a side it drifts down. What's open is worked out as a region is
  built, five rays up a tall box and one up beside each side of a wall (about 220 ms over the
  whole world, across the loader's frames). Its air is 2,400 flecks, 4,800 triangles in one draw, each a
  pixel or two, drawn only through a spell of it (9,600 through a hard one, out of one mesh of
  that many whose vertex shader drops the rest), and a particle system of 200 at most to each
  whisk; the desert's is three of those and one draw of four tumblers, each of which asks the
  world for the ground under it and casts one short ray a frame. Of the
  frames below, neither is measurable on a tundra day (within the 3 ms a frame's time varies
  by; timed at 500 flecks).
- A day's props are one draw of thin instances (tundra's icicles: about 5,000, 5 triangles
  each), shown only while any stands; the Room's touch is a few bodies against the props in
  their 4 m cell, a few µs a tick.
- A tile's glow only on the grounds, and only where a tile is more than a pixel or so across, its
  colour only for the one in a dozen that's lit.
- Retro's sky only above the horizon: the dust's noise only inside its band, a star's colour,
  glow and twinkle only in a star's cell, the shooting star only through the second it flies.
- What only has to look like a wave is one in straight lines (a star's twinkle), not a sine.
- The sky writes no depth and is drawn behind the ground, so only the sky that shows is paid for.
- A picture in the sky is one quad, hidden while it's down or not there.

Baseline timings for the star field and ground. Timed headless (a scratch film scene that draws a still
frame over and over and reads a pixel back each time, timed from Node, the page's own clock being
stopped; 1280 × 720 at 1x, in the software renderer), a frame at night and by day takes 88 and 96
ms from the main disc, 102 and 107 down a road, 91 and 95 over an island, 106 and 112 straight
down on one, 122 and 127 from the air, and 82 and 86 looking at the sky alone. That renderer runs both
sides of a branch on anything that differs by pixel unless it ends the shader (the fog's does) or
turns on a uniform (night or day), so its numbers are the cost with every other gate above
counting for nothing, which a graphics card does better than. Of a frame down a road
the roads' paint is about 5 ms (the floor under it is drawn too), and of one straight down on
roads Retro's grid 3, its bands 2 and its tiles under 1; of one of
the sky, the dust 3 and the stars 4. The days against each other, timed so on a slower machine
(grassland, tundra, desert): 132, 156 and 159 ms from the main disc, 163, 191 and 186 down a
road, 150, 185 and 179 over an island, 175, 227 and 246 straight down on one, 173, 195 and 173
from the air, and 148, 174 and 191 at the world's edge; the desert's cracked plates are nine
hashes a texel, on its grounds and past the edge. Time a change to a ground or a sky the
same way, each part switched off in turn, and cut what's paid with the gates flattened before
trusting a gate to save it.

Every map is drawn in a scenery's colours too (a `MapLook`, `days.ts`: Retro's is the mint grid,
and a day's, in its file, its floor, its roads, the ground past the edge, its kerb and decks,
with no grid), asked for by kind (`SceneryKind`, Retro or a day; `mapLook`): the HUD's minimap
and a track's preview as the world is drawn (`Lighting.kind`, the day once its ground shows), the
menu's the same until a button in its bottom left corner picks another, which holds until the
world next turns, and the guide's Retro until a button picks a different scenery.

A new kind of day is its id in `DAY_IDS`, its name in `SCENERIES`, whether it's icy (`ICY`), its
file (two palettes, its ground, its map's colours and, where it has them, what's heaped on its
grounds, its `cover`, what cakes its roofs, its `caps`, and what its wind carries, its `air`; what stands in it with a hitbox is a prop, laid from `growthAt`) and its
row in `DAYS`; nothing else knows the kinds apart.

The sky's objects (`render/SkyObject.ts`, `content/sky.ts`) are pictures set in the dome, each a
flat picture with a few lines of shader of its own; a click on one with nothing in the way opens
its card. All `SKY_OBJECTS`, including Majora’s Mask’s moon, are 9.1° across, spread by room seed
clear of the moon’s path (`moonRoad`) and visible with the stars (`Lighting.stars`).
The clock’s sun and moon are separate discs drawn in the sky shader, both 6.4° across
(`DISC_ACROSS`) in every scenery, behind clouds. The moon fades with the horizon haze
and washes out as daylight takes over (`Lighting.moon`).

Whatever is drawn is looked at by night and by day, as every look is audited in every state:
film `npm run film -- scenery` (each viewpoint at night, at twilight and by day;
`SCENERY_ONLY=day,road` for some, `SCENERY_ONLY=retro,aurora,disco,home` for Retro's three skies, `SCENERY_DAY=tundra` for another day than grassland) after changing a sky, a ground, the fog or anything that
glows, and put the shots in the PR. What's lit by the scene's lights and fades by its fog follows
with nothing to do; what has a colour of its own against the dark (a glow, a jet, a name, the
crosshair) is checked against a bright sky and a green floor.

## Death and respawn

A player is one seat in the Room from joining to leaving: their id, name, colour, `kills` and
`deaths` (`PlayerState`, both on the roster) last the whole visit, and nothing about dying loads a
page. A body at no hearts is `dead` and lies where it fell. How long a person's lies, and what
their player sees meanwhile, is a rule of the room's game that the Room and the client both read
(`Dying`, the shared package's `modes/rules.ts`): in freeplay ten seconds, which their death screen
(`ui/Death.ts`) counts down, or until its RESPAWN button sends the `respawn` message; in a game's
lobby three, with no screen and no death sound, the mouse still the world's and the body watched
from the boom whatever the view (`View.watching`). Then the Room (`room.ts` `respawn`) buries the
body (`buryBody`: it leaves
`CORPSE_DROP`, see Regions and pickups) and gives the seat a new one, as whoever comes in is given
(a full life, nothing held or worn), somewhere in `RESPAWN_AREAS` unless the room's game says
where (`GameMode.returns`: through a ceremony, its podium's crowd), in the look they died in
if it's one on foot (a dragon's rider comes back as the standard body). A bot is never brought back, unless it
was called with `--respawn` (`Seat.respawns`, until `/kill-bots`): its corpse lies five seconds
and its seat is dropped. Whether anyone else dead is brought back is the room's game's to say
(`GameMode.revives`): a person always, and a bot a game brought itself until that game's lobby is
back (see Game modes). A new body is the Room's `rebody`, which a game
uses too, to put everyone where it starts and back in its lobby (see Game modes): the seat's
`PlayerState` made afresh with its name, colour and score, and `body` counted one up. Nothing else
on the wire says it happened: clients read it off the snapshots, a `body` that isn't the one they
knew. The last one's avatar goes, in a poof where it lay if it was dead, and is made afresh
(`Game.dropAvatar`), nothing is drawn between the old body and the new (`Interpolation`), the
player's own client takes its look from the new body and, back from under the death screen, takes it
down (`Game.embody`), back in the world at once where the browser gives the mouse back (the RESPAWN
button's press, or any key pressed in the last few seconds) and behind the start press
(`ui/StartGate.ts`) where it won't, and the Room forgets where the old body was for lag compensation
(`PositionHistory.forget`). Whatever else decides when or whether the dead come back is a change to
that rule, or to when the Room calls `respawn`, and nothing else.

## Avatars

An avatar is a row in `AVATARS` (`packages/shared/src/sim/avatars.ts`: command, eye
height, hitbox, and on foot its `walk` in m/s and its `jump` power, 1 rising `JUMP_RISE`, 1.6 m;
`walkSpeedOf`, `jumpVelocityOf` and `climbSpeedOf` read them for the sim; whatever the look, a
plain jump whose key is let go within `SHORT_HOP` (0.1 s) of its press is a short hop, topping out
at `SHORT_HOP_RISE` (60%) of its height: the client marks the frame the key comes up in
(`InputFrame.shortHop`; a bot and a film's actor send it only when told to, `Actor.jump(true)`),
and `walker.ts` `shortHop` cuts the rise, reading how far it has risen off the speed it has lost,
so nothing of it is kept or sent; a chain's jump cut short still counts in the chain, and a long jump,
a backflip and a chain's last jump (Mario's triple) keep their flight; with a `leap`, a jump
taken at a run, on the move, is a long jump: off the way the keys go at a multiple of its run,
rising a share of its jump under a share of gravity with little grip on the flight, until it lands,
`PlayerState.leap` and `walker.ts`; with a `chain`, a plain jump taken within its `gap` of landing
the last is the next of the chain, each rising `rise` times as high as the one before, and the jump
after its last, or after a longer wait on the ground, is the first again (`PlayerState.hop`, which
jump of the chain the last was, and `down`, the seconds since landing; holding the jump key runs
the chain, since a held key repeats); with a `pound`, the `pound` action in the air (X, or the touch
POUND button) is a ground pound, `PlayerState.pound`: the body hangs turning over for the `twirl`,
drops straight down from `speed` under gravity, and lands planted for `recover`, the keys and a
jetpack doing nothing throughout; the landing is judged as a fall from rest where the pound began, whatever fall the body
was in before it (so one begun low breaks a long fall, and one begun high hurts as its height does), and the Room
takes `damage` off everyone else on foot within `reach` across the floor, about level with it
(`POUND_HEIGHT`, so a jump clears it) and in its sight, and throws them back off their feet (its
`knock`, a `throwWalker` like the storm's), a kill by it announced with `item: 'pound'`; the client plays its turn's sound and runs a ring out over the floor it hurt across,
`render/PoundRing.ts`; with a `crouch`, the `crouch` action held with its feet down (X again: held
on the ground it's the crouch, and only a press in the air is a pound; the touch CROUCH button
turns it on and off, since a thumb can't hold it and press JUMP) is a crouch,
`PlayerState.crouch`: its walk at the `crawl` share, the run adding nothing, and a jump out of it
held still a backflip, `PlayerState.backflip`, rising `flip` times its jump's height in the
chain's place, and out of a crawl its long jump, the run or no; that last is for players to find,
so the hint, the legend and the guide don't say it; with a `strike`, the `strike` action (X once
more, or the touch BAT button) swings what its free hand carries, whatever the other holds and
wherever it stands, `PlayerState.strike`, the seconds into it: `windup` after the press the Room
takes `damage` off everyone with any of their hit shape within `reach` of the middle of its body
and within `arc` of the way it faces, level whatever its pitch (`combat.ts` `findStrikeHits`),
and throws a walker back (its `knock`), a kill by it announced with `item: 'strike'`, and
`recover` later it can be swung again; Tung Tung Tung Sahur's bat is the one there is; with a `tongue`, the `tongue` action (X, or the touch
TONGUE button) sticks its tongue out the way it looks, wherever it stands and whatever it holds,
`PlayerState.tongue`, the seconds into it: `out` to its `reach` past the lips and `back` in again,
when it can be stuck out again; the nearest body on foot within its `radius` of its tip, in its
sight, it eats (Eating, below); Yoshi's is the one there is; with a `float`, the `float` action (the jump
key held, which the touch JUMP button holds too) taken up coming down holds the fall, `PlayerState.floating`:
its fall is turned toward the float's `speed` (at once, or at its `pull`, and with a `brake` the
harder the faster it falls, so any fall is turned in under half a second), a slow sink for Peach
and a climb for Yoshi, whose flutter it is and carries him 2 m over the top of his jump, the
highest anyone gets, for as long as it's held, up to `seconds` between one landing and the next
(`floated`, counted once the fall has come round to that speed, so a fall is braked first and
floated after), and a long jump and a ground pound don't float; a look whose style says so
(`Style.sparkles`) is given a few sparkles
under the body, `render/Sparkles.ts`, and one with a `shimmer` in `VOICES` that sound for as long as it lasts,
a loop of `Footsteps`) and a builder in `packages/client/src/render/avatars/` (`LOOKS` in `index.ts`, a dynamic `import()` of its module,
which the compiler asks for). Everyone on foot is a `Figure` (`render/avatars/Walker.ts`): the
builder makes the avatar's parts under the base node and says which plays which role (what tips
with the look, a head, the legs, the free arm, the weapon arm with its grip and the way it reaches
in the model) and the numbers its walk takes (swings, bob, sway, how it idles, how it lies dead), and
`WalkerAvatar` poses every figure the same way: standing, walking, aiming what it holds, falling,
climbing a ladder, sat driving a kart and lying dead. Which way the body faces is the sim's
(`PlayerState.facing`, walker.ts `turnBody`, in every snapshot), so every client draws it alike
whenever it first saw the body: empty-handed, the way it's going (the look only turns its head),
kept when it stops; with something to aim, its look, so the aim shows; on a ladder, the ladder; got
out of a kart, the kart's way. The body comes round to it, and a `headless` one (Tung Tung Tung
Sahur, his face on the log) standing still turns whole to the look. Standing still, every
figure idles (`Idle`, `STANDING` in `Walker.ts`), faded in as its stride stops and out as it moves,
and never in the air, dead, on a ladder or in a kart: it breathes (the body rising a share of its
height, so one set of numbers suits every size, and the arms easing out), rocks from foot to foot
over a few breaths (its `rock`), and on one breath in four its head (a figure with a `head`) looks
aside and back over its turn to the look, as a jointed body's idle does, so it never hides where
the player looks. It costs a few sines a frame on transforms the walk sets anyway. SpongeBob's cast stand as `LIVELY`, bigger, as cartoons do. A figure's
`idle` gives only what of it differs, a facet it can't have or that its `extra` already does set
to 0 (Tung Tung Tung Sahur's log sways on its own and his bat arm is his `extra`'s; Gary has no
feet to shift onto), so a new figure idles with nothing to do: look at it stood still a few
breaths, glance and all, and say in the PR what it sets. For its pose, it watches how it moves from where it's drawn, which for a player's own
body is between its last two sim ticks (`Prediction.between`) and for anyone else between two
snapshots, either held still where a tick or a snapshot comes late, with a hair of drift as a
correction dies away. So nothing is read from a speed taken frame to frame (a hold makes it zero
and then double, and a pose hung on it flickers): the
heading is taken over the time since the body last moved by more than that drift, and in the air
only which way it last moved is read, up or down. A body dying leaps `DEATH_LEAP` of its height and goes
over in the air, landing as it lies (`WalkerAvatar.lie`); one first seen dead just lies. Motion is written there once, for all of them, and an avatar's
own touches (a tail, a twitch, feet that lift) are its `extra` hook. A body that differs by a
number (how far a leg swings, a two-part tentacle, no legs at all) is still a figure; one that
differs by a rule (a sidestep, a slither, tentacles wrapping the rungs, running on a kart's
steering wheel) extends `WalkerAvatar` and overrides that one phase (`walk`, `climb`, `sit`, `lie`
or `aim`), registered in `LOOKS` by its class (a `BodySpec` names it as its `avatar`), and the
walker never asks which avatar it is posing. A Sketchfab
model goes through `packages/client/scripts/avatar-model.py` into a `<name>Model.ts` and a texture
atlas (`public/assets/textures/avatars/<id>.png`, fetched with the look's chunk, see Client
loading); a trunk on two arms and two legs is a `BodySpec` (`Body.ts`), and one with
a whole skeleton a jointed body (below). Tung Tung Tung Sahur (`Sahur.ts`) is rigid parts from
`scripts/sahur-model.py`: a sculpt's log and legs with arms and a bat drawn by the script, every
part closed and turning on a joint sunk in the log, the bat in its left fist and an item in its
right; the builder's `extra` poses the bat arm (carried, swung on a strike, held clear on a ladder).
Sandy (`Sandy.ts`) comes from a model with no rig at all, one mesh in separate pieces, so
`avatar-model.py` gives each bone the pieces that lie where it is (a `Piece` by side, height and
how far out, turning on its inner end, its bottom or its front) and thins each piece on its own
(`apart`); the helmet's glass is left out of the mesh (`skip`) and drawn by the builder as a clear
dome the size the model file gives (`glass`). Mrs. Puff and Larry the Lobster (`Puff.ts`,
`Larry.ts`) are on that game's own rig, a head, two arms and two legs on a trunk (and Larry's
tail); her eyelids, which the rig binds shut, are left out of the mesh (`bare`), and her eyeballs,
cream in its texture, painted white (`whitened`); the shine drawn on his claws is painted over
(`plain`). Rebuild the bots' maps after
adding one, and keep it as cheap as the ones there (triangles, one mesh, a small atlas), with the
numbers in the PR.

A character that should move like itself is a jointed body (`render/avatars/Jointed.ts`,
`JointedAvatar`, a `WalkerAvatar` that poses every phase itself): a whole skeleton (hips, spine,
chest, head, arms with elbows, hands with fingers and a thumb, legs with knees and feet) under a
model from `scripts/jointed-model.py`, which reads a rip of the character's own model (Mario's,
Luigi's, Wario's, Waluigi's, Peach's and Daisy's are on one rig, in a T-pose), moved by animation clips (`render/avatars/clips.ts`):
frames of where the hips are and how each bone is turned, drawn by an animator, never worked out.
Mario's are Super Mario 64's own (`sm64Clips.ts`, baked by `scripts/sm64-clips.py` from a
rigged, animated rip of that game's Mario: each source bone's turn from its T-pose carried onto
the jointed body's, the hips in leg lengths so a longer-legged body bobs as far for its size, and
each frame stood on the ground). A `Style` is its clips (idle, walk, run, jump, fall, land, and
for a look with the move a `leap`, a long jump played takeoff to landing, `double` and
`doubleFall`, the second of a chain of jumps going up and coming down, `triple`, its third, a
somersault fitted to the flight so it's over just before the landing, and `pound` and
`pounded`, a ground pound turning over into the seat it drops in, then landing sat and getting
up, and `crouch`, `crawl` and `backflip`, sat low, a cycle of the crawl's limbs, and the backward
somersault of the jump out of it, fitted to its flight as the triple's is, and `float`, hanging
in the air through a float, and `die`, dying where it stands, played once and held where it leaves
the body, in the leap's place: the game's own reel and fall, which Mario's whole family plays) and a few numbers; the frame's pose is those sampled and blended: the idle into the walk or run at the
point in the stride its feet have got to (the footsteps' phase, so feet land with their sounds,
and the stride is the same at any speed, the legs only quicker), the jump going up into the fall
coming down, and a landing as hard as the drop. Don't invent a character's motion from numbers:
it reads as wrong however it's tuned. Find its clips. The walker turns the body as it does any
figure's, and the jointed body leans into the turn by the style's `bank`; with something to aim,
its hips turn toward the way its feet go and its chest back, running the stride backward past a
point. A landing's weight is the drop from its highest point. Every change of pose runs from
rest to rest over a few frames, never snapped. The poses no clip covers (on a ladder, lying dead)
are written as a `BodyPose` (`render/avatars/motion.ts`), which the rig solves, bending each leg
to put its foot where the pose says; on a ladder each fist and foot is put on a rung of it
(`rungHeld`, `Rig.reach` and `Rig.tread`), the hips an arm's length back. A clip's arms are as
long as the body it was drawn on, so where its hands have to be somewhere on another body the rig
puts them there over the clip: sat in a crouch, flat beside the head (`Rig.clasp`), each as far
out as rests it on whatever of the head is under it (`Rig.resting`, from the head's relief and the
hand's vertices, the model script's `skull` and `mitt`), so it touches the head and is never in it. Characters on one rig can share clips (Luigi plays
Mario's, his legs running on in the air, and Wario plays them on his own short, wide-set legs with most of the arms' swing taken out and
his body rocking over each foot, the style's `arms` and `waddle`; Waluigi plays them as they are), and a new one is a row in the model script's
`CHARACTERS`, its files, and clips of its own if it moves its own way. What the family shares is
said once and each member is that with its own over it: on the client `SM64_STYLE`
(`render/avatars/sm64.ts`), a character's style spreading it and setting its own numbers or its
own clips in the places it differs; in the sim `SM64_MOVES` (`sim/avatars.ts`), a row spreading it,
setting its own over a move (Wario's pound) and adding what is its alone (Peach's float). A move
is its field on the row, its state on `PlayerState` and its clip in the style, each optional, so a
character has any mix of them. Peach moves her own way
wherever Mario's won't do for her: her idle, her walk, the quick walk she has in a run's place, her
jump, fall, landing and float are Super Smash Bros. Brawl's (`peachClips.ts`, baked by
`scripts/peach-clips.py` from her files in that game, which `scripts/brawl.py` reads: the model's
bones and the animations' keys), and the rest Mario's; what the two bake scripts share, carrying a
source skeleton's poses onto the jointed body's and writing a clips file, is `scripts/clips.py`.
Daisy is Peach over again in her own model and voice: Peach's row in the sim, her style and her
skirt; her hair is short, so it has no tail. Yoshi (`Yoshi.ts`) is
on that rig from the hips to the fingers, and on foot moves as Super Mario Odyssey moves him
(`yoshiClips.ts`, baked by `scripts/yoshi-clips.py` from his file in that game, which `scripts/bfres.py`
reads as it does a Mario Kart 8 Deluxe driver's: standing, his walk and run, his jump, fall and
landing, and the kicks of his flutter; of Mario's he plays only the death, which the script copies
out of `sm64Clips.ts` into his own file, so he fetches none of the rest), with a tail, a jaw and a tongue
of his own: the tongue, bound stuck out its whole length, is kept shrunk away into his head until he
sticks it out, when his look's `parts` stretch it to its reach, turned toward where he looks, drop
his jaw and his style's `tongue` clip lunges him over it from the waist up (Odyssey's, its hips'
lean given to the spine, `yoshi-clips.py` `waist`), whatever his legs are doing.

A look can come in colours: its row's `colours` (`sim/avatars.ts`), each by name with the colour
it is, its own first. Whoever wears it is in one of them, which rides where every player's
colour does (`PlayerState.color`, an `Appearance`), so nothing else on the wire says it:
`colourOf` names which of its colours that is. It's the look's, never its player's: the Room
keeps the colour each player goes by apart (`Seat.colour`: their own, or a game's team's,
`ModeRoom.recolour`), which is what a body is in whenever its look isn't worn in one of its own,
so a Yoshi keeps his colour on any team and whoever changes out of him is back in theirs. Its
own command is its own colour and `<colour>-<command>` each of the rest (`lookForCommand`, which
the Room puts its wearer in with the look, `becomeAvatar`), in a game as in a lobby, each a
button of its own on the commands card and a choice of its own in the skin dropdowns
(`app/skins.ts`), and a person joins in the one their `?color=` names (`colourCalled`), else in
its own, as a bot by `-s` always is. On the client its figure says it's painted in its
player's colour (`Figure.color`), so a change of colour makes it afresh, in that colour's atlas
(`atlasOf`, `<id>-<colour>.png`, which the model script writes from that colour's pictures:
`Character.colours`). Yoshi comes in Mario Kart 8's nine (`YOSHI_COLOURS`: green, red, blue,
light-blue, yellow, pink, black, white, orange), so `/yoshi` is green and `/red-yoshi` red.

A model may carry bones no clip or pose turns (`OwnBone`, the model script's `OWN`, a character's
`own` there). Some are their look's to move (`JointedSpec.parts`, made from the bones it asks for
and run after the frame's pose: Yoshi's tongue). The rest move
by themselves after the frame's pose (`render/avatars/soft.ts`, run as the figure's `extra`).
Peach's skirt (`Skirt`: three rings down from the hips, with the model's `hem`) is a stiff bell
that hangs straight down the body's frame however the hips lean, its hem carried level only as far
as keeps her knees and ankles under it (a foot may show under the hem at the end of a step), pushed
wider where they are further apart than it is, tipped whole over legs held out further still
(right over them, sat with them up in front of her in a ground pound), gathered up short of the
floor when the hips come down, and taken round with the hips in a somersault; the model script
closes its hem with a lining (`lining`), so nothing shows up it when it tips. Her legs move under
it and stay out of sight: a knee or an ankle out past the cloth as it hangs that frame (a leg
quicker than the skirt, a long jump's two further apart than it spreads) is turned back in under
it (`Skirt.tuck`). And on her feet her hands rest on it, never in it: an arm whose palm a clip has
left inside the bell (`Bell`, measured off the model's skirt vertices) is swung out from the
shoulder until the palm lies on the cloth (`Rig.drape`, `Skirt.clear`). Her ponytail (`Tail`, with the look's
`tail`, the way each link runs as the hair is dressed) is a chain of points that fall, are pulled
toward that dressing and drag, kept off the head and the floor, worked out from where the body
stands so the body's stepped travel never yanks it: it hangs down her back, swings behind a turn
and a start, and trails a run a little.

Its walk is a row in `GAITS` (`render/avatars/gaits.ts`): the metres between its footfalls, which pace
its step sounds and its limbs alike (longer the faster it goes for a look whose row `lengthens`,
`strideOf`: Yoshi's, so his run and his run under a rider are longer steps, hardly quicker ones; and, for a look that crouches, its `crawl`, the metres between
its hands coming down, each a shuffle, quieter and lower than a step), what a footfall sounds like (the thuds, a bar of its own
sounds, or a loop) and the sounds' pitch; the swing of its limbs is the renderer's. Ask for each
when adding one. What it says in its own voice is its row in `VOICES` (`audio/voices.ts`), which
every look has: ask for its lines when adding one, and then, as a question of its own, which of
them it cries at a kart's boost (`boost`, below; none unless told). Its `enter` is its intro, the line every character is expected to have (empty
until its recording is added): said as a player switches to the look, to them and everyone near,
until they switch again (`Sfx.hush`; the home screen's stops at the next pick too),
on the home screen as the look is picked (`Sfx.ts` `audition`), and to the player alone as they
come into the world wearing it, after the start press (with longer to arrive, `START_INTRO_LATE_MS`). An intro is `lazy` in `SOUNDS`
and played with `Sfx.soon`: fetched the first time it's said within earshot and played as it
arrives (let go if that takes over `LATE_MS`), so a client pays for the intros it hears and no
others. Adding one is its file (mono mp3, levelled to the others' loudness), a `lazy` row in
`SOUNDS` and its name in the look's `enter`. The rest only some looks have: its sounds
for a jump in the swoosh's place (`jump`, by where the jump is in a chain of them: the first, the
second, the third, the last one given serving the rest; a look with no chain picks any of them
each jump), its cry through a float (`flutter`, Yoshi's, said as the float begins and stopped as
it ends), and the takes it picks from on a long jump, at a hit (heard by
everyone near, never before the last cry has run out nor within `CRY_GAP_MS` of it; its own player
hears it over the hurt sound, which sounds at every hit whatever the look, so a spray's run of
hits, fire's and ice's, is a hurt sound at each and a cry at a time) and a moment after a kill (`Game.say`);
its `boost`, what it cries as the kart it drives begins a boost (a drift's, a trick's or a boost
pad's), heard by everyone near and held off like a hit's cry while its last cry sounds (`Game.cry`,
so two boosts a moment apart are one cry): takes of its own or borrowed from its other lines (none unless given), each
played at the one volume (`BOOST_CRY`) whichever line it's from, since the lines' recordings are level and it's only their volumes that differ (an
intro's is over twice a jump's), and sent for as the look is first seen driving; and its `death`,
which its own player alone hears over the death screen (cut to its ten seconds; the respawn ends
it), `DEATH_SOUND_DELAY` after dying so the hit that killed them sounds first, as any hit does,
and over that hit's cry rather than cutting it as a look's other lines cut its last. While it
plays it's the player's only music: the theme they were hearing is gone by the time it starts
(`Sfx.endLoops`) and none comes back until it ends (`Game.music`). A
hurt, a kill and a death are `lazy` too, sent for (`Sfx.want`, `Game.wantVoice`) as a look is
first seen worn, a death by its own player alone, since they have to be there the moment they're
said; a hurt or a death that hasn't arrived is left out, and a kill not here yet is played as it
arrives (`Sfx.soon`). Keep to one of those for any sound only some players hear: everything else in `SOUNDS` is fetched by everyone up
front, which is right for what anyone near can hear at any moment and wrong for anything long
or rarely heard. A clip cut from something longer gets a `swell` and a `fade` in `SOUNDS` to suit
how its cut begins and ends (a one-shot's `fade` dies away into its end): listen to both ends of
every new recording, a death's above all, since one shorter than the death screen ends in silence,
where a hard stop is plain. A death as long as the death screen takes no `fade`: the respawn ends it.

Every sound is level with the rest of its set, so no clip stands out from its neighbours: a set
is the sounds a player hears as one kind of thing and compares (one character's hit cry beside
another's, one footstep beside the next), and every sound in a set plays
within 1.5 dB of the set's middle. `python packages/client/scripts/sound-levels.py` is the measure:
it lists every sound in `SOUNDS` by set with the loudness of its file (over its sounding part
alone, weighted as hearing is, so the silence round a clip, a gap in it and a long tail don't count
against it as they do in a plain mean), its `volume` and what the two come to, flags any that
stands out, and exits 1 if one does. Run it whenever a sound is added or its `volume` changed, and
put its lines for the new clips in the PR. Level the file itself to its set's loudness and give it
the `volume` its set has (the comment in `SOUNDS` ranks the kinds of line against each other),
never a `volume` of its own to make up for a quiet file. A new kind of sound that should be level
with others goes in a set in the script; one meant to differ from its neighbours (a soft landing
and a hard one, the two guns, a tentacle's light plop and its heavy one), and a dragon's roars
and cries, each set to carry across the world, stay out of them. Music isn't in `SOUNDS` (see
Music): a piece's loudness is its row's, measured as it's cut.

Craft a character with love: look at it in every state before the PR, and put the shots in it.
Standing and idling, walking, holding and aiming each weapon, firing, hit, dead, on a ladder, astride a Yoshi; from the front,
the side and behind; and your own body in third person. The model's bind pose decides how the arms
hang (`armsDown`) and where the palm is (`model.hand`), and a held gun has to sit in the hand with
its barrel along the look: the weapon arm is turned from its `reach` (shoulder to hand as the model
holds it) to the look, and the grip at its hand turned so the barrel runs that way.

Audit every look in every state, up close: standing, idling a few breaths, walking, each weapon held and aimed up and
down, firing, hit, dying, dead, on a ladder with and without an item, driving a kart with the
wheel straight and full over, riding a Yoshi (stood, walking, running, in a jump and a flutter:
sat on him, never stood on him or behind him; a trunk bigger than he is may take him in, but
nothing of him comes out its far side; none of its own limbs through itself, its feet off the
ground; see Riding), and any move of its own. A look with a saddle of its own is
audited ridden too, under a small rider, a tall one and one in a skirt. A
sheet of the whole body hides what's wrong at a hand, so look at the hand itself from the front,
the side, behind and above for each weapon: a weapon is held by its handle (`HANDLE` in
`render/Weapons.ts`, whose middle `HeldItems` puts at the hand's grip), so the handle is in the hand
as that hand can hold one (in a fist, in the gap between a claw's pincers, against the palm of a
hand that can't close) and the weapon's body lies over the hand or ahead of it, never through the hand or hidden
inside it. What a look needs for that is its builder's to say: `hold` moves the handle from the
grip, `roll` turns the weapon arm about its length as it aims (a hand turned thumb up, a claw's
pincers closing on a handle from its sides), and `itemScale` draws the items to the body's size. When something every look
shares changes (the walker, a weapon's shape, a rig), audit every look it reaches, not the one the
change was made for.

### Liveries

A look's livery (`render/liveries.ts`, `LIVERIES`) is what anything made out in its wearer's name
is drawn in: a primary colour, the one the look is known by, a secondary that goes with it, and an
emblem, a picture of a badge (the look's mark on a disc, filling the picture edge to
edge) in `public/assets/textures/emblems/`, about 5 KB, fetched by whatever first draws it. A kart
wears its dropper's as they appeared when they dropped it (see Karts; `Appearance`, the look and
the colour, which is what the Room keeps and sends of it), and the heart a dead body leaves is
its player's (`render/Pickups.ts`: the heart in the primary, the emblem on a disc a hair off each
face, sent for as the body is seen dead and left off until it's here). Its primary is also the
colour a player goes by wherever they're named or marked: the ring round their emblem on the
roster, the name over their head, their pin at the screen's edge, their mark on the maps and their name in the chat all read
`nameColour`, which lightens one too dark to read on the dark those are drawn over. And its emblem
stands before their name, a tiny round badge, wherever players are listed: the roster, a menu's
board of them (a game's teams, its racers) and a leaderboard whose lines are players (`ui/emblem.ts`, from `emblemAddress`). The Mario family's are Mario Kart 8's,
the colours and the emblems `scripts/kart-model.py` takes from the Standard Kart's rip. The rest
are made here, their emblems drawn by `scripts/emblems.py` (a row each in its `EMBLEMS`: the
disc's colour and its mark, a picture or one drawn there). Every look has one (`liveryOf`): a
look's row in `LIVERIES` says only what of it is its own, and what it leaves unsaid, or all of it
for a look with no row (the standard body among them), is its wearer's colour over black and the
default emblem, the game's initials on a white disc, the K over the W on a diagonal. Their
picture has them in a key red (`INK`) that the client paints over with the livery's primary as
it's drawn (`emblemPixels`, with a dark line round the letters so a pale primary still shows), so one picture serves every colour, and whatever keeps an emblem
as drawn keeps it by `emblemKey`. A row can be worked out from how its wearer appears: Yoshi's
is his wearer's colour over his egg's white, under the egg of the colour he's drawn in, Mario
Kart 8's (`scripts/kart-model.py` writes the nine and prints their colours). Elizabeth's row is her white over the orange of her feet, and
the site's logo, which is her, on a dark disc. Every other look's row is two colours off its
own model, what most of it is and what it wears or is marked with, under the default emblem
until it has a mark of its own: a picture of them or of something of theirs, cut out of its background
(`scripts/marks/`, with what it is and where it's from beside its row in `scripts/emblems.py`), and
drawn there only where there's no picture to go off. A new
one is a row in `LIVERIES` and, with a mark of its own, its emblem's picture; nothing that wears a livery has to know the look.

## Eating

A tongue eats (`sim/eating.ts`): the nearest body on foot any of whose hit shape comes within the
tongue's `radius` of its tip (`tongueTip`: out of its `mouth`, under the eyes, the way the look
goes), with nothing between it and the eyes, is caught, and from then is `PlayerState.eaten`, one
field through three states. In a `mouth`: carried on the tip as the tongue comes in and held at the
lips, put there by the Room every tick, until the tongue's `swallow` seconds after the catch, when
it's laid (or let go where it is, if whoever caught it has died, left, got into a kart or been eaten
themselves). In an `egg`: laid a little behind whoever ate it, where a body fits, else where they
stand, and popped out and up (`EGG.pop`, a `throwWalker`), spotted in their colour. Out of it (`out`)
for `EGG.spared` seconds, free, and not to be caught again yet, so nobody is kept in eggs. A tongue
holds one body at a time, and a kart's driver, a dragon and a ghost are never caught, nor its own
rider or steed; a rider or steed caught by anyone else is parted from the other where they are.

A body in a mouth or an egg is `captive`: `stepEaten`, which `stepPlayer` runs for the Room and the
client's prediction alike, lets go of its keys, so it walks, jumps, fires, scopes and swings nothing,
and the Room takes no click, no action and no kart of it (`applyActions`, `use`, `Garage.runInto`).
Its look is still its own. In a mouth it isn't stepped at all; in an egg it's stepped as a body with
no keys held, so the egg falls, slides on ice, is thrown by whatever throws a body and is hurt by
whatever hurts one, a fall and the ground past the edge among them, and dying in it ends it. The
egg holds `EGG.least` seconds whatever its player does, breaks once their movement keys have been
held `EGG.mash` seconds in it, and by itself at `EGG.most`, which is all a bot that stands still has;
a fighter with the wits holds them (`Player.eaten`, `fighter_bot.py`).
The Room's part is one call a tick (`stepEating`, on its `bodies`, after everyone's own step);
nothing of it is a message, every client reading `eaten` off the snapshots.

On the client an eaten body is its avatar's to draw (`render/avatars/Egg.ts`, which every figure on
foot has): on the tongue it's drawn in toward its middle, in the mouth not at all, and laid, as an
egg (Super Mario Galaxy 2's, 600 triangles, written by `scripts/egg-model.py` into a chunk of its
own, 8 KB, sent for as a body is first seen on a tongue, with no egg drawn until it's here; under a
picture painted on the client in the spots' colour; as tall as the body in it, all but, and never
under 1.5 m) that swells out as it's laid and rocks for as long as its player's keys are held,
its shell flying apart as they come out. Their own view watches it from the boom whatever the mode
(`View.watching`), the line under the hearts says how to get out (`ui/Condition.ts`), and the legend
is that key alone. What's heard of it is `TONGUE_SOUNDS` (`audio/voices.ts`), all `lazy` and sent for as
a look with a tongue is first seen worn: the tongue going out, from whoever stuck it out, and from
whoever it catches (flat to themselves) the catch, the swallow as they're laid, the egg worked at
for as long as their keys are held, and it breaking (`Game.licking`, `Game.eating`).

## Riding

A look with a `saddle` (its row in `AVATARS`; Yoshi's is the one there is) is ridden
(`sim/mounts.ts`): a person on foot who comes down on its back, their feet falling within the
saddle's `reach` of it (`saddleSeat`: `up` over the steed's feet and `back` from its middle), is sat
there, and from then the two are a pair, `PlayerState.mounted` on each (`as` a `rider` or a
`steed`, `with` the other). Running into it does nothing, a bot never mounts, and a body dead, a
ghost, in a kart, eaten or on a ladder neither rides nor is ridden. What each held and wore is put
away (`kept`) until they part, and kit is refused meanwhile. The rider's frames move the steed's
body as their own (`stepPaired`, which the Room and the rider's prediction both run): its look, its
jump and flutter, its tongue, the run, at the saddle's `walk` in its own walk's place (10 m/s,
16 run), and the rider is sat on the saddle every tick; the steed's own frames move nothing, only
its look and its exit. Either ends it with the exit action (E, the touch OUT button; `part`): the
rider gets off behind it (as a driver gets out behind their kart: the nearest spot behind with
room, else on through it to its front, `Structures.stepOff`), or the steed, once the ride is `MOUNT.settle` (3 s) old, throws them off its tail
(`canPart`, which the hint, the legend and the OUT button ask too, so a steed is offered E only
once it works), and that back doesn't take them on again for `MOUNT.off` or `MOUNT.shaken` seconds
(`as: 'off'`). A pair either of whom can no longer be in
one (dead, gone, a new body, another look, eaten) is parted where they are (`stepMounts`, the
Room's one call a tick, after everyone's own step), so a steed that dies drops its rider. Each is
hit as its own body, the rider from the seat up (`SEATED`, as in a kart), so where a shot lands
says who it hurts; a landing is the fall of them both (`room.ts` `fall`).

On the client the rider is one more thing its player's prediction carries (`Prediction` steps the
steed with them, as it does a kart), their view is their steed's, watched from the boom
(`MOUNT_VIEW`, `View.watching`) as the standard body sat there would be, whatever their own size
and field of view (`riderBoom`, `game/View.ts`), so the pair sits in one place on screen whoever
rides, as a kart does, and the steed's own view is carried with its body. The hint bar
and the legend say how each gets the other off (`MOUNT_HINTS`, `legendOf`), the rider's legend is
the steed's moves, and on touch OUT stands where a kart's does. Getting on is said in the log
("ann mounted bob", to everyone) and heard
(`mountSound`, `audio/voices.ts`: `lazy`, sent for as a look with a saddle is first seen worn). A
body is drawn on a `Saddle` (`render/avatars/Saddle.ts`) as it is on a kart's `Seat`: every figure
on foot has `astride` (`Walker.ts`: sat on the middle of the saddle, by its hips or, for a trunk
that hangs under its legs' pivots, by its `Figure.seat`, a leg down each side of the back under
it, its arms down at its sides as it stands; a big trunk is sat there all the same, the steed's
head out ahead of it, since what of the steed is inside its rider is hidden and sat back or up it
reads as stood on it), steeds are drawn before riders, and the saddle is the steed's
avatar's to place each frame (`Figure.saddle`: a point of the body it's carried on, which it stays
level over however the body leans, and its `crown`, the top of the saddle as it's drawn, which
leans with the part of the body it's drawn on: Yoshi's shell is on his spine). Plankton, too small
to sit astride one, stands on its crown (`Plankton.ts`). A rider's feet hang no lower than the saddle's `drop`, most of
the way to the ground under its steed, so legs longer than the steed's are held ahead (a figure's)
or bent at the knee (a jointed body's, `Rig.straddle`) and never stand on the floor. A skirt is
draped over the saddle (`Skirt.draped`, `soft.ts`): hung upright, drawn in and carried back as far
as rests its front short of the saddle's `neck`, where the steed's body rises ahead, its hem most
of the way down to where feet hang, and the legs folded astride under it out of sight
(`Skirt.straddle`); its wearer's hips ride `DRAPE_RISE` over the saddle, so the steed's back and
tail are under the bell and not at its narrow top, at a run as stood (look from behind). Yoshi and a jointed rider move as Super Mario Galaxy 2 has the two of
them (`JointedSpec.saddle`, `yoshiRideClips.ts`): ridden, Yoshi plays his `carrying` clips in his
style's place (stood leant forward under his rider and looking about, his walk and run, his jump,
fall, landing and flutter, his tongue), eased in and out as he's mounted and left, and hands his
rider the same moment of the `rider` clips (`Saddle.riding`), so the two play in step, the rider's
hips moved by the leg the clips were drawn on (`RIDER_LEG`) and not their own, so long legs
bounce no further than Mario's. A steed's head has to stay out of whoever is sat behind it: the
saddle says how far its chest has reared from how it stands under a rider (`Saddle.rear`, in a
jump or a flutter), a figure leans back from the seat by as much, its legs staying down
(`astride`; a jointed rider's clips lean it), and the steed's head is held to `HEAD_BACK` past
where it is stood (`Jointed.ts` `lowered`). Both are
baked by `scripts/ride-clips.py` from the game's own files, which `scripts/j3d.py` reads (its
archives, a model's joints and an animation's keys): the game stands Mario on a joint of Yoshi's
hips, which is the point the saddle is carried on (`SADDLE_ON`, `Yoshi.ts`), and each of the
rider's frames is turned as that joint is on Yoshi's.

## Bumping into people

Bodies on foot keep out of one another sideways (`sim/crowd.ts`): every step a walker takes, the
Room's and its player's prediction's alike, is `stepInCrowd` (a steed's in `stepPaired`), which
puts it back out of anyone the step took it deeper into and eases it out at `EASE` of anyone it
was already in (two set down on one spot, a rider got off on a steed). Who it's held to is the
`crowd` (`crowdOf`): every body that's solid as it was when the tick began, where it'll be by the
tick's end going as it was. That's what a client can tell of everyone from the last snapshot it
heard, run on a tick for each frame ahead of it, so walking into someone stops you there on your
screen and the Room's, and only what someone else's keys did since is ever corrected; and the
Room steps a late player's bunched frames each against the same crowd, so a body is never stepped
through another. Walking into someone stops you and doesn't move them, and off their middle slides
you round them. Two meet only with each one's feet under the other's waist, so a body stood on a
head or jumping over one isn't pushed. Solid is a walker alive, no ghost, not in a kart, a rider's
seat, a mouth or an egg, nor climbing, pounding, long jumping or thrown: whatever moves a body its
own way passes through people while it lasts and is eased out of them after. Nothing else knows
of it: a kart, a shot, a tongue, a pound and a strike reach a body as they did, all further than
two bodies keep apart.

## Player classes

A class is what kind of body a player has (`packages/shared/src/sim/classes.ts`): every avatar names
one (`AVATARS[id].class`), and `stepPlayer` applies the look and the held item every class shares,
then the class's own `step`. A `ClassSpec` carries everything the Room, the client and the bots need
to treat the class on its own terms: a full life and its HUD rows, whether it takes the kit (weapons
by command, gear, `/speedy`), whether bots may wear it, its own tap actions on keys of their own (reported in `InputFrame.actions`
like an item's and announced by the Room as `action` messages), whether it `fits` where a player is
switching into it, `enter`/`exit` for its own state on `PlayerState`, its `hitShape` for shots (a
capsule or spheres, `combat.ts`; a hit lands on a `HitPart`, the head, the body or one of the
shape's weak points by number), `hurt` for what a hit on a part costs when it isn't the damage as
it comes, and where a dead one `lies` for the hearts it leaves. The walker
(`walker.ts`) is everyone on foot; the asian dragon (`asian-dragon`, `dragon.ts`) is a head sphere flying where its rider
looks, at the forward input's share of cruise, with a spine of points following it, kept 5 m up and too big for a door, its head turned
toward the look only as far as the neck lets it, breathing a wide cone where the head points
(the look's own hold item: the light dragon's `firebreath`, Colgera's `frostbreath`) and roaring on
A, S and D (on touch, a throttle in the pad's place, slid up for the speed and left where it's
put, since forward is the only way it moves, and no JUMP); a new one climbs straight out of the ground, head up, until its whole spine is out. Its
rules are in that file; its body is its look's (`DragonShape`, the `dragon` on the look's row in
`AVATARS`): the spine's links (metres from the eyes to the first point and between the points after
it, so a skin with a long rigid stretch of body has one long link there), the head's and body's
radius, its `underside` (metres the model reaches below the eyes and below a spine point, where a
dead one's points come to rest over the ground, so a flat body lies on it rather than hanging at
its radius), how fast it cruises and how tight it turns, its `weak` points and how it comes up
(`rising`), all as the model has them, and its `size`, how many times that the dragon is:
`dragonShape` hands out the links, radii, underside, turn and weak points at that size, the client
draws the model that many times over, and the row's hitbox and the camera's boom (`DRAGON_BOOMS`)
go with it, so a dragon grows or shrinks by that one number (and the bots' bodies map, which carries the
hitboxes). A weak point (`WeakPoint`: the link it's under, how far `below` the link's middle, its
radius) is a sphere hung under a link, there only while the link lies flat enough to have an
underside (`weakPointAt`), and a shot reaches it only from below (`combat.ts` keeps it out of a
shot coming down), but from below before the head's and body's spheres, which reach well under the
underside it's set in; a look with any is hurt through them alone (`hurt`: a whole heart a crystal,
the bullet that reaches one shattering it, a spray washing over it (`ItemSpec.shatters`),
`DragonState.shattered` over the wire, and nothing for a hit anywhere else or on one already
gone), so Colgera's three rings are three crystal hearts.
With `rising` the look comes up in a storm (`Room.storm`): a disc of ice on the floor under it
(`frost.ts` `frostDisc`) and a blast that throws every walker within reach away and up for its
damage (`throwWalker`). A life is a `LifeSpec` (hearts, the HUD's row and the sprite it's drawn
with: `heart`, or Colgera's `crystal`, each a pixel shape in `ui/Hearts.ts`), the class's unless
the look has one of its own (`lifeOf`: Gary's five hearts and Plankton's three, small bodies with
small lives). `becomeAvatar` (`player.ts`) is the one way a player changes look: a new look is a
new body at the same eye point, with the same hearts where the life is the same, the same share of
a full life where it's another life of hearts in the same class (so switching skins never heals),
and a full life otherwise (a new class, or crystals, whole ones to a weak point). The HUD's bar
(`ui/Hearts.ts`) and the roster read the worn look's life, and a heart pickup fills to it; a
fall's or a weapon's damage is the same hearts whatever the life, so a small one dies sooner.

A new look in a class is a row in `AVATARS` (with `item` for one that comes with its own weapon,
`regen` for hearts back steadily at `REGEN_RATE`, `hidden` to keep it out of the menu, `life` for a
life of its own), and for a dragon its shape there and a row in the client's `DRAGONS`
(`render/avatars/dragons.ts`): the model it's drawn from, what it rises out of the ground through
(the light dragon's, the ground itself rippling out from the body in rings, `render/GroundRipple.ts`:
a patch of the floor or of the structure's top it comes up through, following its slopes, drawn with that surface's own
look so only the bending shows, glowing white and barely gold as a pool round the body and a
little more on the crests; Colgera's storm, `render/Storm.ts`, a wide white pool lit blue at its
rim, crawling with static and rippling outward, with a gale of grey and white "+"s and white fog
whirling over it; either way, what of the body is still under the surface it rises from is
clipped, so a deck or a roof hides it as the floor does), and
the wave down its body (`Wave`, in metres of body: the spine's points ride it, so a body of rigid
pieces tilts along it joint by joint and a skinned one bends); with its voice in `DRAGON_VOICES` (`audio/Sfx.ts`: its roars by action and
the cry it rises with, each a `Call` with a take heard up close and, where the rip has one, a take
recorded from afar that plays instead past `FAR` metres) and its theme in its row in `VOICES`, and
how far back it's watched from in `DRAGON_BOOMS` (`game/View.ts`).

A new class is a spec
and its sim in a file of its own, a case in `PlayerClass`, and a row in `CLASSES`; nothing else
has to know it exists, except the client's `createAvatar` for how it's drawn, `VIEWS`
(`game/View.ts`) for how it's seen, and `BOARDS` (`ui/legend.ts`) for the key legend along the
bottom, a board of cells read off the player's state every frame (a walker's swaps to the climb's
keys on a ladder, keeping only the look's moves that work there). Every dragon is drawn by `render/avatars/Dragon.ts`: its model
puts a bone at the eyes, one wherever it needs on the spine (`along` metres behind the eyes) and
one hung on another for a part that moves on its own (the jaw; a wing, hung at its shoulder and
listed in `wings`, which the renderer beats, each pair behind the one before), and the
renderer carries each along the spine the sim moves; the pieces that go with a weak point (`DragonModel.weak`, a ring's
crown of spikes, the crystal plate in its hollow and the ice sealing the hollow over and under it,
drawn translucent so the crystal glows through) are hidden once the sim says it's shattered,
with a burst of shards where it was (`render/Poof.ts` `shards`), so the ring is left a hole. A
skin with a glow atlas (`DragonLook.glow`: `<id>-glow.png` beside its atlas, laid out alike, what
shines on it in the dark: Colgera's eyes, crystals and the veins through its ice, from the rip's
emission maps, with the self-light every skin has baked in) shines by that as light itself
(`skinMaterial`'s `glow`); the model script's `Look` says what paints each material and what of
it shines. The light dragon's is rigged by `scripts/dragon-model.py` (its
docstring says how) from a Sketchfab GLB; Colgera's (`colgera`, the Tears of the Kingdom boss: three
ring segments, each a rigid link of the spine, on a stiff spine with wings and arms) by
`scripts/colgera-model.py` from the game's own rip, a Collada file whose every piece is rigid on a
joint of a straight skeleton, so the sim's links are the rig's joint spacings and a bone sits at
the middle of each link carrying the pieces hung on it (the script prints the shape for `AVATARS`).
The helpers the model scripts share (reading a GLB, decimating, packing an atlas) are in
`scripts/glb.py`.

## Proximity voice

See [the voice flow](docs/voice.md) and [local setup](docs/development.md#proximity-voice).
Keep voice optional. The game must work without `VOICE_PORT`, and players who deny mic access
can still listen. Keep bots out of voice and keep personal audio settings out of `PlayerState`,
snapshots and the sim. The room master's choice of how voices are heard travels in `GameState.audibility`, from the ways
its mode offers (`GameModeSpec.voices`), and `voiceReach` is the rule it's routed by.

- Bind voice identity to the live game connection in `packages/server/src/voice.ts`. Keep the
  ticket out of URLs and logs. Never take a speaker ID from a browser.
- Change who can hear whom in `packages/server/src/VoiceRouter.ts`. Go (`infra/voice`) enforces
  the routes and individual mutes. Change how someone sounds in `packages/client/src/voice/spatial.ts`.
  Keep the outer radius shared (`VOICE_RANGE`). Mic and listening are independent.
- For transport changes, check WebRTC and WebSocket fallback, including a listen-only client,
  a voice reconnect and leaving the room. Run `npm test` and `(cd infra/voice && go test -race ./...)`.

## Music

Music is apart from every other sound (`audio/music.ts`): every piece the game plays as music is
a row in the shared package's catalogue (`content/music.json`, read as `MUSIC`: its `Credit`, its
title, what it's from and who it's by, either or both (`creditLine`), and the stages it's `fit`
for, see Game modes) and a row of how it's cut in the client's `audio/cuts.json`, and none of its
recording is in the repo. Every piece is in
every music setting and the guide's Music tab. `scripts/music.py cut` makes a piece from any source
ffmpeg reads (an MP3, an MP4), finding its loop itself (below), as segments of about 10 s, each
checked to decode to its exact length, in a folder named for their content, and writes both its
rows; `upload` (`npm run music:upload`) puts them on the Modal
Volume `kathir-world-music`, which the room containers and the lobby mount read-only and serve
under `/music` (`static.ts`, `infra/lobby.py`), and `pull` brings down whatever `cuts.json` names
that isn't here yet, which `npm run dev` runs first (`predev`; without Modal, dev runs without the
music). A piece
plays streamed (`Streams`): a few seconds decoded ahead, scheduled end to end on the audio clock,
each segment crossfaded into the next over the 80 ms it runs on with (no MP3 starts or ends
exactly on its samples), so its lead-in joins its loop without a seam, and all but its first two segments let go once it has
faded, so music costs memory by the segment however long or many the pieces are
(`__world.debug().audio` counts it). A player hears one piece at a time, by tier
(`game/Conductor.ts`): nothing while their look's death plays (see Avatars), the playing piece
gone as it starts and the one above coming back after; the piece on their stereo, if they've put
one on (SETTINGS, for as long as the page is open: any piece in the catalogue, in place of every tier under
it); from a game's results until its lobby is back its `RESULTS_MUSIC` (`audio/music.ts`: the
loss to whoever played it and took no place on its podium, the victory to everyone else, those who
only watched among them, from its first note as the results come up); while a game is played (its phase `playing`, so from everyone's new body at its
start) its soundtrack (`GameState.soundtrack`, see Game modes), whatever they wear; a look's own
theme (`VOICES`' `theme`), to whoever wears it; and otherwise the nearest of what's round them. Its
`heardBy` says who else hears a look's theme: `everyone` round the wearer, from where they are (a
dragon's, so one is heard coming), or the `wearer` alone (Elizabeth's, Katsura's theme from
Gintama). How loud a piece plays is where it's used, not the piece's (`Playing`: dB as
`sound-levels.py` measures them, against its cut's `loudness`; its falloff, swell and fade): a
look's theme's in `VOICES`, a building's `THEME`, a room's 3 dB under it, a soundtrack's `MODE_MUSIC`, so
every piece used alike is as loud. The nearest round them is a living player's theme that everyone hears, from its head, a
building's (`PLACE_THEMES` in `audio/Sfx.ts`: the Krusty Krab's hornpipe, SpongeBob's house's rag,
Tung Tung Tower's tower theme on every floor up to the roof, the YAML Mines' underground theme), measured from its walls
(`toKrustyKrab`, `toPineapple`, `toTower`; `toMines`, from the nearest way in) and heard flat across its grounds, the only one heard
from inside them, or the room's theme (`GameState.theme`), taken as `ROOM_THEME` metres off, so
either of the others near enough plays over it; kept until another is `THEME_HYSTERESIS` nearer,
one crossing into the next over the pieces' `swell` and `fade`. Each runs on from the first frame
its opening is here for as long as it could be heard (a building's for the rest of the visit), so
one taken up again is heard from where it has got to. A soundtrack and a room's theme are sent for
as they're dealt; a game's results' two pieces as it's played; a look's theme as its player takes it or it's first seen worn (`Game.wantVoice`). What's playing
is credited beside a spinning disc (`ui/NowPlaying.ts`) in the menu's head and, on a mouse device,
under the corner's buttons. Anything that should one day carry music of its own (a power-up, say)
is one more tier in the conductor. A looping sound is cut on exact samples and encoded
with LAME (ffmpeg's `libmp3lame`), whose header the browsers' decoders read to trim the padding,
so the loop and the join from its intro are gapless; check a new one decodes to its exact sample
count before trusting it.

### Adding music

Kathir hands over recordings (rips of a game's or a show's tracks, in a Drive folder, a zip or a
branch) and gets back one command to run. The whole of it is yours:

1. **Fetch** them into the scratchpad, in a directory of their own. From a shared Drive folder,
   list it with the Drive connector (`search_files`, `parentId = '<folder>'`) and fetch each file's
   bytes with curl from `https://drive.usercontent.google.com/download?id=<id>&export=download&confirm=t`,
   so the audio never passes through the context. Files uploaded to a session's chat live only in
   that session's container: cut them there.
2. **Name** each: its id (kebab case, the piece's own name: `gusty-garden-galaxy`), its title as the
   source titles it, its `from` (the game or show in full: `The Legend of Zelda: Breath of the
   Wild`), its `by` for a song rather than a score (the singer or the band: `Manuel`), and its fit
   (Game modes: `lobby` for something bright or calm to wait to, a mode's own for what suits its
   game, a race's driving, a shootout's a fight; none, only played when picked).
   Look over every piece's fit while you're there, so a mode's Random deals a spread. Run all of it
   by Kathir in the chat and take his answer as given: a piece's credit and fit are his, as a
   changelog row is.
3. **Cut** each: `python3 packages/client/scripts/music.py cut <id> <file> --title T --from F --fit
   ...`. It finds the loop (the lag the music repeats at for longest, measured to the sample,
   started where its join matches best, with a crossfade baked across the join) and prints where,
   how exactly the music repeats and how well the join matches, and refuses a join under 0.9. A
   piece that never repeats is said to: give it `--whole`, which loops it from its first sound to
   its last with a rest. A loop at half or twice the length you'd expect, a lead-in that's most of
   the file or a join it refuses wants a listen and `--loop A B`. Nothing is levelled: the cut
   keeps its source's loudness, which cuts.json records and every use plays it against. Each
   segment runs `OVERLAP` (80 ms) on into the next, and the player crossfades over it (`overlap`
   in cuts.json), since no MP3 starts or ends exactly on its samples: segments butted end to end
   click at every join.
4. **Check** each in `npm run dev`: put it on the stereo (SETTINGS) or press its ▶ in the guide's
   Music tab, and let it run past its loop's end. Where you can't tell a join by its numbers, cut
   the few seconds either side of it into a file and send it to Kathir to listen to.
5. **Hand over**: commit music.json and cuts.json (the recordings stay out of git). The cuts are in
   your `public/music`, not his: zip the new cut folders (`cd packages/client/public/music && zip
   -r <name>.zip <cut>...`), send him the zip, and give him the one command, in the PR and the
   chat, to run from the repo before the PR merges: `npm run music:upload -- <path to the zip>`,
   which unpacks it into place and puts every cut on the Volume (it needs his Modal login, which a
   session doesn't have, and the scripts' Python packages, `pip install -r
   packages/client/scripts/requirements.txt`). A deploy serves only what's on the Volume, so a piece whose cut isn't
   there never starts. Put the exact `music.py cut` command for each piece in the PR, where its
   source came from beside it, so it can be cut again.

A change to how `music.py` segments or encodes means cutting every piece again from its source.
Neither the sources nor anything that could stand in for them is in git or on the Volume (a cut's
decoded audio carries its old joins), so each comes from where it was handed over, as its PR
says: the building, dragon and Katsura themes from before the Volume are in git
(`35872741^:packages/client/public/assets/sounds/`, a `-start` file the lead-in before its loop).
Re-run each piece's own command, keep its row's `loudness` where only the cutting changed (so
nothing plays louder or quieter), and check every join before handing over the zip.

## Karts

Karts are their own module, apart from players' classes: `sim/vehicles/` in the shared package.
A kart is a row in `KARTS` (`karts.ts`): its name and command, and its stats, each a number in
the units it's felt in: `speed` (S, m/s flat out on the gas), `acceleration` (seconds from
standing to S), `handling` (metres across the circle it turns at S with the wheel full over),
`weight` (who shoves whom in a bump), `miniTurboTime` (seconds of drifting to a blue spark,
smaller better) and `wrenches` (its health), with the box it drives as. Traction isn't a stat:
it's one constant for every kart, and only an icy footing's grip is less, along the kart as across
it: on ice it slides wide of a turn, and its gas, its brake, a boost and its roll to a stop all
come on no faster than the ice grips. Off the course the room's game holds karts to
(`Structures.course`, a race's track; see Game modes) it goes no faster than `OFF_COURSE` (0.6)
of its speed unless a boost is carrying it. A kart is built to seat
its driver (`sizeFor`, `KartState.size`, set as it's dropped and every tick it's driven): at its
model's size for one no bigger than `SEATS` (as tall as Luigi, as wide as the standard body), and
for a bigger one grown as many times as they're bigger, by up to `GROWTH` (a fifth), too little to
see karts come in sizes; everything about its box is read at that size through `bodyOf`. `stepKart` (`kart.ts`)
is how every kart drives, a pure step of its `KartState` by its driver's `KartControls` (the
gas, the brake, the wheel, the drift key) that the Room runs and the driver's client predicts with: the gas
and the brake along it (the brake backing it up once it stops; with neither it slows fast, to a
stop from flat out in under two seconds, `COAST`), a turn as tight at any speed up to its own and,
its nose coming round no faster than that, wider through a boost, the wheels taking back what slides across, and a boost. How its body then moves is `chassis.ts`, the
same for every kart and whatever drives it (a `Chassis`, what of a `KartState` that is: where it is,
its `pitch` and `roll` and how fast they're changing, `spin`, whether it's down on its tires, and
how far up its flight has had it, `aloft`), from nothing but its box and where its tires stand (its
row's `body.tires`), so a new kart rides, flies and lands right with nothing to do. Walls it meets
as two circles, at its nose and its tail, so a corner hit turns it; it bounces off one at a share of
the speed it ran in at (`BOUNCE`), and from a real hit it reels a moment (`REEL`, `KartState.reel`),
its tires doing nothing, so it rolls back as it bounced before the gas, held, takes hold again. Each
circle, and its middle, rolls along the ground under it a
quarter of its width at a time, up onto whatever is within a kerb's height of where it was (0.4 m
at its model's size and as much more for one built bigger, `kerbOf`, so every size climbs the same
slopes and pads), so a
slope is climbed however fast it's taken and only a face taller than a kerb is a wall; and it leaves
the ground at a lip, or over a crest it's going `LIFT` faster upward than the ground past it would
carry it, whichever tick it crosses on. On the ground it's tilted as the ground under its four tires
is. Off it, it's a rigid body: it falls, its nose comes round to the way it's flying, and whichever
tires touch push it up where they are, so one rolled slowly off a ledge tips over the edge on its
back tires and slides off, one that lands crooked rocks level, and one that comes down at 10 m/s or
more bounces (`REBOUND`), no more than a hop or a small jump does. It reports how fast it ran into
what it hit and how fast it came down as it first touched. A drift is Space: a press hops it (`HOP`,
up off the ground: 0.44 m up and down again in 0.42 s on the flat, and down a slope springing as
much harder as the kart is falling, up to `HOP.fall`, so it leaves the road dropping away under it by
up to 1.3 m, 0.72 s in the air), and the way the wheel is
held over as it hops, or first goes over in the hop, is the hop's (`KartState.hop`): landing with
the key still held, at speed, it drifts that way whatever the wheel has done since. A hop the wheel
stayed straight through lands in no drift, and one begins the way the wheel next goes over with the
key held. A drift turns by the wheel from all but straight (held out of its way)
to tighter than any turn without one (held into it, `DRIFT_TURN`), and it bites as it begins and
then settles into that turn (`DRIFT_BITE`: come round to within 0.2 s of landing, so a hop's slight
turn doesn't snap into the drift's, about a third harder than it settles at with the wheel let be
and no harder with it held full in, all of that gone by 1.5 s). The brake held in one sharpens it (`BRAKE_DRIFT`, the tightest turn there is,
about 9 m round to a settled drift's own 14), the kart slowing gently to half its speed
(2.5 s from flat out) and drifting on at that, its sparks building, with the gas held or let go. A drift comes to a spark blue, yellow and
purple at 1, 2.25 and 3.5 `miniTurboTime`s of it on the ground (`SPARKS`); let go on a spark, it's a
mini-turbo, its top speed raised by half over `TURBO.rise`, held as long as the spark gives
and let down over `TURBO.fall`, the kart slowing with it, so a boost is over when it says. Out of a drift, the brake held
with the gas or the drift key pivots the kart by the wheel (`PIVOT`, `pivotOf`), Mario Kart 8
Deluxe's U-turn and its spin turn in one: at speed its nose swings round ahead of the way it's going,
its tires sliding and carrying its speed round after it (half a turn in about 1.8 s from flat out, still at
about 9 m/s), down to a crawl forward (`PIVOT.crawl`, 2.4 m/s, straight ahead with the wheel let be) at which it
spins in a circle 2 m across, a turn in about 2.6 s, smoking and skidding harder as it slows; the brake alone backs it up. A press
in the air, off a ramp or a ledge but not in a hop on the road (or every hop would be a boost), is a
trick
(`KartState.trick`), left or right the way the wheel is
held, else neither way: a trick straight up, which turns nothing; with the
wheel held its way through it, a trick edges the kart across that way, `TRICK.edge` m/s by its end,
which shifts where a jump comes down by about the kart's own width and is all the steering a
flight has; once a
trick is through (`TRICK.seconds`) another press is another, as many as the flight has room for,
and landing after any is one boost like a mini-turbo's held for `TRICK.hold`. Only a flight is
tricked in: one that has had the kart `TRICK.clear` (0.7 m) or more over the ground under it
(`aloft`), or in a flight it hopped into `TRICK.hopped` (1.3 m), as high as a hop alone gets on any
even slope, so the top of a climb, a bump in the
road and a hop down an even hill are none, and a hop that carries on over a crest or off a ledge is one.
The press needn't be timed: one up to `TRICK.early` before the kart is that far up is the trick as it gets there
(`KartState.press`), one anywhere up a ramp that's carrying it up as fast as a hop would makes no
hop and keeps to the lip (but one that hops it is spent on the hop, and one a drift begins with on
the drift), and one up to
`TRICK.late` after landing from a flight it could have tricked in and didn't (`KartState.down`) is
that trick late, boosting at once. A boost pad (a footing whose
surface `boosts`, see Roads) under a kart rolling forward is a boost too: held at full for as long
as the kart is on it, the pad pushing it on as the gas would whatever its pedal, and for `PAD.hold`
after it leaves, unless the boost it came with has longer left; one parked on a pad is let be.
`turbo` is any of them, by how long it holds, and `boosts` counts each as it begins (a pad's as the
kart rolls onto it, `KartState.pad`), so one begun while another still holds is seen to begin
like any.

A room's karts are its `Garage` (`garage.ts`), which the Room steps and whose hurts it deals out,
and every client is sent them (`karts` in `welcome` and `snap`, each a `Kart`: its `KartState`,
its paint, its wrenches and its driver). One is dropped `DROP_AHEAD` in front of whoever asks,
short of a wall down to right over them, from `DROP_HEIGHT` up; there are never more than two karts
for each player in the room, and one left empty `IDLE_SECONDS` is taken away. A person on foot gets
into an empty one by walking or jumping into it (`Garage.runInto`: any touch that doesn't hurt
them; and someone who has just got out isn't taken back in until they've stood
clear of it), and a bot, which walks into things without meaning to and would be carried off by
any kart left lying about, only by using one from beside it (`InputFrame.use` with the kart's id,
`Garage.board`, within `BOARD_REACH`): what they hold and wear is put away till they get
out with E (the `exit` action; never while the room's game keeps them in it, `Rules.seated`, when no
way out is offered either), whatever move they were in stops, and they ride in its seat
(`PlayerState.riding`), their frames driving it (`my` the gas, `mx` the wheel, the `brake` and `drift`
actions held) and only what stands out of the seat hit by shots (`SEATED`); kit and bodies that
can't sit are refused till they get out. Everything that hurts is judged by how fast two things
close square to where they touch, nothing under 10 m/s and in step with the speed from there, to
the nearest quarter of a heart or a wrench:
hearts off a player on foot a kart runs into (`IMPACT`, 5 at 20 m/s), who is thrown back hard (and
5 off one it comes down on), credited to its driver, else whoever last drove or dropped it; and
wrenches off a kart (`WEAR`, 2 at 20 m/s, so it takes crash after crash flat out) from a wall or
another kart (which also part by their `weight`s) and from the ground it lands on, more gently
still (`LANDING`: half how fast it comes down counts, so it's worn only from a 10 m drop), and a
bullet's damage from anyone, a bullet stopping at a kart nearer than whoever it would have hit (a
spray, fire or ice, washes over a kart as over a dragon's crystal), and a ground pound's or a
strike's that reaches it (`Garage.within`), which its driver is sheltered from. At
no wrenches it explodes (`boom`): it's gone, its driver is left where they sat, and everyone on foot
within `BLAST.reach` with nothing between takes `BLAST.damage` and is thrown away from it (its
driver high and back off its tail, `BLAST.driver`, so the blast is before their eyes and whatever
it ran into beyond that),
credited to whoever took its last wrench; what wore it down never reaches the driver. A kill by a kart is
announced as one (`kill` with `item: 'kart'` or `'explosion'`), and a death of one's own doing in
one as `crashed`.

A kart's model is written by `scripts/kart-model.py` from a rip of a Mario Kart 8 body and tire
set, sized as MK8 sizes it against Mario and a tenth bigger (`ROOM`), so he sits in it with room: its parts (`body`, the `steer`ing wheel that turns, the
`emblem` and one `tire`, each simplified to its size) and their pictures in
`public/assets/models/kart-<id>/`, and `render/vehicles/<id>KartModel.ts`, read through
`KART_MODELS` (`render/vehicles/kartModel.ts`): where its tires stand (the tire set's own, at MK8's
size, each centred along the kart on its axle's hub with its outer face flush with the body's side,
on the edge of its wells, all four on the ground), the steering wheel's middle,
the axis it turns round and the grips a driver's hands take on it (a wheel's rim or a handlebar's
ends alike), the seat, where a driver's feet rest (against the pedals, or as far forward under the
nose as a foot fits), where its exhaust pipes end and the way they point, and where an emblem's
picture goes on the patch on its nose. A kart wears the livery of whoever dropped it (see
Liveries): the body is one picture with its two painted colours
left white and a second saying where the primary and the secondary go, painted on the client in
whichever colours, and the emblem's picture is set on the patch's canvas there.
The script prints the box the sim drives it as, for its row in `KARTS`. `render/vehicles/KartMesh.ts`
draws one: its tires rolled by how far it went and the front pair steered, its steering wheel
turned, all of it tilted as the sim has it, at its size, eased there; its files are
sent for ahead (see Client loading), and it's drawn once they're here. Its body is sprung over its
tires, so a hop reads as one: kicked up off them as it begins, the tires hanging under it in the
air, thrown against them by whatever the ground does to its climb or fall (down as it lands and at
the foot of a ramp, up over a crest), and leaning the hop's way through it (the wheel's, until the
hop has one) and,
less, the drift; it's kicked again as its drift reaches each spark and as a boost begins, its nose
up while the boost rises, and through a drift it's turned into the turn, its tail out, its driver
with it. `KartMesh.update` says what it sees its kart begin from one frame to the next (`Began`:
a hop, a landing, a trick, a boost, a spark, a knock), which its effects and `Driving`'s sounds
go by, so nothing else keeps a kart's last state to compare. What it gives off is `render/vehicles/KartEffects.ts`, each made the first time the kart
needs it: at each back tire, smoke through a drift (the grey "+"s of a poof, thickening up to the
first spark, so something is seen building), and in the colour of the spark the drift has got to
(blue, yellow, purple), electricity crackling at its base for as long as the spark is held (jagged
bolts that flicker where they stand, over a glow) and sparks flying out from under it, with a burst
of both as each spark is reached, all kept in the kart's own frame so they stay at its tires at any
speed; and flames out of the mouths of its exhaust pipes through a boost, streaked the colour of
the spark its drift was let go on (`turbo.spark`; a trick's are plain fire); and through a trick
its twinkles, four-pointed stars that swell and are gone, a burst round it that turns with its
twirl and a trail of them left along its flight; and its back tires' tracks in snow and sand (see
Scenery, Marks). A knock that costs it
wrenches flashes it grey and is heard (`Driving.onKnock`), and one blowing up (`boom`) is a blast
(`render/Blast.ts`: a flash, fire, smoke and bits) and its sound (what's heard of a kart is said
further down). `game/Driving.ts` is
the rest of driving on the client: every kart drawn where the player's prediction has it, at the
tick their next frame meets the Room (`Prediction` steps every kart as the Room does, rewinding and
replaying them with their own frames: their own on their keys, anyone else's on the keys it last
held, `KartState.keys`, and each pair that meets bumped and worn as the garage bumps them,
`bumpKarts` in `bumps.ts`), so two karts meet on screen where and when they meet in the Room and
not a round trip late; someone else's eased from where it was drawn to where each snapshot puts
it, up to `KART_SNAP_DISTANCE` (`Game.ts`), and its driver sat in it there. Every kart is run on
between its ticks by a part of a step on those keys (`Prediction.kartsBetween`), so it, its
driver's eye and their look move on every frame drawn rather than thirty times a second. The
Room judges a shot at a driver where they are, never rewound (`room.ts`, `rewind.ts`), since
that's where everyone draws them. A remote kart's prediction is wrong by a tick or so of its run
whenever its driver's frames come bunched, since the Room steps it once a frame; that's what the
easing takes up. The look
turned with the kart and settled back behind it once the mouse is let be; and the drift on Space
and E to get out (`KART_ACTIONS`). A driver is watched as their kart is (`KART_VIEW`,
`game/View.ts`: a boom from its seat at its size, low and far enough back that all of it shows,
and one field of view, so a kart sits in one place on screen whoever drives it; through a boost
the view opens out and the camera closes in, `RUSH`, by how far into one the kart is,
`Driving.rush`, so the kart stands a little bigger while the road streams out past it, and streaks
fly outward past the edges of the view, `render/vehicles/SpeedLines.ts`: one mesh on the camera,
made at the first boost and drawn only through one), their legend is the
kart's keys and the hint bar says how to get out, and on touch the pad steers alone and the
jump button gives way to the pedals, DRIFT (grey, a bar over the other two, reading TRICK while a
press would be one, `canTrick`), BRAKE and GAS (red), holding Space, S and W, with OUT up under CHAT and no SELECT (a tap on the view opens a cube).
Their kart's wrenches are a row of pixel wrenches under their hearts (`Hearts` with the `wrench`
sprite), and on a mouse device a gauge under those (`ui/KartGauge.ts`) says how fast the kart is
going along its nose and how fast that's changing (`Prediction.kartPace`: a tick taken ahead on
the keys held, so it's the kart's acceleration now, not a difference between frames); what else
stands under the hearts (the area's title, the condition's banner) stands under them both
(`--under-hearts`). A kart driven off the floor lands on the ground past the edge with its driver alive in it
and no way back up but Lakitu's (`stranded`, and the rescue below); the red box (`ui/Alert.ts`)
tells the driver they're off the map and in how long he's coming. A tick the Room steps a driver's
kart with no frame (theirs is late) is taken on the keys
of their last, ahead of the frame it stood in for, which is then taken for its keys alone
(`Garage.drive`): a kart steps once for each of its driver's frames, as their client predicted,
however late they come. Past `AHEAD_TICKS` of that its keys are let go and it rolls to a stop. A kart's meshes and its livery's materials are made once per scene and
shared by every kart of that model and livery, so a kart let go disposes its own nodes alone.

A kart stranded on the ground past the edge is fished back by Lakitu (`sim/vehicles/rescue.ts`),
a feature apart from the rest of driving: the kart's step hands a kart in a rescue to it
(`stepKart`, `KartState.rescue`, there only while one runs), the garage keeps its watch
(`Garage.drive`) and the Room lets nobody out of his hands, and that's all the sim knows of it.
A driver stranded there has `RESCUE.stranded` (2 s), or held to a course (a race's track)
`RESCUE.fallen` (0.2 s), and one strayed `STRAY` (10 m) or more past the edge of that course
`RESCUE.strayed` (2 s). What's left of it is `KartState.due` (`countDown`, run with the kart's step
by the Room and its driver's prediction alike, on through a bounce or a hop, and called off once the
kart is down anywhere else), which the red box counts down for them to a tenth of a second. As it
runs out the Room begins their kart's rescue, a timeline (`RESCUE`) the kart is held along whatever
its keys (`carried`): still while he
comes, hoisted `RESCUE.height`, hung while its driver's view closes, carried across in the
dark, lowered as the view opens again, and let go at rest, about 4 s in all. Nothing else about it
or its driver changes: wrenches and hearts are as they were (the fall onto that ground costs what
a 10 m landing does, as before). It's set down where it left the world (`Watch`, kept by the Room
for each driven kart: where it last stood on the world and the way its nose pointed), in the
middle of the track there, nose along it the way it was pointing (`backOnTrack`: found by walking
the ground with `groundAt`, out to the nearest edge, across to the far one and along the near
one, so it knows nothing of roads and works on a deck, a ramp or anything laid later; about a
millisecond, once a rescue; held to a course, it's the course's to say, `Course.back`: a track's is
its middle nearest where the kart was picked up, no further past where it left than it flew); where what it left is wider than a road (an island, a road left
over its end) it's half a road in from the edge, as it pointed. The client draws him
(`render/lakitu/`): `Rescuers` stands one `Lakitu` by each kart in a rescue within
`SCOPED_SIGHT`, anyone's, coming down from up ahead of it over `RESCUE.come`, his hook on its
nose and him to its right, facing its driver, bobbing on his cloud, and going back up the way he
came once it's let go; the driver's own view is closed by `ui/Iris.ts` (`shutAt`: black but for
a circle that closes in on their head and opens out from it again, under the HUD). His model is written by
`scripts/lakitu-model.py` from the rip of MK8's referee, a Collada file of skinned meshes with no
animation: the script turns his joints into a pose (`POSES`: `fishing`, with the rod in his fist
and one of his four faces) and carries the skin along by its weights, so a new pose is a row
there, and writes each thing he holds beside him (`hook`; `signal`, the starting lights; and
`flag`, `lap` and `reverse`, which nothing draws yet; all but the hook painted by `props.png`).
To other players a rescue is a kart hoisted, gone and set down, with him there if they're near.

He starts a race too (see Game modes): `render/lakitu/Starter.ts` stands him over the road ahead
of the grid, facing it, the starting lights (`StartLights.ts`) on the end of his line in his
hook's place, where and as the room's game says (a `Start`, a mode's `Showing.starter`): down
from up behind as the grid forms, a lamp lit red with each second of the count (its lens drawn
again a hair proud of itself in its colour, with a halo), all three green at GO, and back up the
way he came. Each lamp's lighting is a beep and the green a longer one, an octave up
(`START_SOUNDS`, `lazy` as a kart's are, heard from where he hangs the lights).

What's heard of a kart is `KART_SOUNDS` (`audio/Sfx.ts`), every one `lazy` and sent for as the
first kart is seen. Its engine is two loops crossed over by its revs (`kartLoops`: its speed's share
of its top speed, and no less than a quarter of how far its pedal is down, `KartState.keys`, so the
gas is heard the moment it's pressed): the idle, all but unheard except from its seat, and the
running loop, a steady stretch of an engine played faster and slower by the revs (`setLoops`'
`rate`) and louder with them. A drift on the ground is its skid, an onset and then a loop, kept
quiet, and each spark the drift reaches a zap, a minor third higher than the last
(`Driving.onSpark`, `SPARK_RATE`); every boost beginning, one over another still held too, is its
rush, with its driver's cry if their look has one (`Driving.onBoost`, `VOICES`' `boost`), a trick its chime (`Driving.onTrick`), a knock that costs
wrenches its crash
(`Driving.onKnock`), and a kart blowing up its bang. The kart the player drives is heard flat and
any other from where it is, and only those within earshot are played at all, so a room full of
karts costs the few that are near. A loop here is cut on exact samples and encoded as a theme's is
(see Music), so it repeats without a gap.

A kart is in every menu a command or a key is: the commands card's `vehicle` group (its
`command`), the guide's Items tab under Karts (standing empty in Mario's paint, its numbers read
off its row and `kart.ts` in `guide/stats.ts`, its words `KART_TEXT`), and the
guide's Kart controls, the legend's `DRIVING` cells.

A driver sits in their kart as it's drawn: `KartMesh` puts its `Seat` (`render/vehicles/Seat.ts`)
each frame, the seat's middle and the kart's turn, tipped with it, and in its frame the grips
turned with the wheel, the feet and the top of the wheel's rim, and karts are drawn before bodies,
so a body sits where its kart is that frame. Every figure on foot `sit`s (`Walker.ts`): its hips on
the seat, back from its middle as far as keeps its trunk (measured off its vertices) behind the
steering wheel's middle, its legs straight out to the pedals or, longer, to the floor under the
nose, and, with two arms, a hand on each grip, the body leaning back or forward as far as brings its
hands there, and into the turn; a big one is cramped in, round the wheel and through the nose. A
driver's head faces ahead whatever their look: with nothing in hand to aim, the look is the
camera's alone, free to come round and see their face. A
jointed body drives as Mario Kart 8 Deluxe has its character drive: its `kart` clips
(`<name>KartClips.ts`, baked by `scripts/kart-clips.py` from each character's driver file, which
`scripts/bfres.py` reads, through `clips.py` with the hips sat rather than stood) at the wheel,
backing up, drifting each way, on a mini-turbo and in the hop into a drift, each steered (its frames
run the wheel from full right to full left, sampled where the kart's wheel is) and eased into the
next as the kart's `Seat` says what it's doing; stopped a second, waiting; hit, its hands off the
wheel. Its hips go on the seat back as far as keeps its belly behind the wheel (`Rig.seat`), and the
hands a clip keeps on the wheel are closed on the kart's own grips (`Rig.grasp`), since MK8's
wheels stand elsewhere. The driver files come whole in retexture mods (the script's docstring says
which), the animations as the game has them.
A trick (`Seat.trick`, timed by `KartMesh` from the press, `TRICK.seconds`, on through the landing)
twirls the kart's drawn body a whole turn its way under its driver, the seat staying put, and one
neither way leaves the kart as it is: a jointed body plays its trick that way (`trickL`, `trickR`:
MK8's trick that spins a whole turn that way, or the other way's mirrored, so it spins with the
kart; and `trick`, for neither way, the one of MK8's others that lifts its hips least, a little
jump in place), and every other figure is thrown up out of the seat standing with its hands up and
back down whichever the trick (`Seat.leap`, `WalkerAvatar.thrown`).
Plankton, too small to reach the pedals, stands on top of the steering wheel and runs on it
(`Plankton.ts`). The sim knows a driver only by their seat (`kart.ts` `seat`, `SEATED`), so a body
sat in a kart and its hit shape agree only roughly.

## Weapons

A weapon is a row in `ITEMS` (`packages/shared/src/sim/items.ts`: range, damage, cooldown, its
actions and their keys (a shot has none: it's a click, or the touch FIRE button), the shape of its
fire, its `element` and its tank), a shape in the client's
`render/Weapons.ts`, an icon on the item wheel (see Controls), and a sound in `audio/Sfx.ts` (`ITEM_SOUNDS`). A hold weapon with an element
gets its tank on the back and its jet at the nozzle from that alone, on every avatar and in the
viewmodel (`render/Jet.ts`: blocks of fire, or for ice the "+" crystals of a corpse's poof, drawn as
one particle system; a cone from a point, or from a line across a dragon's mouth, `DragonLook.mouth`). What a hit does besides its damage is the Room's (`room.ts`, `applyActions`;
a hit that throws its victim is a `throwWalker` there, see Surfaces and frost):
ice chills for `CHILL_SECONDS` from the last touch (`sim/constants.ts`), a walk at
`CHILLED_SPEED_MULTIPLIER` counted down in `stepPlayer`, so prediction agrees, and fire's touch
thaws it at once, as it melts frost (see Surfaces and frost). On the client
`HitFlash` frosts a chilled body over, `ui/Condition.ts` shows the chilled player the counter
with the view frosted, and the hint bar under an ice weapon is frosted white (`Hud.setItemHint`).

A gun's or a sniper's shot to the head is a headshot: the Room deals how many times the weapon's
damage it takes (`HEADSHOTS`, `sim/health.ts`: 2 for 65% of them, 2.5 for 30%, 3 for 5%) and says
which in the `hit` it sends (`headshot`). Whatever says what one does says it as a range, least to
most (`headshotRange`: the gun's 4 to 6, the sniper's 8 to 12, so one from a sniper doesn't always
kill a body at full health). What any hurt takes, off a player or a kart, falls out of them as a
number (`ui/DamageNumbers.ts`: "-2", pale blue off a player and light grey off a kart, a
headshot's with a small yellow "x2.5" after it), page text as the names are, out of sight behind walls and past where the eye sees: a player's from
the `hit`, a kart's as it's seen to lose wrenches (`Driving.onKnock`), and its last as it blows up
(`boom`).

## Controls

Every key, touch button and gamepad input is a control, a row in `CONTROLS` (`sim/controls.ts` in
the shared package): the keys it's on, the touch button it's on (by the name the button shows) and
whether that button `latches` (a tap on, a tap off, where the key is held), and the pad inputs it's
on (`PadInput`: the face buttons by compass point, each side's bumper and trigger as one `L` or
`R`, `plus` and `minus`, a stick pressed in, the left stick pushed hard to a side; the sticks
themselves are analog, read apart, and only named). An item's, a gear's, a class's and a kart's
actions say only how each is used (`ActionModes`: a tap, a hold, a toggle). A kart's gas is
a control of its own (`gas`), as its brake is, so a pad's buttons drive while its stick walks.

The client's input reads controls, never keys or buttons (`InputManager.isDown`, `wasPressed`; a
touch button `hold`s or `press`es its control; `input/Pad.ts` reads the first standard-layout pad
once a frame, its left stick walking and steering and its right turning the view), and a fresh
press of one (a key's or a pad's, whatever has the mouse) is `onPress`, which `Game.pressed` takes
for what opens, closes and toggles things. Watched from a camera that stands still (a ceremony's:
`InputManager.fixedCamera`, its yaw, set while `Game.lockedCamera` is), the movement keys point the
look the way they point across its picture, level, and walk the body that way, and neither the
mouse nor the right stick turns it. The device is the one the player last used
(`input/controls.ts` `device`: a key or the mouse, a touch, a pad), set on the page's root as
`data-device`, and every name follows it. Whatever names a control asks the table: `controlName`
for a name, `say` for a line of help written with its controls in braces (`'{pound} in the air to
ground pound'`, `'{hold crouch} to crouch'`), `actionHelp` for a set of actions; on the client
`nameOf` in plain words, `kbd` and `capped` for key caps (a face button drawn as four rings in a
diamond, the one meant filled, and the D-pad as a cross, the arm meant filled, `cap`), `buttonOf` for a touch button's label, and `isKey`; and in
the page a `data-control` (a cap, named afresh as the device changes) or a `data-button` (a touch
button). A new control is a row, and a key or a button moved is that row changed. The browser
takes no gamepad press as the player's gesture, so the start press, sound and fullscreen still
want a click or a tap. Whatever card is up (the menu, the commands, a cube's card, the death
screen: any element marked `data-pad-card`) a pad moves through with a highlight (`ui/padCursor.ts`):
the stick or the D-pad takes it to the nearest button that way, wherever the Tab key would go,
`confirm` presses it and `close` goes back; it starts in the part marked `data-pad-start` (the
menu's tabs) and shows only while the pad is in use, so a new card needs only the mark.

The item wheel (`ui/ItemWheel.ts`: Tab, a pad's D-pad up, or the touch ITEMS button) is a ring of
everything there is to equip, up while its control is held (on touch, from one tap to the next) with
the game playing on under it. Unequip has the bottom, 90° whatever else is there, and the rest share
what's left, numbered clockwise from it in the order of `equipment()` (`ui/commands.ts`), which the
commands card lists them by too. One is picked by letting go with the
wheel's dot on it (`InputManager.lean`, which has the mouse and the right stick, and the look
neither, while the wheel is up; a small flick takes the dot out onto the ring, where the mouse
leaves it and from where it springs back to the middle as soon as the stick is let go; off the ring it picks nothing), by its number (`slot-0` to `slot-9`; a second number in the
same hold picks too, so a gun and a jetpack are one hold), or by a tap. A pick only sends the thing's
command, through `Game.useCommand` as the commands card does, so what refuses it is what refuses
the command, greyed on the wheel the same way. What's said over the view (the hints, the title, the
warnings, a game's line) is out of sight while it's up (styles.css); a look's moves are gone for
good, and the commands' nudge comes up again after its delay. It opens, and the touch button and
the legend's cell are there, only while there's anything on it to equip (`ItemWheel.offers`: never for
a dragon, a driver, either of a pair or the eaten, nor where the room's game refuses every slice). A
new weapon or piece of gear is on it from its row in `ITEMS` or `GEAR`, and doesn't build until it has
an icon (`ICONS` there, drawn in `ui/pixelIcons.ts`).

## Menu

The menu (M or Esc, both on its button in the top-left corner, or the gear over the room panel) is `packages/client/src/ui/menu/`, and the rest
of the client knows it only by its hooks: `Menu.ts` builds its button and card, has the keyboard
while it's open and syncs with the player once a frame; the game opens it whenever the pointer is
let go with nothing else to use the mouse on (Esc, which the browser answers without a key event, a
click outside the page), so a free mouse always means the menu, the chat, a card or the death
screen is up, and M, Esc or a click beside the card goes back into the world; `tabs.ts` is what's in it, rows that read and change what
other parts keep (the connection, `Sfx`'s channels, `View`, the browser's fullscreen, the `Picture`),
handed in as `MenuHooks`; `rows.ts` is the kinds of row (a toggle, a stepper with < and > and maybe
an AUTO button, a field, buttons, a link to share, words to read, a board of players in columns
whose players, each with their emblem, are dragged or tapped from one to another, one with
something of its own that's set, a bot's level, having it after its name between a - and a + that
step it, or under its name in a column too narrow for both) and how each
draws, a button able
to come and go, to be greyed, and to warn of what it does and go at a second press
(`ui/pressTwice.ts`, as every way out of a room warns its room master that leaving closes it); and
`menu.css` is its look. Its tabs are PLAY, COMMANDS (the commands card's buttons, below, each group a `commands` row,
pressed as the card's are, `Game.useCommand`), SETTINGS and, in a room with a room master, ROOM. A tab can come and go (`Tab.shown`) and be the one the menu opens on
(`Tab.first`): the ROOM tab is there in a room with a room master, and their menu opens on it
(see Game modes). A section can come and go too (`Section.shown`): each mode's
settings are a section of the ROOM tab (`modes/index.ts` `MODE_SETTINGS`, the mode's own rows,
there in a room of that mode, with the room's scenery and then its music under them, which every mode's settings end with (`modes/scenery.ts`, see Scenery; `modes/music.ts`). What a mode's game has on the HUD while it's played is its to say the same way
(`MODE_HUD`: the line over the view, the top right, a leaderboard, the track's map before a race),
drawn by the shared `ui/GameBanner.ts`, `ui/Scores.ts`, `ui/Results.ts` and `ui/TrackPreview.ts`. A
new setting is a row in `tabs.ts`, and a new kind of row a type and a case in `rows.ts`. The PLAY
tab opens on a window (`Preview.ts`) with the map in it and the player's own body in a square in
its corner, the two swapping places at a click on the small one, and under it the hint to press C
(which closes the menu and opens the commands, as it would from the world). The body is a second
`Engine` on a canvas of the card's, built the first time the tab is seen and drawn only while it
is, where the world's own avatar builders stand the avatar on a floor ruled in metres that fades
out toward its edge (a dragon hovering over it, its head weaving and its body trailing as the sim
would keep it), holding what the player holds and as the player is (`Me`: frosted over, a
dragon's crystals shot out, sat in the kart they drive, seen through as a ghost), so every skin's own idle motion runs there too; the view turns on
its own and under a drag, from above or below (the floor fades out as the view comes down to its
level). The map (`menu/Map.ts`) is the HUD minimap's view, CLOSE, WIDE or WORLD (the first two
centred on you and turning with you, 32 m and 100 m out to the nearer edge, WIDE to start with; P steps one wider, and
from WORLD back to CLOSE), drawn by the same
renderer (`ui/MapCanvas.ts`, which draws a `MinimapFrame` onto any canvas at the size it has; the
HUD's `Minimap` is a panel round one, and keeps the view and the latest frame for the menu's),
with the same toggle (P too), a wheel or a pinch to zoom it, a drag to slide it and a double click on a
place's name to teleport there (`MapCanvas.placeAt`, sent as the command is); on touch,
where the HUD has no minimap, it's the only map. Its ELEVATION button, apart from the views, lays
the world's heights over the floor in whichever view is up (`ui/Elevation.ts`, as the guide's map
does), in the landmarks' place, with the scale they're coloured by, and the buttons in its bottom
left corner draw it as Retro or a day (see Scenery). On touch, where the window is nearer
square and the buttons are a thumb's, the views are one button and the sceneries another, each
naming what's up and stepping to the next at a tap, and there's no ELEVATION. A texture a renderer draws once and shares (the
shadow, a storm's fog) is made per scene (`render/perScene.ts`), since a second
scene can't use the first's.

The commands card (C, or the CMDS button, `ui/CommandsMenu.ts`) is every command as a button, on
every device, grouped as `ui/commands.ts` lists them. Opening it frees the mouse, as the menu does,
and closing it (Q, C, a click beside the card, or on touch any tap) takes the mouse back; a click
on a button sends its command, without options, and closes the card, so what the command did is in
view; a section whose commands take options says under its title that chat takes them, and a button
whose command does nothing without them (teleport) is greyed and at a press says so in the red box,
the card staying up, so no button ever goes to the chat. One the room's game refuses (`refusedBy` in `ui/commands.ts`, which asks the mode's
rules as the Room does, see Game modes) is greyed further, there and in the chat's completions, and
at a press says why in the red box, the card staying up. The chat completes what's typed itself: the commands the text could be the start
of (`completionsOf`, by name then by shortcut), and after one whose row `offers` something to give
it (teleport's players and places), those, stand up from the box's top over the log, the best
nearest the box; with none, whatever is a slip or two away does (`ui/suggest.ts`, which matches what's
typed against any list of words and knows nothing of commands). Up picks from the bottom, Down goes
back toward the text, Enter or Tab fills the box with the pick; with no completions the arrows
recall what was sent, as ever. Enter on a command that isn't one as it stands but is close to one
(`correctionOf`: `/snipr`, `/t spongebob-house`) puts it right in the box, and the next Enter sends
it. Another command's options are completed by giving its row an `offers`. Nothing else completes
anything.

Whatever says something's wrong or can't be done says it in the red box over the view
(`ui/Alert.ts`, `#alert`): `flash` for a moment (a command the Room refused, its reason in the chat
log too; a commands button that needs its options typed), `hold` for as long as it's so (a kart
driven off the map), a flash standing over what's held. A new warning is a call to one of those,
never a box, a colour or a timer of its own; what a click would do (`HitNotice.prompt`) and how
the player is (`Condition`) are not warnings and keep their own.

L is the bare view (`ui/bareView.ts`, on a mouse device): everything laid over the world put away,
so the picture is the world alone, and brought back by the same key, the game playing on under it.
It's one rule (`#app.bare`, styles.css) that hides whatever stands in `#app` but the view, what's
part of seeing it (the crosshair, the sniper's scope, the view frosted over, the iris, a hit's or
a heal's flash at the edges) and what the player opens themselves (the menu, the commands, the item wheel, a cube's
card, the death screen, and the chat while it's typed in), so a new overlay is put away with the
rest, and one that's part of seeing or that the player opens goes in that rule's list.

Anything that scrolls (the menu's and the commands' bodies, the cube card's body under its
bar) stands in a `.scroller` beside the rail of `ui/scrollRail.ts`, in place of the browser's
own bar (hidden in styles.css): a column of its own at the right, set first, the content drawn in
the room that's left with a clear gap between, always there (dim, its thumb filling the track,
while everything fits), with a thumb to drag and arrows to press, the bottom one blinking while
there's more below. A new scrolling area goes in a `.scroller`, gets `railScroll(el)`, and has
its native bar hidden.

The SOUND rows are a slider from 0 to 100 for each of `Sfx`'s channels, music and effects, with
a speaker that mutes it and keeps where the slider is (`Level`, kept on the device), 50 being
each sound as it was made and 100 twice that, and the stereo (see Music).

The picture's settings (`render/Picture.ts`, the PICTURE rows) are the size of its pixels (CSS
pixels per rendered one, `PIXEL_SIZES`; the frame is drawn that much smaller and the browser blows
it up with nearest sampling, the retro grid) and its frame rate (15 to 90 by 15, `FRAME_RATES`;
60 unless chosen).
`Engine.run` draws a frame only when one is due, each due the rate's interval on from the last, so
30 is every other tick of a 60 Hz display, 45 alternates one tick and two and comes out right over
time, and a rate past the display's is the display's. The pixel size is auto
unless chosen: auto starts at 1.5 on a mouse device and 2 on a touch one (a touch device that
reports under 4 GB of memory, where the browser says, goes no finer than 2), steps coarser when a fifth of the last two seconds' frames came late (held
past the tick they were due on, as `Engine.run` judges it against the display's tick, the
median of the last second's gaps between its runs), and tries a step finer as soon as the first
two seconds of frames judged keep up. A step that keeps up through two seconds of frames after
settling is kept and the next finer one tried at once, so a strong machine climbs from the
coarsest to the finest in about twenty seconds from the world's first seconds; a size held with
little to spare is tried past again after twenty seconds of keeping up; one that falls behind
steps back and waits twice as long before the next try (a change of frame rate, or auto taken up
again, starts the judging afresh, trying finer as soon as it keeps up), from a minute up to eight
and then every eight minutes for the rest of the session. The
tries never stop, and one that fails costs the player a few seconds of dropped frames (three
seconds settling after the resize, then a second of frames to judge) before auto backs off: the
price of finding the finest size the machine holds, paid only by a machine that can't go finer.
The world's first seconds and the hitch of a resize don't count, nor does a sleeping tab. A size
the page dies at (the GPU dropping the context, which reloads the page; or the
tab killed in the trial of a step finer, which a marker written before the step and cleared on a
clean unload tells the next load) is pinned off for the device in localStorage, a step coarser
than it being the finest auto tries from then on, since memory gives out at the resize, before
any frame is timed. A size chosen finer than where auto has got to (`Picture.autoLevel`) gets a warning under the
row that the game might crash, one finer than the device is trusted with (`Picture.limit`) that it
has crashed there or that the device's memory is too little, and auto taken up again starts from
where it had got to. Fill is what this game
spends on (fog, frost, jets, ice, MSAA, bloom), and it goes with the square of the pixel size, so
2 is a quarter of the cost of 1.

A rename is the `rename` message: the Room cleans the name as it does a joining player's, refuses
another within `RENAME_SECONDS`, and tells the room. Names ride in every snapshot, so the roster, the
labels over heads and the bots follow; a name is only a name, giving its player nothing. Switching rooms
is a page load (`switchRoom`, `net/lobby.ts`) with the player's name and skin on it, so it joins at
once. An invite (`inviteLink`) is the home page with the room's code alone (`?room=`), which waits
filled in on the form for whoever opens it to pick a name and a skin.

The home screen (`app/home.ts`) has under its title a line of news (`.home-news` in `index.html`:
"new:", a one-liner that is Kathir's to give, as a changelog row's content is, and the link to the
changelog), and is the room on the left (a JOIN tab, the default, with JOIN GLOBAL (in its corner, how many people and bots are in it, while anyone is) over a code and, under it, a button for each public room running, with its code, its game mode and how many people and bots are in it (`publicRooms` in `net/lobby.ts`: the lobby's `GET /rooms`, which asks each public room's server for its own, or in dev the room server's; asked again every 15 s while the form is up), and a CREATE tab, which makes a room public (`?public=1`, kept and handed on as the game mode is) unless PRIVATE is picked, joined by its code alone;
the lobby, or Node in dev, turns away a create on a running room and a join on none, back to home
with `?error=`; global is always there to join, and so never anyone's to create; the CREATE tab
picks the room's game mode from a row of them all (`app/Choice.ts`) with the picked mode's line under it, and under that the fields the picked mode is set up with as it's made (a field marked `data-setup` shows for the modes whose `GameModeSpec.setup` names it: a freeplay room's SCENERY, see Scenery), `GAME_MODES` in the shared
package's `modes/index.ts`, and the pick rides the create as `?game=`: the lobby keeps it with the room's session and
hands it to every join, the room server makes the Room in it (`RoomOptions.mode`), and `welcome.game`
tells everyone)
and the player on the right: a `BodyView` of the chosen skin with the typed name over its head, the name, and a dropdown of every look
on foot (no dragons) a person can switch to by command (the first, the standard body in a named
color drawn afresh each load, so the choice is kept but not the color; last, the standard body in each
named color; a look that comes in colours is there once in each; a color rides as `?color=`, the
standard body's or the look's), both kept in localStorage. The skin
rides the join as `?avatar=` (through the lobby on the launcher), and the Room puts a person in it if
it's one on foot they could switch to.

## Guide

The guide (`world.kathirm.com/guide/`, `packages/client/guide/index.html` and `src/guide/`) is a
second Vite page: every character, item, kart, place, game mode, piece of music, bot and command in tabs. A character stands
in a `BodyView` (`render/BodyView.ts`, the menu's player view), or at its ON FOOT / IN KART toggle
sits in the Standard Kart in their own paint (`Shown.kart`: the view parks a kart on its stage and
seats the body in it, `parkedKart`; a dragon has no toggle); an item, a heart or a résumé cube
floats on its own in one, and a kart stands there (`BodyView.syncThing`, built in `guide/things.ts`
from the shapes the game draws them with; a thing drawn with the scene's shared materials, as a
kart is, says so, `Thing.shared`, so they outlive it), framed by its measured size, or by the box
it gives (`Thing.bounds`) where its meshes are fetched, as a kart's are. Its numbers are worked out in `guide/stats.ts` from the
registries the game runs on, never typed in: a table's value is a number and its unit (or a command
or a key to type), never a sentence, with the keys that do an ability in its heading, and a thing's
tables hold only what its own row changes, never a constant every one of its kind shares. Its words
are `guide/content.ts`, keyed by the
registries' ids, so a new skin, item, gear, kart, pickup or game mode doesn't build until it has an entry there
(a mode's numbers are its own to give, `MODE_FACTS` in the client's `modes/index.ts`):
plain statements of what each thing is (Kathir writes anything more, and the fun facts), no numbers.
A character's SOUNDS are a button for every sound it makes that not every look makes alike
(`guide/sounds.ts` `linesOf`): what it says (`VOICES`), the sounds of the moves it has, its own
footsteps (`GAITS`) and a dragon's roars, rise and theme, leaving out what every look makes the same
(the swoosh, the thuds, the hurt sound). A move's sound is a function of the look in
`audio/voices.ts` (`twirlOf`, `swingOf`, `shimmerOf`) that the game plays and the guide lists, never
a literal where it's played, so a look can't make a sound the guide doesn't show: a new look's or
move's sound goes through one of those, or a new one, and into `linesOf`. The World tab opens on the world's map (`MapCanvas`, to drag about and zoom, `ui/mapControls.ts` as
the menu's map is), drawn as Retro or as a day by the buttons in its bottom left corner (see Scenery), with a MAP and ELEVATION toggle: elevation is the floor under how high everything
on it stands (`ui/Elevation.ts`, a picture a pixel a metre of `Structures.groundAt`, worked out a few
rows each time `MapCanvas` draws it until it's all there, coloured by the root of the height so a
road's bank reads beside the tower), with its scale (`Elevation.legend`, which each page styles) and
the height under the pointer. Any map shows it by handing `MapCanvas.draw` or `drawWorld` the
picture; the menu's map does too. Its photos are in `public/assets/guide/places/`, filmed with `npm run film -- places`
(`film/scenes/places.ts`, a shot to each file by name, each place on a day of its own; the rooms of SpongeBob's house
are from before it) and halved to 1600 × 900, each with a 480 × 270 `-thumb` for its gallery: a
place's first is shown big on its card, and the world's own (`WORLD_PHOTOS`) stand under the map. After a
place's photos, where it has rooms enough to get lost in, come its floor plans (`guide/plans.ts`, each a
`Drawing` among the photos, its names hidden while it's a thumb): every floor from above with its front at
the bottom, and the whole of it cut open, seen from the front. They're drawn as they're shown, from what the
place is built from (the YAML Mines' `MINES_ROOMS`, the pineapple's profile), so moving a room there moves it
in the plan; the pineapple's room walls alone are measured off its model, in `plans.ts`. The Gallery tab is the game as it's
played, three photos to a row (`GALLERY` in `guide/photos.ts`, `public/assets/guide/gallery/`, filmed
with `npm run film` (see Filming) and halved to its 1x pixels, 1600 × 900 with a 480 × 270 `-thumb`), the gallery page
(`world.kathirm.com/gallery/`, `packages/client/gallery/index.html` and `src/gallery/`) is that tab alone, and the README's Photo Gallery
shows the same files, linked where Pages serves them: a new one goes in both. A video in it is cut
by `scripts/gallery.py clip`, which writes its still, thumb and the README's `-play` thumb beside it.
Every photo of the guide's (`public/assets/guide/gallery/`, `places/` and `modes/`) is kept off git
on the repo's `gallery` release, each file there as `<folder>.<file>` (`npm run gallery:upload`,
from a zip a cloud session hands over with those folders in it), which `npm run dev` and the deploy
pull into them. A picture the game itself draws (a texture, an emblem, a wall frame's) stays in git.

When changing guide media, give Kathir a ZIP of just the new or changed files under their guide
folders and one copy-paste command with the actual ZIP name and every obsolete path, e.g.
`npm run gallery:upload -- ~/Downloads/photos.zip --delete gallery/old.jpg gallery/old-thumb.jpg`.
Check the `gallery` release against the changed guide and README references first. For a removed
photo include its still and thumb, and for a removed video also include its MP4 and play thumb.
List only files that are no longer used. Never infer deletions from a partial checkout or ZIP.
Omit `--delete` for additions and same-name replacements, or omit the ZIP for deletions alone.
Leave release changes to Kathir unless he explicitly asks you to publish them.

A diagram in the guide (each bot's page has one but the dumb bot's, `guide/botDiagrams.ts`, keyed
by `BotId` so a new bot doesn't build until it has one or a null) shows what something does, seen from above, and is built from the
marks of `guide/diagram.ts` alone (`Diagram`: the subject, people, other bots, walls, rings, the
strokes `move`, `detour`, `look`, `turn` and `shot`, a crosshair and labels) on its 640 × 360
canvas, coloured by the `.diagram` rules in `guide.css`. Never colour or size a mark inline or add
one outside the kit; a mark a diagram needs that the kit lacks is a method and a rule there. Labels
are plain words like the rest of the guide's, no numbers, short (a line is about 25 characters),
with `note` for anything beyond the headline. A floor plan (above) is on the same canvas in marks of its own
(`solid`, `floors`, `stairs`, `doorway`, `thing`, `pointer`). Screenshot every diagram at desktop and phone width
before the PR and check nothing overlaps. This is the guide's style only; the architecture diagrams
in `docs/` keep their own.

## Keeping the bots up with the game

A bot plays with what it knew when it was written. Whenever the game gains something a player
would have to learn (a stage hazard, an item or a weapon, a pickup, a move, a kart or a way to
boost, a surface, a stretch of map, a rule of a mode), go through the bots that meet it and
decide for each what it should do: keep clear of it, use it, go for it, or carry on as it is.
Where the answer isn't to carry on, change the bot in the same PR, or say in the PR that it's
still to do. Where each bot's knowledge of the game is kept:

- **What stands, and where the floor is:** the maps (`npm run bot-map`, see Checking a change),
  which a test fails on until they're rebuilt. A hazard that isn't a structure (something that
  moves, burns or falls) is in no map: a bot has to be told of it, from the snapshot or the
  content.
- **How a kart is driven** (`common/driving.py`, `common/racing_line.py`, `common/drifts.py`, `common/traffic.py` and
  the karts map): drifts, tricks, boost pads, gaps, what Lakitu does, the other karts. Something new on a road, a new kart or a new
  way to go faster is weighed for the racers there, and a driver that uses it is run against the
  real `stepKart` in a scratch script, over the tracks, before it's trusted. Through a race the
  day's ice lies on, a racer's line keeps a few metres in from the road's sides (`ICY` in
  `bots/racer_bot.py`), where most of the ice is, and the better read the ice ahead
  (`common/slips.py`, from the ice map): they take the side of their line, among the karts round
  them, that a patch in a bend slides least, and come onto one they can't miss slowly enough to
  hold it.
- **How a body fights and gets about on foot** (`bots/fighter_bot.py`, with
  `common/fighting.py`, whose `ARMS` is the weapons as it knows them, `common/navigation.py`,
  and for its long ways `common/trip.py` and `common/flight.py`, which reckons by the jetpack's
  numbers): the weapons it asks for by name, their reach and which suits what, the pickups it
  goes for, what it takes for a way and what it won't step onto.
- **What a game tells its bots** (the game's state, `state.game`): a setting or a phase a bot
  should act on is read from there, as a racer reads its race.

A bot's level has to keep meaning what it means: something new is used well by the best and
poorly, or not at all, by the least, rather than by all of them alike.

## Adding a Modal bot

A bot is a headless Python client in `modal-bots/bots/`; it joins the same authoritative Room as
browser players and receives the same WebSocket protocol. It has no renderer, browser
interpolation, or visual picking.

### Required contract

A bot runs on one of the bots app's two Modal workers, and its signature is what that worker gives
it. A dumb bot (circle, stalker, dumb, the racers) runs on `run_dumb_bot` and satisfies
`DumbBotInvocation` in `modal-bots/bots/__init__.py`; a combat bot (the sniper, the fighter) runs on `run_combat_bot` and satisfies
`CombatBotInvocation`, which adds `targets`, the parts of player names it goes after (any case;
empty means every person). Make a bot a combat bot when it takes names from chat. Either kind loads
the maps of the world it needs itself (see the shared runtime below).

```python
async def run_example_bot(
    room: str,
    name: str,
    seconds: float,
    *,
    lobby_url: str | None,
    direct_ws_url: str | None = None,
    spawn: Vec3 | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    ...
```

A combat bot also takes the names it goes after and a level (`CombatBotInvocation`; one that
plays at none, as the sniper, ignores it):

```python
async def run_example_bot(
    room: str,
    name: str,
    seconds: float,
    *,
    targets: tuple[str, ...] = (),
    level: int | None = None,
    lobby_url: str | None,
    direct_ws_url: str | None = None,
    spawn: Vec3 | None = None,
    avatar: str | None = None,
) -> dict[str, Any]:
    ...
```

- Put it in `modal-bots/bots/<name>_bot.py` and call it `run_<name>_bot`.
- Call `validate_duration(seconds)` before starting work.
- Return a JSON-serializable dictionary. Never return a live connection, dataclass, task, or token.
- `lobby_url` is used in production. `direct_ws_url` exists only for local tests.
- Pass `spawn` and `avatar` straight through to `connect` (see the placement fact below).
- Do not add a Modal decorator to a bot. The workers in `modal-bots/app.py` choose a registered
  invocation and supply the lobby URL from the `kathir-world-bots-config` Secret.

Register the function explicitly in `modal-bots/bots/__init__.py`:

```python
from .example_bot import run_example_bot

DUMB_BOTS = {
    "example": run_example_bot,
    # ...
}
```

A combat bot goes in `COMBAT_BOTS` instead.

The registry key is the `--bot` CLI value; the in-game player name is `<key>-bot` unless the caller
names it (`-n` in chat, `--name` with `modal run`). Do not use dynamic module
discovery: an explicit registry is easier to audit and gives invalid names a deterministic error.
No change to `app.py` should be needed for an ordinary bot.

### Use the shared runtime

Bots must use the modules under `modal-bots/common/`:

- `connect(...)` owns lobby admission, session-token redaction, authenticated WebSocket setup,
  one retry on stale authentication, welcome validation, JSON transport, and clean close.
- `WorldState(connection.welcome, connection.room)` owns the latest authoritative players, cubes,
  health, deaths, and server tick, with the karts (`state.karts`, and `state.kart`, the one this
  bot drives) and the room's game as it was last told (`state.game`, its `GameState` as sent),
  with this bot as that game brought it (`state.brought`, None for one no game brought) and how
  good the game asks it to be on the bot's own scale (`state.rating(ratings, unrated)`, from its
  level there).
  Apply every received message before making the next decision.
  `state.nearest_player(people_only=...)` is the closest living player in a straight line, never
  a ghost (`Player.ghost`: in the room and not in its game).
- `Controls(connection)` owns input sequence numbers and persistent input intent.
- `run_input_loop(controls, stop)` sends that intent at the server's 30 Hz tick rate without drift.
- `log_kill`, `log_death`, and `log_message` write structured JSON to Modal's normal function logs.
- The maps of the world (`common/map/`, see Checking a change) are a loader each, read once per
  process and shared by every bot in it. Load the ones a bot needs as it starts, and no others:
  the circle bot takes all three below, the sniper the same, and a bot that only watches none.
  Whatever takes more than a moment is loaded before `connect`, or while the bot keeps receiving:
  a game that waits for its bots begins as the last is seated, and a seat whose messages go
  unread for half a minute is dropped (the room server's heartbeat).
  - `load_solids()`: `solids.clear(a, b)` is the sim's line of sight (what a shot can pass), and
    `solids.ground_at(x, z, reach)` the ground under a spot for feet that reach that high (a
    structure's top, the floor, or the ground past its edge), both anywhere in the world.
  - `load_ground()`: `ground.node_at(feet)` and `ground.path(start, goal, avatar)` find a way
    between the spots a player can stand on a 1 m grid round whatever stands and the rectangles of
    open floor between (`ground.areas`), up the stair and over the rail where only a jump gets
    there, and only by the jumps that avatar's walk and jump power make (`ground.jumps_of`). It
    covers the floor the buildings stand on: out on a road `node_at` is None. A way is all but the
    shortest (`HASTE`): a few milliseconds to find across the map and tens up the tower, so look
    for a long one off the event loop (`asyncio.to_thread`).
    `Route(ground, path, tick, avatar)` (`common/navigation.py`) walks it, across open floor
    straight for the furthest node of it in reach (`ground.straight`): call `route.steer(me.pos,
    tick, controls)` on every snapshot after `look`, and plan again when `route.stuck(tick)`.
    `controls.walk_toward(origin, target)` moves toward a point whichever way the bot is looking.
    `ground.lookouts` are the high spots with a wide view (balconies, decks), `ground.places` the
    same by where they are (`tower`, `building` or `elsewhere`), `ground.insides` the floors inside
    the tower's and the keeps' walls and `ground.indoors` every spot within those walls (the
    stairs too).
  - `load_bodies()`: `bodies.hitbox(avatar)` is what a shot at that avatar has to land in (head
    band included), `bodies.eye_of(player)` where it shoots from, `bodies.walk_speed(avatar)`
    how fast it walks and `bodies.life_of(avatar)` the hearts of its full life.
  - `load_roads()`: `roads.nearest(spot)` and `roads.path(start, goal, gaps=False)` find a way
    along the roads' middles, across a gap only for a kart (`gaps=True`). `roads.track(index)` is
    the middle of the race track a race names by that index (a `Middle`: its points in the order
    they're driven, and which of its stretches are a gap or have a boost pad), and
    `roads.way(nodes)` the middle of any way along them, a `path`'s.
  - `load_karts()`: `karts.of(kart.kart)` is how a kart drives (`Driven`).
  - `load_ice()`: `icing.at(scenery, tick)` is the day's ice at a tick (an `Ice`, or None with
    none), for the room's scenery as the game sends it, and `icing.iced(ice, x, z, off)` whether
    a spot that far from a road's middle has ice, as the sim lays it.
- A fight is fought with `common/fighting.py`, as `bots/fighter_bot.py` fights one. How well is a
  `Skill`, `skill(rating)` anywhere from 0 (slow to notice anyone and to bring its aim round, never
  on the mark for long, stood still while it shoots) to 1 (quick, steady, hard to hit, with the
  wits to draw the weapon for the range, a rifle for someone too far off to close in on or who
  hurts it from out of reach, and to go for a heart when it's hurt); what it's like is a
  `Temper`, `temper(dice)`: the weapons it carries and likes best, how it handles each, and its
  nerve, from one that keeps its distance and shoots from there to one that goes and finds
  whoever it's after. Nothing misses on purpose: an `Aim` swings toward where its fighter believes its target
  is (`believed`: a read a moment old, carried on by how they were moving), only so fast and
  never quite still, so someone stood still is hit and someone who keeps changing their mind
  isn't. What it knows of each weapon is a row of `ARMS` there, which mirrors the weapon's
  `ItemSpec`: a new weapon, or a change to one's range, its cooldown or what it does to whoever
  it touches, goes in both. `Arm.suits` is which weapon is for which range and target, which a
  fighter with the wits holds to. It sees no further than anyone does (`SIGHT`, and with a rifle
  `SCOPED_SIGHT`, mirrored there from `sim/constants.ts`). `vantage(ground, solids, spots, near,
  marks)` is where to shoot from: of those spots, the nearest that sees one of the marks, which
  the sniper bot picks its lookouts by and a fighter, on a lurk, its perch.
- A kart is driven by a `Driver(line, skill, kart, dice)` (`common/driving.py`) along the
  `racing_line(middle, shape, kart)` of a way along the roads (`common/racing_line.py`):
  `driver.keys(kart, late, mood, others)` is the gas, the wheel and the drift key to hold next,
  for a kart seen `late` ticks before they'll be taken (`controls.seq - me.last_seq`), with the
  other karts (each a `Kart`, as the snapshot has it) at `others`. Among them it keeps to its line
  where nobody is in the way and moves off it as little as does (`common/traffic.py`): out of the
  wake of a kart it's catching and round it, a kart's width or more from one abreast, giving way
  on a straight and holding its line turning in, and lifting behind one it can't go by. How well
  it drives is
  its `Skill`, `skill(rating)` anywhere from 0 (the middle of the road, short of flat out, no
  drifts, no tricks, a kart ahead seen only once it's all but on it and braked behind) to 1 (the
  whole road, every drift held to its last spark, every trick, from 0.45 up a hop off wherever the
  road falls away under it far enough for a flight to trick in, from 0.6 up a line that cuts the
  corner
  where two roads meet, off the track for up to a second and a bit of the two a race allows,
  slowed there as anyone is and still the quicker way round, from
  0.7 up, more of them the better it is, a drift begun whenever it's free to, down a straight as
  into a bend, wherever no other kart is abreast of it or close ahead, and held past a spark only
  while the boost it's on lasts to the next, so it's on a boost all but all the way round, and a
  kart ahead seen two seconds off and gone round), its `Manners` among the others, and how it
  differs from another
  of its skill is its `dice` (which bends it drifts, which flights and drops it tricks in, when
  its attention lapses, when it leans on a kart beside it) and the `mood` it's told each tick (-1
  cold to 1 hot). Given the ice (`Driver(..., icing)` and `keys(..., ice)`, the day's at the tick
  its keys take hold), a driver from 0.25 up reads it ahead (`common/slips.py`), further the
  better it is, keeps off it in the bends where it can and slows for it where it can't, and tries
  no drift that the ice it reads would slide it off the road in. It
  allows for its lateness itself and keeps count of what it has pressed, so give it every snapshot's kart, in
  order. A line takes about a quarter of a second to work out, all of it Python holding the
  interpreter, so a thread would starve every bot sharing the container's event loop: work it
  out on the loop a sweep at a time (`racing_line_paced`, about a millisecond between yields),
  once for every bot that wants it, and drive the road's middle (`middle_line`, a couple of
  milliseconds) with no drifts or tricks until it's ready, as `racer_bot.py` does.
- A long way is taken by kart with `common/trip.py`, as the fighter takes one: `trip.plan(roads,
  ground, karts, feet, goal, skill)` is the trip there (off the event loop: it works out a
  line), or None where a walk is as good: from past the end of a road, where it's clear of the
  building the road ends under, to the road nearest where it's going. Whoever takes it walks to
  `plan.board` themselves, and from there a `Trip` has the controls (`trip.ride(state, me,
  controls)` on every snapshot): it takes an empty kart standing there with its nose down the
  road, anyone's, or with none asks for one facing that way, gets in by using it, drives it
  as a racer of that `skill` would, brakes at the far end (or wherever it's told to `leave`) and
  gets out, `over` from then.
- Someone is run down by kart with `common/charge.py`: `charge.open_to(solids, feet, mark)` is
  whether there's level floor to them and past them, and a `Charge` has the controls from getting
  into the kart (`trip.Boarding`) to getting out, having been at them.
- A hop by jetpack is `common/flight.py`: `flight.plan(solids, feet, goal)` is the hop there,
  straight up, across and down with nothing in a body's way and inside a tank of fuel, or None;
  `hop.fly(solids, me, tick, controls)` has the controls on every snapshot from then (it asks for
  the jetpack, climbs, crosses, and comes down no faster than lands unhurt) until it's `over`. What
  it reckons a tank by mirrors the jetpack's row in `GEAR` (`sim/gear.ts`).

Bot files must not import `httpx` or `websockets`, parse raw JSON, copy lobby/token code, manage
`InputFrame.seq`, or log a token-bearing redirect or authorization header.

### Controls and interactions

Use `Controls` instead of constructing client messages:

```python
controls.move(forward=1, right=0)   # values are normalized to the unit circle
controls.stop()
controls.look(yaw, pitch)
controls.look_at(state.me.pos, target.pos)
controls.jump()                     # one input frame
controls.fire_once()                # one press frame, aimed where it looks now; the next releases it
controls.shoot(True)                # persistent hold, e.g. flamethrower
controls.shoot(False)
controls.scope(True)
controls.thrust(True)               # hold a worn jetpack's lift (after /jetpack)
controls.run(True)                  # hold the run: the walk 60% faster, except scoped
controls.drive(gas=1, steer=-0.4, drift=True)  # a kart's keys, held, for a bot sat in one
controls.get_out()                  # one frame of the key that gets a driver out of their kart
controls.read_cube(cube_or_id)
controls.use(door_id)               # one frame clicking the door it looks at (Route does this)
controls.use(kart_id)               # one frame getting into the empty kart it's beside
await controls.respawn()            # ask to be brought back now, where its game gives the dead a screen
await controls.chat("hello")
await controls.command("sniper")    # sends /sniper
```

There is no generic server-side click message. Browser cube clicks are local visual picking and
become the `reading` field; use `read_cube`. Attack clicks become the `shoot` action; use
`fire_once` or `shoot`. A door click is `use`, judged against where the bot looks, and `use` of an
empty kart from beside it is how a bot gets in: walking into one doesn't. A way from
`ground.path` keeps out of doorways unless asked (`doors=True`), and a `Route` given
`doors=state.doors` opens the shut doors on such a way. Sky-object clicks are entirely client-side and have no server interaction.

Tap weapons require a press frame followed by a release frame. Hold weapons require `shoot` on
every frame. Sniper shots require scope to remain enabled, and a scoped player walks at 30% speed
and can't jump. Run exactly one input loop per connection; never call `send_input()` concurrently
from multiple tasks. A bot that drives a kart sends a frame for every snapshot it's sent instead
(`racer_bot.py`), with no loop of its own: its keys are then taken a tick after what they were
decided on, and the room steps its kart once for each of them. The fighter does the same on foot,
so what it does follows from what it last saw, a tick on. A bot that has fallen behind (its loop
held up) takes every message waiting at once (`connection.receive_behind()`), applies them all and
sends one frame, for the newest snapshot: the room steps up to three of a seat's frames a tick, so
a frame for each stale snapshot would carry it on at three times its speed on keys decided on
what's long gone.

### Active-bot lifecycle

An active bot generally has one receive loop and one input task:

```python
connection = await connect(
    lobby_url,
    room,
    name,
    direct_url=direct_ws_url,
    spawn=spawn,
    avatar=avatar,
)
state = WorldState(connection.welcome, connection.room)
controls = Controls(connection)
stop = asyncio.Event()
inputs = asyncio.create_task(run_input_loop(controls, stop))

try:
    async with asyncio.timeout(seconds):
        while True:
            message = await connection.receive()
            state.apply(message)
            # Read state and update controls here.
except TimeoutError:
    pass
finally:
    stop.set()
    inputs.cancel()
    with suppress(asyncio.CancelledError, RoomConnectionError):
        await inputs
    if connection.close_code is None:
        await connection.close(reason=f"{name} complete")
```

The dumb bot is simpler still: it never sends input. Use `circle_bot.py` as the
reference for an active receive loop plus 30 Hz input task. A dead person is brought back in their
own seat after ten seconds (see Death and respawn); a dead bot never is, unless it was called with
`--respawn` or a game brought it and is still on (the fighter asks to be, `controls.respawn()`):
its corpse lies five seconds, then the Room drops its seat and closes its connection with the
reason `dead`, which ends its run (keep receiving, as `circle_bot.py` does, and carry on if a
new body comes). A death from `/kill-bots` has no kill event, so react to `state.me.dead`,
not to the event. A bot that should respawn instead must close, wait for the chosen respawn
delay, and call `connect` again. Reconnection creates a fresh player ID; there is no resume
protocol.

### State and combat facts

- Snapshots arrive at 30 Hz and contain exact global player and cube state. Bots do not need
  browser interpolation.
- Look is client-authoritative; movement, jumping, shooting, damage, and death are
  server-authoritative.
- `Player.pos` is the body's eye point, 1.7 m up whatever the avatar, in three dimensions: structures
  put players on floors, stairs and bridges, so `y` varies (feet are at `pos.y - 1.7`). Use
  straight-line distance, not `x`/`z` only, when choosing targets. Yaw `0` faces `+z`; positive pitch
  looks down, and `look_at` aims in 3D. An avatar's own eyes (`AVATARS[id].eye`;
  `bodies.eye_of(player)`) may sit higher or lower, and its wearer looks and shoots from there, so aim
  from `bodies.eye_of(me)`.
- `Player.hearts`, `Player.kills` and `Player.deaths` are the scoreboard; a person's `Player.dead`
  is true until the Room brings them back, a bot's until its seat is dropped.
- Snapshots carry the floating pickups (`state.pickups`); walking into a heart below full health
  gives back 3 hearts, up to 10, and a `big-heart` (left where someone died) all 10.
- Falls hurt by landing speed: slower than a 15 m drop from rest is free, as fast as an 80 m drop
  takes every heart, and damage rises linearly between, in half hearts (a jetpack that brakes the
  fall lands slower). That arrives as a `hit` with `shooter: None`, and a fatal fall as a `fell`
  event rather than `kill`. Stood on the ground past the world's edge a heart goes every half second
  (a `hit` with `shooter: None`) and death there is an `out`: a bot that walks off the floor has
  no way back up but a jetpack, so keep routes on the map. A death by one's own
  kart is a `crashed` event, and by a day's prop (an icicle touched) a `spiked`.
- Snapshots reveal players globally, and shots pass through cubes; only structures block them. Perfect aim
  can therefore be much stronger than a human player. Fairness constraints such as field of view,
  reaction delay, aim error, and respawn delay belong in bot policy, not in connection code.
- Shots are lag-compensated: `Controls` sends the newest snapshot tick as `view`, and the server
  judges the shot against where targets were at that tick (`packages/shared/src/sim/rewind.ts`,
  at most `MAX_REWIND_TICKS` back). Aim at the snapshot you have; don't lead.
- A room seats 64 players, at most 32 of them bots. A bot is a visible player and occupies a seat. `connect` joins with
  `bot=1`, so `Player.bot` is true for every bot, the roster shows a robot icon, and a room with only
  bots left closes like an empty one (the server disconnects them).
- A bot may choose where it spawns and how it looks: pass `spawn` (a feet position, `Vec3`) and
  `avatar` through to `connect`, which puts them on the join URL (`avatar` is a look's id, or
  `<colour>-<id>` in one of the colours it comes in: `red-yoshi`). The Room honours them for bots only,
  clamping the spot inside the world and standing the bot on anything within a step of it, or
  leaving it in the air there to fall (and take the fall's damage); the avatar is
  fixed for the run. Any avatar whose class takes bots works (`classes.ts`; a dragon's is refused),
  including one with no chat command (`AVATARS[id].command` null) that people can't switch to.
- A bot can't join a room with no people in it: the lobby answers 409 and Node answers `no one here`,
  so a bot that spawns after everyone left never starts a room nothing would close. Local tests
  seat a person first with `connect(..., bot=False)`.

### Logging

Log meaningful behavior where it occurs:

```python
log_kill(name, victim.name, item="sniper", headshot=True)
log_death(name, killer.name, item="gun")
log_message(name, "target acquired", target=target.id, distance=distance)
```

Do not log every snapshot or input frame. Modal already timestamps stdout; the logging helpers use
`print(..., flush=True)` and emit one searchable JSON object per event.

### Tests required for a new bot

1. Add fast policy/unit tests under `modal-bots/tests/`.
2. Exercise movement and message flow against the real local Node server using
   `direct_ws_url`; do not use a browser.
3. Keep production access opt-in. Never create Modal sessions in normal CI.
4. Run:

```bash
python -m pytest modal-bots/tests
ruff format --check modal-bots infra
ruff check modal-bots infra
mypy
npm run lint
npm run typecheck
npm test
```

5. If protocol or simulation behavior changes, update the TypeScript source of truth and its tests
   first, then update the Python mirror and contract tests.

The production smoke test is:

```bash
RUN_MODAL_BOT_SMOKE=1 \
WORLD_LOBBY_URL=https://your-lobby.modal.run \
python -m pytest modal-bots/tests/test_production_smoke.py
```

Use an isolated room such as `bot-smoke`, not `global`, for automated or manual tests.

### Calling bots from chat

`/fighter-bot`, `/sniper-bot`, `/circle-bot`, `/stalker-bot` and `/dumb-bot` (which only holds its seat) start a bot in the caller's room, within 50 m
of them across the floor and at their height: on whatever is there within a step, or in the air to
fall from, never inside a wall. The sniper ignores the spot and starts indoors, in the tower or a keep, and the dumb, circle and stalker bots land within 4 m of the spot 10 m in front of them (their rows' `ahead`, `CALLED_AHEAD`). The `-bot` is optional where the bare word
isn't already a command (`/circle`, but `/sniper` is the rifle). Flags go in any order, each at most once, and each has a long form too
(`--time` for `-t`):

| Flag | Bots | Meaning |
| --- | --- | --- |
| `-t [seconds]` | all | how long it stays: 300 unless given, up to 3500 |
| `-n [name]` | all | what it plays as, instead of `<bot>-bot` |
| `-s [skin]` | all but the stalker | how it looks: any skin's chat command (`elizabeth`, `tung`, `red-yoshi`) |
| `-l [1-5]` | fighter | how good it is, on a game's bots' levels (`BOT_LEVELS`): 3 to 5 at random unless given |
| `--target [name substrings]` | combat | who it goes after: the words up to the next flag, each any part of a name |
| `--respawn` | all | brought back each time it dies, as a person is, until its time is up or `/kill-bots` |

So `/sniper-bot -t 120 -n hunter -s tung --target kat bob`. A bare word, an unknown or repeated
flag, or a missing or bad value gets the usage line instead. The flags are one table, `BOT_FLAGS` in
`packages/shared/src/sim/bots.ts`: `commands.ts` parses it and the usage lines and commands menu are
written from it, so a new flag is a row there (with the bots it's for, `takes`) and a case in the
parser. Names are taken as given,
and a name is only a name: nothing about a player comes from what it spells.

`/yoshi-party` calls five dumb bots (`--count N`, up to as many colours as Yoshi has), each a different one of Yoshi's colours picked at random, stood
evenly round the caller 10 m out (`sim/yoshiParty.ts`); to a game's rules it's a bot command.

`/kill-bots` drops every living bot in the room dead where it stands, with no kill event; each
corpse is removed like any bot's, `--respawn` or not, which closes its connection and ends its run.

The registry is `bots.ts` (id, player name, worker, blurb), which also fills the commands menu. The
Room validates (people only, a free seat, host must have a spawner) and calls `RoomOptions.spawnBot`
with a `BotRequest` for the bot's worker; `packages/server/src/bots.ts` implements it as one POST to
`BOT_SPAWNER_URL/<worker>`, the localhost sidecar `infra/bot_sidecar.py` that the Room container's
Python process runs. The sidecar spawns the worker's function (`BOTS_FUNCTIONS` in
`infra/config.py`: `run_dumb_bot` or `run_combat_bot`, each looked up once) with `{bot, room,
seconds}`, the request's `name` and placement (`spawn`, `avatar`) and, for a combat bot, `targets`,
using the container's own Modal credentials; Node never holds a token. A bot called from chat
therefore needs a row in `bots.ts` as well as its Python module; one without a row is started only
with `modal run`, or by a game for itself: a game's own bots (a race's racers, a shootout's
fighters) are asked for by its referee (`ModeRoom.call`, `docs/game-modes.md`), by the bots app's
name for them and the worker they run on (the mode's `Plays`), whether or not they're a command.
A row's `look` is the one look that bot always wears (the stalker is always Tung
Tung Tung Sahur, the one body that shows where it looks standing still): `botRequest` dresses it so
and it takes no `-s`, and its Python module wears that look whatever it's given.

Rooms also start with bots: the first person to join brings the line-up from
`packages/shared/src/sim/defaultBots.ts` (`defaultBotsFor(room, rng)`: two circle bots anywhere, each in a different look drawn from `CIRCLE_LOOKS`, and a
Tung Tung Tung Sahur stalker in the middle of each of the tower's lower three floors), all staying 3500 s. Each entry may carry a
`BotPlacement` (`spawn`, a feet position, and `avatar`); edit that function for per-room profiles.
The Room spawns them once, with `caller: 'room'`.

### Modal and dependency constraints

- Configure the lobby once with the Modal Secret `kathir-world-bots-config`, containing
  `WORLD_LOBBY_URL`.
- Run a bot with
  `modal run modal-bots/app.py --bot <registry-key> --room <room> --seconds <n>`, which picks the
  bot's worker (`--name` renames it, and `--target kat,bob` aims a combat bot).
- Both workers share the same image, CPU allocation, Secret, and timeout, and run many bots to a
  container: they're async, so up to a worker's `MAX_..._BOTS_PER_CONTAINER` bots share one
  event loop, all at once where a game asks for its bots together, the autoscaler adds a container
  past the combat worker's `TARGET_COMBAT_BOTS_PER_CONTAINER`, and `MAX_BOT_CONTAINERS` bounds each
  worker's fleet. A bot must never block the loop (no sync sleeps or I/O).
  If a bot truly needs a GPU, different dependencies, or a different timeout, define a separate
  Modal worker intentionally rather than adding conditionals to the existing ones.
- When adding a Python dependency, update both `modal-bots/pyproject.toml` and `bot_image` in
  `modal-bots/common/deployment.py`, then verify an actual `modal run`.
