import { chromium } from 'playwright';
import { adminEmail, adminPassword } from './credentials.mjs';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext();
const request = context.request;
const results = [];

async function check(label, response, expected) {
  results.push({ label, status: response.status(), expected, ok: response.status() === expected });
}

await check('unauthenticated meeting list', await request.get('http://localhost/ITAVIDEO/api/meetings'), 401);
await check('login without CSRF', await request.post('http://localhost/ITAVIDEO/api/auth/login', { data: { email: adminEmail, password: 'wrong' } }), 422);
await check('.env blocked', await request.get('http://localhost/ITAVIDEO/.env'), 403);
await check('storage blocked', await request.get('http://localhost/ITAVIDEO/storage/install-credentials.txt'), 403);
await check('source blocked', await request.get('http://localhost/ITAVIDEO/src/bootstrap.php'), 403);
await check('unknown API route', await request.get('http://localhost/ITAVIDEO/api/nope'), 404);

const page = await context.newPage();
await page.goto('http://localhost/ITAVIDEO/login', { waitUntil: 'networkidle' });
await page.locator('#email').fill(adminEmail);
await page.locator('#password').fill(adminPassword);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForURL('**/dashboard');
const cookies = await context.cookies();
const session = cookies.find((cookie) => cookie.name === 'ITAMEET_SESS');
results.push({ label: 'session cookie is HttpOnly/SameSite', status: session?.httpOnly && session?.sameSite === 'Lax' ? 200 : 500, expected: 200, ok: Boolean(session?.httpOnly) && session?.sameSite === 'Lax' });
await check('authenticated but no CSRF mutation', await request.post('http://localhost/ITAVIDEO/api/meetings', { data: { type: 'instant' } }), 422);

console.table(results);
if (results.some((result) => !result.ok)) {
  console.error('Security checks failed.');
  process.exit(1);
}
console.log('Security checks passed.');
await browser.close();

