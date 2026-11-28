import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity, ArrowLeft, BrainCircuit, CheckCircle2, Clock3, Copy, Download, Gauge,
  HelpCircle, Lightbulb, Mail, MessageSquare, Sparkles, TrendingUp, Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { api, ApiError } from '../lib/api';
import { boot } from '../lib/config';
import { copyText, formatDateTime, formatDuration } from '../lib/format';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import type { MeetingInsights } from '../types';

export function IntelligencePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const toast = useToastStore();
  const [report, setReport] = useState<MeetingInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState(user?.email || '');
  const [emailing, setEmailing] = useState(false);

  useEffect(() => {
    setLoading(true);
    api<MeetingInsights>(`/meetings/${id}/insights`)
      .then(setReport)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not build the intelligence report.'))
      .finally(() => setLoading(false));
  }, [id]);

  const engagement = report?.stats.engagement ?? 0;
  const circumference = 2 * Math.PI * 52;
  const ringOffset = circumference - (engagement / 100) * circumference;
  const sentimentLabel = useMemo(() => {
    if (!report) return '—';
    if (report.stats.sentiment > 0.15) return 'Positive';
    if (report.stats.sentiment < -0.15) return 'Needs care';
    return 'Neutral';
  }, [report]);

  async function sendReport() {
    setEmailing(true);
    try {
      await api(`/meetings/${id}/insights/email`, { method: 'POST', body: { email } });
      setEmailOpen(false);
      toast.success('Report queued in the admin mail outbox.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not queue the report.');
    } finally {
      setEmailing(false);
    }
  }

  if (loading) {
    return <AppShell title="Meeting intelligence"><div className="empty-state">Analyzing the room…</div></AppShell>;
  }
  if (!report) {
    return <AppShell title="Meeting intelligence"><div className="empty-state">{error || 'No report available.'}</div></AppShell>;
  }

  const meeting = report.meeting;
  return (
    <AppShell
      title="Meeting intelligence"
      actions={<>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}><ArrowLeft size={13} /> Back</button>
        <a className="btn btn-ghost btn-sm" href={`${boot.apiBase}/meetings/${meeting.id}/insights.md`}><Download size={13} /> Markdown</a>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEmailOpen(true)}><Mail size={13} /> Email report</button>
      </>}
    >
      {error && <div className="auth-alert">{error}</div>}

      <section className="intel-hero">
        <div className="intel-hero-copy">
          <div className="intel-kicker"><Sparkles size={13} /> on-device meeting intelligence</div>
          <h2>{meeting.title}</h2>
          <p className="intel-summary">{report.summary}</p>
          <div className="intel-meta">
            <span><Clock3 size={13} /> {formatDateTime(meeting.start_at, meeting.timezone)}</span>
            <span><Users size={13} /> {report.stats.speakers} speaker{report.stats.speakers === 1 ? '' : 's'}</span>
            <span><MessageSquare size={13} /> {report.stats.words} words captured</span>
            <span className={`intel-confidence ${report.confidence}`}>{report.confidence} confidence</span>
          </div>
          <div className="intel-hero-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyText(report.summary).then((ok) => toast[ok ? 'success' : 'error'](ok ? 'Summary copied.' : 'Could not copy.'))}><Copy size={13} /> Copy summary</button>
            {meeting.is_host && <Link className="btn btn-soft btn-sm" to={`/meeting/${meeting.code}`}><Activity size={13} /> Open room</Link>}
          </div>
        </div>
        <div className="intel-score">
          <svg viewBox="0 0 130 130" role="img" aria-label={`Engagement ${engagement} out of 100`}>
            <circle cx="65" cy="65" r="52" className="intel-ring-track" />
            <circle cx="65" cy="65" r="52" className="intel-ring-value" strokeDasharray={circumference} strokeDashoffset={ringOffset} />
          </svg>
          <div className="intel-score-copy"><strong>{engagement}</strong><span>engagement</span><small>local signal score</small></div>
        </div>
      </section>

      <div className="stats-row intel-stats">
        <div className="stat-card"><span><Users size={11} /> Speakers</span><strong>{report.stats.speakers}</strong><small>captured</small></div>
        <div className="stat-card"><span><Clock3 size={11} /> Duration</span><strong>{formatDuration(report.stats.duration_sec)}</strong><small>meeting</small></div>
        <div className="stat-card"><span><MessageSquare size={11} /> Interaction</span><strong>{report.stats.chat_messages + report.stats.polls + report.stats.questions}</strong><small>chat + polls + Q&amp;A</small></div>
        <div className="stat-card"><span><Gauge size={11} /> Sentiment</span><strong style={{ fontSize: 20 }}>{sentimentLabel}</strong><small>{report.stats.sentiment > 0 ? '+' : ''}{report.stats.sentiment}</small></div>
      </div>

      <div className="intel-grid">
        <section className="intel-card intel-talk">
          <div className="intel-card-head"><div><span className="intel-eyebrow">participation</span><h3>Talk time</h3></div><span className="badge">{report.stats.captions} captions</span></div>
          {report.talk_time.length ? report.talk_time.map((speaker) => (
            <div className="talk-row" key={speaker.name}>
              <div className="talk-label"><strong>{speaker.name}</strong><span>{speaker.percent}% · {formatDuration(speaker.seconds)}</span></div>
              <div className="talk-track"><i style={{ width: `${Math.max(2, speaker.percent)}%` }} /></div>
            </div>
          )) : <p className="intel-muted">No speaker talk time was captured. Enable CC in the room next time.</p>}
          <div className="intel-card-foot"><span><BrainCircuit size={13} /> Calculated from opt-in captions, not from audio recordings.</span></div>
        </section>

        <section className="intel-card intel-topics">
          <div className="intel-card-head"><div><span className="intel-eyebrow">themes</span><h3>What the room talked about</h3></div><Lightbulb size={17} /></div>
          <div className="topic-cloud">
            {report.topics.length ? report.topics.map((topic, index) => (
              <span key={topic.term} className={`topic-chip topic-${Math.min(3, index)}`}>{topic.term}<small>{topic.count}</small></span>
            )) : <p className="intel-muted">Not enough transcript data to detect themes yet.</p>}
          </div>
          <div className="intel-signal-list">
            {report.signals.map((signal) => (
              <div className={`intel-signal ${signal.tone}`} key={signal.title}>
                <span className="intel-signal-dot" />
                <div><strong>{signal.title}</strong><p>{signal.detail}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="intel-card">
          <div className="intel-card-head"><div><span className="intel-eyebrow">follow-through</span><h3>Action items</h3></div><CheckCircle2 size={17} /></div>
          {report.action_items.length ? report.action_items.map((item, index) => (
            <div className="intel-item" key={`${item.text}-${index}`}><span className="intel-check" /><div><p>{item.text}</p><small>{item.speaker} · {formatDuration(Math.round(item.at_ms / 1000))}</small></div></div>
          )) : <p className="intel-muted">No action items were detected. Assign owners before the meeting ends.</p>}
        </section>

        <section className="intel-card">
          <div className="intel-card-head"><div><span className="intel-eyebrow">alignment</span><h3>Decisions</h3></div><TrendingUp size={17} /></div>
          {report.decisions.length ? report.decisions.map((item, index) => (
            <div className="intel-quote" key={`${item.text}-${index}`}>“{item.text}”<small>— {item.speaker}</small></div>
          )) : <p className="intel-muted">No explicit decisions were detected in the transcript.</p>}
        </section>

        <section className="intel-card">
          <div className="intel-card-head"><div><span className="intel-eyebrow">open loops</span><h3>Questions</h3></div><HelpCircle size={17} /></div>
          {report.questions.length ? report.questions.map((item, index) => (
            <div className="intel-question" key={`${item.text}-${index}`}><span>?</span><p>{item.text}<small>{item.speaker}</small></p></div>
          )) : <p className="intel-muted">No unanswered questions were captured.</p>}
        </section>

        <section className="intel-card intel-timeline">
          <div className="intel-card-head"><div><span className="intel-eyebrow">room replay</span><h3>Conversation timeline</h3></div><span className="badge">{report.timeline.length} moments</span></div>
          {report.timeline.length ? report.timeline.slice(0, 16).map((moment, index) => (
            <div className="intel-moment" key={`${moment.at_sec}-${index}`}>
              <time>{formatDuration(moment.at_sec)}</time>
              <div><strong>{moment.speaker}</strong><p>{moment.text}</p></div>
            </div>
          )) : <p className="intel-muted">No captioned moments yet. Enable live captions to build a timeline.</p>}
        </section>
      </div>

      <div className="intel-footer-note"><BrainCircuit size={15} /> ITA Meet builds this report locally from opt-in captions, chat, polls, and attendance. No meeting audio is sent to an external AI service.</div>

      {emailOpen && (
        <Modal title="Email the intelligence report" description="The report is queued in the admin mail outbox; configure SMTP to deliver it." onClose={() => setEmailOpen(false)} footer={<><button type="button" className="btn btn-ghost" onClick={() => setEmailOpen(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => void sendReport()} disabled={emailing}>{emailing ? <span className="spinner dark" /> : <><Mail size={14} /> Queue report</>}</button></>}>
          <div className="field"><label className="label">Send to</label><input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        </Modal>
      )}
    </AppShell>
  );
}
