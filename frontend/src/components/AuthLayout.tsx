import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, Video } from 'lucide-react';
import { Logo } from './Logo';

export function AuthLayout({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  return (
    <div className="auth-page">
      <section className="auth-brand">
        <Logo />
        <div className="auth-brand-copy">
          <span className="eyebrow"><Video size={12} /> built for real conversations</span>
          <h1>Meetings that feel like being in the room.</h1>
          <p>HD video, a waiting room that respects your time, and collaboration that stays out of the way. Welcome to ITA Meet.</p>
          <div className="auth-proof">
            <span><CheckCircle2 size={14} /> No downloads</span>
            <span><ShieldCheck size={14} /> Host-controlled</span>
            <span><Video size={14} /> Works in browser</span>
          </div>
        </div>
        <div className="tiny muted">Self-hosted meeting infrastructure · ITA Meet</div>
      </section>
      <section className="auth-side">
        <div className="auth-card">
          <div className="auth-toplink">
            <Link to="/">← Back home</Link>
            <span className="tiny muted">Secure sign in</span>
          </div>
          <h2>{title}</h2>
          <p className="sub">{subtitle}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
