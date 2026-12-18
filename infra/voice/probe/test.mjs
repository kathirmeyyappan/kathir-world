import { chromium } from 'playwright';

const url = process.env.VOICE_URL ?? 'http://127.0.0.1:8789';
delete process.env.VOICE_URL;

async function check(browser) {
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error(err.message));
  try {
    const res = await page.goto(url);
    if (!res.ok()) throw new Error();
  } catch {
    throw new Error('Could not load the voice test page');
  }
  await page.getByRole('button', { name: 'Start test' }).click();
  const output = page.locator('output');
  try {
    await page.locator('output:is([data-state="passed"], [data-state="stopped"])').waitFor({ timeout: 35000 });
    if ((await output.getAttribute('data-state')) !== 'passed') throw new Error('Voice test stopped');
  } finally {
    console.log(await output.innerText());
  }
}

const browsers = [];
try {
  for (let i = 0; i < 2; i++) {
    browsers.push(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
  }
  await Promise.all(browsers.map(check));
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
}
