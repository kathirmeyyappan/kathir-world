import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.env.VOICE_URL ?? 'http://127.0.0.1:8789';
delete process.env.VOICE_URL;

async function open(browser) {
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error(err.message));
  try {
    const res = await page.goto(url);
    if (!res.ok()) throw new Error();
  } catch {
    throw new Error('Could not load the voice test page');
  }
  return page;
}

async function check(page, mode, expected) {
  await page.selectOption('select', mode);
  await page.locator('#start').click();
  const output = page.locator('output');
  try {
    await page.locator('output:is([data-state="passed"], [data-state="stopped"])').waitFor({ timeout: 35000 });
    assert.equal(await output.getAttribute('data-state'), 'passed');
    assert.equal(await output.getAttribute('data-transport'), expected);
  } finally {
    console.log(await output.innerText());
  }
}

const browsers = [];
try {
  for (let i = 0; i < 2; i++) {
    browsers.push(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
  }
  const [a, b] = await Promise.all(browsers.map(open));
  const stop = (page) => page.getByRole('button', { name: 'Stop test' }).click();
  await Promise.all([check(a, 'ws', 'ws'), check(b, 'ws', 'ws')]);
  await Promise.all([stop(a), stop(b)]);
  await Promise.all([check(a, 'auto', 'rtc'), check(b, 'rtc', 'rtc')]);
  await stop(b);
  await a.getByText(/Waiting for the other tone/).waitFor();
  await b.evaluate(() => {
    window.AudioWorkletNode = class extends AudioWorkletNode {
      constructor(context, ...args) {
        super(context, ...args);
        window.probeAudio = context;
      }
    };
    // Reject the answer after signaling to exercise the same-seat fallback.
    RTCPeerConnection.prototype.setRemoteDescription = async () => {
      throw new Error('Simulated failure');
    };
    // Insert one empty binary message between real Opus packets.
    window.WebSocket = class extends WebSocket {
      constructor(url) {
        super(url);
        let packets = 0;
        this.addEventListener('message', ({ data }) => {
          if (data instanceof ArrayBuffer && ++packets === 10) {
            this.dispatchEvent(new MessageEvent('message', { data: new ArrayBuffer(0) }));
          }
        });
      }
    };
  });
  await check(b, 'auto', 'ws');
  await a.locator('output[data-state="passed"][data-transport="rtc"]').waitFor();
  await Promise.all([stop(a), stop(b)]);

  // Use local audio tracks so the automated call never requests a real microphone.
  for (const page of [a, b]) {
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new AudioContext();
        const destination = audio.createMediaStreamDestination();
        const tone = audio.createOscillator();
        tone.connect(destination);
        tone.start();
        window.testTrack = destination.stream.getAudioTracks()[0];
        return destination.stream;
      };
    });
    await page.getByLabel('Voice call').check();
  }
  await Promise.all([check(a, 'rtc', 'rtc'), check(b, 'auto', 'ws')]);
  // The socket can keep receiving while the phone stops processing audio.
  await b.evaluate(() => window.probeAudio.suspend());
  await b.waitForFunction(() => window.probeAudio.state === 'running', null, { timeout: 5000 });
  await b.getByRole('button', { name: 'Mute mic', exact: true }).click();
  await a.getByText(/Quiet/).waitFor();
  await b.getByRole('button', { name: 'Unmute mic' }).click();
  await a.getByText(/Incoming audio/).waitFor();
  for (const page of [a, b]) {
    await page.getByRole('button', { name: 'Leave call' }).click();
    assert.equal(await page.evaluate(() => window.testTrack.readyState), 'ended');
  }
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
}
