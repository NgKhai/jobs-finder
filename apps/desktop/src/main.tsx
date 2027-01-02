import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { useState, useEffect } from 'react';
import type { Status } from '../../worker/protocol.ts';
import './style.css';
function Agent() {
  const [s, set] = useState<Status>();
  const [deep, setDeep] = useState(false);
  const [error, setError] = useState('');
  const [settings, show] = useState(location.hash === '#settings');
  async function act(action: string) {
    try {
      set(await invoke<Status>('agent', { action }));
      setError('');
    } catch {
      setError('Cannot reach the worker. Quit and reopen Jobs Finder.');
    }
  }
  useEffect(() => {
    const poll = () => void act('status');
    poll();
    const timer = setInterval(poll, 600);
    const change = () => show(location.hash === '#settings');
    window.addEventListener('hashchange', change);
    return () => {
      clearInterval(timer);
      window.removeEventListener('hashchange', change);
    };
  }, []);
  const link = s?.cloud;
  const ready = s?.ready;
  const busy = s?.busy,
    paused = s?.phase === 'Paused';
  const canRun =
    ready?.codex &&
    (ready.gmail?.count || ready.boardCount || (ready.edge && ready.profile)) &&
    (ready.total > 0 || !!link?.linked);
  const stats = [
    ['Encountered', s?.seen],
    ['Known', s?.known],
    ['Duplicates', s?.duplicate],
    ['New content', s?.fresh],
    ['Analyzed', s?.analyzed],
    ['Pending', s?.pending],
  ];
  const checks = [
    ['Edge', ready?.edge],
    ['Facebook profile', ready?.profile],
    ['Codex CLI', ready?.codex],
    ['Sources · ' + (ready?.total ?? 0), !!ready?.total],
  ] as const;
  return (
    <main>
      <header>
        <div className="mark">J</div>
        <strong>Jobs Finder</strong>
        <span className="badge">
          {link?.linked ? (link.syncing ? 'Syncing' : link.status) : 'LOCAL'}
        </span>
        <button className="link" onClick={() => (location.hash = settings ? '' : 'settings')}>
          {settings ? '← Back' : 'Settings'}
        </button>
      </header>
      <section className="hero">
        <small>WINDOWS AGENT · 1.0.0</small>
        <h1 aria-live="polite">
          {!s
            ? 'Connecting…'
            : s.phase === 'Idle'
              ? canRun
                ? 'Ready to find jobs'
                : 'Setup required'
              : s.phase}
        </h1>
        <div className="checks">
          {checks.map(([label, ok]) => (
            <span key={label} className={ok ? 'ok' : ''}>
              {label}
            </span>
          ))}
        </div>
        {error || s?.issue ? <p role="alert">{error || s?.issue}</p> : null}
        {s?.phase === 'Waiting for login' ? (
          <p>Sign in manually and close the dedicated Edge window.</p>
        ) : null}
        {s && busy ? (
          <>
            <p>
              Source {s.group} of {s.total} · {s.active} in analysis
            </p>
            <progress max={s.total || 1} value={s.reasons.length} />
            <div className="actions">
              <button
                disabled={!['Collecting', 'Draining', 'Paused'].includes(s.phase)}
                onClick={() => act(paused ? 'resume' : 'pause')}
              >
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button onClick={() => act('stop')}>Stop</button>
              <button onClick={() => act('background')}>Run in background</button>
            </div>
          </>
        ) : (
          <div className="actions">
            <button
              className="primary"
              disabled={
                !canRun ||
                !!(
                  link?.linked &&
                  link.status !== 'Primary online' &&
                  !link.status.startsWith('Offline')
                )
              }
              onClick={() => act(deep ? 'deep' : 'start')}
            >
              Find Jobs →
            </button>
            <label>
              <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Deep
              scan
            </label>
          </div>
        )}
      </section>
      {settings || (!busy && (!canRun || s?.phase === 'Needs login')) ? (
        <section>
          <h2>Connect account</h2>
          <p>
            {link?.status} · {link?.account || 'Use Devices on your dashboard'}
          </p>
          {link?.code ? <h1>{link.code}</h1> : null}
          <div className="actions">
            {link?.linked ? (
              <button disabled={link.syncing} onClick={() => act('sync')}>
                Sync now · {link.queued}
              </button>
            ) : link?.confirm ? (
              <>
                <p>
                  Confirm this account to share your local profile, groups, job listings and usage. Keep
                  this workspace for one account only.
                </p>
                <button className="primary" onClick={() => act('confirm')}>
                  Confirm and sync
                </button>
              </>
            ) : !link?.code ? (
              <button onClick={() => act('pair')}>Get pairing code</button>
            ) : null}
            {link?.linked || link?.code || link?.confirm ? (
              <button disabled={busy || link.syncing} onClick={() => act('disconnect')}>
                {link.linked ? 'Forget locally' : 'Cancel'}
              </button>
            ) : null}
          </div>
          <hr />
          <h2>Gmail · Job Alerts</h2>
          <p>
            {ready?.gmail?.connecting
              ? 'Waiting for Google…'
              : ready?.gmail?.connected
                ? 'Connected · ' + (ready.gmail.providers?.join(', ') || 'no sources enabled')
                : 'Disconnected'}
          </p>
          <p>
            Read-only Gmail access covers the mailbox. Scans search enabled job senders. Configure
            email.json in your workspace. With both TopCV channels enabled, a full scan uses Gmail when
            the website blocks access.
          </p>
          {!ready?.gmail?.configured && (
            <p>
              Import your Desktop client with <code>pnpm gmail import &lt;file&gt;</code> first.
            </p>
          )}
          <button
            disabled={busy || !ready?.gmail?.configured || ready.gmail.connecting}
            onClick={() => act(ready?.gmail?.connected ? 'gmail-disconnect' : 'gmail-connect')}
          >
            {ready?.gmail?.connected ? 'Forget Gmail locally' : 'Connect Gmail'}
          </button>
          {ready?.gmail?.error && <p role="alert">{ready.gmail.error}</p>}
          <hr />
          <h2>Local setup</h2>
          <p>
            For website scans, configure boards.json in your workspace. For Facebook, save
            groups.example.json as groups.json with your groups, and save data/profile.example.json as
            data/profile.json with your own skills. Sign in with the dedicated Edge window. Facebook
            checks the session during a scan.
          </p>
          <p>
            Sign in using <code>codex login</code>. Scans send redacted job text and profile fields to
            Codex.
          </p>
          <div className="actions">
            <button disabled={busy} onClick={() => act('login')}>
              Facebook login
            </button>
            <button disabled={busy} onClick={() => act('check')}>
              Check again
            </button>
            <button onClick={() => act('folder')}>Open workspace</button>
            <button onClick={() => act('quit')}>Quit</button>
          </div>
        </section>
      ) : (
        <>
          <section>
            <h2>Scan summary</h2>
            <div className="stats">
              {stats.map(([name, n]) => (
                <div key={name}>
                  <b>{n ?? 0}</b>
                  {name}
                </div>
              ))}
            </div>
            <p>
              {s?.roles ?? 0} roles · {s?.matches ?? 0} strong / review ·{' '}
              {(s?.tokens ?? 0).toLocaleString()} tokens
            </p>
            {s?.reasons?.map((r, i) => (
              <span className="reason" key={i}>
                #{i + 1}{' '}
                {r.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z\b/, (iso) =>
                  new Date(iso).toLocaleString(),
                )}{' '}
              </span>
            ))}
          </section>
          <section>
            <h2>Recent scans</h2>
            {!s?.recent?.length ? (
              <p>Start a scan to see your history.</p>
            ) : (
              s.recent.map((r) => (
                <details key={r.started}>
                  <summary className="row" style={{ cursor: 'pointer' }}>
                    <span>{new Date(r.started).toLocaleString()}</span>
                    <strong>{r.status}</strong>
                    <span>+{r.fresh} ▾</span>
                  </summary>
                  {r.sources.map((x) => (
                    <p key={x.source} style={{ overflowWrap: 'anywhere' }}>
                      <strong>{x.source}</strong> · {x.reason}
                      <br />
                      New {x.newCount ?? x.fresh} · Known {x.known} · Duplicate {x.duplicate} · Updated{' '}
                      {x.updated ?? '–'} · Missing JD {x.missing ?? '–'} · Codex {x.calls ?? '–'} · Cache{' '}
                      {x.cacheHits ?? '–'}
                    </p>
                  ))}
                </details>
              ))
            )}
          </section>
        </>
      )}
      <footer>
        <button disabled={!s?.recent?.length} onClick={() => act('results')}>
          Show local report
        </button>
        {link?.linked && s?.runId && !busy && (
          <button className="link" onClick={() => act('run_dashboard')}>
            View run on dashboard ↗
          </button>
        )}
        <button className="link" onClick={() => act('dashboard')}>
          Cloud dashboard ↗
        </button>
      </footer>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Agent />);
