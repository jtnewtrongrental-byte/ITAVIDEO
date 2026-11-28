import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { api, ApiError } from '../lib/api';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, password } });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset the password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Choose a new password." subtitle="Your reset link is valid for one hour.">
      {!token && <div className="auth-alert">This reset link is missing its token. Request a new link.</div>}
      {error && <div className="auth-alert">{error}</div>}
      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="new-password">New password</label>
          <input id="new-password" className="input" type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
        </div>
        <div className="field">
          <label className="label" htmlFor="confirm-password">Confirm password</label>
          <input id="confirm-password" className="input" type="password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
        </div>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={loading || !token}>
          {loading ? <span className="spinner dark" /> : 'Update password'}
        </button>
      </form>
      <p className="auth-alt"><Link to="/login">Back to sign in</Link></p>
    </AuthLayout>
  );
}
