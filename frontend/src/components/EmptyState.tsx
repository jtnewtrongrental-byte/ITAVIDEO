import { Link } from 'react-router-dom';
import { CalendarX2 } from 'lucide-react';

export function EmptyState({ title, body, action }: { title: string; body: string; action?: { label: string; to: string } }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><CalendarX2 size={22} /></div>
      <h4>{title}</h4>
      <p>{body}</p>
      {action && <Link className="btn btn-sm btn-soft" to={action.to}>{action.label}</Link>}
    </div>
  );
}

export function Avatar({ name, url, size = 'md', tone }: { name: string; url?: string | null; size?: 'sm' | 'md' | 'lg' | 'xl'; tone?: 'alt' | 'cool' }) {
  const label = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || '?';
  const cls = ['avatar', size === 'md' ? '' : size, tone || ''].filter(Boolean).join(' ');
  return (
    <span className={cls} title={name}>
      {url ? <img src={url} alt={name} /> : label}
    </span>
  );
}
