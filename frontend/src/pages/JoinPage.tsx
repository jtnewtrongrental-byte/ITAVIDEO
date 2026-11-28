import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, KeyRound, Video } from 'lucide-react';
import { Logo } from '../components/Logo';
import { meetingCode } from '../lib/format';
import { useAuthStore } from '../stores/auth';

export function JoinPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const normalized = meetingCode(code);
    if (normalized.length < 6) {
      setError('Enter the meeting code or paste the full link.');
      return;
    }
    navigate(`/meeting/${normalized}`);
  }

  return (
    <div className="prejoin-page">
      <div className="prejoin-nav">
        <Logo />
        <div className="row">
          {user ? <Link className="btn btn-ghost btn-sm" to="/dashboard">Dashboard</Link> : <Link className="btn btn-ghost btn-sm" to="/login">Sign in</Link>}
        </div>
      </div>
      <div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '20px 20px 80px' }}>
        <div className="prejoin-card" style={{ width: 'min(480px, 100%)', padding: 28 }}>
          <div className="feature-icon"><KeyRound size={20} /></div>
          <h2 style={{ fontSize: 26, letterSpacing: '-0.04em', margin: '0 0 8px' }}>Join a meeting</h2>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6, margin: '0 0 22px' }}>Enter the ten-character code from your invite, or paste the meeting link.</p>
          <form onSubmit={submit}>
            <div className="field">
              <label className="label" htmlFor="code">Meeting code</label>
              <input
                id="code"
                className="input mono"
                value={code}
                onChange={(event) => { setCode(event.target.value.toUpperCase()); setError(''); }}
                placeholder="ABCD2EFG34"
                autoFocus
                style={{ letterSpacing: '0.12em', fontSize: 18, textAlign: 'center', textTransform: 'uppercase' }}
              />
              {error && <p className="error-text">{error}</p>}
            </div>
            <button className="btn btn-primary btn-lg btn-block" type="submit"><Video size={17} /> Continue <ArrowRight size={16} /></button>
          </form>
          <p className="prejoin-note">Your camera and microphone are only requested inside the meeting lobby.</p>
        </div>
      </div>
    </div>
  );
}
