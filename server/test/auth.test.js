import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { config } from '../src/config.js';
import { verifyAppToken, safeEqual } from '../src/auth.js';
import { meetingIdFromRoom } from '../src/livekit.js';

function sign(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', config.appKey).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

test('verifies a signed application token', () => {
  const token = sign({ sub: 'p_1', meeting_id: 4, participant_id: 9, role: 'host', exp: Math.floor(Date.now() / 1000) + 60 });
  const payload = verifyAppToken(token);
  assert.equal(payload.meeting_id, 4);
  assert.equal(payload.role, 'host');
});

test('rejects tampered or expired tokens', () => {
  const token = sign({ meeting_id: 4, participant_id: 9, exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal(verifyAppToken(token.replace(/.$/, 'x')), null);
  const expired = sign({ meeting_id: 4, participant_id: 9, exp: Math.floor(Date.now() / 1000) - 60 });
  assert.equal(verifyAppToken(expired), null);
});

test('maps main and breakout room names back to meeting ids', () => {
  assert.equal(meetingIdFromRoom('ik_12'), 12);
  assert.equal(meetingIdFromRoom('ik_12_b3'), 12);
  assert.equal(meetingIdFromRoom('other_12'), null);
});

test('constant-time comparison rejects different secrets', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('abc', 'abd'), false);
});
