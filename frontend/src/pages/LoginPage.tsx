import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { ApiError } from '../lib/api';
import { useAuthStore } from '../stores/auth';

export function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) navigate(params.get('next') || '/dashboard', { replace: true });
  }, [user, navigate, params]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate(params.get('next') || '/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Welcome back." subtitle="Sign in to your meetings, recordings, and workspace.">
      {error && <div className="auth-alert">{error}</div>}
      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoFocus />
        </div>
        <div className="field">
          <label className="label" htmlFor="password">Password</label>
          <div className="input-wrap">
            <input id="password" className="input" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" />
            <button type="button" className="input-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <div className="spread" style={{ marginBottom: 18 }}>
          <span className="tiny muted">Use your workspace account</span>
          <Link to="/forgot-password" className="tiny" style={{ color: '#0f766e', fontWeight: 750 }}>Forgot password?</Link>
        </div>
        <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={loading}>
          {loading ? <span className="spinner dark" /> : <>Sign in <ArrowRight size={16} /></>}
        </button>
      </form>
      <p className="auth-alt">New to ITA Meet? <Link to="/register">Create an account</Link></p>
    </AuthLayout>
  );
}
