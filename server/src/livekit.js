import { AccessToken, RoomServiceClient, TrackSource, TrackType, WebhookReceiver } from 'livekit-server-sdk';
import { config } from './config.js';

export const roomService = new RoomServiceClient(
  config.livekit.apiUrl,
  config.livekit.apiKey,
  config.livekit.apiSecret,
);

export const webhookReceiver = new WebhookReceiver(config.livekit.apiKey, config.livekit.apiSecret);

export function roomName(meetingId) {
  return `${config.livekit.roomPrefix}${meetingId}`;
}

export function meetingIdFromRoom(name) {
  const prefix = config.livekit.roomPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^${prefix}(\\d+)(?:_b\\d+)?$`).exec(name || '');
  return match ? Number(match[1]) : null;
}

export async function issueRoomToken({ room, identity, name, moderator = false, sources = null }) {
  const token = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, {
    identity,
    name,
    ttl: '10m',
  });
  token.addGrant({
    room,
    roomJoin: true,
    roomCreate: moderator,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    ...(sources ? { canPublishSources: sources } : {}),
  });
  return token.toJwt();
}

export async function listParticipants(meetingId) {
  try {
    return await roomService.listParticipants(roomName(meetingId));
  } catch (error) {
    if (error?.code === 'not_found' || error?.status === 404) return [];
    throw error;
  }
}

export async function muteParticipant(meetingId, identity) {
  const participants = await listParticipants(meetingId);
  const participant = participants.find((item) => item.identity === identity);
  if (!participant) return 0;
  let muted = 0;
  for (const track of participant.tracks || []) {
    if (track.type === TrackType.AUDIO) {
      await roomService.mutePublishedTrack(roomName(meetingId), identity, track.sid, true);
      muted += 1;
    }
  }
  return muted;
}

export async function muteAll(meetingId, exceptIdentity) {
  const participants = await listParticipants(meetingId);
  let count = 0;
  for (const participant of participants) {
    if (exceptIdentity && participant.identity === exceptIdentity) continue;
    for (const track of participant.tracks || []) {
      if (track.type === TrackType.AUDIO && !track.muted) {
        await roomService.mutePublishedTrack(roomName(meetingId), participant.identity, track.sid, true);
        count += 1;
      }
    }
  }
  return count;
}

export async function stopScreenShare(meetingId, identity) {
  const participants = await listParticipants(meetingId);
  const participant = participants.find((item) => item.identity === identity);
  if (!participant) return 0;
  let count = 0;
  for (const track of participant.tracks || []) {
    if (track.source === TrackSource.SCREEN_SHARE || track.source === TrackSource.SCREEN_SHARE_AUDIO) {
      await roomService.mutePublishedTrack(roomName(meetingId), identity, track.sid, true);
      count += 1;
    }
  }
  return count;
}

export async function removeFromRoom(meetingId, identity) {
  try {
    await roomService.removeParticipant(roomName(meetingId), identity);
  } catch (error) {
    if (error?.code !== 'not_found' && error?.status !== 404) throw error;
  }
}

export async function deleteMeetingRoom(meetingId) {
  try {
    await roomService.deleteRoom(roomName(meetingId));
  } catch (error) {
    if (error?.code !== 'not_found' && error?.status !== 404) throw error;
  }
}

export async function createSubRoom(name, maxParticipants = 50) {
  try {
    return await roomService.createRoom({ name, emptyTimeout: 600, maxParticipants });
  } catch (error) {
    if (error?.code === 'already_exists' || error?.status === 409) return null;
    throw error;
  }
}
