import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock3, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { createSocket } from '../lib/socket';
import type { Meeting } from '../types';

export function LobbyWaiting({ meeting, realtimeToken, onAdmitted, onLeave }: { meeting: Meeting; realtimeToken: string; onAdmitted: () => void; onLeave: () => void }) {
  const [state, setState] = useState<'waiting' | 'denied' | 'ended' | 'error'>('waiting');
  const [checking, setChecking] = useState(false);
  const socketRef = useRef<ReturnType<typeof createSocket> | null>(null);
  const admittedRef = useRef(false);

  const admit = useCallback(() => {
    if (admittedRef.current) return;
    admittedRef.current = true;
    socketRef.current?.disconnect();
    onAdmitted();
  }, [onAdmitted]);

  const check = useCallback(async () => {
    if (admittedRef.current) return;
    setChecking(true);
    try {
      await api(`/meetings/${meeting.id}/token`, { method: 'POST', body: {} });
      admit();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'not_admitted') setState('waiting');
        else if (err.code === 'meeting_closed') setState('ended');
        else if (err.code === 'banned' || err.code === 'meeting_locked') setState('denied');
      }
    } finally {
      setChecking(false);
    }
  }, [admit, meeting.id]);

  useEffect(() => {
    const socket = createSocket(realtimeToken);
    socketRef.current = socket;
    socket.on('lobby:admitted', () => admit());
    socket.on('lobby:denied', () => setState('denied'));
    socket.on('meeting:ended', () => setState('ended'));
    socket.on('connect_error', () => setState((current) => (current === 'waiting' ? 'error' : current)));
    const interval = window.setInterval(() => { void check(); }, 5000);
    return () => {
      window.clearInterval(interval);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [admit, check, realtimeToken]);

  return (
    <div className="lobby-screen">
      <div className="lobby-card">
        {state === 'waiting' && (
          <>
            <div className="lobby-pulse"><Clock3 size={28} color="#5eead4" /></div>
            <h2>Waiting for the host</h2>
            <p><strong style={{ color: '#e8f1f8' }}>{meeting.title}</strong><br />{meeting.host_name} will let you in shortly. Keep this tab open.</p>
            <div className="lobby-actions">
              <button type="button" className="btn btn-ghost" onClick={() => void check()} disabled={checking}>{checking ? <span className="spinner" /> : <RefreshCw size={15} />} Check status</button>
              <button type="button" className="btn btn-ghost" onClick={onLeave}><LogOut size={15} /> Leave</button>
            </div>
            <div className="security-item" style={{ marginTop: 20, justifyContent: 'center', fontSize: 11 }}><ShieldCheck size={13} /> Your camera is not shared until you are admitted</div>
          </>
        )}
        {state === 'denied' && (
          <>
            <div className="empty-icon" style={{ margin: '0 auto 12px' }}><ShieldCheck size={24} /></div>
            <h2>The host did not admit you</h2>
            <p>You can ask the host for a new invite, or leave this meeting.</p>
            <div className="lobby-actions"><button type="button" className="btn btn-primary" onClick={onLeave}>Leave meeting</button></div>
          </>
        )}
        {state === 'ended' && (
          <>
            <h2>This meeting has ended</h2>
            <p>The host closed the room. You can return home or join another meeting.</p>
            <div className="lobby-actions"><button type="button" className="btn btn-primary" onClick={onLeave}>Back home</button></div>
          </>
        )}
        {state === 'error' && (
          <>
            <h2>Connection lost</h2>
            <p>The realtime service could not be reached. Check your connection and try again.</p>
            <div className="lobby-actions"><button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button><button type="button" className="btn btn-ghost" onClick={() => void check()}>Check again</button></div>
          </>
        )}
      </div>
    </div>
  );
}
