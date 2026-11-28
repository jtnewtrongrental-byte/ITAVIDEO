import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BrainCircuit, CalendarPlus, Clipboard, Clock3, Copy, ExternalLink, Plus, Radio, Users, Video } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { api, ApiError } from '../lib/api';
import { copyText, formatDateTime, formatDuration, joinUrl, relativeTime } from '../lib/format';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { Meeting, MeetingInsights, MeetingListItem } from '../types';

interface MeetingList {
  upcoming: MeetingListItem[];
  past: MeetingListItem[];
}

function defaultStart() {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToastStore();
  const [data, setData] = useState<MeetingList>({ upcoming: [], past: [] });
  const [latestIntel, setLatestIntel] = useState<MeetingInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [error, setError] = useState('');

  const timezone = user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const liveMeetings = useMemo(() => data.upcoming.filter((meeting) => meeting.status === 'live'), [data.upcoming]);

  async function load() {
    setLoading(true);
    try {
      const result = await api<MeetingList>('/meetings');
      setData(result);
      const hostPast = result.past.find((item) => item.is_host);
      if (hostPast) {
        api<MeetingInsights>(`/meetings/${hostPast.id}/insights`).then(setLatestIntel).catch(() => setLatestIntel(null));
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load meetings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    if (searchParams.get('action') === 'new') setScheduleOpen(true);
  }, []);

  async function instantMeeting() {
    setCreating(true);
    setError('');
    try {
      const result = await api<{ meeting: Meeting }>('/meetings', { method: 'POST', body: { type: 'instant', title: `${user?.display_name?.split(' ')[0] || 'Quick'}'s meeting`, waiting_room: true } });
      navigate(`/meeting/${result.meeting.code}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start a meeting.');
    } finally {
      setCreating(false);
    }
  }

  async function copyInvite(meeting: MeetingListItem) {
    const ok = await copyText(joinUrl(meeting.code));
    toast[ok ? 'success' : 'error'](ok ? 'Meeting link copied.' : 'Could not copy the link.');
  }

  async function startScheduled(meeting: MeetingListItem) {
    try {
      await api(`/meetings/${meeting.id}/start`, { method: 'POST', body: {} });
      navigate(`/meeting/${meeting.code}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not start the meeting.');
    }
  }

  function submitJoin(event: React.FormEvent) {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) {
      toast.error('Enter a valid meeting code.');
      return;
    }
    navigate(`/meeting/${code}`);
  }

  return (
    <AppShell
      title="Your workspace"
      actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => void instantMeeting()} disabled={creating}>{creating ? <span className="spinner dark" /> : <><Plus size={15} /> New meeting</>}</button>}
    >
      {error && <div className="auth-alert">{error}</div>}

      <div className="dash-hero">
        <section className="hero-card">
          <span className="eyebrow"><Radio size={11} /> {liveMeetings.length ? `${liveMeetings.length} room${liveMeetings.length === 1 ? '' : 's'} live now` : 'ready when you are'}</span>
          <h2>Bring your people into the room.</h2>
          <p>Start an instant meeting, schedule for later, or join with a code. Guests wait for your approval by default.</p>
          <button type="button" className="btn btn-primary" onClick={() => void instantMeeting()} disabled={creating}><Video size={16} /> Start instant meeting</button>
          <button type="button" className="btn btn-ghost" onClick={() => setScheduleOpen(true)}><CalendarPlus size={16} /> Schedule</button>
        </section>
        <aside className="hero-side">
          <div>
            <h3><Clipboard size={13} style={{ verticalAlign: -2, marginRight: 5 }} /> Join a meeting</h3>
            <form className="join-code-form" onSubmit={submitJoin}>
              <input className="input mono" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="Enter code" aria-label="Meeting code" />
              <button className="btn btn-primary" type="submit">Join</button>
            </form>
          </div>
          <div style={{ marginTop: 16 }}>
            <div className="hero-stat"><span>Upcoming</span><strong>{data.upcoming.length}</strong></div>
            <div className="hero-stat"><span>Past meetings</span><strong>{data.past.length}</strong></div>
            <div className="hero-stat"><span>Your timezone</span><strong style={{ fontSize: 12 }}>{timezone || 'UTC'}</strong></div>
          </div>
        </aside>
      </div>

      {latestIntel && (
        <Link className="intel-teaser" to={`/meetings/${latestIntel.meeting.id}/intelligence`}>
          <div className="intel-teaser-icon"><BrainCircuit size={20} /></div>
          <div className="intel-teaser-copy">
            <span>ITA intelligence · latest report</span>
            <h3>{latestIntel.meeting.title}</h3>
            <p>{latestIntel.summary}</p>
            <div className="intel-teaser-meta"><strong>{latestIntel.action_items.length}</strong> action item{latestIntel.action_items.length === 1 ? '' : 's'} <i /> <strong>{latestIntel.decisions.length}</strong> decision{latestIntel.decisions.length === 1 ? '' : 's'} <i /> <strong>{formatDuration(latestIntel.stats.duration_sec)}</strong> captured</div>
          </div>
          <div className="intel-teaser-score" style={{ background: `radial-gradient(circle at center, #f0fdfa 56%, transparent 58%), conic-gradient(#14b8a6 ${latestIntel.stats.engagement * 3.6}deg, #dbe6ef 0deg)` }}><strong>{latestIntel.stats.engagement}</strong><span>pulse</span></div>
          <ArrowRight size={18} className="intel-teaser-arrow" />
        </Link>
      )}

      <div className="section-head-row">
        <h3>Meetings</h3>
        <div className="tabs" style={{ margin: 0, border: 0 }}>
          <button type="button" className={`tab${tab === 'upcoming' ? ' active' : ''}`} onClick={() => setTab('upcoming')}>Upcoming</button>
          <button type="button" className={`tab${tab === 'past' ? ' active' : ''}`} onClick={() => setTab('past')}>Past</button>
        </div>
      </div>

      {loading ? (
        <div className="meeting-grid">
          {[0, 1, 2].map((item) => <div className="meeting-card" key={item} style={{ opacity: 0.45 }} />)}
        </div>
      ) : tab === 'upcoming' ? (
        data.upcoming.length ? (
          <div className="meeting-grid">
            {data.upcoming.map((meeting) => (
              <article className="meeting-card" key={meeting.id}>
                <div className="card-top">
                  <h4>{meeting.title}</h4>
                  <span className={`badge ${meeting.status === 'live' ? 'badge-live' : ''}`}>{meeting.status === 'live' ? 'Live' : 'Scheduled'}</span>
                </div>
                <div className="card-date"><Clock3 size={13} /> {meeting.status === 'live' ? 'In progress now' : formatDateTime(meeting.start_at, timezone)} <span className="muted">· {meeting.status === 'live' ? 'open' : relativeTime(meeting.start_at)}</span></div>
                <div className="meta">
                  <span><Users size={12} /> {meeting.participant_count} in room</span>
                  <span>Host: {meeting.host_name}</span>
                  {meeting.has_passcode && <span>Passcode</span>}
                </div>
                <div className="card-actions">
                  {meeting.is_host && meeting.status === 'scheduled' ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void startScheduled(meeting)}><Video size={13} /> Start</button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(`/meeting/${meeting.code}`)}><Video size={13} /> {meeting.is_host ? 'Open room' : 'Join'}</button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyInvite(meeting)}><Copy size={13} /> Copy link</button>
                  <Link className="btn btn-ghost btn-sm" to={`/meetings/${meeting.id}`}><Clipboard size={13} /> Details</Link>
                  {meeting.is_host && <Link className="btn btn-ghost btn-sm" to={`/meetings/${meeting.id}/intelligence`}><BrainCircuit size={13} /> Insights</Link>}
                  <a className="btn btn-ghost btn-sm" href={`${import.meta.env.BASE_URL.replace(/\/assets\/$/, '')}/api/meetings/${meeting.id}/ics`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> ICS</a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No meetings yet" body="Start an instant meeting or schedule one for later. Your upcoming rooms will appear here." action={{ label: 'Schedule a meeting', to: '/dashboard?action=new' }} />
        )
      ) : data.past.length ? (
        <div className="table-card">
          <table className="table">
            <thead><tr><th>Meeting</th><th>Host</th><th>Started</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.past.map((meeting) => (
                <tr key={meeting.id}>
                  <td><div className="name-cell"><Link to={`/meetings/${meeting.id}`} style={{ color: '#0f766e', fontWeight: 700 }}>{meeting.title}</Link></div></td>
                  <td>{meeting.host_name}</td>
                  <td>{formatDateTime(meeting.start_at, timezone)}</td>
                  <td><span className="status-dot ended" />{meeting.status}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyInvite(meeting)}><Copy size={12} /> Link</button>{meeting.is_host && <Link className="btn btn-ghost btn-sm" to={`/meetings/${meeting.id}/intelligence`}><BrainCircuit size={12} /> Insights</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No past meetings" body="Meetings you host or join will stay here with attendance and recordings." />
      )}

      {scheduleOpen && <ScheduleDialog timezone={timezone} onClose={() => setScheduleOpen(false)} onCreated={(meeting) => { setScheduleOpen(false); navigate(`/meeting/${meeting.code}`); }} />}
    </AppShell>
  );
}

function ScheduleDialog({ timezone, onClose, onCreated }: { timezone: string; onClose: () => void; onCreated: (meeting: Meeting) => void }) {
  const toast = useToastStore();
  const [title, setTitle] = useState('Team meeting');
  const [startAt, setStartAt] = useState(defaultStart());
  const [duration, setDuration] = useState(45);
  const [passcode, setPasscode] = useState('');
  const [waitingRoom, setWaitingRoom] = useState(true);
  const [recording, setRecording] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!startAt) {
      setError('Choose a start time.');
      return;
    }
    setLoading(true);
    try {
      const local = new Date(startAt);
      const result = await api<{ meeting: Meeting }>('/meetings', {
        method: 'POST',
        body: {
          type: 'scheduled',
          title,
          start_at: local.toISOString(),
          duration_min: duration,
          timezone,
          passcode,
          waiting_room: waitingRoom,
          allow_recording: recording,
        },
      });
      toast.success('Meeting scheduled.');
      onCreated(result.meeting);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not schedule the meeting.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal title="Schedule a meeting" description="Set the room up now. You can change these details later." onClose={onClose}
      footer={<><button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button><button className="btn btn-primary" type="submit" form="schedule-form" disabled={loading}>{loading ? <span className="spinner dark" /> : 'Schedule meeting'}</button></>}>
      {error && <div className="auth-alert">{error}</div>}
      <form id="schedule-form" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="title">Meeting title</label>
          <input id="title" className="input" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={160} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="label" htmlFor="start">Start</label>
            <input id="start" className="input" type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} required />
          </div>
          <div className="field">
            <label className="label" htmlFor="duration">Duration (minutes)</label>
            <select id="duration" className="select" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
              {[15, 30, 45, 60, 90, 120].map((value) => <option key={value} value={value}>{value} min</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="passcode">Passcode (optional)</label>
            <input id="passcode" className="input" value={passcode} onChange={(event) => setPasscode(event.target.value)} placeholder="4–20 characters" maxLength={20} />
          </div>
          <div className="field">
            <label className="label">Timezone</label>
            <input className="input" value={timezone} readOnly style={{ opacity: 0.65 }} />
          </div>
        </div>
        <div className="check-row">
          <input id="waiting" type="checkbox" checked={waitingRoom} onChange={(event) => setWaitingRoom(event.target.checked)} />
          <label className="check-copy" htmlFor="waiting"><strong>Waiting room</strong><span>Guests wait until you admit them.</span></label>
        </div>
        <div className="check-row">
          <input id="record" type="checkbox" checked={recording} onChange={(event) => setRecording(event.target.checked)} />
          <label className="check-copy" htmlFor="record"><strong>Allow recording</strong><span>You can start recording from inside the room.</span></label>
        </div>
      </form>
    </Modal>
  );
}
