import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Camera, Mic, Mic2, ShieldCheck, Speaker, Users, Video, Volume2 } from 'lucide-react';
import { Avatar } from '../components/EmptyState';
import { api, ApiError } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useAuthStore } from '../stores/auth';
import { useMediaPreview, type MediaPreferences } from '../hooks/useMediaPreview';
import type { Meeting, ParticipantStatus } from '../types';

export interface JoinOutcome {
  status: ParticipantStatus;
  prefs: MediaPreferences;
}

export function PrejoinPage({ meeting, onJoined }: { meeting: Meeting; onJoined: (outcome: JoinOutcome) => void }) {
  const user = useAuthStore((state) => state.user);
  const { prefs, devices, error, micLevel, starting, videoRef, update, testSpeaker, retry } = useMediaPreview();
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [passcode, setPasscode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  const cameras = devices.filter((device) => device.kind === 'videoinput');
  const microphones = devices.filter((device) => device.kind === 'audioinput');
  const speakers = devices.filter((device) => device.kind === 'audiooutput');

  async function join(event: React.FormEvent) {
    event.preventDefault();
    setJoinError('');
    if (!user && displayName.trim().length < 2) {
      setJoinError('Enter your name so people know who you are.');
      return;
    }
    if (meeting.require_auth && !user) {
      setJoinError('The host requires a signed-in account for this meeting.');
      return;
    }
    setJoining(true);
    try {
      const result = await api<{ status: ParticipantStatus }>('/meetings/join', {
        method: 'POST',
        body: {
          code: meeting.code,
          display_name: displayName.trim(),
          passcode: passcode.trim(),
        },
      });
      onJoined({ status: result.status, prefs });
    } catch (err) {
      setJoinError(err instanceof ApiError ? err.message : 'Could not join this meeting.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="prejoin-page">
      <div className="prejoin-nav">
        <Link to="/" className="logo"><span className="logo-mark">IT</span><span>ITA Meet<small>preflight check</small></span></Link>
        <div className="row">
          {user ? <span className="chip"><Avatar name={user.display_name} url={user.avatar_url} size="sm" /> {user.display_name}</span> : <Link to={`/login?next=${encodeURIComponent(`/meeting/${meeting.code}`)}`} className="btn btn-ghost btn-sm">Sign in</Link>}
        </div>
      </div>

      <div className="prejoin-body">
        <section>
          <div className="preview-stage">
            <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview" />
            {(!prefs.camOn || error) && (
              <div className="preview-off">
                <Avatar name={displayName || user?.display_name || 'Guest'} size="xl" />
              </div>
            )}
            <div className="preview-top">
              <span className="badge"><ShieldCheck size={11} /> {meeting.waiting_room ? 'Waiting room on' : 'Direct entry'}</span>
              <span className="badge">{starting ? 'Checking devices…' : 'Preview'}</span>
            </div>
            <div className="preview-bottom">
              <span className="preview-name">{displayName || user?.display_name || 'Your name'}</span>
              <div className="preview-controls">
                <button type="button" className={`preview-control${prefs.micOn ? '' : ' off'}`} onClick={() => update({ micOn: !prefs.micOn })} aria-label={prefs.micOn ? 'Mute microphone' : 'Unmute microphone'}>{prefs.micOn ? <Mic size={18} /> : <Mic2 size={18} />}</button>
                <button type="button" className={`preview-control${prefs.camOn ? '' : ' off'}`} onClick={() => update({ camOn: !prefs.camOn })} aria-label={prefs.camOn ? 'Turn camera off' : 'Turn camera on'}>{prefs.camOn ? <Video size={18} /> : <Camera size={18} />}</button>
              </div>
            </div>
          </div>
          {error && <div className="prejoin-error" style={{ marginTop: 10 }}>{error} <button type="button" className="btn btn-ghost btn-sm" onClick={retry} style={{ marginLeft: 8 }}>Retry</button></div>}
          <div className="prejoin-card" style={{ marginTop: 14 }}>
            <h3>Before you join</h3>
            <div className="device-row">
              <label htmlFor="camera">Camera</label>
              <select id="camera" className="select" value={prefs.cameraId} onChange={(event) => update({ cameraId: event.target.value }, true)} disabled={!cameras.length}>
                <option value="">Default camera</option>
                {cameras.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
              </select>
            </div>
            <div className="device-row">
              <label htmlFor="microphone">Microphone</label>
              <select id="microphone" className="select" value={prefs.microphoneId} onChange={(event) => update({ microphoneId: event.target.value }, true)} disabled={!microphones.length}>
                <option value="">Default microphone</option>
                {microphones.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
              </select>
              <div className="mic-meter" aria-label="Microphone level"><i style={{ width: `${prefs.micOn ? micLevel : 0}%` }} /></div>
            </div>
            {speakers.length > 0 && (
              <div className="device-row">
                <label htmlFor="speaker">Speaker</label>
                <select id="speaker" className="select" value={prefs.speakerId} onChange={(event) => update({ speakerId: event.target.value })}>
                  <option value="">Default speaker</option>
                  {speakers.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}
                </select>
              </div>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={testSpeaker}><Volume2 size={14} /> Test speaker <Speaker size={13} /></button>
          </div>
        </section>

        <aside className="prejoin-side">
          <div className="prejoin-card join-summary">
            <div className="host-line">{meeting.host_name} is hosting</div>
            <h2>{meeting.title}</h2>
            <p>
              {meeting.status === 'live' ? 'The room is live now.' : meeting.start_at ? `Scheduled for ${formatDateTime(meeting.start_at, meeting.timezone)}.` : 'Ready when the host starts.'}
              {meeting.waiting_room ? ' You will wait until the host admits you.' : ' You can join directly.'}
            </p>
            <div className="row" style={{ justifyContent: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
              <span className="chip"><Users size={12} /> up to {meeting.max_participants}</span>
              {meeting.has_passcode && <span className="chip"><ShieldCheck size={12} /> passcode</span>}
            </div>
            <form onSubmit={join}>
              {!user && (
                <div className="field" style={{ textAlign: 'left' }}>
                  <label className="label" htmlFor="display-name">Your name</label>
                  <input id="display-name" className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="How should we call you?" maxLength={80} required />
                </div>
              )}
              {meeting.has_passcode && (
                <div className="field" style={{ textAlign: 'left' }}>
                  <label className="label" htmlFor="passcode">Passcode</label>
                  <input id="passcode" className="input" value={passcode} onChange={(event) => setPasscode(event.target.value)} placeholder="Enter the meeting passcode" autoComplete="off" />
                </div>
              )}
              {joinError && <div className="prejoin-error" style={{ textAlign: 'left', marginBottom: 12 }}>{joinError}</div>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={joining || starting}>
                {joining ? <span className="spinner dark" /> : <>{meeting.waiting_room ? 'Ask to join' : 'Join meeting'} <ArrowRight size={16} /></>}
              </button>
            </form>
            <p className="prejoin-note">By joining you agree to be respectful. The host may record this meeting.</p>
          </div>
          <div className="prejoin-card">
            <h3>Need an account?</h3>
            <p className="small muted" style={{ lineHeight: 1.6, margin: '0 0 10px' }}>Sign in to host meetings, keep recordings, and see attendance reports.</p>
            <Link className="btn btn-ghost btn-sm btn-block" to={`/login?next=${encodeURIComponent(`/meeting/${meeting.code}`)}`}>Sign in or create an account</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
