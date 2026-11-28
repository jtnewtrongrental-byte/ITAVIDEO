import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BrainCircuit, CalendarClock, CheckCircle2, FileVideo2, Gauge, ListChecks, Mic2, MonitorUp, MousePointer2, ShieldCheck, Sparkles, Users, Video } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useAuthStore } from '../stores/auth';

const features = [
  { icon: Video, title: 'HD SFU media', body: 'Simulcast, adaptive stream, and screen share that stay crisp on real-world networks.' },
  { icon: Users, title: 'Waiting room', body: 'Admit guests deliberately, lock the room, and keep every meeting under host control.' },
  { icon: MousePointer2, title: 'Shared whiteboard', body: 'Sketch, annotate, and solve together with synced cursors and instant redraws.' },
  { icon: FileVideo2, title: 'Meeting recordings', body: 'Capture the room with mixed audio, then revisit it from your recording library.' },
  { icon: CalendarClock, title: 'Smart scheduling', body: 'Instant or scheduled meetings, passcodes, calendar invites, and attendee reports.' },
  { icon: Mic2, title: 'Live captions', body: 'Opt-in browser captions with a speaker-labelled transcript you can download.' },
  { icon: MonitorUp, title: 'Breakout rooms', body: 'Split the room, broadcast a prompt, and bring everyone back on a timer.' },
  { icon: ShieldCheck, title: 'Private by design', body: 'Server-signed media tokens, no exposed secrets, and a full admin audit trail.' },
];

const steps = [
  { title: 'Create a room', body: 'Start instantly or schedule for later. Share a link or ten-character code.' },
  { title: 'Bring your people', body: 'Guests wait in a lobby until you admit them. Passcodes optional, control always yours.' },
  { title: 'Make it count', body: 'Chat, react, share, poll, draw, break out, and record — all inside the meeting.' },
];

export function LandingPage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();

  return (
    <div className="landing">
      <nav className="landing-nav">
        <Logo />
        <div className="nav-links">
          <a href="#features">Features</a>
          <a href="#intelligence">Intelligence</a>
          <a href="#how">How it works</a>
          <a href="#security">Security</a>
        </div>
        <div className="row">
          {user ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/dashboard')}>Open dashboard <ArrowRight size={14} /></button>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">Sign in</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Get started <ArrowRight size={14} /></Link>
            </>
          )}
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><Sparkles size={12} /> a calmer way to meet</span>
          <h1>Meet smarter.<br /><span className="accent">Together.</span></h1>
          <p className="lead">ITA Meet is a complete meeting workspace — HD rooms, deliberate waiting rooms, live collaboration, and recordings that stay yours. No downloads, no noise.</p>
          <div className="hero-actions">
            {user ? (
              <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('/dashboard')}>Go to dashboard <ArrowRight size={16} /></button>
            ) : (
              <Link to="/register" className="btn btn-primary btn-lg">Start a meeting <ArrowRight size={16} /></Link>
            )}
            <Link to="/join" className="btn btn-ghost btn-lg">Join with a code</Link>
          </div>
          <div className="hero-proof">
            <span><CheckCircle2 size={14} /> Browser-native</span>
            <span><CheckCircle2 size={14} /> Host-controlled</span>
            <span><CheckCircle2 size={14} /> Installable app</span>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="orb orb-a" />
          <div className="orb orb-b" />
          <div className="meeting-mock">
            <div className="mock-top"><span>Friday design sync</span><span className="dots"><i /><i /><i /></span></div>
            <div className="mock-grid">
              <div className="mock-tile active"><div className="mock-face"><span>AM</span></div><span className="mock-name">Amelia</span><span className="mock-mic"><Mic2 size={9} /></span></div>
              <div className="mock-tile"><div className="mock-face"><span>JK</span></div><span className="mock-name">Jonas</span><span className="mock-mic"><Mic2 size={9} /></span></div>
              <div className="mock-tile"><div className="mock-face"><span>LT</span></div><span className="mock-name">Lina</span><span className="mock-mic"><Mic2 size={9} /></span></div>
              <div className="mock-tile"><div className="mock-face"><span>RB</span></div><span className="mock-name">Rui</span><span className="mock-mic"><Mic2 size={9} /></span></div>
            </div>
            <div className="mock-controls"><i><Mic2 size={13} /></i><i><Video size={13} /></i><i><MonitorUp size={13} /></i><i><Sparkles size={13} /></i><i className="red"><ArrowRight size={13} style={{ transform: 'rotate(135deg)' }} /></i></div>
          </div>
          <div className="mock-float one"><span className="dot" /> 12 people here</div>
          <div className="mock-float two"><span className="emoji">👏</span> nice work</div>
        </div>
      </section>

      <section className="section" id="features">
        <div className="section-head">
          <span className="eyebrow">everything in one room</span>
          <h2>More than a video call.</h2>
          <p>Purpose-built features for teams, classrooms, clinics, and communities — without stitching five tools together.</p>
        </div>
        <div className="feature-grid">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <article className="feature-card" key={feature.title}>
                <div className="feature-icon"><Icon size={19} /></div>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section intel-showcase" id="intelligence">
        <div className="intel-showcase-copy">
          <span className="eyebrow"><BrainCircuit size={12} /> after the meeting</span>
          <h2>The room remembers what matters.</h2>
          <p>Turn on live captions and ITA Meet turns the conversation into a clear, private intelligence report — no audio leaves your server, no external AI bill, no blank page after the call.</p>
          <div className="intel-showcase-list">
            <div><span><CheckCircle2 size={14} /></span><div><strong>Summary you can send</strong><small>The decisions, themes, and context in one readable brief.</small></div></div>
            <div><span><ListChecks size={14} /></span><div><strong>Action items with owners</strong><small>Follow-through is extracted from the words people actually used.</small></div></div>
            <div><span><Gauge size={14} /></span><div><strong>Room pulse</strong><small>Talk-time balance, interaction, and sentiment signals while you meet.</small></div></div>
          </div>
          <Link to={user ? '/dashboard' : '/register'} className="btn btn-primary">Explore the workspace <ArrowRight size={15} /></Link>
        </div>
        <div className="intel-showcase-visual" aria-hidden="true">
          <div className="intel-mock">
            <div className="intel-mock-top"><span><BrainCircuit size={14} /> Meeting intelligence</span><span className="badge">local · private</span></div>
            <div className="intel-mock-hero">
              <div className="intel-mock-ring"><span>82</span><small>pulse</small></div>
              <div><strong>Product strategy sync</strong><p>We decided to launch the intelligence experience first, then the mobile polish.</p></div>
            </div>
            <div className="intel-mock-stats"><span><strong>12</strong><small>moments</small></span><span><strong>4</strong><small>actions</small></span><span><strong>2</strong><small>decisions</small></span></div>
            <div className="intel-mock-bars">
              <div><span>Amelia</span><i><b style={{ width: '64%' }} /></i><em>64%</em></div>
              <div><span>Jonas</span><i><b style={{ width: '36%' }} /></i><em>36%</em></div>
            </div>
            <div className="intel-mock-action"><span className="intel-mock-check" /> Send the onboarding copy by Friday <small>Amelia</small></div>
            <div className="intel-mock-action"><span className="intel-mock-check" /> Schedule the mobile review <small>Jonas</small></div>
            <div className="intel-mock-topics"><span>launch</span><span>pricing</span><span>mobile</span><span>walkthrough</span></div>
          </div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="section-head">
          <span className="eyebrow">from link to room in seconds</span>
          <h2>Simple on the surface. Solid underneath.</h2>
        </div>
        <div className="steps">
          {steps.map((step) => (
            <article className="step" key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" id="security">
        <div className="security-strip">
          <div>
            <span className="eyebrow"><ShieldCheck size={12} /> security you can operate</span>
            <h2>Your meetings. Your infrastructure.</h2>
            <p>Self-hosted media and signed access tokens keep the important parts under your control. Every join, moderation action, and recording is auditable.</p>
          </div>
          <div className="security-list">
            {['Signed media tokens', 'Host-approved entry', 'CSRF + rate limiting', 'Private recording library', 'Upload validation', 'Admin audit log'].map((item) => (
              <div className="security-item" key={item}><CheckCircle2 size={14} /> {item}</div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="cta-band">
          <span className="eyebrow">ready when you are</span>
          <h2>Your next meeting deserves better.</h2>
          <p>Open a room, share a link, and bring everyone together. It runs in the browser and installs like an app.</p>
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            {user ? <Link className="btn btn-primary btn-lg" to="/dashboard">Open dashboard <ArrowRight size={16} /></Link> : <Link className="btn btn-primary btn-lg" to="/register">Create your account <ArrowRight size={16} /></Link>}
            <Link className="btn btn-ghost btn-lg" to="/join">Join a meeting</Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <Logo />
        <span>© {new Date().getFullYear()} ITA Meet. A self-hosted meeting workspace.</span>
        <a href="https://github.com/jtnewtrongrental-byte/ITAVIDEO/blob/main/DONATE.md" target="_blank" rel="noreferrer" style={{ color: '#5eead4', fontWeight: 700 }}>Donation-required license</a>
        <span className="row"><ShieldCheck size={13} /> Built for private rooms</span>
      </footer>
    </div>
  );
}
