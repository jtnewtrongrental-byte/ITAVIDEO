import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { api, ApiError } from '../lib/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [debugUrl, setDebugUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api<{ message: string; debug_reset_url?: string | null }>('/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setMessage(data.message);
      if (data.debug_reset_url) setDebugUrl(data.debug_reset_url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not queue a reset link.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Reset your password." subtitle="We will queue a secure reset link for your account.">
      {error && <div className="auth-alert">{error}</div>}
      {message ? (
        <div className="stack">
          <div className="security-item" style={{ alignItems: 'flex-start' }}><MailCheck size={17} /><span>{message}</span></div>
          {debugUrl && (
            <div className="security-item" style={{ alignItems: 'flex-start', wordBreak: 'break-all' }}>
              <span>Local development link: <a href={debugUrl} style={{ color: '#0f766e' }}>{debugUrl}</a></span>
            </div>
          )}
          <Link className="btn btn-primary btn-block" to="/login">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <div className="field">
            <label className="label" htmlFor="email">Email</label>
            <input id="email" className="input" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoFocus />
          </div>
          <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={loading}>
            {loading ? <span className="spinner dark" /> : 'Send reset link'}
          </button>
          <p className="auth-alt"><Link to="/login">Back to sign in</Link></p>
        </form>
      )}
    </AuthLayout>
  );
}
