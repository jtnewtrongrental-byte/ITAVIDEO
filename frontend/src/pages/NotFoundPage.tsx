import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Logo } from '../components/Logo';

export function NotFoundPage() {
  return (
    <div className="lobby-screen">
      <div className="lobby-card">
        <div className="empty-icon" style={{ margin: '0 auto 14px' }}><Compass size={24} /></div>
        <h2>That room went quiet.</h2>
        <p>The page you are looking for does not exist, or the meeting link has changed.</p>
        <div className="lobby-actions">
          <Link className="btn btn-primary" to="/">Back home</Link>
          <Link className="btn btn-ghost" to="/join">Join a meeting</Link>
        </div>
        <div style={{ marginTop: 24 }}><Logo /></div>
      </div>
    </div>
  );
}
