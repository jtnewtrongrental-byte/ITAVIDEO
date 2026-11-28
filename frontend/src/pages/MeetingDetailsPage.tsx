import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BrainCircuit, CalendarPlus, Clock3, Download, FileText, Play, Users, Video } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { api, ApiError } from '../lib/api';
import { boot } from '../lib/config';
import { copyText, formatBytes, formatDateTime, formatDuration } from '../lib/format';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { AttendanceRow, Meeting, Participant, Recording } from '../types';

interface MeetingDetail {
  meeting: Meeting;
  my_participant: Participant | null;
  participants?: Array<Participant & { joined_at: string | null; created_at: string }>;
  lobby_count?: number;
}

export function MeetingDetailsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToastStore();
  const user = useAuthStore((state) => state.user);
  const [detail, setDetail] = useState<MeetingDetail | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [play, setPlay] = useState<Recording | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await api<MeetingDetail>(`/meetings/${id}`);
        setDetail(data);
        if (data.meeting.is_host || user?.role === 'admin') {
          const [att, rec] = await Promise.all([
            api<{ attendance: AttendanceRow[] }>(`/meetings/${id}/attendance`).catch(() => ({ attendance: [] })),
            api<{ recordings: Recording[] }>('/recordings').catch(() => ({ recordings: [] })),
          ]);
          setAttendance(att.attendance || []);
          setRecordings((rec.recordings || []).filter((item) => item.meeting_id === Number(id)));
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not load this meeting.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [id, user?.role]);

  if (loading) return <AppShell title="Meeting details"><div className="empty-state">Loading meeting…</div></AppShell>;
  if (!detail) return <AppShell title="Meeting details"><div className="empty-state">{error || 'Meeting not found.'}</div></AppShell>;

  const meeting = detail.meeting;
  return (
    <AppShell
      title="Meeting details"
      actions={<><button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}><ArrowLeft size={13} /> Back</button>{(meeting.is_host || user?.role === 'admin') && <Link className="btn btn-soft btn-sm" to={`/meetings/${meeting.id}/intelligence`}><BrainCircuit size={13} /> Intelligence</Link>}{meeting.is_host && !['ended', 'cancelled'].includes(meeting.status) && <Link className="btn btn-primary btn-sm" to={`/meeting/${meeting.code}`}><Video size={13} /> {meeting.status === 'live' ? 'Open room' : 'Join room'}</Link>}</>}
    >
      {error && <div className="auth-alert">{error}</div>}
      <section className="card" style={{ padding: 24, marginBottom: 16 }}>
        <div className="spread" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <span className={`badge ${meeting.status === 'live' ? 'badge-live' : ''}`}>{meeting.status}</span>
            <h2 style={{ fontSize: 26, letterSpacing: '-0.04em', margin: '12px 0 6px' }}>{meeting.title}</h2>
            <div className="row muted small" style={{ flexWrap: 'wrap' }}>
              <span><Clock3 size={13} /> {formatDateTime(meeting.start_at, meeting.timezone)}</span>
              <span><Users size={13} /> {meeting.max_participants} max</span>
              <span className="mono">{meeting.code}</span>
              <span>Host: {meeting.host_name}</span>
            </div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(meeting.join_url).then((ok) => toast[ok ? 'success' : 'error'](ok ? 'Link copied.' : 'Could not copy.'))}>Copy invite</button>
            <a className="btn btn-ghost btn-sm" href={`${boot.apiBase}/meetings/${meeting.id}/ics`} target="_blank" rel="noreferrer"><CalendarPlus size={13} /> Calendar</a>
            {meeting.is_host && <a className="btn btn-ghost btn-sm" href={`${boot.apiBase}/meetings/${meeting.id}/attendance.csv`}><Download size={13} /> Attendance CSV</a>}
            {meeting.is_host && <a className="btn btn-ghost btn-sm" href={`${boot.apiBase}/meetings/${meeting.id}/transcript`}><FileText size={13} /> Transcript</a>}
          </div>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, .9fr)', gap: 16 }}>
        <section className="card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Attendance</h3>
          {attendance.length ? (
            <table className="table">
              <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th>Time</th></tr></thead>
              <tbody>{attendance.map((row) => <tr key={row.participant_id}><td><strong>{row.display_name}</strong></td><td style={{ textTransform: 'capitalize' }}>{row.role}</td><td className="tiny muted">{formatDateTime(row.first_joined_at)}</td><td>{formatDuration(row.seconds)}</td></tr>)}</tbody>
            </table>
          ) : <p className="small muted" style={{ lineHeight: 1.6, margin: 0 }}>Attendance appears here after people join the live room.</p>}
        </section>
        <section className="card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Recordings</h3>
          {recordings.length ? recordings.map((recording) => (
            <div className="hero-stat" key={recording.id}>
              <span><strong style={{ display: 'block', color: '#0b1a29', fontSize: 12 }}>{formatDateTime(recording.started_at)}</strong><span className="tiny muted">{formatBytes(recording.size)} · {formatDuration(recording.duration_sec)}</span></span>
              <div className="row"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPlay(recording)}><Play size={12} /></button><a className="btn btn-ghost btn-sm" href={recording.download_url}><Download size={12} /></a></div>
            </div>
          )) : <p className="small muted" style={{ lineHeight: 1.6, margin: 0 }}>No recordings for this meeting yet.</p>}
        </section>
      </div>

      <section className="card" style={{ padding: 20, marginTop: 16 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 12px' }}>Participants</h3>
        {detail.participants?.length ? (
          <table className="table"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Joined</th></tr></thead><tbody>{detail.participants.map((person) => <tr key={person.id}><td><strong>{person.display_name}</strong></td><td style={{ textTransform: 'capitalize' }}>{person.role}</td><td>{person.status}</td><td className="tiny muted">{formatDateTime(person.joined_at)}</td></tr>)}</tbody></table>
        ) : <p className="small muted" style={{ margin: 0 }}>No participant details available.</p>}
      </section>

      {play && <Modal title={`Recording · ${meeting.title}`} description={formatDateTime(play.started_at)} onClose={() => setPlay(null)} wide footer={<a className="btn btn-primary" href={play.download_url}><Download size={14} /> Download</a>}><video controls style={{ width: '100%', borderRadius: 12, background: '#02060c' }} src={play.download_url} /></Modal>}
    </AppShell>
  );
}
