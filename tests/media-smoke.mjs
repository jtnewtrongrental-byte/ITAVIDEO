import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['camera', 'microphone'] });
const page = await context.newPage();
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
page.on('pageerror', (error) => errors.push(error.message));
await page.goto('http://localhost/ITAVIDEO/', { waitUntil: 'networkidle' });
const manifest = await page.evaluate(async () => {
  const response = await fetch('/ITAVIDEO/manifest.php');
  return { status: response.status, type: response.headers.get('content-type'), body: await response.json() };
});
console.log('manifest:', manifest.status, manifest.type, manifest.body.icons?.length);
const sw = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  const registration = await navigator.serviceWorker.getRegistration('/ITAVIDEO/');
  if (registration) return 'registered';
  const created = await navigator.serviceWorker.register('/ITAVIDEO/sw.js', { scope: '/ITAVIDEO/' });
  return created ? 'registered-now' : 'failed';
});
console.log('service worker:', sw);

await page.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL('**/dashboard');
await page.getByRole('button', { name: /start instant meeting/i }).click();
await page.waitForURL('**/meeting/**');
await page.getByRole('button', { name: /ask to join/i }).click();
await page.waitForSelector('.room');
await page.waitForTimeout(2500);

await page.getByRole('button', { name: 'Room settings' }).click();
await page.waitForSelector('.modal');
await page.getByRole('button', { name: /toggle background blur/i }).click();
await page.waitForTimeout(5000);
const blurOn = await page.locator('.switch.on').count();
const toast = await page.locator('.toast').last().innerText().catch(() => 'none');
console.log('blur on:', blurOn, 'toast:', toast);
await page.screenshot({ path: 'storage/screenshots/media-settings.png' });
await page.getByRole('button', { name: /^done$/i }).click();
await page.locator('.room-controls button[title="Captions"]').click();
await page.waitForTimeout(2000);
console.log('caption overlay:', await page.locator('.caption-overlay').count());
await page.screenshot({ path: 'storage/screenshots/captions.png' });
console.log('errors:', errors);
await browser.close();
