import { LogOut, LayoutDashboard, Shield, Video, Settings, HardDrive, HelpCircle, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { Avatar } from './EmptyState';

interface ShellProps {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}

const nav = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/recordings', label: 'Recordings', icon: HardDrive },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ title, children, actions }: ShellProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/dashboard" className="logo"><span className="logo-mark">IT</span><span>ITA Meet<small>meet smarter</small></span></NavLink>
        <div className="nav-section">Workspace</div>
        {nav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon size={16} />
              {item.label}
            </NavLink>
          );
        })}
        <button type="button" className="nav-item" onClick={() => navigate('/join')} style={{ border: 0, background: 'transparent', width: '100%', textAlign: 'left' }}>
          <Video size={16} /> Join a meeting
        </button>
        {user?.role === 'admin' && (
          <>
            <div className="nav-section">Administration</div>
            <NavLink to="/admin" className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Shield size={16} /> Admin console
            </NavLink>
          </>
        )}
        <div className="sidebar-footer">
          <NavLink to="/settings" className="sidebar-user">
            <Avatar name={user?.display_name || 'User'} url={user?.avatar_url} size="sm" />
            <span className="who">
              <strong>{user?.display_name || 'Your account'}</strong>
              <span>{user?.email || ''}</span>
            </span>
          </NavLink>
          <div className="row" style={{ padding: '4px 8px 0' }}>
            <button type="button" className="nav-item" style={{ padding: '7px 8px', fontSize: 11 }} onClick={() => navigate('/settings')}>
              <HelpCircle size={14} /> Help & shortcuts
            </button>
            <button type="button" className="nav-item" style={{ padding: '7px 8px', fontSize: 11, marginLeft: 'auto' }} onClick={() => void logout()} title="Sign out">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>
      <main className="app-main">
        <header className="topbar">
          <h1>{title}</h1>
          <div className="topbar-actions">
            <button type="button" className="command-trigger" onClick={() => window.dispatchEvent(new Event('itameet:command'))} aria-label="Open quick actions">
              <Search size={14} /><span>Quick actions</span><kbd>Ctrl K</kbd>
            </button>
            {actions}
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
