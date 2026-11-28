import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const out = 'storage/screenshots';
const errors = [];
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});

function watch(page) {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
}

async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['camera', 'microphone'] });
  const page = await context.newPage();
  watch(page);
  return { context, page };
}

const { page: host } = await newPage();
await host.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await host.locator('#email').fill(adminEmail);
await host.locator('#password').fill(adminPassword);
await host.getByRole('button', { name: /sign in/i }).click();
await host.waitForURL('**/dashboard');
await host.getByRole('button', { name: /start instant meeting/i }).click();
await host.waitForURL('**/meeting/**');
const meetingUrl = host.url();
await host.getByRole('button', { name: /ask to join/i }).click();
await host.waitForSelector('.room');
await host.waitForTimeout(2500);

const { page: guest } = await newPage();
await guest.goto(meetingUrl, { waitUntil: 'networkidle' });
await guest.locator('#display-name').fill('Guest Tester');
await guest.getByRole('button', { name: /ask to join/i }).click();
await guest.waitForSelector('.lobby-card');
await host.locator('.room-controls button[title="People (P)"]').click();
await host.waitForSelector('.lobby-person');
await host.locator('.lobby-person .admit').first().click();
await guest.waitForSelector('.room');
await guest.waitForTimeout(2500);

// Poll
await host.locator('.room-controls button[title="Polls"]').click();
await host.getByRole('button', { name: /create poll/i }).click();
const pollInputs = host.locator('.poll-card input.input');
await pollInputs.nth(0).fill('Which day works best?');
await pollInputs.nth(1).fill('Monday');
await pollInputs.nth(2).fill('Wednesday');
await host.getByRole('button', { name: /start poll/i }).click();
await guest.locator('.room-controls button[title="Polls"]').click();
await guest.waitForSelector('text=Which day works best?', { timeout: 10000 });
await guest.locator('.poll-option').nth(1).click();
await guest.waitForTimeout(1000);
await host.screenshot({ path: `${out}/poll-host.png` });
await guest.screenshot({ path: `${out}/poll-guest.png` });
console.log('poll visible:', await guest.locator('text=Which day works best?').count());

// Q&A
await guest.locator('.side-tab', { hasText: 'Q&A' }).click();
await guest.locator('.qa-form textarea').fill('Will this be recorded?');
await guest.getByRole('button', { name: /^ask$/i }).click();
await host.locator('.side-tab', { hasText: 'Q&A' }).click();
await host.waitForSelector('text=Will this be recorded?', { timeout: 10000 });
console.log('qa visible:', await host.locator('text=Will this be recorded?').count());
await host.screenshot({ path: `${out}/qa-host.png` });

// Whiteboard
await host.locator('.room-controls button[title="Whiteboard (W)"]').click();
await host.waitForSelector('.whiteboard-overlay');
const canvas = host.locator('.wb-canvas');
const box = await canvas.boundingBox();
if (box) {
  await host.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.35);
  await host.mouse.down();
  await host.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55, { steps: 12 });
  await host.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 12 });
  await host.mouse.up();
}
await guest.locator('.room-controls button[title="Whiteboard (W)"]').click();
await guest.waitForSelector('.whiteboard-overlay');
await guest.waitForTimeout(1200);
await guest.screenshot({ path: `${out}/whiteboard-guest.png` });
console.log('whiteboard open:', await guest.locator('.whiteboard-overlay').count());
await guest.getByRole('button', { name: /close/i }).first().click();

// Recording (host)
await host.locator('.whiteboard-overlay button', { hasText: 'Close' }).click();
await host.locator('.room-controls button[title="Record"]').click();
await host.waitForTimeout(7000);
await host.locator('.room-controls button[title="Record"]').click();
await host.waitForTimeout(5000);
await host.goto('http://localhost/ITAVIDEO/recordings', { waitUntil: 'networkidle' });
await host.waitForTimeout(2500);
console.log('recording cards:', await host.locator('.recording-card').count());
await host.screenshot({ path: `${out}/recordings.png`, fullPage: true });

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
