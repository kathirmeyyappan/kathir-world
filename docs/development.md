# Development

## Run it locally

```bash
npm install
npm run dev        # room server on :8787 + Vite client on :5173
```

Open http://localhost:5173 in two tabs, join the same room code, and you're in multiplayer.
Invite links look like `http://localhost:5173/?room=<code>`; add `&name=<name>` to skip the form.
For [proximity voice](#proximity-voice), start the Go relay first and set `VOICE_PORT` when starting dev.

Useful while iterating:

```bash
npm run typecheck                  # all packages
npm test                           # sim + room unit tests, and a real-server integration test
npm run e2e                        # two headless browsers in one room (needs Chromium; set CHROMIUM_PATH if not default)
python -m pytest modal-bots/tests  # headless Python protocol + real-server contract tests
SIM_LATENCY_MS=120 SIM_JITTER_MS=40 npm run dev:server   # watch prediction/reconciliation under lag
```

## Layout

```
packages/shared    @world/shared   pure TS: sim (movement, cubes, combat, items, avatars), protocol, Room host, content
packages/client    @world/client   Vite + Babylon: home screen, rendering, input, prediction, interpolation, HUD
packages/server    @world/server   Node: WebSocket room server, one process hosts many rooms, serves the client on Modal
infra/                             Modal: lobby web function + sessioned Room server (Python package)
infra/voice/                       Go relay for proximity voice, one process per Room container
modal-bots/                        Separate Modal app: headless Python clients and shared connection framework
modal-bots/                        headless Python players run as a Modal app (see Bots below)
docs/                              this file and the diagrams (sources in docs/src, rendered with headless Chromium)
```

`packages/shared` has no DOM or Node dependencies on purpose: the same `stepPlayer` runs on the
server (authoritative) and in the browser (prediction), which is what lets reconciliation be exact.
Simulated player state (position, item, avatar, hearts, boost) lives in `PlayerState` and is
carried in every snapshot; the wire format is `packages/shared/src/protocol.ts`.

## How multiplayer works

- The client samples input at 30 Hz into numbered `InputFrame`s, applies each one locally right
  away (prediction), and sends it to the room.
- The room ticks at 30 Hz, applies each player's queued frames with the shared sim, steps the cubes,
  and broadcasts a snapshot of everyone.
- On each snapshot the client rewinds its own player to the server's state and replays the frames
  the server hasn't acknowledged yet. Any residual difference is smoothed out over ~60 ms.
- Remote players and cubes are rendered 3 ticks behind the newest snapshot, interpolating between
  the two snapshots that bracket that time.
- Look direction is client-authoritative; movement, jumping, shooting and damage are
  server-authoritative. Chat commands (`/gun`, `/speedy`, `/elizabeth`, ...) are parsed and run in
  the Room.

Rooms are keyed by the `x-modal-server-session-id` header the Modal proxy stamps on the WebSocket
upgrade, or by `?room=` when the server runs bare.

![how the client interleaves frames and snapshots](client-timeline.png)

## Hosting

The backend is a Modal App in `infra/`: a `lobby` web function and a sessioned `Room` server that
runs the Node room server and also serves the built client.

```bash
pip install -r infra/requirements.txt   # needs a client with @modal.sessioned(), see the file
modal serve -m infra.app                # or modal deploy -m infra.app
```

Joining goes through a redirect: `GET <lobby>/join/<room>?name=<name>` starts a session (or reuses
the live one cached in a Dict) and sends the browser to the Room host with the session token in the
URL. Modal's proxy swaps that for a host-bound cookie, the Room's Node process serves the page, and
the game's WebSocket is then same-origin so the cookie covers it. The page therefore runs on the
Room host while playing. The served page carries the lobby's URL in a meta tag, so a pasted Room
host URL still joins through the lobby.

GitHub Pages (`.github/workflows/deploy.yml`) keeps serving a copy of the client at
world.kathirm.com as a launcher: set the `LOBBY_URL` repository variable to the lobby's URL and
its join buttons navigate to the lobby. Without it, that copy offers offline mode only. Pushing to
main deploys Pages after CI. The `deploy-room` job runs `./deploy.sh room` when the room or its
client changes. The Room image bundles its own copy of the client and the Go relay.

![how a player gets into a room](join-flow.png)

## Proximity voice

Plain `npm run dev` runs the game without voice. To try voice, install Go 1.26 and run these
commands from the repo root in separate terminals after `npm install`.

```bash
# Terminal 1
cd infra/voice && go run . -port 8789
```

```bash
# Terminal 2
VOICE_PORT=8789 npm run dev
```

Open [Alice](http://localhost:5173/?room=voicetest&name=alice) and
[Bob](http://localhost:5173/?room=voicetest&name=bob) in two tabs. Use headphones. Set Bob to
**MIC OFF** before joining so only Alice sends sound. Allow Alice's mic when prompted.
Under **Menu → Settings → Sound**, check Bob's **Player voices** volume and the connection
label (`WebRTC` or `WebSocket`). Move close together, speak, then walk beyond 80 m and back.
Try muting just Alice. A browser needs localhost or HTTPS for mic access.

See [how proximity voice works](voice.md) for the network paths, ticket lifetime and troubleshooting.

## Bots

A bot is a headless Python player (`modal-bots/`) that speaks the same WebSocket protocol as a
browser: it joins through the lobby, receives snapshots at 30 Hz, and sends input frames. It joins
with `bot=1`, so `PlayerState.bot` is true, the roster shows a robot icon, a bot can't join a room with no
people in it (the lobby and Node both refuse), and a room with only bots
left closes like an empty one. Bots are named `<key>-bot` and never respawn; a killed bot's corpse
lies five seconds, then the Room drops its seat, which ends its run.

Two ways to start one:

- By hand: `modal run modal-bots/app.py --bot circle --room late-night --seconds 60`.
- From chat: `/circle-bot -t 60` (or `/stalker-bot -n watcher`, or `/sniper-bot -t 60 --target kat`
  with names to hunt; flags in any order, seconds default to 300, max 3500). The Room checks the caller is a person and the room has a free
  seat, then the Node server posts the request to a localhost sidecar (`infra/bot_sidecar.py`) in the
  same container, on the bot's worker's route, and that Python process spawns
  `kathir-world-bots/run_dumb_bot` or `run_combat_bot` with the container's own Modal credentials.
  Node never holds a token. Without a sidecar (local dev) the command says bots can't be called.

Rooms also start with bots: the first person in brings the line-up from
`packages/shared/src/sim/defaultBots.ts` (`defaultBotsFor(room, rng)`, two circle bots in different looks for now), spawned the
same way with `caller: 'room'`.

Deploy the bots app separately: `modal deploy modal-bots/app.py`, with the `kathir-world-bots-config`
Secret holding `WORLD_LOBBY_URL` (`./deploy.sh` deploys both apps and rebuilds the bots' map; `./deploy.sh room` or `./deploy.sh bots` deploys one). The contract for writing a bot is in `CLAUDE.md`.

![how a bot gets into a room](bot-flow.png)
