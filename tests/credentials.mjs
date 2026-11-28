import fs from 'node:fs';
import path from 'node:path';

const credentialsPath = path.resolve(import.meta.dirname, '..', 'storage', 'install-credentials.txt');
let fileEmail = 'admin@itameet.local';
let filePassword = '';
if (fs.existsSync(credentialsPath)) {
  const text = fs.readFileSync(credentialsPath, 'utf8');
  fileEmail = /Email:\s*(.+)/.exec(text)?.[1]?.trim() || fileEmail;
  filePassword = /Password:\s*(.+)/.exec(text)?.[1]?.trim() || '';
}

export const adminEmail = process.env.ITA_ADMIN_EMAIL || fileEmail;
export const adminPassword = process.env.ITA_ADMIN_PASSWORD || filePassword;
if (!adminPassword) {
  throw new Error('Admin password not found. Set ITA_ADMIN_PASSWORD or run setup.');
}
