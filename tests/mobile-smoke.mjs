import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera', 'microphone'] });
const page = await context.newPage();
const errors = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(error.message));
await page.goto('http://localhost/ITAVIDEO/', { waitUntil: 'networkidle' });
await page.screenshot({ path: 'storage/screenshots/mobile-landing.png', fullPage: true });
await page.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL('**/dashboard');
await page.waitForTimeout(1500);
await page.screenshot({ path: 'storage/screenshots/mobile-dashboard.png', fullPage: true });
await page.getByRole('button', { name: /start instant meeting/i }).click();
await page.waitForURL('**/meeting/**');
await page.getByRole('button', { name: /ask to join/i }).click();
await page.waitForSelector('.room');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'storage/screenshots/mobile-room.png' });
const metrics = await page.evaluate(() => ({
  width: window.innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  height: window.innerHeight,
  scrollHeight: document.documentElement.scrollHeight,
  controls: (() => { const el = document.querySelector('.room-controls'); const r = el?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, height: r.height } : null; })(),
  viewport: window.visualViewport ? { width: window.visualViewport.width, height: window.visualViewport.height } : null,
}));
console.log('metrics:', metrics);
console.log('errors:', errors);
await browser.close();
