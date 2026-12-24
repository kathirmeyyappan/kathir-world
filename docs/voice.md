# Voice chat

Node decides who can hear a speaker. A Go process alongside Node forwards the
speaker's compressed audio to those listeners. Each listener's browser sets the volume and stereo
direction as the players move. [Run it locally](development.md#proximity-voice).

Player voices start on each time you join, at the last nonzero volume or 50 by default.
Muting other players lasts for the current room. The mic defaults to on and remembers your
choice across rooms. The browser asks for mic access when you press
play if permission is needed. Choose **MIC OFF** on the join screen to listen only. Under
**Settings → Sound**, you can change your mic, adjust **Player voices** or mute individual
players.

In a hosted room of any mode, the room master can change **Room → Voice chat → Player
audibility** at any time. **Proximity** is the default in every room. **Static** lets listeners
hear speakers across the room, centered at full distance gain. **Static + team only**, in a mode
with teams, is Static heard from one's own team alone. Changing modes leaves mic, volume and mute
choices alone. Static can send more copies of each speaker's audio in spread-out rooms. The
global room always uses proximity.

![The game connection supplies a ticket. Voice uses a separate socket, with audio going directly to the Go relay over WebRTC when possible.](voice-flow.png)

## Joining a room

Each [Modal Room container](../infra/room.py) runs one Node host and one Go voice relay, shared
across its rooms. The [room image](../infra/common.py) builds the relay from
[its Dockerfile](../infra/voice/Dockerfile). Go listens on localhost port 8002 for WebSocket
connections from Node. Each room gets its own routing table.

1. With `VOICE_PORT` set, Node adds a private `voiceTicket` to each human player's `welcome` on
   the existing game socket. It's a random UUID. [Node](../packages/server/src/voice.ts) stores
   the associated room and player ID in memory. The Modal session cookie gets the request to
   the right container. The ticket identifies the player within it.
2. When the player joins with either mic or listening enabled, the browser opens `/ws/voice`
   with `voice` and the ticket in the WebSocket subprotocol header. Node checks the ticket and
   room, then opens a local connection to Go with a private room key and the verified player ID.
   The ticket stays out of URLs, snapshots and the Go relay.
3. The browser and Go use this second socket for connection setup, settings and heartbeats.
   A reconnect can reuse the ticket and replaces the previous voice socket. Closing the game
   socket revokes the ticket and closes voice. Bots get no ticket.

## Following one speaker

In Proximity, suppose Alice speaks and Bob is 20 m away with his mic off and listening on.

- Every 200 ms, [Go](../infra/voice/routes.go) sends Node the mic and listening flags for each
  voice connection in this room. [Node](../packages/server/src/VoiceRouter.ts) checks distances
  using the positions it already has. When Bob enters range, Node sends Alice's updated listener
  list, for example `{"p1":["p2"]}`. An empty list removes a route. Unchanged routes need no
  entry, so the entire reply can be `{}`. Go never needs the positions.
- Alice's browser sends one stream of 20 ms Opus frames. The [capture worklet](../packages/client/src/voice/worklet.js)
  skips quiet audio below the speaking threshold (−40 dB RMS), retaining 40 ms before speech
  and 300 ms after. An open but quiet mic still participates in distance checks.
- [Go](../infra/voice/main.go) checks Bob's listening flag and individual mutes, tags each
  forwarded frame with Alice's ID and sends it to Bob. Each speaker stays separate.
  If Bob's queue fills, Go drops frames for him without holding up other listeners.
- [Bob's browser](../packages/client/src/voice/spatial.ts) uses the game's existing player
  positions and his facing direction to pan Alice's voice. Her voice has full gain through
  15 m and fades smoothly to zero at 80 m. If a wall or other solid structure blocks the
  line between the players, the browser doubles the distance for volume alone. Full gain
  then ends at 7.5 m and the voice fades to silence at 40 m. Node uses the actual distance
  to remove the route at 80 m and reopen it below 79 m, so a player near the edge doesn't
  keep switching in and out. Ghosts use the same rules as living players.

In Static, Node skips the distance test and the browser skips panning and distance falloff.
The same relay still enforces each listener's mutes. The room sends its choice in `welcome.game`
and subsequent `game` messages. Both modes use one output chain per listener to reduce rumble,
bring out consonants and raise quiet speech before the limiter.

## What leaves the container?

| Path | Traffic |
| --- | --- |
| Node ↔ Go | Localhost only. Routing updates and proxied voice WebSocket traffic share the container's CPU and memory. |
| Browser ↔ Go | The preferred audio path is a WebRTC data channel over UDP. Each player connects to Go. Players never have to connect to each other. |
| Browser ↔ Node ↔ Go | If WebRTC fails or takes over three seconds to open, the same voice WebSocket carries audio over TCP. Node pipes the bytes. The game socket still carries no audio. |
| Browser and Go ↔ STUN | On Modal, Google's STUN service helps discover public network addresses during setup. It receives no audio. The relay's optional `-stun` flag selects the server for both ends. |

Outbound audio scales with the number of listeners for each active speaker. At the
[encoder's](../packages/client/src/voice/audio.ts) target of 24 kbit/s, one continuous speaker
with five nearby listeners costs roughly 120 kbit/s outbound before headers. With no listeners,
that speaker can still upload audio but the relay has no copies to send.

## Diagnosing a call

- **No voice controls.** Check that the player joined an online room and Node started with
  `VOICE_PORT`. Its value must match the relay's `-port`. A plain local game works without Go.
- **Can hear but can't speak.** Check mic permission and **Microphone** under **Settings → Sound**.
  **Player voices** controls listening independently. Check the listener's individual mutes, too.
- **WebSocket.** This is a working fallback. To see which route each player uses, check the
  status under **Sound** on each device. Two players can use different routes in the same call.
  When the relay supports upgrades, the browser tries WebRTC again after about 30 seconds.
  It waits for a visible tab and a second with no voice traffic in either direction. Audio
  stays on the same socket through setup and two WebRTC checks a second apart. Both replies
  must arrive within 400 ms each while voice is quiet. Failed attempts leave the status
  alone and space retries up to about five minutes apart. The mic and playback stay running.
- **Reconnecting…** The [transport](../packages/client/src/voice/transport.ts) checks the voice
  socket every 10 seconds. A close or missing heartbeat reply triggers retries with increasing
  delays. After eight unsuccessful retries the mic switches off. If you're listening, the
  browser keeps retrying about every 30 seconds while the tab is visible. Returning to the
  tab or coming back online can trigger an earlier retry. Your volume and individual mutes
  stay in effect. Turn the mic back on under **Sound**. Leaving the room or turning both
  directions off cancels retries.
