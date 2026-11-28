import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const out = 'storage/screenshots';
const errors = [];
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

async function makeContext() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['camera', 'microphone'] });
  context.on('page', (page) => {
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  });
  return context;
}

const hostContext = await makeContext();
const host = await hostContext.newPage();
await host.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await host.locator('#email').fill(adminEmail);
await host.locator('#password').fill(adminPassword);
await host.getByRole('button', { name: /sign in/i }).click();
await host.waitForURL('**/dashboard');
await host.getByRole('button', { name: /start instant meeting/i }).click();
await host.waitForURL('**/meeting/**', { timeout: 15000 });
const meetingUrl = host.url();
console.log('meeting url:', meetingUrl);
await host.waitForSelector('text=Ask to join', { timeout: 15000 });
await host.getByRole('button', { name: /ask to join/i }).click();
await host.waitForSelector('.room', { timeout: 20000 });
await host.waitForTimeout(3000);
console.log('host tiles:', await host.locator('.tile').count());
await host.screenshot({ path: `${out}/room-host.png` });

const guestContext = await makeContext();
const guest = await guestContext.newPage();
await guest.goto(meetingUrl, { waitUntil: 'networkidle' });
await guest.waitForSelector('text=Ask to join', { timeout: 15000 });
await guest.locator('#display-name').fill('Guest Tester');
await guest.getByRole('button', { name: /ask to join/i }).click();
await guest.waitForSelector('.lobby-card', { timeout: 15000 });
console.log('guest waiting in lobby');

await host.getByRole('button', { name: /people/i }).click();
await host.waitForSelector('.lobby-person', { timeout: 15000 });
await host.locator('.lobby-person .admit').first().click();
await guest.waitForSelector('.room', { timeout: 25000 });
await host.waitForTimeout(3000);
console.log('host tiles after guest:', await host.locator('.tile').count());
console.log('guest tiles:', await guest.locator('.tile').count());
await host.screenshot({ path: `${out}/room-host-2.png` });
await guest.screenshot({ path: `${out}/room-guest.png` });

await guest.locator('.room-controls button[title="Chat (C)"]').click();
await guest.locator('.chat-compose textarea').fill('Hello from the guest side');
await guest.locator('.chat-compose textarea').press('Enter');
await host.locator('.room-controls button[title="Chat (C)"]').click();
await host.waitForTimeout(1500);
const chatVisible = await host.locator('text=Hello from the guest side').count();
console.log('host chat visible:', chatVisible);
await host.screenshot({ path: `${out}/room-chat.png` });

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
