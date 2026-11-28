import { useEffect, useState } from 'react';
import { Camera, Check, Keyboard, LogOut, ShieldCheck, Upload, UserRound } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/EmptyState';
import { api, ApiError } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { User } from '../types';

const shortcuts = [
  ['Ctrl K', 'Open quick actions'],
  ['M', 'Mute or unmute microphone'],
  ['V', 'Turn camera on or off'],
  ['S', 'Start or stop screen share'],
  ['C', 'Open chat'],
  ['P', 'Open people panel'],
  ['H', 'Raise or lower hand'],
  ['W', 'Open whiteboard'],
  ['F', 'Toggle fullscreen'],
  ['Esc', 'Close panel or dialog'],
];

export function SettingsPage() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const toast = useToastStore();
  const [name, setName] = useState(user?.display_name || '');
  const [timezone, setTimezone] = useState(user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.display_name);
      setTimezone(user.timezone);
    }
  }, [user]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const data = await api<{ user: User }>('/users/me', { method: 'PATCH', body: { display_name: name, timezone } });
      setUser(data.user);
      toast.success('Profile updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(file: File | null) {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const data = await api<{ avatar_url: string }>('/users/me/avatar', { method: 'POST', formData: form });
      if (user) setUser({ ...user, avatar_url: data.avatar_url });
      toast.success('Profile photo updated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not upload the image.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <AppShell title="Settings">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, .8fr)', gap: 18 }}>
        <section className="card" style={{ padding: 24 }}>
          <div className="row" style={{ marginBottom: 20 }}>
            <Avatar name={user?.display_name || 'User'} url={user?.avatar_url} size="xl" />
            <div className="grow">
              <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>{user?.display_name}</h2>
              <div className="tiny muted">{user?.email}</div>
              <div className="row" style={{ marginTop: 8 }}>
                <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                  {uploading ? <span className="spinner" /> : <Camera size={13} />} Change photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void uploadAvatar(event.target.files?.[0] || null)} />
                </label>
              </div>
            </div>
          </div>
          <h3 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.07em', color: '#64748b', margin: '0 0 14px' }}>Profile</h3>
          {error && <div className="auth-alert">{error}</div>}
          <form onSubmit={save}>
            <div className="field">
              <label className="label" htmlFor="display-name">Display name</label>
              <input id="display-name" className="input" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} />
            </div>
            <div className="field">
              <label className="label" htmlFor="timezone">Timezone</label>
              <select id="timezone" className="select" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                {Intl.supportedValuesOf('timeZone').map((zone) => <option key={zone} value={zone}>{zone}</option>)}
              </select>
            </div>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? <span className="spinner dark" /> : <><Check size={15} /> Save changes</>}</button>
          </form>
          <div className="divider" />
          <h3 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '.07em', color: '#64748b', margin: '0 0 10px' }}>Account</h3>
          <div className="spread">
            <div className="row"><ShieldCheck size={16} color="#0f766e" /><span className="small">Role: <strong style={{ textTransform: 'capitalize' }}>{user?.role}</strong></span></div>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void logout()}><LogOut size={13} /> Sign out</button>
          </div>
        </section>

        <aside className="stack">
          <section className="card" style={{ padding: 20 }}>
            <div className="row" style={{ marginBottom: 10 }}><Keyboard size={17} color="#0f766e" /><h3 style={{ margin: 0, fontSize: 14 }}>Keyboard shortcuts</h3></div>
            <table className="table" style={{ fontSize: 12 }}>
              <tbody>
                {shortcuts.map(([key, label]) => (
                  <tr key={key}><td style={{ width: 60 }}><kbd>{key}</kbd></td><td>{label}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="card" style={{ padding: 20 }}>
            <div className="row" style={{ marginBottom: 8 }}><UserRound size={17} color="#0f766e" /><h3 style={{ margin: 0, fontSize: 14 }}>Meeting defaults</h3></div>
            <p className="small muted" style={{ lineHeight: 1.6, margin: 0 }}>New meetings use a waiting room and allow host recording by default. You can change these per meeting when scheduling.</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
