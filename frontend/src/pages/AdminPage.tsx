import { useEffect, useMemo, useState } from 'react';
import {
  Activity, CalendarDays, Check, Copy, Database, HardDrive, KeyRound, RefreshCw,
  Search, ShieldCheck, Square, Users, Video,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { api, ApiError } from '../lib/api';
import { copyText, formatBytes, formatDateTime } from '../lib/format';
import { useToastStore } from '../stores/toast';
import { useAuthStore } from '../stores/auth';
import type { Recording } from '../types';

type Tab = 'overview' | 'users' | 'meetings' | 'recordings' | 'settings' | 'audit' | 'outbox';

interface AdminOverview {
  counts: {
    users: number; active_users: number; meetings: number; live_meetings: number;
    recordings: number; recording_bytes: number; meeting_minutes: number;
  };
  series: Array<{ day: string; meetings: number; participants: number }>;
  live: { rooms: Array<{ name: string; meeting_id: number | null; num_participants: number }>; available: boolean };
  settings: AdminSettings;
}

interface AdminSettings {
  site_name: string;
  site_tagline: string;
  brand_primary: string;
  brand_accent: string;
  allow_registration: boolean;
  default_waiting_room: boolean;
  default_max_participants: number;
  recording_enabled: boolean;
  retention_days: number;
  mail_driver: string;
  features: Record<string, boolean>;
}

interface AdminUser {
  id: number; email: string; display_name: string; role: 'user' | 'admin'; status: 'active' | 'disabled';
  timezone: string; created_at: string; last_login_at: string | null;
}

interface AdminMeeting {
  id: number; code: string; title: string; status: string; type: string; start_at: string | null;
  ended_at: string | null; created_at: string; host_name: string; participants: number;
}

interface AuditRow {
  id: number; action: string; target_type: string | null; target_id: number | null; meta_json: string | null;
  created_at: string; actor: string | null;
}

interface OutboxRow {
  id: number; to_email: string; subject: string; status: string; created_at: string; sent_at: string | null;
}

const tabs: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'meetings', label: 'Meetings', icon: CalendarDays },
  { id: 'recordings', label: 'Recordings', icon: HardDrive },
  { id: 'settings', label: 'Settings', icon: ShieldCheck },
  { id: 'audit', label: 'Audit log', icon: Database },
  { id: 'outbox', label: 'Mail outbox', icon: KeyRound },
];

export function AdminPage() {
  const toast = useToastStore();
  const setConfig = useAuthStore((state) => state.setConfig);
  const config = useAuthStore((state) => state.config);
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [meetings, setMeetings] = useState<AdminMeeting[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [resetUrl, setResetUrl] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadOverview() {
    setLoading(true);
    try {
      const data = await api<AdminOverview>('/admin/overview');
      setOverview(data);
      setSettings(data.settings);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load the admin overview.');
    } finally {
      setLoading(false);
    }
  }

  async function loadUsers(query = userQuery) {
    try {
      const data = await api<{ users: AdminUser[] }>(`/admin/users?q=${encodeURIComponent(query)}`);
      setUsers(data.users);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load users.');
    }
  }

  async function loadMeetings() {
    try { setMeetings((await api<{ meetings: AdminMeeting[] }>('/admin/meetings')).meetings); }
    catch (err) { toast.error(err instanceof ApiError ? err.message : 'Could not load meetings.'); }
  }

  async function loadRecordings() {
    try { setRecordings((await api<{ recordings: Recording[] }>('/recordings')).recordings); }
    catch (err) { toast.error(err instanceof ApiError ? err.message : 'Could not load recordings.'); }
  }

  async function loadAudit() {
    try { setAudit((await api<{ audit: AuditRow[] }>('/admin/audit')).audit); }
    catch (err) { toast.error(err instanceof ApiError ? err.message : 'Could not load the audit log.'); }
  }

  async function loadOutbox() {
    try { setOutbox((await api<{ outbox: OutboxRow[] }>('/admin/outbox')).outbox); }
    catch (err) { toast.error(err instanceof ApiError ? err.message : 'Could not load the outbox.'); }
  }

  useEffect(() => { void loadOverview(); }, []);
  useEffect(() => {
    if (tab === 'users') void loadUsers('');
    if (tab === 'meetings') void loadMeetings();
    if (tab === 'recordings') void loadRecordings();
    if (tab === 'audit') void loadAudit();
    if (tab === 'outbox') void loadOutbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function updateUser(user: AdminUser, patch: Partial<Pick<AdminUser, 'role' | 'status'>>) {
    try {
      await api(`/admin/users/${user.id}`, { method: 'PATCH', body: patch });
      await loadUsers();
      toast.success('User updated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update the user.');
    }
  }

  async function resetPassword(user: AdminUser) {
    try {
      const data = await api<{ reset_url: string }>(`/admin/users/${user.id}/reset-password`, { method: 'POST' });
      setResetUrl(data.reset_url);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create a reset link.');
    }
  }

  async function forceEnd(meeting: AdminMeeting) {
    if (!window.confirm(`End “${meeting.title}” for everyone?`)) return;
    try {
      await api(`/admin/meetings/${meeting.id}/end`, { method: 'POST' });
      await loadMeetings();
      await loadOverview();
      toast.success('Meeting ended.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not end the meeting.');
    }
  }

  async function saveSettings(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) return;
    try {
      const data = await api<{ settings: AdminSettings }>('/admin/settings', { method: 'PATCH', body: settings });
      setSettings(data.settings);
      if (config) {
        setConfig({ ...config, site_name: data.settings.site_name, site_tagline: data.settings.site_tagline, brand_primary: data.settings.brand_primary, brand_accent: data.settings.brand_accent });
      }
      toast.success('Settings saved. Reload to see the new branding everywhere.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save settings.');
    }
  }

  const maxSeries = useMemo(() => Math.max(1, ...(overview?.series || []).map((item) => Math.max(item.meetings, item.participants))), [overview]);

  return (
    <AppShell title="Admin console" actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadOverview()}><RefreshCw size={13} /> Refresh</button>}>
      <div className="tabs">
        {tabs.map((item) => {
          const Icon = item.icon;
          return <button key={item.id} type="button" className={`tab${tab === item.id ? ' active' : ''}`} onClick={() => setTab(item.id)}><Icon size={13} style={{ verticalAlign: -2, marginRight: 5 }} />{item.label}</button>;
        })}
      </div>

      {tab === 'overview' && (
        <>
          {loading && !overview ? <div className="empty-state">Loading overview…</div> : overview && (
            <>
              <div className="stats-row">
                <div className="stat-card"><span>Active users</span><strong>{overview.counts.active_users}</strong><small>of {overview.counts.users}</small></div>
                <div className="stat-card"><span>Meetings</span><strong>{overview.counts.meetings}</strong><small>{overview.counts.live_meetings} live</small></div>
                <div className="stat-card"><span>Meeting minutes</span><strong>{overview.counts.meeting_minutes.toLocaleString()}</strong><small>all time</small></div>
                <div className="stat-card"><span>Storage</span><strong>{formatBytes(overview.counts.recording_bytes)}</strong><small>{overview.counts.recordings} recordings</small></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, .6fr)', gap: 16 }}>
                <section className="card" style={{ padding: 22 }}>
                  <div className="spread" style={{ marginBottom: 16 }}><h3 style={{ margin: 0, fontSize: 15 }}>Last 14 days</h3><span className="tiny muted">meetings / participants</span></div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 190, borderBottom: '1px solid #e7eef5', paddingBottom: 8 }}>
                    {overview.series.map((day) => (
                      <div key={day.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                        <div style={{ width: '100%', display: 'flex', gap: 2, alignItems: 'flex-end', height: '100%' }}>
                          <div title={`${day.meetings} meetings`} style={{ flex: 1, height: `${Math.max(3, (day.meetings / maxSeries) * 100)}%`, background: '#14b8a6', borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                          <div title={`${day.participants} joins`} style={{ flex: 1, height: `${Math.max(3, (day.participants / maxSeries) * 100)}%`, background: '#cbd5e1', borderRadius: '4px 4px 0 0', minHeight: 3 }} />
                        </div>
                        <span className="tiny muted" style={{ fontSize: 8.5, whiteSpace: 'nowrap' }}>{day.day.slice(5)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="row" style={{ marginTop: 12, gap: 16 }}><span className="tiny muted"><span style={{ display: 'inline-block', width: 8, height: 8, background: '#14b8a6', borderRadius: 2, marginRight: 5 }} />Meetings</span><span className="tiny muted"><span style={{ display: 'inline-block', width: 8, height: 8, background: '#cbd5e1', borderRadius: 2, marginRight: 5 }} />Participant joins</span></div>
                </section>
                <section className="card" style={{ padding: 22 }}>
                  <div className="spread" style={{ marginBottom: 12 }}><h3 style={{ margin: 0, fontSize: 15 }}>Live rooms</h3><span className={`badge ${overview.live.available ? 'badge-success' : 'badge-warning'}`}>{overview.live.available ? 'connected' : 'unavailable'}</span></div>
                  {overview.live.rooms.length === 0 ? <p className="small muted" style={{ lineHeight: 1.6 }}>No active rooms right now.</p> : overview.live.rooms.map((room) => (
                    <div className="hero-stat" key={room.name}><span className="mono" style={{ fontSize: 10 }}>{room.name}</span><strong>{room.num_participants}</strong></div>
                  ))}
                  <p className="tiny muted" style={{ lineHeight: 1.55, marginTop: 14 }}>Live counts come from the LiveKit server and update on refresh.</p>
                </section>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'users' && (
        <section className="card" style={{ padding: 20 }}>
          <div className="spread" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
            <form className="row" onSubmit={(event) => { event.preventDefault(); void loadUsers(userQuery); }} style={{ flex: 1 }}>
              <div className="input-wrap" style={{ flex: 1 }}><input className="input" value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search by name or email" /><Search size={15} className="input-action" /></div>
              <button className="btn btn-soft btn-sm" type="submit">Search</button>
            </form>
            <span className="tiny muted">{users.length} users</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last login</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td><div className="name-cell"><span className="avatar sm">{user.display_name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('')}</span><span><strong style={{ display: 'block' }}>{user.display_name}</strong><span className="tiny muted">{user.email}</span></span></div></td>
                    <td><select className="select" style={{ minHeight: 32, padding: '5px 28px 5px 8px', fontSize: 12 }} value={user.role} onChange={(event) => void updateUser(user, { role: event.target.value as AdminUser['role'] })}><option value="user">User</option><option value="admin">Admin</option></select></td>
                    <td><span className={`badge ${user.status === 'active' ? 'badge-success' : 'badge-warning'}`}>{user.status}</span></td>
                    <td className="tiny muted">{user.last_login_at ? formatDateTime(user.last_login_at) : 'Never'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => void updateUser(user, { status: user.status === 'active' ? 'disabled' : 'active' })}>{user.status === 'active' ? 'Disable' : 'Enable'}</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void resetPassword(user)}><KeyRound size={12} /> Reset</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'meetings' && (
        <section className="table-card">
          <table className="table">
            <thead><tr><th>Meeting</th><th>Host</th><th>Status</th><th>Created</th><th>People</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {meetings.map((meeting) => (
                <tr key={meeting.id}>
                  <td><div className="name-cell"><span><strong style={{ display: 'block' }}>{meeting.title}</strong><span className="tiny muted mono">{meeting.code}</span></span></div></td>
                  <td>{meeting.host_name}</td>
                  <td><span className={`badge ${meeting.status === 'live' ? 'badge-live' : meeting.status === 'ended' ? 'badge-muted' : ''}`}>{meeting.status}</span></td>
                  <td className="tiny muted">{formatDateTime(meeting.created_at)}</td>
                  <td>{meeting.participants}</td>
                  <td style={{ textAlign: 'right' }}>{meeting.status === 'live' && <button className="btn btn-danger btn-sm" onClick={() => void forceEnd(meeting)}><Square size={11} /> End</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'recordings' && (
        <section className="table-card">
          <table className="table">
            <thead><tr><th>Recording</th><th>Host</th><th>Size</th><th>Duration</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {recordings.map((recording) => (
                <tr key={recording.id}>
                  <td><div className="name-cell"><span><strong style={{ display: 'block' }}>{recording.meeting_title}</strong><span className="tiny muted">{formatDateTime(recording.started_at)}</span></span></div></td>
                  <td>{recording.host_name}</td>
                  <td>{formatBytes(recording.size)}</td>
                  <td>{Math.floor(recording.duration_sec / 60)}:{String(recording.duration_sec % 60).padStart(2, '0')}</td>
                  <td><span className={`badge ${recording.status === 'ready' ? 'badge-success' : 'badge-warning'}`}>{recording.status}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <a className="btn btn-ghost btn-sm" href={recording.download_url}>Download</a>
                    <button className="btn btn-danger btn-sm" onClick={async () => { if (!window.confirm('Delete this recording?')) return; try { await api(`/recordings/${recording.id}`, { method: 'DELETE' }); await loadRecordings(); toast.success('Recording deleted.'); } catch (err) { toast.error(err instanceof ApiError ? err.message : 'Could not delete.'); } }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'settings' && settings && (
        <form onSubmit={saveSettings} className="card" style={{ padding: 24, maxWidth: 820 }}>
          <div className="form-grid">
            <div className="field"><label className="label">Site name</label><input className="input" value={settings.site_name} onChange={(event) => setSettings({ ...settings, site_name: event.target.value })} /></div>
            <div className="field"><label className="label">Tagline</label><input className="input" value={settings.site_tagline} onChange={(event) => setSettings({ ...settings, site_tagline: event.target.value })} /></div>
            <div className="field"><label className="label">Brand color</label><input className="input" type="color" value={settings.brand_primary} onChange={(event) => setSettings({ ...settings, brand_primary: event.target.value })} style={{ padding: 5, height: 44 }} /></div>
            <div className="field"><label className="label">Accent color</label><input className="input" type="color" value={settings.brand_accent} onChange={(event) => setSettings({ ...settings, brand_accent: event.target.value })} style={{ padding: 5, height: 44 }} /></div>
            <div className="field"><label className="label">Retention (days)</label><input className="input" type="number" min={1} max={3650} value={settings.retention_days} onChange={(event) => setSettings({ ...settings, retention_days: Number(event.target.value) })} /></div>
            <div className="field"><label className="label">Default max participants</label><input className="input" type="number" min={2} max={100} value={settings.default_max_participants} onChange={(event) => setSettings({ ...settings, default_max_participants: Number(event.target.value) })} /></div>
          </div>
          <div className="check-row"><input id="allow-reg" type="checkbox" checked={settings.allow_registration} onChange={(event) => setSettings({ ...settings, allow_registration: event.target.checked })} /><label className="check-copy" htmlFor="allow-reg"><strong>Allow registration</strong><span>New accounts can sign up from the landing page.</span></label></div>
          <div className="check-row"><input id="default-waiting" type="checkbox" checked={settings.default_waiting_room} onChange={(event) => setSettings({ ...settings, default_waiting_room: event.target.checked })} /><label className="check-copy" htmlFor="default-waiting"><strong>Waiting room by default</strong><span>New meetings start with host approval.</span></label></div>
          <div className="check-row"><input id="recording-enabled" type="checkbox" checked={settings.recording_enabled} onChange={(event) => setSettings({ ...settings, recording_enabled: event.target.checked })} /><label className="check-copy" htmlFor="recording-enabled"><strong>Recording enabled</strong><span>Hosts can record meetings from the room.</span></label></div>
          <div className="divider" />
          <h3 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.07em', color: '#64748b', margin: '0 0 8px' }}>Feature flags</h3>
          <div className="form-grid">
            {Object.entries(settings.features).map(([key, value]) => (
              <label key={key} className="check-row" style={{ textTransform: 'capitalize' }}>
                <input type="checkbox" checked={value} onChange={(event) => setSettings({ ...settings, features: { ...settings.features, [key]: event.target.checked } })} />
                <span className="check-copy"><strong>{key === 'qa' ? 'Q&A' : key.charAt(0).toUpperCase() + key.slice(1)}</strong><span>{value ? 'Enabled' : 'Disabled'} for new rooms.</span></span>
              </label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" type="submit"><Check size={15} /> Save settings</button>
            <span className="tiny muted">Some branding changes apply after a page refresh.</span>
          </div>
        </form>
      )}

      {tab === 'audit' && (
        <section className="table-card">
          <table className="table">
            <thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>When</th></tr></thead>
            <tbody>{audit.map((row) => <tr key={row.id}><td><strong>{row.action}</strong></td><td>{row.actor || 'System'}</td><td className="tiny muted">{row.target_type || '—'}{row.target_id ? ` #${row.target_id}` : ''}</td><td className="tiny muted">{formatDateTime(row.created_at)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {tab === 'outbox' && (
        <section className="table-card">
          <table className="table">
            <thead><tr><th>To</th><th>Subject</th><th>Status</th><th>Queued</th></tr></thead>
            <tbody>{outbox.map((row) => <tr key={row.id}><td>{row.to_email}</td><td>{row.subject}</td><td><span className={`badge ${row.status === 'sent' ? 'badge-success' : ''}`}>{row.status}</span></td><td className="tiny muted">{formatDateTime(row.created_at)}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {resetUrl && (
        <Modal title="Password reset link" description="Share this one-time link with the user. It expires in one hour." onClose={() => setResetUrl('')} footer={<><button className="btn btn-ghost" onClick={() => setResetUrl('')}>Close</button><button className="btn btn-primary" onClick={() => void copyText(resetUrl).then((ok) => toast[ok ? 'success' : 'error'](ok ? 'Link copied.' : 'Could not copy.'))}><Copy size={14} /> Copy link</button></>}>
          <div className="security-item" style={{ wordBreak: 'break-all', alignItems: 'flex-start' }}><KeyRound size={16} /> <span>{resetUrl}</span></div>
        </Modal>
      )}
    </AppShell>
  );
}
