import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  isTrackReference,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
  VideoTrack,
  type TrackReference,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { ConnectionState, RoomEvent, Track, type Participant } from 'livekit-client';
import type { Socket } from 'socket.io-client';
import {
  ArrowLeft, BarChart3, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Clipboard, Clock3,
  Copy, FileText, Hand, HelpCircle, Lock, MessageSquare, Mic, Mic2,
  MonitorUp, PenLine, PhoneOff, Pin, PieChart as PollIcon, Send, Settings, ShieldCheck,
  UserMinus, Users, Video, VideoOff, X, SmilePlus, Captions, Maximize2, Minimize2,
  BrainCircuit, Gauge, Lightbulb, Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { boot } from '../lib/config';
import { createSocket } from '../lib/socket';
import { copyText, formatDuration, initials, joinUrl } from '../lib/format';
import { useToastStore } from '../stores/toast';
import { useCaptions } from '../hooks/useCaptions';
import { useMeetingRecorder } from '../hooks/useMeetingRecorder';
import { Avatar } from './EmptyState';
import { Modal } from './Modal';
import { Whiteboard, type WhiteboardStroke } from './Whiteboard';
import type { ChatMessage, LobbyGuest, Meeting, MeetingInsights, Participant as DbParticipant, Poll, Question, RealtimeToken, RoomToken } from '../types';
import type { MediaPreferences } from '../hooks/useMediaPreview';

interface RoomUIProps {
  roomToken: RoomToken;
  realtime: RealtimeToken;
  prefs: MediaPreferences;
  onLeave: () => void;
  onSwitchMedia?: (token: string, url: string, room: string) => void;
  breakoutInfo: { label: string; ends_at: string } | null;
  onBreakoutChange: (info: { label: string; ends_at: string } | null) => void;
}

type Panel = 'chat' | 'people' | 'polls' | 'qa' | 'pulse' | null;

function emitAck<T = any>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.timeout(8000).emit(event, payload, (error: Error | null, response: T & { ok?: boolean; error?: { message?: string } }) => {
      if (error) {
        reject(new Error('The realtime service did not respond.'));
        return;
      }
      if (response && response.ok === false) {
        reject(new Error(response.error?.message || 'The action was rejected.'));
        return;
      }
      resolve(response);
    });
  });
}

export function RoomUI({ roomToken, realtime, prefs, onLeave, onSwitchMedia, breakoutInfo, onBreakoutChange }: RoomUIProps) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const connectionState = useConnectionState();
  const cameraTracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const screenTracks = useTracks([Track.Source.ScreenShare]);
  const toast = useMemo(() => useToastStore.getState(), []);
  const [meeting, setMeeting] = useState<Meeting>(roomToken.meeting);
  const [participant, setParticipant] = useState(roomToken.participant);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [insights, setInsights] = useState<MeetingInsights | null>(null);
  const [lobby, setLobby] = useState<LobbyGuest[]>([]);
  const [roster, setRoster] = useState<DbParticipant[]>([]);
  const [reactions, setReactions] = useState<Array<{ id: string; emoji: string; name: string; left: number }>>([]);
  const [hands, setHands] = useState<Record<string, boolean>>({});
  const [activeSpeakers, setActiveSpeakers] = useState<Set<string>>(new Set());
  const [quality, setQuality] = useState<Record<string, string>>({});
  const [pinned, setPinned] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionLines, setCaptionLines] = useState<Array<{ id: number; name: string; text: string }>>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [reactionOpen, setReactionOpen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [locked, setLocked] = useState(meeting.locked);
  const [recordingBy, setRecordingBy] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatTarget, setChatTarget] = useState('public');
  const [uploading, setUploading] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [breakoutActive, setBreakoutActive] = useState<{ rooms: Array<{ index: number; name: string }>; duration_min: number } | null>(null);
  const [breakoutOpen, setBreakoutOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const roomRef = useRef<HTMLDivElement | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const onSwitchRef = useRef(onSwitchMedia);
  const pausedRef = useRef(false);

  const isHost = Boolean(meeting.is_host);
  const isCohost = Boolean(meeting.is_cohost);
  const isModerator = isHost || isCohost;
  const myIdentity = localParticipant.identity;
  const moderator = isModerator;
  const startedAt = useMemo(() => {
    const value = roomToken.meeting.start_at;
    if (!value) return Date.now();
    const date = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
    return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
  }, [roomToken.meeting.start_at]);

  useEffect(() => { onSwitchRef.current = onSwitchMedia; }, [onSwitchMedia]);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    setLocked(meeting.locked);
  }, [meeting.locked]);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, panel]);

  useEffect(() => {
    const onActive = (speakers: Participant[]) => setActiveSpeakers(new Set(speakers.map((speaker) => speaker.identity)));
    const onQuality = (qualityValue: string, participantValue: Participant) => {
      setQuality((current) => ({ ...current, [participantValue.identity]: qualityValue }));
    };
    room.on(RoomEvent.ActiveSpeakersChanged, onActive);
    room.on(RoomEvent.ConnectionQualityChanged, onQuality);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onActive);
      room.off(RoomEvent.ConnectionQualityChanged, onQuality);
    };
  }, [room]);

  useEffect(() => {
    const handle = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handle);
    return () => document.removeEventListener('fullscreenchange', handle);
  }, []);

  useEffect(() => {
    function loadParticipants() {
      api<{ participants: DbParticipant[] }>(`/meetings/${meeting.id}/participants`)
        .then((data) => {
          setRoster(data.participants || []);
          setHands((current) => {
            const next = { ...current };
            for (const row of data.participants || []) {
              if (row.hand_raised) next[row.id] = true;
            }
            return next;
          });
        })
        .catch(() => {});
    }
    loadParticipants();
    const interval = window.setInterval(loadParticipants, 10_000);
    if (moderator) {
      api<{ waiting: LobbyGuest[] }>(`/meetings/${meeting.id}/lobby`)
        .then((data) => setLobby(data.waiting || []))
        .catch(() => {});
    }
    api<{ messages: ChatMessage[] }>(`/meetings/${meeting.id}/chat`)
      .then((data) => setMessages(data.messages || []))
      .catch(() => {});
    api<{ polls: Poll[] }>(`/meetings/${meeting.id}/polls`)
      .then((data) => setPolls(data.polls || []))
      .catch(() => {});
    api<{ questions: Question[] }>(`/meetings/${meeting.id}/questions`)
      .then((data) => setQuestions(data.questions || []))
      .catch(() => {});
    return () => window.clearInterval(interval);
  }, [meeting.id, moderator]);

  useEffect(() => {
    const s = createSocket(realtime.token);
    socketRef.current = s;
    setSocket(s);
    s.on('connect', () => {
      if (pausedRef.current) {
        pausedRef.current = false;
      }
    });
    s.on('chat:new', (message: ChatMessage) => appendMessage(message));
    s.on('chat:deleted', ({ message_id }: { message_id: number }) => {
      setMessages((current) => current.map((message) => message.id === message_id ? { ...message, body: '', file: null } : message));
    });
    s.on('lobby:updated', ({ waiting }: { waiting: LobbyGuest[] }) => setLobby(waiting || []));
    s.on('reaction:burst', (reaction: { id: string; emoji: string; name: string }) => {
      setReactions((current) => [...current, { ...reaction, left: 12 + Math.random() * 76 }].slice(-12));
      window.setTimeout(() => setReactions((current) => current.filter((item) => item.id !== reaction.id)), 3400);
    });
    s.on('hand:changed', ({ participant_id, display_name, raised }: { participant_id: number; display_name: string; raised: boolean }) => {
      setHands((current) => ({ ...current, [participant_id]: raised }));
      if (participant_id === participant.id) setHandRaised(raised);
      if (raised && participant_id !== participant.id) toast.info(`${display_name} raised a hand.`);
    });
    s.on('poll:list', (items: Poll[]) => setPolls(items || []));
    s.on('poll:created', (poll: Poll) => setPolls((current) => [...current.filter((item) => item.id !== poll.id), poll]));
    s.on('poll:updated', (poll: Poll) => setPolls((current) => current.map((item) => item.id === poll.id ? { ...poll, my_vote: item.my_vote } : item)));
    s.on('question:list', (items: Question[]) => setQuestions(items || []));
    s.on('question:new', (question: Question) => setQuestions((current) => current.some((item) => item.id === question.id) ? current : [...current, question]));
    s.on('question:updated', (question: Question) => setQuestions((current) => current.map((item) => item.id === question.id ? { ...question, my_upvote: item.my_upvote } : item)));
    s.on('whiteboard:state', (state: { strokes?: WhiteboardStroke[] }) => setStrokes(state.strokes || []));
    s.on('whiteboard:stroke', (stroke: WhiteboardStroke) => setStrokes((current) => current.some((item) => item.id === stroke.id) ? current : [...current, stroke]));
    s.on('whiteboard:clear', () => setStrokes([]));
    s.on('caption:new', (caption: { id: number; speaker_name: string; text: string }) => {
      setCaptionLines((current) => [...current, { id: caption.id, name: caption.speaker_name, text: caption.text }].slice(-3));
    });
    s.on('meeting:updated', (update: { locked?: boolean; role?: string; participant_id?: number; host_id?: number }) => {
      if (typeof update.locked === 'boolean') {
        setLocked(update.locked);
        toast.info(update.locked ? 'The meeting is locked.' : 'The meeting is unlocked.');
      }
      if (update.participant_id === participant.id && update.role) {
        setParticipant((current) => ({ ...current, role: update.role as DbParticipant['role'] }));
      }
      if (update.host_id && update.participant_id) {
        setMeeting((current) => ({ ...current, is_host: update.participant_id === participant.id }));
      }
    });
    s.on('meeting:ended', () => setEnded(true));
    s.on('meeting:removed', () => setRemoved(true));
    s.on('host:action', (action: { action: string; display_name?: string; participant_id?: number }) => {
      if (action.action === 'stop-share' && action.participant_id === participant.id) {
        void localParticipant.setScreenShareEnabled(false).catch(() => {});
        toast.info('The host stopped your screen share.');
      } else if (action.action === 'mute' && action.participant_id === participant.id) {
        toast.info('The host muted you.');
      } else if (action.action === 'remove' && action.participant_id === participant.id) {
        setRemoved(true);
      }
    });
    s.on('recording:started', ({ by }: { by: string }) => { setRecordingBy(by); toast.info(`${by} started recording.`); });
    s.on('recording:stopped', () => { setRecordingBy(null); toast.info('Recording stopped.'); });
    s.on('breakout:assigned', async (payload: { room: { index: number; name: string }; token: string; url: string; ends_at: string }) => {
      onBreakoutChange({ ends_at: payload.ends_at, label: `Breakout room ${payload.room.index}` });
      toast.info(`You are moving to breakout room ${payload.room.index}.`);
      onSwitchRef.current?.(payload.token, payload.url, payload.room.name);
    });
    s.on('breakout:returned', (payload: { token: string; url: string; room: string }) => {
      onBreakoutChange(null);
      toast.success('Back in the main room.');
      onSwitchRef.current?.(payload.token, payload.url, payload.room);
    });
    s.on('breakout:started', (payload: { rooms: Array<{ index: number; name: string }>; duration_min: number }) => {
      setBreakoutActive({ rooms: payload.rooms, duration_min: payload.duration_min });
      toast.info('Breakout rooms started.');
    });
    s.on('breakout:return', () => {
      onBreakoutChange(null);
      setBreakoutActive(null);
      toast.info('The host is bringing everyone back.');
    });
    s.on('breakout:message', ({ message, by }: { message: string; by: string }) => toast.info(`${by}: ${message}`));
    s.on('socket:error', (error: { message?: string }) => { if (error?.message) toast.error(error.message); });
    s.on('connect_error', () => {});
    return () => {
      s.disconnect();
      socketRef.current = null;
      setSocket(null);
    };
  }, [appendMessage, localParticipant, meeting.id, participant.id, realtime.token, toast]);

  useEffect(() => {
    if (panel === 'people' && isModerator) {
      api<{ waiting: LobbyGuest[] }>(`/meetings/${meeting.id}/lobby`).then((data) => setLobby(data.waiting || [])).catch(() => {});
    }
  }, [panel, isModerator, meeting.id]);

  useEffect(() => {
    if (panel !== 'pulse' || !isModerator) return;
    let active = true;
    const load = () => {
      api<MeetingInsights>(`/meetings/${meeting.id}/insights`)
        .then((data) => { if (active) setInsights(data); })
        .catch(() => {});
    };
    load();
    const interval = window.setInterval(load, 20000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [panel, isModerator, meeting.id]);

  useEffect(() => {
    api<{ participants: DbParticipant[] }>(`/meetings/${meeting.id}/participants`)
      .then((data) => {
        setRoster(data.participants || []);
        const mine = (data.participants || []).find((item) => item.livekit_identity === myIdentity);
        if (mine) setHandRaised(Boolean(mine.hand_raised));
      })
      .catch(() => {});
  }, [meeting.id, myIdentity, participants.length]);

  const { interim, supported: captionsSupported, error: captionError } = useCaptions(captionsEnabled && isMicrophoneEnabled, (segment) => {
    socketRef.current?.emit('caption:segment', segment);
  });
  useEffect(() => {
    if (captionError) toast.error(captionError);
  }, [captionError, toast]);

  const recorder = useMeetingRecorder({ room, meetingId: meeting.id, socket, onError: (message) => toast.error(message) });

  const dbIdForIdentity = useCallback((identity: string) => {
    return roster.find((item) => item.livekit_identity === identity)?.id || null;
  }, [roster]);

  const roleForIdentity = useCallback((identity: string) => {
    if (identity === myIdentity) return participant.role;
    return roster.find((item) => item.livekit_identity === identity)?.role || 'participant';
  }, [myIdentity, participant.role, roster]);

  async function toggleMic() {
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the microphone.');
    }
  }

  async function toggleCamera() {
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not change the camera.');
    }
  }

  async function toggleScreen() {
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, { audio: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Screen sharing is not available.');
    }
  }

  async function toggleHand() {
    const next = !handRaised;
    setHandRaised(next);
    try {
      await emitAck(socketRef.current!, 'hand:set', { raised: next });
    } catch {
      setHandRaised(!next);
      toast.error('Could not update your hand.');
    }
  }

  async function sendReaction(emoji: string) {
    setReactionOpen(false);
    try {
      await emitAck(socketRef.current!, 'reaction:send', { emoji });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the reaction.');
    }
  }

  async function sendChat() {
    const body = chatText.trim();
    if (!body || !socketRef.current) return;
    setChatText('');
    try {
      await emitAck(socketRef.current, 'chat:send', {
        body,
        visibility: chatTarget === 'public' ? 'public' : 'private',
        recipient_participant_id: chatTarget === 'public' ? null : Number(chatTarget),
      });
    } catch (err) {
      setChatText(body);
      toast.error(err instanceof Error ? err.message : 'Could not send the message.');
    }
  }

  async function sendFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await api<{ file: { id: number } }>(`/meetings/${meeting.id}/files`, { method: 'POST', formData: form });
      await emitAck(socketRef.current!, 'chat:send', { body: '', file_id: data.file.id });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not share the file.');
    } finally {
      setUploading(false);
    }
  }

  async function lobbyAction(guest: LobbyGuest, admit: boolean) {
    try {
      await emitAck(socketRef.current!, admit ? 'lobby:admit' : 'lobby:deny', { participant_id: guest.id });
      setLobby((current) => current.filter((item) => item.id !== guest.id));
      toast.success(admit ? `${guest.display_name} is joining.` : `${guest.display_name} was denied.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the waiting room.');
    }
  }

  async function hostAction(event: string, payload: Record<string, unknown>, success?: string) {
    try {
      await emitAck(socketRef.current!, event, payload);
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The host action failed.');
    }
  }

  async function endMeeting() {
    if (!socketRef.current) return;
    try {
      await emitAck(socketRef.current, 'host:end', {});
      await room.disconnect().catch(() => {});
      onLeave();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not end the meeting.');
    }
  }

  async function leaveMeeting() {
    setLeaveOpen(false);
    await room.disconnect().catch(() => {});
    onLeave();
  }

  async function startBreakout(count: number, duration: number) {
    try {
      const response = await emitAck<{ rooms: Array<{ index: number; name: string }>; duration_min: number }>(socketRef.current!, 'breakout:start', { count, duration_min: duration });
      setBreakoutActive({ rooms: response.rooms || [], duration_min: response.duration_min || duration });
      setBreakoutOpen(false);
      toast.success('Breakout rooms started. Participants are moving now.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start breakout rooms.');
    }
  }

  async function returnBreakouts() {
    try {
      await emitAck(socketRef.current!, 'breakout:return', {});
      setBreakoutActive(null);
      toast.success('Everyone is returning to the main room.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not return the breakout rooms.');
    }
  }

  async function createPoll(question: string, options: string[], anonymous: boolean) {
    try {
      const response = await emitAck<{ poll: Poll }>(socketRef.current!, 'poll:create', { question, options, anonymous });
      if (response?.poll) setPolls((current) => [...current.filter((item) => item.id !== response.poll.id), response.poll]);
      toast.success('Poll started.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the poll.');
    }
  }

  async function votePoll(poll: Poll, index: number) {
    try {
      await emitAck(socketRef.current!, 'poll:vote', { poll_id: poll.id, option_index: index });
      setPolls((current) => current.map((item) => item.id === poll.id ? { ...item, my_vote: index } : item));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not record your vote.');
    }
  }

  async function closePoll(poll: Poll) {
    try {
      await emitAck(socketRef.current!, 'poll:close', { poll_id: poll.id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not close the poll.');
    }
  }

  async function askQuestion(body: string) {
    try {
      const response = await emitAck<{ question: Question }>(socketRef.current!, 'question:ask', { body });
      if (response?.question) setQuestions((current) => current.some((item) => item.id === response.question.id) ? current : [...current, response.question]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not post the question.');
    }
  }

  async function upvoteQuestion(question: Question) {
    try {
      await emitAck(socketRef.current!, 'question:upvote', { question_id: question.id });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upvote the question.');
    }
  }

  async function answerQuestion(question: Question) {
    try {
      await emitAck(socketRef.current!, 'question:answer', { question_id: question.id, answered: !question.answered });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the question.');
    }
  }

  function emitStroke(stroke: WhiteboardStroke) {
    setStrokes((current) => [...current, stroke]);
    socketRef.current?.emit('whiteboard:stroke', { stroke });
  }

  function clearWhiteboard() {
    setStrokes([]);
    void emitAck(socketRef.current!, 'whiteboard:clear', {}).catch((err) => toast.error(err.message));
  }

  function copyInvite() {
    void copyText(joinUrl(meeting.code)).then((ok) => toast[ok ? 'success' : 'error'](ok ? 'Meeting link copied.' : 'Could not copy the link.'));
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await roomRef.current?.requestFullscreen();
    } catch {
      toast.error('Fullscreen is not available in this browser.');
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'm') void toggleMic();
      else if (key === 'v') void toggleCamera();
      else if (key === 's') void toggleScreen();
      else if (key === 'c') setPanel((current) => current === 'chat' ? null : 'chat');
      else if (key === 'p') setPanel((current) => current === 'people' ? null : 'people');
      else if (key === 'h') void toggleHand();
      else if (key === 'w' && meeting.allow_whiteboard) setWhiteboardOpen((value) => !value);
      else if (key === 'f') void toggleFullscreen();
      else if (key === 'escape') { setPanel(null); setReactionOpen(false); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (ended || removed) {
    return (
      <div className="room-error">
        <div className="card">
          <div className="empty-icon" style={{ margin: '0 auto 12px' }}><PhoneOff size={22} /></div>
          <h2>{removed ? 'You left the meeting' : 'This meeting has ended'}</h2>
          <p>{removed ? 'The host removed you from this room.' : 'The room is closed. Thanks for joining.'}</p>
          <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button type="button" className="btn btn-primary" onClick={onLeave}>Back to dashboard</button>
          </div>
        </div>
      </div>
    );
  }

  const connectionLabel = connectionState === ConnectionState.Connected ? 'Connected' : connectionState === ConnectionState.Reconnecting ? 'Reconnecting…' : 'Connecting…';
  const pageSize = 12;
  const visibleCameraTracks = cameraTracks.slice(page * pageSize, page * pageSize + pageSize);
  const hasScreen = screenTracks.length > 0;
  const pinnedTrack = pinned ? cameraTracks.find((track) => track.participant.identity === pinned) : null;
  const stageTracks = hasScreen ? [] : pinnedTrack ? [pinnedTrack, ...visibleCameraTracks.filter((track) => track.participant.identity !== pinned)] : visibleCameraTracks;
  const gridCount = stageTracks.length;
  const cols = gridCount <= 1 ? 1 : gridCount <= 4 ? 2 : gridCount <= 9 ? 3 : gridCount <= 16 ? 4 : 5;
  const totalPages = Math.max(1, Math.ceil(cameraTracks.length / pageSize));

  return (
    <div className="room" ref={roomRef}>
      <header className="room-topbar">
        <span className="logo-mark">IT</span>
        <div className="room-title">
          <strong>{meeting.title}</strong>
          <span><span className={`status-dot ${connectionState === ConnectionState.Connected ? 'live' : ''}`} /> {connectionLabel} · {formatDuration(elapsed)} · <Lock size={9} /> secure</span>
        </div>
        <span className="badge badge-live" style={{ marginLeft: 4 }}>Live</span>
        <div className="room-top-actions">
          <button type="button" className="room-top-btn" onClick={copyInvite}><Copy size={13} /><span className="optional-label"> Invite</span></button>
          <button type="button" className="room-top-btn" onClick={() => setPanel((current) => current === 'people' ? null : 'people')}><Users size={13} /> {participants.length}</button>
          <button type="button" className="room-top-btn" onClick={() => void toggleFullscreen()}>{isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}<span className="optional-label"> {isFullscreen ? 'Exit' : 'Full'}</span></button>
          <button type="button" className="room-top-btn" onClick={() => setSettingsOpen(true)} title="Room settings" aria-label="Room settings"><Settings size={13} /></button>
        </div>
      </header>

      {recordingBy && <div className="room-banner recording"><span className="dot" /> {recordingBy} is recording · everyone can see this</div>}
      {breakoutInfo && <div className="room-banner" style={{ background: 'rgba(20,110,100,.86)', borderColor: 'rgba(94,234,212,.4)', color: '#ccfbf1' }}><Clock3 size={12} /> {breakoutInfo.label} · ends {new Date(breakoutInfo.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>}
      {connectionState !== ConnectionState.Connected && <div className="network-banner">Connection is unstable. LiveKit is trying to reconnect…</div>}

      <div className="room-main">
        <div className="room-stage-wrap">
          <div className="room-stage">
            {hasScreen ? (
              <div className="room-grid" style={{ gridTemplateColumns: '1fr' }}>
                {screenTracks.map((track) => (
                  <div className="tile screen" key={track.participant.identity}>
                    <VideoTrack trackRef={track as TrackReference} muted={track.participant.isLocal} playsInline />
                    <div className="tile-label"><span className="name">{track.participant.name || 'Screen share'}</span></div>
                  </div>
                ))}
              </div>
            ) : stageTracks.length ? (
              <div className="room-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {stageTracks.map((track) => (
                  <CameraTile
                    key={`${track.participant.identity}-${track.publication?.trackSid || 'placeholder'}`}
                    track={track}
                    speaking={activeSpeakers.has(track.participant.identity)}
                    handRaised={Boolean(hands[dbIdForIdentity(track.participant.identity) || 0])}
                    role={roleForIdentity(track.participant.identity)}
                    pinned={pinned === track.participant.identity}
                    onPin={() => setPinned((current) => current === track.participant.identity ? null : track.participant.identity)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-room">Waiting for video tracks…</div>
            )}
          </div>

          {hasScreen && cameraTracks.length > 0 && (
            <div className="room-filmstrip">
              {cameraTracks.map((track) => (
                <div className="filmstrip-item" key={track.participant.identity}>
                  {isTrackReference(track) ? <VideoTrack trackRef={track as TrackReference} muted playsInline /> : <div className="empty-room" style={{ fontSize: 9 }}>{initials(track.participant.name || '?')}</div>}
                  <span className="fs-name">{track.participant.name || 'Guest'}</span>
                </div>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="row" style={{ justifyContent: 'center', gap: 6, paddingBottom: 6 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}><ChevronLeft size={13} /></button>
              <span className="tiny muted">Page {page + 1} of {totalPages}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))} disabled={page >= totalPages - 1}><ChevronRight size={13} /></button>
            </div>
          )}

          {reactionOpen && (
            <div className="reaction-picker">
              {['👍', '❤️', '😂', '🎉', '👏', '😮'].map((emoji) => <button type="button" key={emoji} onClick={() => void sendReaction(emoji)}>{emoji}</button>)}
            </div>
          )}

          <div className="reactions-layer">
            {reactions.map((reaction) => (
              <span key={reaction.id} className="reaction" style={{ left: `${reaction.left}%` }}>{reaction.emoji}<small>{reaction.name}</small></span>
            ))}
          </div>

          {captionsEnabled && (
            <div className="caption-overlay">
              {captionLines.slice(-2).map((line) => <div className="caption-line" key={line.id}><strong>{line.name}</strong>{line.text}</div>)}
              {interim && <div className="caption-line"><strong>You</strong>{interim}</div>}
            </div>
          )}

          {whiteboardOpen && <Whiteboard strokes={strokes} canClear={isModerator} onStroke={emitStroke} onClear={clearWhiteboard} onClose={() => setWhiteboardOpen(false)} />}

          {breakoutInfo && (
            <div className="room-banner" style={{ top: 'auto', bottom: 84, left: 16, transform: 'none' }}>
              <button type="button" className="btn btn-sm btn-ghost" onClick={async () => {
                try {
                  const data = await api<RoomToken>(`/meetings/${meeting.id}/token`, { method: 'POST', body: {} });
                  onBreakoutChange(null);
                  onSwitchRef.current?.(data.token, data.url, data.room);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not return to the main room.');
                }
              }}><ArrowLeft size={12} /> Return to main room</button>
            </div>
          )}

          <div className="room-controls">
            <button type="button" className={`control-btn${isMicrophoneEnabled ? '' : ' off'}`} onClick={() => void toggleMic()} title="Microphone (M)">{isMicrophoneEnabled ? <Mic size={18} /> : <Mic2 size={18} />}<span>{isMicrophoneEnabled ? 'Mute' : 'Unmute'}</span></button>
            <button type="button" className={`control-btn${isCameraEnabled ? '' : ' off'}`} onClick={() => void toggleCamera()} title="Camera (V)">{isCameraEnabled ? <Video size={18} /> : <VideoOff size={18} />}<span>{isCameraEnabled ? 'Stop video' : 'Start video'}</span></button>
            <button type="button" className={`control-btn${isScreenShareEnabled ? ' active' : ''}`} onClick={() => void toggleScreen()} disabled={!meeting.allow_screen_share} title="Share screen (S)"><MonitorUp size={18} /><span>Share</span></button>
            <button type="button" className={`control-btn${reactionOpen ? ' active' : ''}`} onClick={() => setReactionOpen((value) => !value)} title="Reactions"><SmilePlus size={18} /><span>React</span></button>
            <button type="button" className={`control-btn${handRaised ? ' active' : ''}`} onClick={() => void toggleHand()} title="Raise hand (H)"><Hand size={18} /><span>{handRaised ? 'Lower' : 'Raise'}</span></button>
            <button type="button" className={`control-btn${panel === 'chat' ? ' active' : ''}`} onClick={() => setPanel((current) => current === 'chat' ? null : 'chat')} title="Chat (C)"><MessageSquare size={18} /><span>Chat</span></button>
            <button type="button" className={`control-btn${panel === 'people' ? ' active' : ''}`} onClick={() => setPanel((current) => current === 'people' ? null : 'people')} title="People (P)"><Users size={18} /><span>People</span></button>
            <button type="button" className={`control-btn${panel === 'polls' ? ' active' : ''}`} onClick={() => setPanel((current) => current === 'polls' ? null : 'polls')} title="Polls"><PollIcon size={18} /><span>Polls</span></button>
            <button type="button" className={`control-btn${panel === 'qa' ? ' active' : ''}`} onClick={() => setPanel((current) => current === 'qa' ? null : 'qa')} title="Q&A"><CircleHelp size={18} /><span>Q&amp;A</span></button>
            <button type="button" className={`control-btn${whiteboardOpen ? ' active' : ''}`} onClick={() => setWhiteboardOpen((value) => !value)} disabled={!meeting.allow_whiteboard} title="Whiteboard (W)"><PenLine size={18} /><span>Board</span></button>
            {isHost && <button type="button" className={`control-btn${recorder.recording ? ' active' : ''}`} onClick={() => recorder.recording ? void recorder.stop() : void recorder.start()} disabled={!meeting.allow_recording || recorder.starting} title="Record"><span style={{ width: 16, height: 16, borderRadius: '50%', background: recorder.recording ? '#fb7185' : '#e2e8f0' }} /><span>{recorder.recording ? formatDuration(recorder.elapsed) : 'Record'}</span></button>}
            <button type="button" className={`control-btn${captionsEnabled ? ' active' : ''}`} onClick={() => {
              if (!captionsSupported) { toast.error('Live captions need Chrome or Edge.'); return; }
              setCaptionsEnabled((value) => !value);
              if (!captionsEnabled) toast.info('Live captions are experimental and use your browser speech service.');
            }} title="Captions"><Captions size={18} /><span>CC</span></button>
            <button type="button" className="control-btn danger" onClick={() => setLeaveOpen(true)}><PhoneOff size={18} /><span>Leave</span></button>
          </div>
        </div>

        {panel && (
          <aside className="room-side">
            <div className="side-head">
              <strong>{panel === 'chat' ? 'Meeting chat' : panel === 'people' ? 'People' : panel === 'polls' ? 'Polls' : panel === 'pulse' ? 'Live intelligence' : 'Q&A'}</strong>
              <button type="button" className="side-close" onClick={() => setPanel(null)}><X size={16} /></button>
            </div>
            <div className="side-tabs">
              {((isModerator ? ['chat', 'people', 'polls', 'qa', 'pulse'] : ['chat', 'people', 'polls', 'qa']) as Panel[]).map((item) => (
                <button key={item} type="button" className={`side-tab${panel === item ? ' active' : ''}`} onClick={() => setPanel(item)}>
                  {item === 'chat' ? <MessageSquare size={11} /> : item === 'people' ? <Users size={11} /> : item === 'polls' ? <BarChart3 size={11} /> : item === 'pulse' ? <BrainCircuit size={11} /> : <CircleHelp size={11} />}
                  {item === 'chat' ? 'Chat' : item === 'people' ? `People ${participants.length}` : item === 'polls' ? 'Polls' : item === 'pulse' ? 'Pulse' : 'Q&A'}
                </button>
              ))}
            </div>
            <div className="side-body">
              {panel === 'chat' && (
                <div className="chat-list">
                  {messages.length === 0 && <div className="side-empty"><MessageSquare size={24} /><div>No messages yet.<br />Say hello to the room.</div></div>}
                  {messages.map((message) => (
                    <div className="chat-item" key={message.id}>
                      <div className="chat-top">
                        <strong>{message.sender_name}</strong>
                        {message.visibility === 'private' && <span className="private">{message.recipient_participant_id === participant.id ? 'to you' : 'private'}</span>}
                        <time>{new Date(message.created_at.includes('T') ? message.created_at : message.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                      </div>
                      {message.body && <div className="chat-body">{message.body}</div>}
                      {message.file && (
                        message.file.mime.startsWith('image/') ? (
                          <a className="chat-file" href={`${boot.apiBase}/files/${message.file.id}`} target="_blank" rel="noreferrer">
                            <img src={`${boot.apiBase}/files/${message.file.id}`} alt={message.file.name} style={{ maxHeight: 160 }} />
                          </a>
                        ) : (
                          <a className="chat-file" href={`${boot.apiBase}/files/${message.file.id}`} target="_blank" rel="noreferrer"><FileText size={13} /> {message.file.name}</a>
                        )
                      )}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
              )}
              {panel === 'people' && (
                <div>
                  {isModerator && lobby.length > 0 && (
                    <div className="lobby-box">
                      <h4><Clock3 size={11} /> Waiting · {lobby.length}</h4>
                      {lobby.map((guest) => (
                        <div className="lobby-person" key={guest.id}>
                          <Avatar name={guest.display_name} size="sm" />
                          <strong>{guest.display_name}</strong>
                          <button type="button" className="admit" onClick={() => void lobbyAction(guest, true)}>Admit</button>
                          <button type="button" onClick={() => void lobbyAction(guest, false)}>Deny</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="people-list">
                    {participants.map((person) => {
                      const db = roster.find((item) => item.livekit_identity === person.identity);
                      const role = person.identity === myIdentity ? participant.role : (db?.role || 'participant');
                      const raised = Boolean(hands[db?.id || 0]);
                      return (
                        <div className="person-row" key={person.identity}>
                          <Avatar name={person.name || 'Guest'} size="sm" tone={role === 'host' ? undefined : 'cool'} />
                          <div className="info">
                            <strong>{person.name || 'Guest'}{person.identity === myIdentity ? ' (you)' : ''}</strong>
                            <span>{role}{raised ? ' · hand raised' : ''}{person.isSpeaking ? ' · speaking' : ''}</span>
                          </div>
                          <div className="person-badges">
                            {raised && <Hand size={12} color="#fbbf24" />}
                            {!person.isMicrophoneEnabled && <Mic2 size={12} color="#fda4af" />}
                            {role === 'host' && <span className="mini-badge">Host</span>}
                            {role === 'cohost' && <span className="mini-badge">Co-host</span>}
                          </div>
                          {isModerator && person.identity !== myIdentity && db && (
                            <div className="person-actions">
                              {isHost && <button type="button" className="person-action" title="Make co-host" onClick={() => void hostAction('host:promote', { participant_id: db.id, promote: true }, 'Co-host updated.')}><ShieldCheck size={12} /></button>}
                              <button type="button" className="person-action" title="Mute" onClick={() => void hostAction('host:mute', { participant_id: db.id }, 'Participant muted.')}><Mic2 size={12} /></button>
                              {raised && <button type="button" className="person-action" title="Lower hand" onClick={() => void hostAction('host:lower-hand', { participant_id: db.id })}><Hand size={12} /></button>}
                              <button type="button" className="person-action danger" title="Remove" onClick={() => { if (window.confirm(`Remove ${person.name} from the meeting?`)) void hostAction('host:remove', { participant_id: db.id }, 'Participant removed.'); }}><UserMinus size={12} /></button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {isModerator && (
                    <div className="side-foot" style={{ display: 'grid', gap: 6 }}>
                      <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={() => void hostAction('host:mute-all', {}, 'All microphones muted.')}><Mic2 size={13} /> Mute all</button>
                      <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={() => void hostAction('host:lock', { locked: !locked }, locked ? 'Meeting unlocked.' : 'Meeting locked.')}><Lock size={13} /> {locked ? 'Unlock meeting' : 'Lock meeting'}</button>
                      {isHost && <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={() => setBreakoutOpen(true)}><Users size={13} /> Breakout rooms</button>}
                      {isHost && breakoutActive && <button type="button" className="btn btn-soft btn-sm btn-block" onClick={() => void returnBreakouts()}><ArrowLeft size={13} /> Return all · {breakoutActive.rooms.length} rooms</button>}
                      {isHost && <button type="button" className="btn btn-danger btn-sm btn-block" onClick={() => setLeaveOpen(true)}><PhoneOff size={13} /> End meeting</button>}
                    </div>
                  )}
                </div>
              )}
              {panel === 'polls' && (
                <PollsPanel polls={polls} isModerator={isModerator} onCreate={createPoll} onVote={votePoll} onClose={closePoll} />
              )}
              {panel === 'qa' && (
                <QaPanel questions={questions} isModerator={isModerator} onAsk={askQuestion} onUpvote={upvoteQuestion} onAnswer={answerQuestion} />
              )}
              {panel === 'pulse' && (
                <div className="pulse-panel">
                  {!insights ? <div className="side-empty"><BrainCircuit size={24} /><div>Listening for signal…</div></div> : (
                    <>
                      <div className="pulse-score">
                        <div className="pulse-score-ring" style={{ background: `conic-gradient(#14b8a6 ${insights.stats.engagement * 3.6}deg, #e7eef5 0deg)` }}>
                          <span>{insights.stats.engagement}</span>
                        </div>
                        <div><strong>Room pulse</strong><p>{insights.confidence} confidence · {insights.stats.words} words captured</p></div>
                      </div>
                      <p className="pulse-summary">{insights.summary}</p>
                      <div className="pulse-section"><h4><Users size={11} /> Talk time</h4>{insights.talk_time.length ? insights.talk_time.slice(0, 5).map((speaker) => <div className="pulse-bar" key={speaker.name}><span>{speaker.name}</span><i><b style={{ width: `${speaker.percent}%` }} /></i><em>{speaker.percent}%</em></div>) : <p className="pulse-muted">Turn on CC to measure talk time.</p>}</div>
                      <div className="pulse-section"><h4><CheckCircle2 size={11} /> Action items · {insights.action_items.length}</h4>{insights.action_items.length ? insights.action_items.slice(0, 4).map((item, index) => <p className="pulse-line" key={index}>{item.text}</p>) : <p className="pulse-muted">No action items detected yet.</p>}</div>
                      <div className="pulse-section"><h4><HelpCircle size={11} /> Open questions · {insights.questions.length}</h4>{insights.questions.length ? insights.questions.slice(0, 3).map((item, index) => <p className="pulse-line" key={index}>{item.text}</p>) : <p className="pulse-muted">No questions captured yet.</p>}</div>
                      <div className="pulse-section"><h4><Lightbulb size={11} /> Themes</h4><div className="pulse-topics">{insights.topics.slice(0, 6).map((topic) => <span key={topic.term}>{topic.term}</span>)}</div></div>
                      <Link className="btn btn-soft btn-sm btn-block" to={`/meetings/${meeting.id}/intelligence`}><Sparkles size={13} /> Open full intelligence</Link>
                    </>
                  )}
                </div>
              )}
            </div>
            {panel === 'chat' && (
              <div className="side-foot">
                <div className="chat-compose">
                  <textarea value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder="Message the room…" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendChat(); } }} />
                  <div className="compose-row">
                    <select className="select compose-select" value={chatTarget} onChange={(event) => setChatTarget(event.target.value)} aria-label="Message visibility">
                      <option value="public">Everyone</option>
                      {participants.filter((person) => person.identity !== myIdentity).map((person) => {
                        const db = roster.find((item) => item.livekit_identity === person.identity);
                        return db ? <option key={db.id} value={db.id}>{person.name} (private)</option> : null;
                      })}
                    </select>
                    <button type="button" className="chat-tool" onClick={() => fileRef.current?.click()} title="Attach file" disabled={uploading}>{uploading ? <span className="spinner" /> : <Clipboard size={14} />}</button>
                    <input ref={fileRef} type="file" hidden onChange={(event) => { void sendFile(event.target.files?.[0] || null); event.target.value = ''; }} />
                    <button type="button" className="chat-send" onClick={() => void sendChat()} disabled={!chatText.trim()} aria-label="Send message"><Send size={14} /></button>
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {settingsOpen && (
        <SettingsDialog
          room={room}
          prefs={prefs}
          onClose={() => setSettingsOpen(false)}
          onBackgroundError={(message) => toast.error(message)}
        />
      )}

      {breakoutOpen && (
        <BreakoutDialog
          onClose={() => setBreakoutOpen(false)}
          onStart={(count, duration) => void startBreakout(count, duration)}
          active={Boolean(breakoutActive)}
          onReturn={() => void returnBreakouts()}
        />
      )}

      {leaveOpen && (
        <Modal title={isHost ? 'Leave or end the meeting?' : 'Leave the meeting?'} description={isHost ? 'Ending closes the room for everyone. Leaving disconnects you only.' : 'You can rejoin from the meeting link if the host is still in the room.'} onClose={() => setLeaveOpen(false)}
          footer={<>
            <button type="button" className="btn btn-ghost" onClick={() => setLeaveOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-ghost" onClick={() => void leaveMeeting()}>Leave only</button>
            {isHost && <button type="button" className="btn btn-danger" onClick={() => void endMeeting()}><PhoneOff size={14} /> End for all</button>}
          </>}>
          <div className="security-item" style={{ alignItems: 'flex-start' }}><ShieldCheck size={16} /><span>{isHost ? 'If you leave only, co-hosts can keep the room running. End for all disconnects everyone.' : 'Your chat and media stop immediately.'}</span></div>
        </Modal>
      )}
    </div>
  );
}

function BreakoutDialog({ onClose, onStart, active, onReturn }: { onClose: () => void; onStart: (count: number, duration: number) => void; active: boolean; onReturn: () => void }) {
  const [count, setCount] = useState(2);
  const [duration, setDuration] = useState(10);
  return (
    <Modal
      title="Breakout rooms"
      description="Split participants into smaller rooms. Their meeting chat and socket stay connected while media moves."
      onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        {active && <button type="button" className="btn btn-ghost" onClick={onReturn}><ArrowLeft size={14} /> Return everyone</button>}
        <button type="button" className="btn btn-primary" onClick={() => onStart(count, duration)} disabled={active}>Start breakout rooms</button>
      </>}
    >
      <div className="dialog-grid">
        <div className="dialog-row"><label>Number of rooms</label><select className="select" value={count} onChange={(event) => setCount(Number(event.target.value))}>{[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value} rooms</option>)}</select></div>
        <div className="dialog-row"><label>Duration</label><select className="select" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{[5, 10, 15, 20, 30, 45].map((value) => <option key={value} value={value}>{value} minutes</option>)}</select></div>
        <div className="security-item" style={{ alignItems: 'flex-start' }}><Users size={16} /><span>Participants are assigned evenly and reconnect to their sub-room. The host stays in the main room.</span></div>
      </div>
    </Modal>
  );
}

function CameraTile({ track, speaking, handRaised, role, pinned, onPin }: { track: TrackReferenceOrPlaceholder; speaking: boolean; handRaised: boolean; role: string; pinned: boolean; onPin: () => void }) {
  const hasVideo = isTrackReference(track);
  return (
    <div className={`tile${speaking ? ' tile-active' : ''}`}>
      {hasVideo ? (
        <VideoTrack trackRef={track as TrackReference} muted={track.participant.isLocal} playsInline className={track.participant.isLocal ? 'mirror' : ''} />
      ) : (
        <div className="tile-avatar">{initials(track.participant.name || 'Guest')}</div>
      )}
      {role !== 'participant' && <span className="tile-role">{role === 'host' ? 'Host' : 'Co-host'}</span>}
      <button type="button" className="tile-pin" onClick={onPin} title={pinned ? 'Unpin' : 'Pin'}><Pin size={12} /></button>
      <div className="tile-label">
        <span className="name">{track.participant.name || 'Guest'}{track.participant.isLocal ? ' (you)' : ''}</span>
        <div className="flags">
          {handRaised && <span className="tile-flag" style={{ color: '#fbbf24' }}><Hand size={12} /></span>}
          {!track.participant.isMicrophoneEnabled && <span className="tile-flag muted"><Mic2 size={12} /></span>}
        </div>
      </div>
    </div>
  );
}

function PollsPanel({ polls, isModerator, onCreate, onVote, onClose }: { polls: Poll[]; isModerator: boolean; onCreate: (question: string, options: string[], anonymous: boolean) => Promise<void>; onVote: (poll: Poll, index: number) => Promise<void>; onClose: (poll: Poll) => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const clean = options.map((option) => option.trim()).filter(Boolean);
    if (question.trim().length < 2 || clean.length < 2) return;
    setBusy(true);
    await onCreate(question.trim(), clean, anonymous);
    setCreating(false);
    setQuestion('');
    setOptions(['', '']);
    setBusy(false);
  }

  return (
    <div>
      {isModerator && (
        <div style={{ padding: 10 }}>
          {creating ? (
            <div className="poll-card">
              <input className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask the room a question" style={{ marginBottom: 7 }} />
              {options.map((option, index) => (
                <input key={index} className="input" value={option} onChange={(event) => setOptions((current) => current.map((item, i) => i === index ? event.target.value : item))} placeholder={`Option ${index + 1}`} style={{ marginBottom: 6, minHeight: 36 }} />
              ))}
              <div className="row" style={{ marginBottom: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOptions((current) => current.length < 6 ? [...current, ''] : current)}>+ Option</button>
                <label className="tiny muted row"><input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} /> Anonymous</label>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void submit()} disabled={busy}>{busy ? <span className="spinner dark" /> : 'Start poll'}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreating(false)}>Cancel</button>
              </div>
            </div>
          ) : <button type="button" className="btn btn-soft btn-sm btn-block" onClick={() => setCreating(true)}><PollIcon size={13} /> Create poll</button>}
        </div>
      )}
      <div className="poll-list">
        {polls.length === 0 && <div className="side-empty"><BarChart3 size={24} /><div>No polls yet.{isModerator ? ' Ask the room a question.' : ''}</div></div>}
        {[...polls].reverse().map((poll) => {
          const total = Math.max(1, poll.total_votes);
          return (
            <div className="poll-card" key={poll.id}>
              <h4>{poll.question}</h4>
              {poll.options.map((option: string, index: number) => (
                <button type="button" key={index} className={`poll-option${poll.my_vote === index ? ' selected' : ''}`} onClick={() => poll.status === 'open' && void onVote(poll, index)} disabled={poll.status !== 'open'}>
                  <span className="bar" style={{ width: `${Math.round(((poll.counts[index] || 0) / total) * 100)}%` }} />
                  <span>{poll.my_vote === index ? <Check size={10} /> : null} {option}</span>
                  <span className="count">{poll.counts[index] || 0}</span>
                </button>
              ))}
              <div className="poll-meta">
                <span>{poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'} · {poll.status}</span>
                {isModerator && poll.status === 'open' && <button type="button" className="qa-upvote" onClick={() => void onClose(poll)}>Close</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function QaPanel({ questions, isModerator, onAsk, onUpvote, onAnswer }: { questions: Question[]; isModerator: boolean; onAsk: (body: string) => Promise<void>; onUpvote: (question: Question) => Promise<void>; onAnswer: (question: Question) => Promise<void> }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <div className="qa-form">
        <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Ask a question…" maxLength={1000} />
        <button type="button" className="btn btn-soft btn-sm" disabled={busy || body.trim().length < 3} onClick={async () => { setBusy(true); await onAsk(body.trim()); setBody(''); setBusy(false); }}><Send size={12} /> Ask</button>
      </div>
      <div className="qa-list">
        {questions.length === 0 && <div className="side-empty"><CircleHelp size={24} /><div>No questions yet.<br />Ask one and upvote the useful ones.</div></div>}
        {questions.map((question) => (
          <div className={`qa-card${question.answered ? ' answered' : ''}`} key={question.id}>
            <div className="qa-top"><strong>{question.author_name}</strong><span className="tiny muted">· {new Date(question.created_at.includes('T') ? question.created_at : question.created_at.replace(' ', 'T') + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
            <p>{question.body}</p>
            <div className="qa-actions">
              <button type="button" className={`qa-upvote${question.my_upvote ? ' on' : ''}`} onClick={() => void onUpvote(question)}>▲ {question.upvotes}</button>
              {isModerator && <button type="button" className={`qa-upvote${question.answered ? ' answered' : ''}`} onClick={() => void onAnswer(question)}>{question.answered ? 'Answered' : 'Mark answered'}</button>}
              {question.answered && <span className="tiny" style={{ color: '#a7f3d0' }}>Answered</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SettingsDialog({ room, prefs, onClose, onBackgroundError }: { room: ReturnType<typeof useRoomContext>; prefs: MediaPreferences; onClose: () => void; onBackgroundError: (message: string) => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [camera, setCamera] = useState(prefs.cameraId);
  const [microphone, setMicrophone] = useState(prefs.microphoneId);
  const [speaker, setSpeaker] = useState(prefs.speakerId);
  const [background, setBackground] = useState<'off' | 'blur'>('off');
  const [busy, setBusy] = useState(false);
  const { localParticipant } = useLocalParticipant();

  useEffect(() => {
    void navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => {});
  }, []);

  async function switchDevice(kind: MediaDeviceKind, id: string) {
    if (!id) return;
    try {
      await room.switchActiveDevice(kind, id);
    } catch (error) {
      onBackgroundError(error instanceof Error ? error.message : 'Could not switch that device.');
    }
  }

  async function applyBackground(mode: 'off' | 'blur') {
    setBackground(mode);
    setBusy(true);
    try {
      const publication = localParticipant.getTrackPublication(Track.Source.Camera);
      const track = publication?.track;
      if (!track) throw new Error('Turn your camera on before applying a background effect.');
      if (mode === 'off') {
        await (track as any).stopProcessor?.();
      } else {
        const mod = await import('@livekit/track-processors');
        const base = import.meta.env.BASE_URL;
        const processor = (mod as any).BackgroundProcessor({
          mode: 'background-blur',
          blurRadius: 12,
          assetPaths: {
            tasksVisionFileSet: `${base}mediapipe`,
            modelAssetPath: `${base}models/selfie_segmenter.tflite`,
          },
        });
        await (track as any).setProcessor(processor);
      }
    } catch (error) {
      setBackground('off');
      onBackgroundError(error instanceof Error ? error.message : 'Could not apply the background effect.');
    } finally {
      setBusy(false);
    }
  }

  const cameras = devices.filter((device) => device.kind === 'videoinput');
  const microphones = devices.filter((device) => device.kind === 'audioinput');
  const speakers = devices.filter((device) => device.kind === 'audiooutput');

  return (
    <Modal title="Room settings" description="Adjust your devices and video effects without leaving the meeting." onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
      <div className="settings-grid">
        <div className="settings-section">
          <h3>Devices</h3>
          <div className="device-row">
            <label>Camera</label>
            <select className="select" value={camera} onChange={(event) => { setCamera(event.target.value); void switchDevice('videoinput', event.target.value); }}>
              <option value="">Default</option>
              {cameras.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
            </select>
          </div>
          <div className="device-row">
            <label>Microphone</label>
            <select className="select" value={microphone} onChange={(event) => { setMicrophone(event.target.value); void switchDevice('audioinput', event.target.value); }}>
              <option value="">Default</option>
              {microphones.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
            </select>
          </div>
          <div className="device-row">
            <label>Speaker</label>
            <select className="select" value={speaker} onChange={(event) => { setSpeaker(event.target.value); void switchDevice('audiooutput', event.target.value); }}>
              <option value="">Default</option>
              {speakers.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}
            </select>
          </div>
        </div>
        <div className="settings-section">
          <h3>Video effect</h3>
          <div className="settings-row">
            <div className="copy"><strong>Background blur</strong><span>Softens what is behind you. Uses local processing.</span></div>
            <button type="button" className={`switch${background === 'blur' ? ' on' : ''}`} onClick={() => void applyBackground(background === 'blur' ? 'off' : 'blur')} disabled={busy} aria-label="Toggle background blur" />
          </div>
        </div>
      </div>
    </Modal>
  );
}


