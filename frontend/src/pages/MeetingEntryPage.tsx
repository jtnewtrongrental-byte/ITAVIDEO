import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { PrejoinPage, type JoinOutcome } from './PrejoinPage';
import { LobbyWaiting } from './LobbyWaiting';
import { MeetingRoom } from './MeetingRoom';
import type { Meeting, PrejoinData, RealtimeToken, RoomToken } from '../types';
import type { MediaPreferences } from '../hooks/useMediaPreview';

export function MeetingEntryPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<PrejoinData | null>(null);
  const [lobbyToken, setLobbyToken] = useState('');
  const [room, setRoom] = useState<{ roomToken: RoomToken; realtime: RealtimeToken; prefs: MediaPreferences } | null>(null);
  const [prefs, setPrefs] = useState<MediaPreferences | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api<PrejoinData>(`/meetings/code/${encodeURIComponent(code)}`);
      if (result.meeting.status === 'ended' || result.meeting.status === 'cancelled') {
        setError('This meeting has ended.');
        setData(result);
      } else {
        setData(result);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this meeting.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function prepareRoom(meeting: Meeting, preferences: MediaPreferences) {
    setLoading(true);
    setError('');
    try {
      const [roomToken, realtime] = await Promise.all([
        api<RoomToken>(`/meetings/${meeting.id}/token`, { method: 'POST', body: {} }),
        api<RealtimeToken>(`/meetings/${meeting.id}/realtime-token`, { method: 'POST', body: {} }),
      ]);
      setRoom({ roomToken, realtime, prefs: preferences });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'not_started') {
        setError('The host has not started the meeting yet. Ask them to open the room, then retry.');
      } else if (err instanceof ApiError && err.code === 'not_admitted') {
        setError('You are still in the waiting room. The host needs to admit you.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not prepare the meeting room.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleJoined(outcome: JoinOutcome) {
    if (!data) return;
    setPrefs(outcome.prefs);
    if (outcome.status === 'waiting') {
      try {
        const realtime = await api<RealtimeToken>(`/meetings/${data.meeting.id}/realtime-token`, { method: 'POST', body: {} });
        setLobbyToken(realtime.token);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not connect to the waiting room.');
      }
      return;
    }
    await prepareRoom(data.meeting, outcome.prefs);
  }

  if (loading && !data) {
    return <div className="room-loading"><div><div className="loading-mark">IT</div>Preparing your room…</div></div>;
  }

  if (!data) {
    return (
      <div className="room-error">
        <div className="card">
          <div className="empty-icon" style={{ margin: '0 auto 12px' }}><AlertTriangle size={22} /></div>
          <h2>We could not open this room</h2>
          <p>{error || 'The meeting link may be invalid or the meeting has ended.'}</p>
          <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button type="button" className="btn btn-primary" onClick={() => void load()}><RefreshCw size={14} /> Retry</button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}><Home size={14} /> Home</button>
          </div>
        </div>
      </div>
    );
  }

  if (room) {
    return <MeetingRoom roomToken={room.roomToken} realtime={room.realtime} prefs={room.prefs} onLeave={() => navigate('/dashboard')} />;
  }

  if (error && !loading) {
    return (
      <div className="room-error">
        <div className="card">
          <div className="empty-icon" style={{ margin: '0 auto 12px' }}><AlertTriangle size={22} /></div>
          <h2>Almost there</h2>
          <p>{error}</p>
          <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button type="button" className="btn btn-primary" onClick={() => { setError(''); void load(); }}><RefreshCw size={14} /> Retry</button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}><Home size={14} /> Home</button>
          </div>
        </div>
      </div>
    );
  }

  if (lobbyToken) {
    return (
      <LobbyWaiting
        meeting={data.meeting}
        realtimeToken={lobbyToken}
        onAdmitted={() => { if (prefs) void prepareRoom(data.meeting, prefs); }}
        onLeave={() => navigate('/dashboard')}
      />
    );
  }

  if (loading && prefs) {
    return <div className="room-loading"><div><div className="loading-mark">IT</div>Connecting you to the room…</div></div>;
  }

  return <PrejoinPage meeting={data.meeting} onJoined={(outcome) => void handleJoined(outcome)} />;
}
