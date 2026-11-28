import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrainCircuit, CalendarPlus, CornerDownLeft, HardDrive, LayoutDashboard, Plus, Search, Settings, Shield, Video } from 'lucide-react';
import { api } from '../lib/api';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { MeetingListItem } from '../types';

interface CommandAction {
  id: string;
  label: string;
  hint: string;
  icon: typeof Search;
  run: () => void | Promise<void>;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const toast = useToastStore.getState();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<MeetingListItem[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    }
    function custom() { setOpen(true); }
    window.addEventListener('keydown', keydown);
    window.addEventListener('itameet:command', custom);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('itameet:command', custom);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
    api<{ upcoming: MeetingListItem[]; past: MeetingListItem[] }>('/meetings')
      .then((data) => setRecent([...data.upcoming, ...data.past].slice(0, 5)))
      .catch(() => setRecent([]));
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [
      { id: 'home', label: 'Go to dashboard', hint: 'Home', icon: LayoutDashboard, run: () => navigate('/dashboard') },
      {
        id: 'new',
        label: 'Start an instant meeting',
        hint: 'New room',
        icon: Plus,
        run: async () => {
          try {
            const result = await api<{ meeting: { code: string } }>('/meetings', { method: 'POST', body: { type: 'instant', title: `${user?.display_name?.split(' ')[0] || 'Quick'}'s meeting`, waiting_room: true } });
            navigate(`/meeting/${result.meeting.code}`);
          } catch {
            toast.error('Could not start a meeting. Try the dashboard.');
          }
        },
      },
      { id: 'join', label: 'Join with a code', hint: 'Join', icon: Video, run: () => navigate('/join') },
      { id: 'recordings', label: 'Open recordings', hint: 'Library', icon: HardDrive, run: () => navigate('/recordings') },
      { id: 'settings', label: 'Open settings', hint: 'Profile', icon: Settings, run: () => navigate('/settings') },
    ];
    if (user?.role === 'admin') {
      list.push({ id: 'admin', label: 'Open admin console', hint: 'Admin', icon: Shield, run: () => navigate('/admin') });
    }
    const latestHostMeeting = recent.find((meeting) => meeting.is_host);
    if (latestHostMeeting) {
      list.push({ id: 'intel', label: 'Open latest meeting intelligence', hint: 'Insights', icon: BrainCircuit, run: () => navigate(`/meetings/${latestHostMeeting.id}/intelligence`) });
    }
    return list;
  }, [navigate, recent, toast, user?.display_name, user?.role]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const actionMatches = actions.filter((action) => !term || `${action.label} ${action.hint}`.toLowerCase().includes(term));
    const meetingMatches = recent
      .filter((meeting) => !term || meeting.title.toLowerCase().includes(term))
      .map<CommandAction>((meeting) => ({
        id: `meeting-${meeting.id}`,
        label: meeting.title,
        hint: meeting.status === 'live' ? 'Live now' : `${meeting.code} · ${meeting.host_name}`,
        icon: CalendarPlus,
        run: () => navigate(`/meeting/${meeting.code}`),
      }));
    return [...actionMatches, ...meetingMatches];
  }, [actions, query, recent, navigate]);

  useEffect(() => {
    setActive((current) => Math.max(0, Math.min(current, Math.max(0, filtered.length - 1))));
  }, [filtered.length]);

  if (!open) return null;

  function execute(action: CommandAction | undefined) {
    if (!action) return;
    setOpen(false);
    void action.run();
  }

  return (
    <div className="command-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="command-panel" role="dialog" aria-modal="true" aria-label="Quick actions">
        <div className="command-search"><Search size={17} /><input ref={inputRef} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} placeholder="Search meetings and actions…" onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive((value) => Math.min(filtered.length - 1, value + 1)); }
          if (event.key === 'ArrowUp') { event.preventDefault(); setActive((value) => Math.max(0, value - 1)); }
          if (event.key === 'Enter') { event.preventDefault(); execute(filtered[active]); }
        }} /><kbd>ESC</kbd></div>
        <div className="command-list">
          {filtered.length === 0 && <div className="command-empty">No matching meetings or actions.</div>}
          {filtered.map((action, index) => {
            const Icon = action.icon;
            return (
              <button type="button" key={action.id} className={`command-item${index === active ? ' active' : ''}`} onMouseEnter={() => setActive(index)} onClick={() => execute(action)}>
                <span className="command-icon"><Icon size={15} /></span>
                <span className="command-copy"><strong>{action.label}</strong><small>{action.hint}</small></span>
                {index === active && <CornerDownLeft size={13} className="command-enter" />}
              </button>
            );
          })}
        </div>
        <div className="command-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd> + <kbd>K</kbd> anywhere</span></div>
      </div>
    </div>
  );
}
