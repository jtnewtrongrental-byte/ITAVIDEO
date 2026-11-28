import { useEffect, useState } from 'react';
import { Download, Film, Play, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { api, ApiError } from '../lib/api';
import { copyText, formatBytes, formatDateTime, formatDuration } from '../lib/format';
import { useToastStore } from '../stores/toast';
import type { Recording } from '../types';

export function RecordingsPage() {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Recording | null>(null);
  const toast = useToastStore();

  async function load() {
    setLoading(true);
    try {
      const data = await api<{ recordings: Recording[] }>('/recordings');
      setRecordings(data.recordings);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not load recordings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function remove(recording: Recording) {
    if (!window.confirm(`Delete “${recording.meeting_title}”? This cannot be undone.`)) return;
    try {
      await api(`/recordings/${recording.id}`, { method: 'DELETE' });
      setRecordings((items) => items.filter((item) => item.id !== recording.id));
      toast.success('Recording deleted.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the recording.');
    }
  }

  return (
    <AppShell title="Recording library" actions={<button className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>Refresh</button>}>
      {loading ? (
        <div className="recordings-grid">{[0, 1].map((item) => <div key={item} className="recording-card" style={{ opacity: 0.4, height: 96 }} />)}</div>
      ) : recordings.length ? (
        <div className="recordings-grid">
          {recordings.map((recording) => (
            <article className="recording-card" key={recording.id}>
              <div className="recording-thumb"><Film size={22} /></div>
              <div style={{ minWidth: 0 }}>
                <h4>{recording.meeting_title}</h4>
                <div className="meta">{formatDateTime(recording.started_at)} · {formatBytes(recording.size)} · {formatDuration(recording.duration_sec)}</div>
                <div className="meta" style={{ marginTop: 3 }}>{recording.status === 'ready' ? 'Ready' : recording.status}</div>
              </div>
              <div className="actions">
                {recording.status === 'ready' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(recording)}><Play size={13} /> Play</button>}
                <a className="btn btn-ghost btn-sm" href={recording.download_url}><Download size={13} /></a>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => void remove(recording)}><Trash2 size={13} /></button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="No recordings yet" body="Start a recording from a meeting you host. When you stop, the recording appears here automatically." />
      )}

      {active && (
        <Modal title={active.meeting_title} description={`${formatDateTime(active.started_at)} · ${formatBytes(active.size)}`} onClose={() => setActive(null)} wide
          footer={<><button className="btn btn-ghost" onClick={() => void copyText(active.download_url).then((ok) => toast[ok ? 'success' : 'error'](ok ? 'Download link copied.' : 'Could not copy.'))}><Download size={14} /> Copy link</button><a className="btn btn-primary" href={active.download_url}><Download size={14} /> Download WebM</a></>}>
          <video controls style={{ width: '100%', borderRadius: 12, background: '#02060c' }} src={active.download_url} />
        </Modal>
      )}
    </AppShell>
  );
}
