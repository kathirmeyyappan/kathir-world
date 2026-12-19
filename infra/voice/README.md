# Voice test

This two-person probe runs a Go relay on Modal, independently of the game.
Choose the same test type on both devices. Each device can use a different
transport.

## Try a call

From the repository root with an authenticated Modal CLI and the dependencies
from `infra/requirements.txt`, run

```sh
modal run -m infra.voice.app --manual
```

On macOS, append `--copy-link` to put the full private URL on the clipboard
without printing it. The page clears the token from its address bar on load.
Share the original link as one line and keep the terminal running. If both
seats are in use, leave one before a friend joins.

1. Open the same fresh private link on both devices, ideally one on Wi-Fi and
   one on cellular. Keep the link out of logs and screenshots. Anyone with the
   link can join an available seat.
2. Use headphones. Select **Voice call** and leave the connection on **Auto**.
   Tap **Join voice call** on each device and allow microphone access. The
   relay forwards audio without recording it.
3. Keep both pages in the foreground. Talk in both directions, try **Mute mic**
   and **Unmute mic**, and listen for delay or gaps. **Leave call** releases
   the microphone. Press Enter in the terminal to end the shared session.

The mic indicator shows whether the browser detects local sound. If the audio
clock stops while packets keep arriving, the page tries to resume it. Tap
**Restart audio** if the warning stays visible. In a WebSocket voice call this
rebuilds the audio graph, preserving the seat and mute state. Audio counters
restart when the graph is rebuilt.

**Silent tones** is selected by default. It requires no microphone and plays
nothing aloud. Tap **Start test** on both devices and check for **Receiving the
other tone** and increasing packet counts for at least two minutes. Tone tests
and voice calls have separate seats, even on the same link.

## Compare transports

- **Auto** tries WebRTC over UDP. A failure or three seconds spent connecting
  triggers a switch to WebSocket for that device. Waiting for the other person
  alone never triggers a switch.
- **WebSocket only** exercises the fallback immediately. Stop on both devices,
  change the connection mode and rejoin to compare it with Auto.
- **WebRTC only** keeps ICE and DTLS diagnostics visible on failure. The
  hosted probe uses Google STUN to discover addresses. There is no TURN relay.

Both paths carry 20 ms Opus frames. WebSocket audio reuses the dedicated
signaling connection and loads a local WebAssembly codec. An AudioWorklet
captures and plays mono samples on the 48 kHz audio clock. Only remote audio
goes to the speakers. The relay can forward Opus between either transport
without decoding it.

## Reading the result

The terminal prints the log command for the temporary app ID. To review a
completed test, use `modal app logs <app-id> --since 1h --search seat`. Logs
include the mode, signal detection and counters by seat every ten seconds.
Silent tests also report changes in tone detection. Seat 0 sends 440 Hz and
seat 1 sends 880 Hz in tone mode.

- **Setup** includes the fallback wait. **Round trip** measures this browser
  to the relay and back. It excludes the other browser and playback delay.
- **Packets** counts frames in and out. Continuous tones should produce
  about 50 per second. **Lost** comes from browser WebRTC statistics.
- On WebSocket, **Gaps** counts times the playback queue ran out. The buffer
  target starts at 60 ms, grows by 20 ms per gap up to 140 ms, and shrinks
  by 20 ms after ten seconds of stable playback. **Max interval** measures
  the longest time between received frames on the audio clock.
- **Send skips** and **Drops** count stale outgoing and incoming WebSocket
  frames discarded by this browser to limit delay. The relay has a separate
  three-frame WebSocket queue.

## Automated checks

Install the repository's Node dependencies and Playwright Chromium
(`npm ci` and `npx playwright install chromium`). Run `modal run -m infra.voice.app`
to test through Modal with two browsers on the machine running the command.
The checks use synthetic audio tracks and never request a hardware microphone.

For a local test with Go 1.26 and Node 22 or newer, run from the repository root.

```sh
cd infra/voice
npm ci --prefix probe --ignore-scripts
go test -v -count=1 ./probe
```

For manual testing, run `go run ./probe` and open `http://127.0.0.1:8789` in two
tabs. Local runs skip STUN. Set `CHROMIUM_PATH` to use an existing Chromium binary
for the automated check. A local pass verifies forwarding and decoding. A real
cellular call is still required to evaluate speech quality.
