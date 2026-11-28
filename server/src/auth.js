import crypto from 'node:crypto';
import { config } from './config.js';
import { one } from './db.js';

function base64UrlDecode(value) {
  const remainder = value.length % 4;
  const padded = remainder ? value + '='.repeat(4 - remainder) : value;
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

export function verifyAppToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = crypto.createHmac('sha256', config.appKey).update(`${header}.${payload}`).digest('base64url');
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const decodedHeader = JSON.parse(base64UrlDecode(header));
    const decodedPayload = JSON.parse(base64UrlDecode(payload));
    if (decodedHeader.alg !== 'HS256') return null;
    const now = Math.floor(Date.now() / 1000);
    if (decodedPayload.exp && now > Number(decodedPayload.exp) + 5) return null;
    if (decodedPayload.nbf && now + 5 < Number(decodedPayload.nbf)) return null;
    return decodedPayload;
  } catch {
    return null;
  }
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export async function isModerator(meetingId, participant) {
  if (!participant) return false;
  if (participant.role === 'host' || participant.role === 'cohost') return true;
  const cohost = await one('SELECT 1 AS ok FROM meeting_cohosts WHERE meeting_id = ? AND user_id = ? LIMIT 1', [
    meetingId,
    participant.user_id,
  ]);
  return Boolean(cohost);
}

export async function isHost(meeting, participant) {
  if (!meeting || !participant) return false;
  return Number(meeting.host_id) === Number(participant.user_id) || participant.role === 'host';
}
