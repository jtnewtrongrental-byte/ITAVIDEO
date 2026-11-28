import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
const page = await context.newPage();
await page.goto('http://localhost/ITAVIDEO/', { waitUntil: 'networkidle' });
await page.evaluate(async () => {
  if ('serviceWorker' in navigator) {
    await navigator.serviceWorker.ready;
  }
});
await page.waitForTimeout(1500);
await context.setOffline(true);
try {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(800);
  console.log('offline title:', await page.title());
  console.log('offline body:', (await page.locator('body').innerText()).slice(0, 120).replace(/\n/g, ' | '));
} catch (error) {
  console.log('offline reload failed:', error.message);
}
await context.setOffline(false);
await browser.close();
