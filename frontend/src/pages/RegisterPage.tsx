import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { ApiError } from '../lib/api';
import { useAuthStore } from '../stores/auth';

export function RegisterPage() {
  const register = useAuthStore((state) => state.register);
  const user = useAuthStore((state) => state.user);
  const config = useAuthStore((state) => state.config);
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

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
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await register(displayName.trim(), email.trim(), password, timezone);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create your account.');
    } finally {
      setLoading(false);
    }
  }

  if (config && !config.allow_registration) {
    return (
      <AuthLayout title="Registration is closed." subtitle="Ask an administrator to create an account for you.">
        <Link className="btn btn-primary btn-block" to="/login">Back to sign in</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your space." subtitle="One account for instant rooms, scheduled meetings, and recordings.">
      {error && <div className="auth-alert">{error}</div>}
      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="name">Your name</label>
          <input id="name" className="input" required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Amelia Nuñez" autoFocus />
        </div>
        <div className="field">
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
        </div>
        <div className="form-grid">
          <div className="field">
            <label className="label" htmlFor="password">Password</label>
            <div className="input-wrap">
              <input id="password" className="input" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8+ characters" />
              <button type="button" className="input-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="confirm">Confirm</label>
            <input id="confirm" className="input" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Repeat password" />
          </div>
        </div>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={loading} style={{ marginTop: 6 }}>
          {loading ? <span className="spinner dark" /> : <>Create account <ArrowRight size={16} /></>}
        </button>
      </form>
      <p className="auth-alt">Already have an account? <Link to="/login">Sign in</Link></p>
    </AuthLayout>
  );
}
