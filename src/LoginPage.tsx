import { useEffect, useRef, useState, FormEvent } from 'react';
import { supabase } from './supabase';
import { trackEvent } from './analytics';

interface Props {
  onSignIn: () => Promise<void>;
}

type Page = 'home' | 'about' | 'privacy' | 'terms';
const PAGES: Page[] = ['home', 'about', 'privacy', 'terms'];
const REPO = 'https://github.com/wesleytian/homebase';

const pageFromHash = (): Page => {
  const h = window.location.hash.slice(1) as Page;
  return PAGES.includes(h) ? h : 'home';
};

function GoogleButton({ onSignIn, label = 'Sign in with Google' }: Props & { label?: string }) {
  return (
    <button className="login-google-btn" onClick={onSignIn}>
      <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
        <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
        <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.997 8.997 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
        <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 6.29C4.672 4.163 6.656 2.58 9 3.58z" fill="#EA4335"/>
      </svg>
      {label}
    </button>
  );
}

// Sign in with a link sent by email, for people without a Google account. No password is ever stored.
function EmailLink() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || state === 'sending') return;
    setState('sending');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } });
    setState(error ? 'error' : 'sent');
  };
  if (state === 'sent') return <p className="lp-email-note">Check {email.trim()} for a sign-in link.</p>;
  return (
    <form className="lp-email" onSubmit={send}>
      <span>or</span>
      <input type="email" required placeholder="you@example.com" aria-label="Email address" value={email} onChange={e => setEmail(e.target.value)} />
      <button type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Email me a link'}</button>
      {state === 'error' && <p className="lp-email-note">That didn't send. Wait a minute and try again.</p>}
    </form>
  );
}

// Sign-in lives in the top right corner, like most sites: one button that opens Google and the email link.
function SignInMenu({ onSignIn, open, setOpen }: Props & { open: boolean; setOpen: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, setOpen]);
  return (
    <div className="lp-signin-wrap" ref={ref}>
      <button className="lp-signin" onClick={() => setOpen(!open)} aria-expanded={open}>Sign in</button>
      {open && (
        <div className="lp-signin-menu" role="dialog" aria-label="Sign in">
          <p>Sign in or create a free account</p>
          <GoogleButton onSignIn={onSignIn} label="Continue with Google" />
          <EmailLink />
        </div>
      )}
    </div>
  );
}

// Google's one-tap prompt: if the visitor is already signed in to Google, they get a small
// "Continue as ..." card in the corner. Only runs when a Google client id is configured.
const GOOGLE_CLIENT_ID = (import.meta as { env: Record<string, string | undefined> }).env.VITE_GOOGLE_CLIENT_ID;
function useGoogleOneTap() {
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const g = (window as unknown as { google?: { accounts: { id: { initialize: (o: object) => void; prompt: () => void; cancel: () => void } } } }).google;
      if (!g) return;
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        use_fedcm_for_prompt: true,
        callback: async (res: { credential: string }) => {
          const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: res.credential });
          if (error) console.error('One-tap sign-in failed:', error.message);
        },
      });
      g.accounts.id.prompt();
    };
    document.head.appendChild(script);
    return () => { script.remove(); };
  }, []);
}

const FEATURES: { icon: string; title: string; text: string }[] = [
  { icon: '📝', title: 'To-dos like a notebook', text: 'A new list each day, with nesting and drag to reorder. Carry forward what still matters.' },
  { icon: '🔥', title: 'Routines you can see', text: 'Weekly targets, daily check-offs, and streaks with one grace week.' },
  { icon: '🎯', title: 'Goals by quarter', text: 'Each quarter starts fresh. Older goals move aside but stay on the record.' },
  { icon: '🧭', title: 'A monthly check-in', text: 'Rate each area of your life, write a few notes, and watch the score over time.' },
  { icon: '🌅', title: 'A short journal', text: 'Morning and evening prompts. A few minutes, not a writing project.' },
  { icon: '🍪', title: 'A jar of past wins', text: 'For the bad days. Plus people to keep up with, health notes, and reading notes.' },
];

// Planned, not built.
const COMING: { title: string; text: string }[] = [
  { title: 'Pick your sections', text: 'Choose what you want when you sign up, and hide the rest.' },
  { title: 'Themes', text: 'Switch the whole look, starting with a dark, storybook style.' },
  { title: 'Your life as a character sheet', text: 'Skills with levels, quests, and health numbers, built from what you already track.' },
  { title: 'Ask for a change in words', text: 'Tell Homebase what you want different and it rearranges itself for you.' },
];

function Home({ openSignIn }: { openSignIn: () => void }) {
  return (
    <>
      <header className="lp-hero">
        <h1>One place for your goals, habits, to-dos, and reflections.</h1>
        <p>Homebase is a single page for running your own life. Open it every morning, see what matters, and close it.</p>
        <div className="lp-hero-cta">
          <button className="lp-primary" onClick={openSignIn}>Get started free</button>
          <a className="lp-secondary" href="#demo" onClick={(e) => { e.preventDefault(); document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Try the live demo ↓</a>
        </div>
      </header>

      <section className="lp-demo" id="demo">
        <div className="lp-demo-bar"><span /><span /><span /><em>Live demo. Click around, check things off. Nothing is saved.</em></div>
        <iframe src="/?sample" title="Homebase live demo with made-up data" loading="lazy" />
      </section>

      <section className="lp-cards">
        {FEATURES.map((f) => (
          <div className="lp-card" key={f.title}>
            <span className="lp-card-icon" aria-hidden="true">{f.icon}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>

      <section className="lp-coming">
        <h2>Coming soon</h2>
        <p className="lp-coming-sub">Not built yet.</p>
        <div className="lp-coming-list">
          {COMING.map((c) => (
            <div className="lp-coming-item" key={c.title}>
              <div><h3>{c.title}</h3><p>{c.text}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section className="lp-privacy">
        <h2>Private by default</h2>
        <ul>
          <li>Your data is encrypted in transit and at rest.</li>
          <li>Only your account can read it. Every table is locked to its owner.</li>
          <li>I don't read your data, and I will never sell it.</li>
          <li>The code is open source, so you can check all of this yourself.</li>
        </ul>
        <p><a href="#privacy">Read the privacy policy</a></p>
      </section>

      <section className="lp-cta">
        <h2>Free while it's new</h2>
        <button className="lp-primary" onClick={openSignIn}>Get started free</button>
      </section>
    </>
  );
}

// A small button in the bottom right corner for bugs and requests. Signed-in feedback is saved
// with the account; signed-out visitors are pointed to GitHub.
export function Feedback({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'idea' | 'bug'>('idea');
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    trackEvent('feedback', { kind, text: text.trim().slice(0, 2000), page: window.location.hash || 'home' });
    setText(''); setSent(true);
  };
  return (
    <div className="fb">
      {open && (
        <div className="fb-panel" role="dialog" aria-label="Feedback">
          {!signedIn ? (
            <p>Found a bug or want something added? <a href={REPO + '/issues/new'} target="_blank" rel="noreferrer">Open an issue on GitHub</a>, or sign in and send it from here.</p>
          ) : sent ? (
            <p>Thanks. I read every one. <button type="button" className="fb-link" onClick={() => setSent(false)}>Send another</button></p>
          ) : (
            <form onSubmit={send}>
              <div className="fb-kinds">
                <button type="button" className={kind === 'idea' ? 'on' : ''} onClick={() => setKind('idea')}>Request</button>
                <button type="button" className={kind === 'bug' ? 'on' : ''} onClick={() => setKind('bug')}>Bug</button>
              </div>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="Your feedback"
                placeholder={kind === 'bug' ? 'What happened, and what did you expect?' : 'What would make Homebase better for you?'} />
              <button type="submit" className="fb-send">Send</button>
            </form>
          )}
        </div>
      )}
      <button className="fb-btn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close' : 'Feedback'}</button>
    </div>
  );
}

function About() {
  return (
    <article className="lp-doc">
      <h1>About Homebase</h1>
      <p className="lp-lede">Homebase is the page I open first every day. I built it for myself and have used it daily since. Now anyone can.</p>

      <h2>What it does</h2>
      <ul>
        <li><b>To-dos</b> in dated lists, with nesting, bullets, toggles, drag to reorder, and undo.</li>
        <li><b>Routines</b> with weekly targets, daily check-offs, and streaks.</li>
        <li><b>Goals</b> for the quarter, the year, and life, each with subtasks.</li>
        <li><b>Monthly reflections</b> that rate each area of life and track a weighted score over time.</li>
        <li><b>A gratitude journal</b> with morning and evening prompts.</li>
        <li><b>Friends</b> sorted into tiers, with the last time you were in touch.</li>
        <li><b>Health</b> notes: quick facts, supplements, and recurring tests by month.</li>
        <li><b>Reading notes</b> and a cookie jar of past wins.</li>
        <li><b>AI chat</b> that uses your own Anthropic API key.</li>
        <li>Works on your phone, and installs to the home screen.</li>
      </ul>

      <h2>Philosophy</h2>
      <p>Most tools for organizing your life are a pile of separate apps: one for tasks, one for habits, one for notes, one for goals. You end up managing the tools. Homebase puts the few things that matter on one page, so the daily question is "what am I doing today" and not "where did I put that".</p>
      <p>It is deliberately plain. No points, no feeds, no notifications asking you to come back. You open it, look, do the thing, and leave.</p>
      <p>It also takes the long view. A to-do list tells you about today. A monthly reflection tells you whether the months are adding up to the life you want.</p>

      <h2>Inspirations</h2>
      <p>A paper notebook, where a new day gets a new page and yesterday's unfinished items either get copied forward or dropped. The cookie jar comes from David Goggins: a place to keep past wins for the days you need reminding. The monthly ratings come from the idea that you can't steer what you never look at.</p>

      <h2>Where it's going</h2>
      <p>Homebase is free for now. I want it to become the one place a person keeps the important facts of their life, and for it to get more useful the longer you use it: better at showing patterns across months, and better at helping you decide what to do next.</p>

      <h2>Who makes it</h2>
      <p>I'm Wesley Tian. I make Homebase on my own. The code is open source on <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>, and that is also the best place to report a problem or ask for something.</p>
    </article>
  );
}

export function Privacy() {
  return (
    <article className="lp-doc">
      <h1>Privacy</h1>
      <p className="lp-lede">Last updated December 9, 2026. The short version: your data is yours, only you can see it, and I will never sell it.</p>

      <h2>What Homebase stores</h2>
      <ul>
        <li><b>Your account:</b> your email address, plus the name and profile picture Google shares if you sign in with Google. Homebase never sees your Google password.</li>
        <li><b>What you write:</b> to-dos, routines, goals, journal entries, reflections, notes, and anything else you type into the app.</li>
        <li><b>Basic usage:</b> which features get used and errors the app runs into, so I can see what to fix and improve. This includes the names you give routines and lists, but not the text of your to-dos, journal, reflections, or notes.</li>
        <li><b>Feedback you send</b> through the feedback button.</li>
        <li><b>Your Anthropic API key</b>, if you add one for AI chat. It is saved with your settings and used only to send your chat messages to Anthropic from your browser.</li>
      </ul>

      <h2>How it is protected</h2>
      <ul>
        <li>Data is encrypted in transit (HTTPS) and encrypted at rest in the database.</li>
        <li>Every table is locked to its owner, so one account cannot read or change another account's data.</li>
        <li>Sign-in is by Google or by a link sent to your email. Homebase does not store passwords.</li>
      </ul>

      <h2>Who can see it</h2>
      <p>You. Nobody else who uses Homebase can see your data.</p>
      <p>I don't read your data. As the person who runs the service I have technical access to the database, and I will only use it for your account if you ask me for help, if it is needed to fix a problem or stop abuse, or if the law requires it.</p>
      <p>I will never sell your data. I will not share it with anyone without your consent, apart from the service providers below, who only process it to run Homebase.</p>

      <h2>Service providers</h2>
      <ul>
        <li><b>Supabase</b> hosts the database and sign-in.</li>
        <li><b>Google</b> provides sign-in.</li>
        <li><b>Anthropic</b> receives your AI chat messages, only if you add your own API key and use the chat.</li>
      </ul>

      <h2>Your choices</h2>
      <p>You can delete anything you have written from inside the app. To delete your account and everything in it, or to get a copy of your data, open an issue on <a href={REPO + '/issues'} target="_blank" rel="noreferrer">GitHub</a> and I will take care of it.</p>

      <h2>Changes</h2>
      <p>If Homebase is ever sold or merged, your data would move with it under these same commitments, and you would be told first and given the chance to delete it. If this policy changes in a way that matters, the app will tell you.</p>
    </article>
  );
}

export function Terms() {
  return (
    <article className="lp-doc">
      <h1>Terms</h1>
      <p className="lp-lede">Last updated December 9, 2026. Plain terms for a small, free product.</p>

      <h2>Using Homebase</h2>
      <p>Homebase is free to use. You sign in with Google or with a link sent to your email. Use it for your own lawful, personal purposes, and don't try to break it or get into anyone else's data.</p>

      <h2>Your content</h2>
      <p>What you write is yours. You give Homebase permission to store it and show it back to you, and nothing more.</p>

      <h2>No guarantees</h2>
      <p>Homebase is provided as is. It is made by one person, and it may have bugs or downtime. I do my best to keep your data safe and available, but I can't promise it will never be lost, so keep a copy of anything you cannot afford to lose. To the extent the law allows, I am not liable for losses that come from using it.</p>
      <p>Nothing in Homebase is medical, financial, or professional advice, including the health pages and AI chat.</p>

      <h2>Ending things</h2>
      <p>You can stop using Homebase at any time and ask for your account to be deleted. I may suspend accounts that abuse the service. If I ever shut Homebase down, I will give notice and a way to get your data out first.</p>

      <h2>Changes</h2>
      <p>These terms may change as the product does. If Homebase starts charging for anything, you will be told well before it applies to you.</p>
    </article>
  );
}

export function LoginPage({ onSignIn }: Props) {
  const [page, setPage] = useState<Page>(pageFromHash);
  const [menu, setMenu] = useState(false);
  useGoogleOneTap();

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openSignIn = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); setMenu(true); };

  return (
    <div className="login-page lp">
      <nav className="lp-nav">
        <a className="lp-brand" href="#home"><span aria-hidden="true">🏡</span> Homebase</a>
        <div className="lp-links">
          <a href="#about" className={page === 'about' ? 'on' : ''}>About</a>
          <a href="#privacy" className={page === 'privacy' ? 'on' : ''}>Privacy</a>
          <SignInMenu onSignIn={onSignIn} open={menu} setOpen={setMenu} />
        </div>
      </nav>
      <main className="lp-main">
        {page === 'home' && <Home openSignIn={openSignIn} />}
        {page === 'about' && <About />}
        {page === 'privacy' && <Privacy />}
        {page === 'terms' && <Terms />}
      </main>
      <footer className="lp-footer">
        <a href="#about">About</a>
        <a href="#privacy">Privacy</a>
        <a href="#terms">Terms</a>
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
      <Feedback signedIn={false} />
    </div>
  );
}
