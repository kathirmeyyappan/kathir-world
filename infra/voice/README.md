# Voice test

Two browsers send different tones (440 and 880 Hz) through a Go process on Modal.
Each checks the decoded audio for the opposite tone. No microphone, audible
playback or game connection is involved.

## On Modal

With an authenticated Modal CLI and the dependencies from `infra/requirements.txt`,
run from the repository root.

```sh
modal run -m infra.voice.app --manual
```

Open the same private link on both devices, ideally one on Wi-Fi and one on
cellular. Keep the link out of screenshots. Tap **Start test** on each and keep
both pages in the foreground for at least two minutes. Press Enter in the
terminal to end the session.

1. Start with **Auto** on both devices. Each independently tries WebRTC. A failed
   connection or ten seconds spent connecting triggers a switch to WebSocket on
   that device. Waiting for the other tone alone never triggers a switch.
2. Stop both, then select **WebSocket only** on both to measure that path.
3. **WebRTC only** keeps the ICE and DTLS diagnostics visible on failure.
   The hosted probe uses Google STUN to discover addresses. There is no TURN relay.

The command prints the log command for the temporary app ID. Each seat reports
its transport, tone detection, packet count and timing counters on changes in
tone detection and every ten seconds. Slot numbers follow join order. Seat 0
sends 440 Hz and seat 1 sends 880 Hz. To review a completed test, use
`modal app logs <app-id> --since 1h --search seat`.

## Reading the result

Look for **Receiving the other tone** and increasing packet counts on both
sides. The automated check requires at least 50 packets and a frequency within
30 Hz of the other tone. Round trip measures the path from this browser to
the server and back. It excludes the other browser and playback latency.

WebSocket audio reuses the probe's dedicated signaling connection. A browser
loads the local WebAssembly Opus codec only when needed. The relay forwards
20 ms Opus packets between either combination of transports without decoding.
A heartbeat also measures WebSocket round trip. Setup includes any fallback wait.

- **Playback gaps** count times the scheduled audio ran out. **Max interval**
  measures the longest time between received frames on the audio clock.
- **Send skips** and **playback drops** count frames discarded by this browser
  to bound latency. The relay also has a separate three-frame WebSocket queue.
- For WebRTC, **Lost** comes from browser RTP statistics. ICE checks whether
  the browser can reach the server. DTLS establishes the secure connection.
  Routes show candidates without addresses. A STUN error can affect one candidate.

## Automated checks

Install the repo's Node dependencies and Playwright Chromium
(`npm ci` and `npx playwright install chromium`). Run `modal run -m infra.voice.app`
to test through Modal with two browsers on the machine running the command.

For a local test with Go 1.26 and Node 22 or newer, run from the repository root.

```sh
cd infra/voice
npm ci --prefix probe --ignore-scripts
go test -v -count=1 ./probe
```

For manual testing, run `go run ./probe` and open `http://127.0.0.1:8789` in two
tabs. Local runs skip STUN. Set `CHROMIUM_PATH` to use an existing Chromium binary
for the automated check. A local pass verifies forwarding and decoding. A real
cellular test is still required to evaluate the hosted path.
