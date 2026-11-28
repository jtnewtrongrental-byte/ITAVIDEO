import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

async function pageFor() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['camera', 'microphone'] });
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

const host = await pageFor();
await host.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await host.locator('#email').fill(adminEmail);
await host.locator('#password').fill(adminPassword);
await host.getByRole('button', { name: /sign in/i }).click();
await host.waitForURL('**/dashboard');
await host.getByRole('button', { name: /start instant meeting/i }).click();
await host.waitForURL('**/meeting/**');
const url = host.url();
await host.getByRole('button', { name: /ask to join/i }).click();
await host.waitForSelector('.room');
await host.waitForTimeout(2500);

const guest = await pageFor();
await guest.goto(url, { waitUntil: 'networkidle' });
await guest.locator('#display-name').fill('Breakout Guest');
await guest.getByRole('button', { name: /ask to join/i }).click();
await guest.waitForSelector('.lobby-card');
await host.locator('.room-controls button[title="People (P)"]').click();
await host.waitForSelector('.lobby-person');
await host.locator('.lobby-person .admit').first().click();
await guest.waitForSelector('.room');
await guest.waitForTimeout(2500);
console.log('before breakout host tiles', await host.locator('.tile').count(), 'guest tiles', await guest.locator('.tile').count());

await host.getByRole('button', { name: /breakout rooms/i }).click();
await host.waitForSelector('.modal');
await host.getByRole('button', { name: /start breakout rooms/i }).click();
await guest.waitForTimeout(6000);
console.log('guest after start body:', (await guest.locator('body').innerText()).slice(0, 700));
await guest.screenshot({ path: 'storage/screenshots/breakout-debug.png' });
try {
  await guest.waitForSelector('.room-banner', { timeout: 8000 });
} catch (error) {
  console.log('guest body on failure:', (await guest.locator('body').innerText()).slice(0, 900));
  throw error;
}
await guest.waitForTimeout(4000);
console.log('guest breakout banner:', await guest.locator('.room-banner').first().innerText());
console.log('guest tiles in breakout:', await guest.locator('.tile').count());
await guest.screenshot({ path: 'storage/screenshots/breakout-guest.png' });

await host.getByRole('button', { name: /return all/i }).click();
await guest.waitForTimeout(5000);
console.log('guest banner after return:', await guest.locator('.room-banner').count());
console.log('guest tiles after return:', await guest.locator('.tile').count());
await guest.screenshot({ path: 'storage/screenshots/breakout-return.png' });
console.log('errors:', errors.length ? errors : 'none');
await browser.close();


