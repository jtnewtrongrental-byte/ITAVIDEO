import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';
import fs from 'node:fs';

const out = 'storage/screenshots';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

await page.goto('http://localhost/ITAVIDEO/', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${out}/landing.png`, fullPage: true });
console.log('landing title:', await page.title());

await page.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL('**/dashboard', { timeout: 15000 });
await page.waitForLoadState('networkidle');
await page.screenshot({ path: `${out}/dashboard.png`, fullPage: true });
console.log('dashboard heading:', await page.locator('h1').first().textContent());

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
