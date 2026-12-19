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
  await page.getByRole('button', { name: 'Start test' }).click();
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
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
}
