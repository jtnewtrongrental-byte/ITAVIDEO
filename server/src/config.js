import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export const config = {
  root,
  host: process.env.REALTIME_HOST || '127.0.0.1',
  port: int('REALTIME_PORT', 3001),
  appKey: process.env.APP_KEY || '',
  appUrl: process.env.APP_URL || 'http://localhost/ITAVIDEO',
  serviceKey: process.env.REALTIME_SERVICE_KEY || '',
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: int('DB_PORT', 3306),
    database: process.env.DB_NAME || 'itameet',
    user: process.env.DB_USER || 'itameet',
    password: process.env.DB_PASS || '',
    connectionLimit: 10,
  },
  livekit: {
    apiUrl: process.env.LIVEKIT_API_URL || 'http://localhost:7880',
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || '',
    roomPrefix: process.env.LIVEKIT_ROOM_PREFIX || 'ik_',
    publicUrl: process.env.LIVEKIT_URL || 'ws://localhost:7880',
  },
};
