import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));

await page.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL('**/dashboard');

await page.goto('http://localhost/ITAVIDEO/settings', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('settings heading:', await page.locator('h1').first().textContent());
await page.screenshot({ path: 'storage/screenshots/settings.png', fullPage: true });

await page.goto('http://localhost/ITAVIDEO/admin', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /settings/i }).last().click();
await page.waitForTimeout(800);
const tagline = page.locator('.form-grid input.input').nth(1);
const original = await tagline.inputValue();
await tagline.fill(original || 'Meet smarter. Together.');
await page.getByRole('button', { name: /save settings/i }).click();
await page.waitForTimeout(1500);
console.log('toast:', await page.locator('.toast').first().innerText().catch(() => 'none'));
await page.screenshot({ path: 'storage/screenshots/admin-settings.png', fullPage: true });

const meetingId = await page.evaluate(async () => {
  const r = await fetch('/ITAVIDEO/api/admin/meetings', { credentials: 'include', headers: { Accept: 'application/json' } });
  const data = await r.json();
  return data.meetings?.[0]?.id;
});
if (meetingId) {
  await page.goto(`http://localhost/ITAVIDEO/meetings/${meetingId}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  console.log('details heading:', await page.locator('h2').first().textContent().catch(() => 'none'));
  await page.screenshot({ path: 'storage/screenshots/meeting-details.png', fullPage: true });
}

console.log('errors:', errors);
await browser.close();
