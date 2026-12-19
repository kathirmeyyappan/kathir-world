# Voice test

Can two browsers exchange audio through a Pion process on Modal using only STUN?
This runs separately from Kathir World. The game never starts or connects to it.

Each browser sends a different Opus tone (440 or 880 Hz) to the Go process, which
forwards the packets to the other seat in the same session. The WebSocket carries
the offer and answer and holds the seat open. Neither browser asks for a microphone
or plays the tone out loud.

## On Modal

From the repository root, with an authenticated Modal CLI and the dependencies
from `infra/requirements.txt`:

```sh
modal run -m infra.voice.app --manual
```

Open the same private link on two devices, ideally one on Wi-Fi and one on cellular.
The link grants access to that test session. Tap **Start test** on each and keep
both pages in the foreground. Press Enter in the terminal to end the session.
The temporary app uses Google's public STUN server to discover network addresses.
There is no TURN relay. If the connection fails, record the network types, browsers
and status from both screens. Keep the link out of logs and screenshots.
On a successful connection, leave both pages open for at least two minutes to
check that the signaling heartbeat keeps the session alive.

For an automated check, install the repo's Node dependencies and Playwright Chromium
(`npm ci` and `npx playwright install chromium`), then run `modal run -m infra.voice.app`.
This starts two browsers on the machine running the command.

## Locally

With the same Node dependencies and Go 1.26, run from the repository root:

```sh
cd infra/voice
go test -v -count=1 ./probe
```

For manual testing, run `go run ./probe` and open `http://127.0.0.1:8789` in two
tabs. Local runs skip STUN. Set `CHROMIUM_PATH` to use an existing Chromium binary
for the automated check.

## Reading the result

Both browsers must receive at least 50 audio packets over UDP and detect the
other tone within 30 Hz. A connection alone, silence or a local echo fails.
Setup time includes signaling. Round trip measures the selected network path
from that browser to Pion. It excludes the other leg and audio playback latency.

On failure, ICE describes whether the browser could reach Pion and DTLS describes
the secure handshake. The route lists show the options each side found, without
addresses. A STUN error can affect just one option. Check the final ICE state
before concluding that the network path failed. The probe also logs WebRTC and
ICE state changes by seat in the Modal app logs.

A local pass checks forwarding and decoding. Only the Modal run exercises the
hosted network path. Microphone capture, game identity, proximity rules and
spatial playback are outside this test.
