import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { config } from './config.js';
import { closePool, one, pool, query } from './db.js';
import { isHost, isModerator, safeEqual, verifyAppToken } from './auth.js';
import {
  createSubRoom,
  deleteMeetingRoom,
  issueRoomToken,
  listParticipants,
  meetingIdFromRoom,
  muteAll,
  muteParticipant,
  removeFromRoom,
  roomName,
  roomService,
  stopScreenShare,
  webhookReceiver,
} from './livekit.js';

const app = express();
const server = http.createServer(app);
const allowedOrigins = new Set();
try {
  allowedOrigins.add(new URL(config.appUrl).origin);
} catch {
  // ignore malformed APP_URL
}
for (const origin of config.corsOrigins) allowedOrigins.add(origin);

function originAllowed(origin) {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

const io = new Server(server, {
  path: '/socket.io',
  cors: {
    origin(origin, callback) {
      callback(originAllowed(origin) ? null : new Error('origin_not_allowed'), originAllowed(origin));
    },
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 1_000_000,
});

const rateBuckets = new Map();
function consumeRate(key, limit, windowMs) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.reset < now) {
    rateBuckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (bucket.reset < now) rateBuckets.delete(key);
  }
}, 60_000).unref();

function sendAck(ack, payload) {
  if (typeof ack === 'function') ack(payload);
}

function socketError(socket, ack, code, message, details = null) {
  const payload = { ok: false, error: { code, message, ...(details ? { details } : {}) } };
  sendAck(ack, payload);
  socket.emit('socket:error', payload.error);
}

async function getMeeting(meetingId) {
  return one('SELECT * FROM meetings WHERE id = ? LIMIT 1', [meetingId]);
}

async function getParticipant(meetingId, participantId) {
  return one('SELECT * FROM meeting_participants WHERE id = ? AND meeting_id = ? LIMIT 1', [participantId, meetingId]);
}

async function closeBreakoutRooms(meetingId) {
  try {
    const rows = await query('SELECT livekit_room FROM breakout_rooms WHERE meeting_id = ? AND status <> "closed"', [meetingId]);
    await pool.execute('UPDATE breakout_rooms SET status = "closed" WHERE meeting_id = ? AND status <> "closed"', [meetingId]);
    for (const row of rows) {
      await roomService.deleteRoom(row.livekit_room).catch(() => {});
    }
  } catch (error) {
    console.error('[breakout cleanup]', error.message);
  }
}

async function emitLobbyUpdate(meetingId) {
  const waiting = await query(
    'SELECT id, display_name, role, status, created_at FROM meeting_participants WHERE meeting_id = ? AND status = "waiting" ORDER BY created_at ASC',
    [meetingId],
  );
  io.to(`meeting:${meetingId}`).emit('lobby:updated', { waiting });
  return waiting;
}

async function requireModerator(socket) {
  const meeting = socket.data.meeting;
  const participant = socket.data.participant;
  if (!(await isModerator(meeting.id, participant))) {
    throw Object.assign(new Error('Only the host can do that.'), { code: 'forbidden' });
  }
  return meeting;
}

async function requireHost(socket) {
  const meeting = socket.data.meeting;
  const participant = socket.data.participant;
  const fresh = await one('SELECT host_id FROM meetings WHERE id = ? LIMIT 1', [meeting.id]);
  const isCurrentHost = fresh && participant.user_id && Number(fresh.host_id) === Number(participant.user_id);
  if (!isCurrentHost) {
    throw Object.assign(new Error('Only the meeting host can do that.'), { code: 'forbidden' });
  }
  if (fresh) meeting.host_id = fresh.host_id;
  return meeting;
}

async function requireRoom(socket) {
  if (socket.data.scope !== 'room') {
    throw Object.assign(new Error('Join the meeting before using this feature.'), { code: 'not_in_room' });
  }
}

function publicMessage(row, file = null) {
  return {
    id: Number(row.id),
    meeting_id: Number(row.meeting_id),
    sender_participant_id: row.sender_participant_id ? Number(row.sender_participant_id) : null,
    sender_name: row.sender_name,
    body: row.body,
    visibility: row.visibility,
    recipient_participant_id: row.recipient_participant_id ? Number(row.recipient_participant_id) : null,
    file: file ? { id: Number(file.id), name: file.original_name, mime: file.mime, size: Number(file.size) } : null,
    created_at: row.created_at,
  };
}

async function pollDto(pollId) {
  const poll = await one('SELECT * FROM polls WHERE id = ? LIMIT 1', [pollId]);
  if (!poll) return null;
  const options = JSON.parse(poll.options_json);
  const votes = await query('SELECT option_index, COUNT(*) AS total FROM poll_votes WHERE poll_id = ? GROUP BY option_index', [pollId]);
  const counts = options.map((_, index) => {
    const found = votes.find((vote) => Number(vote.option_index) === index);
    return found ? Number(found.total) : 0;
  });
  return {
    id: Number(poll.id),
    meeting_id: Number(poll.meeting_id),
    question: poll.question,
    options,
    anonymous: Boolean(poll.anonymous),
    status: poll.status,
    counts,
    total_votes: counts.reduce((sum, count) => sum + count, 0),
    created_at: poll.created_at,
    closed_at: poll.closed_at,
  };
}

async function questionDto(questionId) {
  const question = await one(
    `SELECT q.*, (SELECT COUNT(*) FROM question_upvotes u WHERE u.question_id = q.id) AS upvotes
     FROM questions q WHERE q.id = ? LIMIT 1`,
    [questionId],
  );
  if (!question) return null;
  return {
    id: Number(question.id),
    meeting_id: Number(question.meeting_id),
    participant_id: question.participant_id ? Number(question.participant_id) : null,
    author_name: question.author_name,
    body: question.body,
    answered: Boolean(question.answered),
    upvotes: Number(question.upvotes),
    created_at: question.created_at,
  };
}

const whiteboards = new Map();
const whiteboardTimers = new Map();

async function loadWhiteboard(meetingId) {
  if (whiteboards.has(meetingId)) return whiteboards.get(meetingId);
  const row = await one('SELECT state_json FROM whiteboards WHERE meeting_id = ? LIMIT 1', [meetingId]);
  const state = row ? JSON.parse(row.state_json) : { strokes: [], page: 1 };
  if (!Array.isArray(state.strokes)) state.strokes = [];
  whiteboards.set(meetingId, state);
  return state;
}

function scheduleWhiteboardSave(meetingId) {
  if (whiteboardTimers.has(meetingId)) return;
  const timer = setTimeout(async () => {
    whiteboardTimers.delete(meetingId);
    const state = whiteboards.get(meetingId);
    if (!state) return;
    try {
      await query(
        `INSERT INTO whiteboards (meeting_id, state_json) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE state_json = VALUES(state_json)`,
        [meetingId, JSON.stringify(state)],
      );
    } catch (error) {
      console.error('[whiteboard] save failed', error.message);
    }
  }, 900);
  timer.unref();
  whiteboardTimers.set(meetingId, timer);
}

io.use(async (socket, next) => {
  try {
    const payload = verifyAppToken(socket.handshake.auth?.token);
    if (!payload || !payload.meeting_id || !payload.participant_id) {
      return next(new Error('unauthorized'));
    }
    const meeting = await getMeeting(Number(payload.meeting_id));
    if (!meeting) return next(new Error('meeting_not_found'));
    const participant = await getParticipant(Number(meeting.id), Number(payload.participant_id));
    if (!participant) return next(new Error('participant_not_found'));
    if (!['waiting', 'admitted', 'joined'].includes(participant.status)) {
      return next(new Error('not_admitted'));
    }
    if (payload.scope === 'room' && !['admitted', 'joined'].includes(participant.status)) {
      return next(new Error('not_admitted'));
    }
    if (payload.scope === 'lobby' && participant.status !== 'waiting') {
      return next(new Error('already_admitted'));
    }
    if (['ended', 'cancelled'].includes(meeting.status) && !(await isHost(meeting, participant))) {
      return next(new Error('meeting_closed'));
    }
    socket.data.meeting = meeting;
    socket.data.participant = participant;
    socket.data.scope = payload.scope;
    socket.data.connectedAt = Date.now();
    next();
  } catch (error) {
    console.error('[socket auth]', error);
    next(new Error('unauthorized'));
  }
});

io.on('connection', async (socket) => {
  const meeting = socket.data.meeting;
  const participant = socket.data.participant;
  const roomChannel = `meeting:${meeting.id}`;
  const participantChannel = `participant:${participant.id}`;
  socket.join(participantChannel);
  await pool.execute('UPDATE meeting_participants SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [participant.id]);

  if (socket.data.scope === 'room') {
    socket.join(roomChannel);
    socket.join(`lobby:${meeting.id}`);
    const whiteboard = await loadWhiteboard(Number(meeting.id));
    socket.emit('whiteboard:state', whiteboard);
    const polls = await query('SELECT id FROM polls WHERE meeting_id = ? ORDER BY id ASC', [meeting.id]);
    const pollList = [];
    for (const row of polls) {
      const dto = await pollDto(Number(row.id));
      if (dto) pollList.push(dto);
    }
    socket.emit('poll:list', pollList);
    const questions = await query('SELECT id FROM questions WHERE meeting_id = ? ORDER BY id ASC', [meeting.id]);
    const questionList = [];
    for (const row of questions) {
      const dto = await questionDto(Number(row.id));
      if (dto) questionList.push(dto);
    }
    socket.emit('question:list', questionList);
  } else {
    socket.join(`lobby:${meeting.id}`);
    await emitLobbyUpdate(Number(meeting.id)).catch(() => {});
  }

  socket.emit('session:ready', {
    meeting_id: Number(meeting.id),
    participant: { id: Number(participant.id), display_name: participant.display_name, role: participant.role },
    scope: socket.data.scope,
  });

  socket.on('lobby:admit', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target || target.status !== 'waiting') throw Object.assign(new Error('That guest is no longer waiting.'), { code: 'not_waiting' });
      await pool.execute('UPDATE meeting_participants SET status = "admitted", passcode_ok = 1 WHERE id = ?', [target.id]);
      io.to(`participant:${target.id}`).emit('lobby:admitted', { participant_id: Number(target.id) });
      await emitLobbyUpdate(Number(meeting.id));
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('lobby:deny', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target || target.status !== 'waiting') throw Object.assign(new Error('That guest is no longer waiting.'), { code: 'not_waiting' });
      await pool.execute('UPDATE meeting_participants SET status = "denied" WHERE id = ?', [target.id]);
      io.to(`participant:${target.id}`).emit('lobby:denied', { participant_id: Number(target.id) });
      await emitLobbyUpdate(Number(meeting.id));
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('chat:send', async (payload, ack) => {
    try {
      await requireRoom(socket);
      if (!meeting.allow_chat && !(await isModerator(meeting.id, participant))) {
        throw Object.assign(new Error('Chat is disabled for this meeting.'), { code: 'chat_disabled' });
      }
      if (!consumeRate(`chat:${socket.id}`, 20, 10_000)) {
        throw Object.assign(new Error('You are sending messages too quickly.'), { code: 'rate_limited' });
      }
      const body = String(payload?.body || '').trim().slice(0, 2000);
      const fileId = payload?.file_id ? Number(payload.file_id) : null;
      const visibility = payload?.visibility === 'private' ? 'private' : 'public';
      let recipientId = null;
      if (visibility === 'private') {
        recipientId = Number(payload?.recipient_participant_id);
        if (!recipientId) throw Object.assign(new Error('Choose someone to message.'), { code: 'recipient_required' });
        const recipient = await getParticipant(Number(meeting.id), recipientId);
        if (!recipient) throw Object.assign(new Error('That participant is not in the meeting.'), { code: 'recipient_missing' });
      }
      let file = null;
      if (fileId) {
        file = await one('SELECT * FROM files WHERE id = ? AND meeting_id = ? LIMIT 1', [fileId, meeting.id]);
        if (!file) throw Object.assign(new Error('File not found.'), { code: 'file_missing' });
      }
      if (!body && !fileId) throw Object.assign(new Error('Write a message first.'), { code: 'empty_message' });

      const result = await pool.execute(
        `INSERT INTO chat_messages
         (meeting_id, sender_participant_id, sender_name, body, visibility, recipient_participant_id, file_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [meeting.id, participant.id, participant.display_name, body, visibility, recipientId, fileId],
      );
      const messageId = result[0].insertId;
      const row = await one('SELECT * FROM chat_messages WHERE id = ?', [messageId]);
      const dto = publicMessage(row, file);
      if (visibility === 'public') {
        io.to(roomChannel).emit('chat:new', dto);
      } else {
        io.to([participantChannel, `participant:${recipientId}`]).emit('chat:new', dto);
      }
      sendAck(ack, { ok: true, message: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('chat:delete', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const messageId = Number(payload?.message_id);
      await pool.execute('UPDATE chat_messages SET deleted_at = UTC_TIMESTAMP(), body = "" WHERE id = ? AND meeting_id = ?', [messageId, meeting.id]);
      io.to(roomChannel).emit('chat:deleted', { message_id: messageId });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('reaction:send', async (payload, ack) => {
    try {
      await requireRoom(socket);
      if (!consumeRate(`reaction:${socket.id}`, 5, 2000)) {
        throw Object.assign(new Error('Slow down a little.'), { code: 'rate_limited' });
      }
      const allowed = ['👍', '❤️', '😂', '🎉', '👏', '😮'];
      const emoji = String(payload?.emoji || '');
      if (!allowed.includes(emoji)) throw Object.assign(new Error('Unknown reaction.'), { code: 'invalid_reaction' });
      io.to(roomChannel).emit('reaction:burst', {
        id: crypto.randomUUID(),
        emoji,
        participant_id: Number(participant.id),
        name: participant.display_name,
        at: Date.now(),
      });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('hand:set', async (payload, ack) => {
    try {
      await requireRoom(socket);
      const raised = Boolean(payload?.raised);
      await pool.execute('UPDATE meeting_participants SET hand_raised = ? WHERE id = ?', [raised ? 1 : 0, participant.id]);
      io.to(roomChannel).emit('hand:changed', {
        participant_id: Number(participant.id),
        display_name: participant.display_name,
        raised,
        at: Date.now(),
      });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:lower-hand', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target) throw Object.assign(new Error('Participant not found.'), { code: 'not_found' });
      await pool.execute('UPDATE meeting_participants SET hand_raised = 0 WHERE id = ?', [target.id]);
      io.to(roomChannel).emit('hand:changed', {
        participant_id: Number(target.id),
        display_name: target.display_name,
        raised: false,
        at: Date.now(),
      });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:mute', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target) throw Object.assign(new Error('Participant not found.'), { code: 'not_found' });
      const count = await muteParticipant(Number(meeting.id), target.livekit_identity);
      io.to(roomChannel).emit('host:action', {
        action: 'mute',
        participant_id: Number(target.id),
        display_name: target.display_name,
        tracks: count,
      });
      sendAck(ack, { ok: true, tracks: count });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:mute-all', async (_payload, ack) => {
    try {
      await requireModerator(socket);
      const hostIdentity = (await isHost(meeting, participant)) ? participant.livekit_identity : null;
      const count = await muteAll(Number(meeting.id), hostIdentity);
      io.to(roomChannel).emit('host:action', { action: 'mute-all', tracks: count });
      sendAck(ack, { ok: true, tracks: count });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:stop-share', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target) throw Object.assign(new Error('Participant not found.'), { code: 'not_found' });
      const count = await stopScreenShare(Number(meeting.id), target.livekit_identity);
      io.to(roomChannel).emit('host:action', {
        action: 'stop-share',
        participant_id: Number(target.id),
        display_name: target.display_name,
      });
      sendAck(ack, { ok: true, tracks: count });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:remove', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target) throw Object.assign(new Error('Participant not found.'), { code: 'not_found' });
      if (Number(target.user_id) === Number(meeting.host_id)) {
        throw Object.assign(new Error('You cannot remove the host.'), { code: 'cannot_remove_host' });
      }
      await pool.execute('UPDATE meeting_participants SET status = "removed", left_at = UTC_TIMESTAMP() WHERE id = ?', [target.id]);
      if (target.user_id) {
        await pool.execute('INSERT INTO meeting_bans (meeting_id, user_id) VALUES (?, ?)', [meeting.id, target.user_id]);
      } else if (target.guest_id) {
        await pool.execute('INSERT INTO meeting_bans (meeting_id, guest_id) VALUES (?, ?)', [meeting.id, target.guest_id]);
      }
      await removeFromRoom(Number(meeting.id), target.livekit_identity).catch(() => {});
      io.to(`participant:${target.id}`).emit('meeting:removed', { reason: 'removed_by_host' });
      io.to(roomChannel).emit('host:action', { action: 'remove', participant_id: Number(target.id), display_name: target.display_name });
      setTimeout(() => {
        io.in(`participant:${target.id}`).disconnectSockets(true);
      }, 300).unref();
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:lock', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const locked = Boolean(payload?.locked);
      await pool.execute('UPDATE meetings SET locked = ? WHERE id = ?', [locked ? 1 : 0, meeting.id]);
      meeting.locked = locked ? 1 : 0;
      io.to(roomChannel).emit('meeting:updated', { locked });
      sendAck(ack, { ok: true, locked });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:promote', async (payload, ack) => {
    try {
      await requireHost(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target) throw Object.assign(new Error('Participant not found.'), { code: 'not_found' });
      if (!target.user_id) throw Object.assign(new Error('Guests cannot become co-hosts.'), { code: 'guest_cohost' });
      const promote = payload?.promote !== false;
      if (promote) {
        await pool.execute('INSERT INTO meeting_cohosts (meeting_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id', [meeting.id, target.user_id]);
        await pool.execute('UPDATE meeting_participants SET role = "cohost" WHERE user_id = ? AND meeting_id = ?', [target.user_id, meeting.id]);
      } else {
        await pool.execute('DELETE FROM meeting_cohosts WHERE meeting_id = ? AND user_id = ?', [meeting.id, target.user_id]);
        await pool.execute('UPDATE meeting_participants SET role = "participant" WHERE user_id = ? AND meeting_id = ? AND role = "cohost"', [target.user_id, meeting.id]);
      }
      io.to(roomChannel).emit('meeting:updated', { participant_id: Number(target.id), role: promote ? 'cohost' : 'participant' });
      io.to(roomChannel).emit('host:action', { action: promote ? 'promote' : 'demote', participant_id: Number(target.id), display_name: target.display_name });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:transfer', async (payload, ack) => {
    try {
      await requireHost(socket);
      const target = await getParticipant(Number(meeting.id), Number(payload?.participant_id));
      if (!target || !target.user_id) throw Object.assign(new Error('Choose a signed-in participant to host.'), { code: 'invalid_target' });
      if (Number(target.user_id) === Number(meeting.host_id)) throw Object.assign(new Error('They are already the host.'), { code: 'already_host' });
      const oldHostUserId = Number(meeting.host_id);
      await pool.execute('UPDATE meetings SET host_id = ? WHERE id = ?', [target.user_id, meeting.id]);
      await pool.execute('UPDATE meeting_participants SET role = "participant" WHERE meeting_id = ? AND user_id = ? AND role IN ("host","cohost")', [meeting.id, oldHostUserId]);
      await pool.execute('UPDATE meeting_participants SET role = "host" WHERE meeting_id = ? AND user_id = ?', [meeting.id, target.user_id]);
      await pool.execute('INSERT INTO meeting_cohosts (meeting_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id', [meeting.id, oldHostUserId]);
      await pool.execute('DELETE FROM meeting_cohosts WHERE meeting_id = ? AND user_id = ?', [meeting.id, target.user_id]);
      meeting.host_id = target.user_id;
      io.to(roomChannel).emit('meeting:updated', { host_id: Number(target.user_id), participant_id: Number(target.id) });
      io.to(roomChannel).emit('host:action', { action: 'transfer', participant_id: Number(target.id), display_name: target.display_name });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('host:end', async (_payload, ack) => {
    try {
      await requireHost(socket);
      await pool.execute('UPDATE meetings SET status = "ended", ended_at = UTC_TIMESTAMP(), locked = 1 WHERE id = ?', [meeting.id]);
      await pool.execute('UPDATE meeting_participants SET status = "left", left_at = COALESCE(left_at, UTC_TIMESTAMP()) WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")', [meeting.id]);
      io.to(roomChannel).emit('meeting:ended', { reason: 'host_ended' });
      await closeBreakoutRooms(Number(meeting.id));
      await deleteMeetingRoom(Number(meeting.id)).catch(() => {});
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('poll:create', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const question = String(payload?.question || '').trim().slice(0, 500);
      const options = Array.isArray(payload?.options)
        ? payload.options.map((option) => String(option).trim().slice(0, 120)).filter(Boolean).slice(0, 6)
        : [];
      if (question.length < 2 || options.length < 2) {
        throw Object.assign(new Error('Add a question and at least two options.'), { code: 'invalid_poll' });
      }
      const result = await pool.execute(
        'INSERT INTO polls (meeting_id, created_by_participant_id, question, options_json, anonymous) VALUES (?, ?, ?, ?, ?)',
        [meeting.id, participant.id, question, JSON.stringify(options), payload?.anonymous ? 1 : 0],
      );
      const poll = await pollDto(result[0].insertId);
      io.to(roomChannel).emit('poll:created', poll);
      sendAck(ack, { ok: true, poll });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('poll:vote', async (payload, ack) => {
    try {
      await requireRoom(socket);
      const poll = await one('SELECT * FROM polls WHERE id = ? AND meeting_id = ? LIMIT 1', [Number(payload?.poll_id), meeting.id]);
      if (!poll || poll.status !== 'open') throw Object.assign(new Error('This poll is closed.'), { code: 'poll_closed' });
      const options = JSON.parse(poll.options_json);
      const index = Number(payload?.option_index);
      if (!Number.isInteger(index) || index < 0 || index >= options.length) {
        throw Object.assign(new Error('Choose a valid option.'), { code: 'invalid_option' });
      }
      await pool.execute(
        `INSERT INTO poll_votes (poll_id, participant_id, option_index) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE option_index = VALUES(option_index)`,
        [poll.id, participant.id, index],
      );
      const dto = await pollDto(Number(poll.id));
      io.to(roomChannel).emit('poll:updated', dto);
      sendAck(ack, { ok: true, poll: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('poll:close', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const poll = await one('SELECT * FROM polls WHERE id = ? AND meeting_id = ? LIMIT 1', [Number(payload?.poll_id), meeting.id]);
      if (!poll) throw Object.assign(new Error('Poll not found.'), { code: 'not_found' });
      await pool.execute('UPDATE polls SET status = "closed", closed_at = UTC_TIMESTAMP() WHERE id = ?', [poll.id]);
      const dto = await pollDto(Number(poll.id));
      io.to(roomChannel).emit('poll:updated', dto);
      sendAck(ack, { ok: true, poll: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('question:ask', async (payload, ack) => {
    try {
      await requireRoom(socket);
      if (!consumeRate(`question:${socket.id}`, 5, 30_000)) {
        throw Object.assign(new Error('Give others a chance to ask.'), { code: 'rate_limited' });
      }
      const body = String(payload?.body || '').trim().slice(0, 1000);
      if (body.length < 3) throw Object.assign(new Error('Write a question first.'), { code: 'empty_question' });
      const result = await pool.execute(
        'INSERT INTO questions (meeting_id, participant_id, author_name, body) VALUES (?, ?, ?, ?)',
        [meeting.id, participant.id, participant.display_name, body],
      );
      const dto = await questionDto(result[0].insertId);
      io.to(roomChannel).emit('question:new', dto);
      sendAck(ack, { ok: true, question: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('question:upvote', async (payload, ack) => {
    try {
      await requireRoom(socket);
      const questionId = Number(payload?.question_id);
      const question = await one('SELECT * FROM questions WHERE id = ? AND meeting_id = ? LIMIT 1', [questionId, meeting.id]);
      if (!question) throw Object.assign(new Error('Question not found.'), { code: 'not_found' });
      await pool.execute('INSERT IGNORE INTO question_upvotes (question_id, participant_id) VALUES (?, ?)', [questionId, participant.id]);
      const dto = await questionDto(questionId);
      io.to(roomChannel).emit('question:updated', dto);
      sendAck(ack, { ok: true, question: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('question:answer', async (payload, ack) => {
    try {
      await requireModerator(socket);
      const questionId = Number(payload?.question_id);
      const answered = payload?.answered !== false;
      await pool.execute('UPDATE questions SET answered = ? WHERE id = ? AND meeting_id = ?', [answered ? 1 : 0, questionId, meeting.id]);
      const dto = await questionDto(questionId);
      io.to(roomChannel).emit('question:updated', dto);
      sendAck(ack, { ok: true, question: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('whiteboard:sync', async (_payload, ack) => {
    try {
      await requireRoom(socket);
      const state = await loadWhiteboard(Number(meeting.id));
      sendAck(ack, { ok: true, state });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('whiteboard:stroke', async (payload, ack) => {
    try {
      await requireRoom(socket);
      if (!meeting.allow_whiteboard) throw Object.assign(new Error('The whiteboard is disabled.'), { code: 'whiteboard_disabled' });
      if (!consumeRate(`wb:${socket.id}`, 120, 10_000)) throw Object.assign(new Error('Drawing too quickly.'), { code: 'rate_limited' });
      const state = await loadWhiteboard(Number(meeting.id));
      const stroke = payload?.stroke;
      if (!stroke || !Array.isArray(stroke.points) || stroke.points.length < 1) {
        throw Object.assign(new Error('Invalid stroke.'), { code: 'invalid_stroke' });
      }
      const clean = {
        id: String(stroke.id || crypto.randomUUID()).slice(0, 64),
        tool: stroke.tool === 'eraser' ? 'eraser' : 'pen',
        color: /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : '#f8fafc',
        width: Math.max(1, Math.min(40, Number(stroke.width) || 3)),
        points: stroke.points.slice(0, 500).map((point) => ({
          x: Math.max(0, Math.min(1, Number(point.x) || 0)),
          y: Math.max(0, Math.min(1, Number(point.y) || 0)),
        })),
        participant_id: Number(participant.id),
      };
      state.strokes.push(clean);
      if (state.strokes.length > 5000) state.strokes.splice(0, state.strokes.length - 5000);
      socket.to(roomChannel).emit('whiteboard:stroke', clean);
      scheduleWhiteboardSave(Number(meeting.id));
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('whiteboard:clear', async (_payload, ack) => {
    try {
      await requireModerator(socket);
      const state = await loadWhiteboard(Number(meeting.id));
      state.strokes = [];
      io.to(roomChannel).emit('whiteboard:clear');
      scheduleWhiteboardSave(Number(meeting.id));
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('whiteboard:cursor', async (payload) => {
    try {
      await requireRoom(socket);
      if (!consumeRate(`wbc:${socket.id}`, 60, 10_000)) return;
      socket.to(roomChannel).volatile.emit('whiteboard:cursor', {
        participant_id: Number(participant.id),
        name: participant.display_name,
        x: Math.max(0, Math.min(1, Number(payload?.x) || 0)),
        y: Math.max(0, Math.min(1, Number(payload?.y) || 0)),
      });
    } catch {
      // cursor updates are best-effort
    }
  });

  socket.on('caption:segment', async (payload, ack) => {
    try {
      await requireRoom(socket);
      if (!consumeRate(`caption:${socket.id}`, 40, 10_000)) return;
      const text = String(payload?.text || '').trim().slice(0, 1000);
      if (!text) return sendAck(ack, { ok: false });
      const start = Math.max(0, Number(payload?.start_ms) || 0);
      const end = Math.max(start, Number(payload?.end_ms) || start);
      const result = await pool.execute(
        'INSERT INTO captions (meeting_id, participant_id, speaker_name, text, start_ms, end_ms) VALUES (?, ?, ?, ?, ?, ?)',
        [meeting.id, participant.id, participant.display_name, text, start, end],
      );
      const dto = {
        id: Number(result[0].insertId),
        participant_id: Number(participant.id),
        speaker_name: participant.display_name,
        text,
        start_ms: start,
        end_ms: end,
        created_at: new Date().toISOString(),
      };
      io.to(roomChannel).emit('caption:new', dto);
      sendAck(ack, { ok: true, caption: dto });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('recording:started', async (payload, ack) => {
    try {
      await requireHost(socket);
      io.to(roomChannel).emit('recording:started', {
        by: participant.display_name,
        recording_id: payload?.recording_id ? Number(payload.recording_id) : null,
      });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('recording:stopped', async (payload, ack) => {
    try {
      await requireHost(socket);
      io.to(roomChannel).emit('recording:stopped', {
        recording_id: payload?.recording_id ? Number(payload.recording_id) : null,
      });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('breakout:start', async (payload, ack) => {
    try {
      await requireHost(socket);
      const count = Math.max(2, Math.min(8, Number(payload?.count) || 2));
      const duration = Math.max(1, Math.min(180, Number(payload?.duration_min) || 10));
      const participants = await query(
        'SELECT * FROM meeting_participants WHERE meeting_id = ? AND status IN ("admitted","joined") AND role <> "host" ORDER BY id ASC',
        [meeting.id],
      );
      if (!participants.length) throw Object.assign(new Error('No participants to move yet.'), { code: 'no_participants' });
      const rooms = [];
      for (let index = 0; index < count; index += 1) {
        const name = `${roomName(Number(meeting.id))}_b${index + 1}`;
        await createSubRoom(name);
        rooms.push({ index: index + 1, name });
      }
      const assignments = participants.map((item, index) => ({
        participant_id: Number(item.id),
        identity: item.livekit_identity,
        name: item.display_name,
        breakout: rooms[index % rooms.length],
      }));
      await pool.execute('DELETE FROM breakout_rooms WHERE meeting_id = ? AND status <> "closed"', [meeting.id]);
      for (const room of rooms) {
        const members = assignments.filter((item) => item.breakout.index === room.index);
        await pool.execute(
          'INSERT INTO breakout_rooms (meeting_id, room_index, livekit_room, assignments_json, status, ends_at) VALUES (?, ?, ?, ?, "active", UTC_TIMESTAMP() + INTERVAL ? MINUTE)',
          [meeting.id, room.index, room.name, JSON.stringify(members), duration],
        );
      }
      io.to(roomChannel).emit('breakout:started', {
        rooms,
        assignments,
        duration_min: duration,
        ends_at: new Date(Date.now() + duration * 60_000).toISOString(),
      });
      for (const item of assignments) {
        const token = await issueRoomToken({
          room: item.breakout.name,
          identity: item.identity,
          name: item.name,
          moderator: false,
        });
        io.to(`participant:${item.participant_id}`).emit('breakout:assigned', {
          room: item.breakout,
          token,
          url: config.livekit.publicUrl,
          ends_at: new Date(Date.now() + duration * 60_000).toISOString(),
        });
      }
      sendAck(ack, { ok: true, rooms, duration_min: duration });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('breakout:return', async (_payload, ack) => {
    try {
      await requireHost(socket);
      await pool.execute('UPDATE breakout_rooms SET status = "closed" WHERE meeting_id = ? AND status = "active"', [meeting.id]);
      io.to(roomChannel).emit('breakout:return');
      const oldRooms = await query('SELECT livekit_room FROM breakout_rooms WHERE meeting_id = ? AND status = "closed"', [meeting.id]);
      const tokens = await query(
        'SELECT * FROM meeting_participants WHERE meeting_id = ? AND status IN ("admitted","joined")',
        [meeting.id],
      );
      for (const member of tokens) {
        if (member.role === 'host') continue;
        const token = await issueRoomToken({
          room: roomName(Number(meeting.id)),
          identity: member.livekit_identity,
          name: member.display_name,
          moderator: member.role === 'cohost',
        });
        io.to(`participant:${member.id}`).emit('breakout:returned', {
          token,
          url: config.livekit.publicUrl,
          room: roomName(Number(meeting.id)),
        });
      }
      setTimeout(() => {
        for (const oldRoom of oldRooms) {
          roomService.deleteRoom(oldRoom.livekit_room).catch(() => {});
        }
      }, 2500).unref();
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('breakout:message', async (payload, ack) => {
    try {
      await requireHost(socket);
      const message = String(payload?.message || '').trim().slice(0, 500);
      if (!message) throw Object.assign(new Error('Write a message first.'), { code: 'empty_message' });
      io.to(roomChannel).emit('breakout:message', { message, by: participant.display_name, at: Date.now() });
      sendAck(ack, { ok: true });
    } catch (error) {
      socketError(socket, ack, error.code || 'error', error.message);
    }
  });

  socket.on('disconnect', () => {
    pool.execute('UPDATE meeting_participants SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [participant.id]).catch(() => {});
  });
});

app.post(
  '/internal/livekit/webhook',
  express.raw({ type: '*/*', limit: '2mb' }),
  async (req, res) => {
    try {
      const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
      const event = await webhookReceiver.receive(body, req.get('Authorization'));
      const room = event.room;
      const participant = event.participant;
      const meetingId = room ? meetingIdFromRoom(room.name) : null;
      if (meetingId) {
        if (event.event === 'participant_joined' && participant) {
          const row = await one('SELECT * FROM meeting_participants WHERE livekit_identity = ? LIMIT 1', [participant.identity]);
          if (row) {
            await pool.execute(
              'UPDATE meeting_participants SET status = "joined", joined_at = COALESCE(joined_at, UTC_TIMESTAMP()), left_at = NULL, last_seen_at = UTC_TIMESTAMP() WHERE id = ?',
              [row.id],
            );
            const open = await one(
              'SELECT id FROM attendance WHERE participant_id = ? AND room_name = ? AND left_at IS NULL ORDER BY id DESC LIMIT 1',
              [row.id, room.name],
            );
            if (!open) {
              await pool.execute('INSERT INTO attendance (meeting_id, participant_id, room_name, joined_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [meetingId, row.id, room.name]);
            }
          }
        } else if (event.event === 'participant_left' && participant) {
          const row = await one('SELECT * FROM meeting_participants WHERE livekit_identity = ? LIMIT 1', [participant.identity]);
          if (row) {
            await pool.execute('UPDATE attendance SET left_at = UTC_TIMESTAMP() WHERE participant_id = ? AND room_name = ? AND left_at IS NULL', [row.id, room.name]);
            const inBreakout = await one(
              'SELECT 1 FROM breakout_rooms WHERE meeting_id = ? AND status = "active" AND assignments_json LIKE ? LIMIT 1',
              [meetingId, `%${row.livekit_identity}%`],
            );
            const isSubRoom = room.name !== roomName(meetingId);
            if (!isSubRoom && !inBreakout && !['removed', 'denied'].includes(row.status)) {
              await pool.execute('UPDATE meeting_participants SET status = "left", left_at = UTC_TIMESTAMP(), hand_raised = 0 WHERE id = ?', [row.id]);
            }
          }
        } else if (event.event === 'room_finished') {
          await pool.execute('UPDATE attendance SET left_at = UTC_TIMESTAMP() WHERE meeting_id = ? AND room_name = ? AND left_at IS NULL', [meetingId, room.name]);
          const meeting = await getMeeting(meetingId);
          if (meeting && meeting.status === 'live' && room.name === roomName(meetingId)) {
            await pool.execute('UPDATE meetings SET status = "ended", ended_at = UTC_TIMESTAMP() WHERE id = ?', [meetingId]);
            io.to(`meeting:${meetingId}`).emit('meeting:ended', { reason: 'room_finished' });
          }
        }
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('[livekit webhook]', error.message);
      res.status(401).json({ error: 'invalid_webhook' });
    }
  },
);

app.use(express.json({ limit: '256kb' }));

function serviceAuth(req, res, next) {
  if (!safeEqual(req.get('X-Service-Key') || '', config.serviceKey)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'itameet-realtime', uptime: Math.round(process.uptime()), time: new Date().toISOString() });
  } catch (error) {
    res.status(503).json({ status: 'degraded', database: 'error', error: error.message });
  }
});

app.post('/internal/lobby/requested', serviceAuth, async (req, res) => {
  const meetingId = Number(req.body?.meeting_id);
  if (meetingId) await emitLobbyUpdate(meetingId).catch(() => {});
  res.json({ ok: true });
});

app.post('/internal/lobby/admitted', serviceAuth, async (req, res) => {
  const meetingId = Number(req.body?.meeting_id);
  const participantId = Number(req.body?.participant_id);
  if (meetingId && participantId) {
    io.to(`participant:${participantId}`).emit('lobby:admitted', { participant_id: participantId });
    await emitLobbyUpdate(meetingId).catch(() => {});
  }
  res.json({ ok: true });
});

app.post('/internal/lobby/denied', serviceAuth, async (req, res) => {
  const meetingId = Number(req.body?.meeting_id);
  const participantId = Number(req.body?.participant_id);
  if (meetingId && participantId) {
    io.to(`participant:${participantId}`).emit('lobby:denied', { participant_id: participantId });
    await emitLobbyUpdate(meetingId).catch(() => {});
  }
  res.json({ ok: true });
});

app.post('/internal/meeting/ended', serviceAuth, async (req, res) => {
  const meetingId = Number(req.body?.meeting_id);
  if (meetingId) {
    io.to(`meeting:${meetingId}`).emit('meeting:ended', { reason: 'host_ended' });
    await closeBreakoutRooms(meetingId);
    await deleteMeetingRoom(meetingId).catch(() => {});
  }
  res.json({ ok: true });
});

app.post('/internal/admin/end', serviceAuth, async (req, res) => {
  const meetingId = Number(req.body?.meeting_id);
  if (!meetingId) return res.status(400).json({ error: 'meeting_id_required' });
  await pool.execute('UPDATE meetings SET status = "ended", ended_at = UTC_TIMESTAMP(), locked = 1 WHERE id = ?', [meetingId]);
  await pool.execute('UPDATE meeting_participants SET status = "left", left_at = COALESCE(left_at, UTC_TIMESTAMP()) WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")', [meetingId]);
  io.to(`meeting:${meetingId}`).emit('meeting:ended', { reason: 'admin_ended' });
  await deleteMeetingRoom(meetingId).catch(() => {});
  return res.json({ ok: true });
});

app.get('/internal/stats', serviceAuth, async (_req, res) => {
  try {
    const rooms = await roomService.listRooms();
    const counts = await one(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE status = "active") AS users,
        (SELECT COUNT(*) FROM meetings WHERE status = "live") AS live_meetings,
        (SELECT COUNT(*) FROM recordings WHERE status = "ready") AS recordings,
        (SELECT COALESCE(SUM(size),0) FROM recordings WHERE status = "ready") AS recording_bytes`,
    );
    res.json({
      ok: true,
      rooms: rooms.map((room) => ({
        name: room.name,
        meeting_id: meetingIdFromRoom(room.name),
        num_participants: Number(room.numParticipants || 0),
        creation_time: room.creationTime ? String(room.creationTime) : null,
      })),
      counts,
    });
  } catch (error) {
    res.status(503).json({ ok: false, error: error.message });
  }
});

app.use((error, _req, res, _next) => {
  console.error('[http]', error);
  res.status(500).json({ error: 'internal_error' });
});

server.listen(config.port, config.host, () => {
  console.log(`[ITA Meet realtime] listening on http://${config.host}:${config.port}`);
  console.log(`[ITA Meet realtime] LiveKit: ${config.livekit.apiUrl} (${config.livekit.roomPrefix})`);
});

async function shutdown(signal) {
  console.log(`[ITA Meet realtime] ${signal}, shutting down`);
  io.close();
  server.close(async () => {
    await closePool().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
