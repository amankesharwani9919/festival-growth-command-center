import React, { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from './store.jsx';
import { snapshot, buildAlerts, todayIST } from '../../shared/engine.js';
import Dashboard from './pages/Dashboard.jsx';
import FunnelPage from './pages/Funnel.jsx';
import Campaigns from './pages/Campaigns.jsx';
import Experiments from './pages/Experiments.jsx';
import Tasks from './pages/Tasks.jsx';
import Plan from './pages/Plan.jsx';
import DataPage from './pages/Data.jsx';
import Copilot from './Copilot.jsx';
import { ConfirmHost } from './components.jsx';
import { fmtDate } from './format.js';

const PAGES = [
  { key: 'dashboard', label: 'Executive dashboard', ico: '◧', sep: 'Measure' },
  { key: 'funnel', label: 'Growth funnel', ico: '⏷' },
  { key: 'campaigns', label: 'Campaigns', ico: '◎', sep: 'Execute' },
  { key: 'experiments', label: 'Growth bets', ico: '⚗' },
  { key: 'tasks', label: 'Tasks', ico: '☑' },
  { key: 'plan', label: '2027 Bengaluru plan', ico: '↗', sep: 'Plan' },
  { key: 'copilot', label: 'AI Growth Analyst', ico: '✦' },
  { key: 'data', label: 'Data & settings', ico: '⚙' },
];
const PRESETS = [
  { d: '2025-02-28', l: '28 Feb — mid-campaign' },
  { d: '2025-03-15', l: '15 Mar — revised plan' },
  { d: '2025-04-11', l: '11 Apr — event eve' },
  { d: '2025-04-20', l: '20 Apr — final' },
];

function useHashRoute() {
  const get = () => (window.location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
  const [r, setR] = useState(get());
  useEffect(() => { const f = () => setR(get()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return [r, (k) => { window.location.hash = k; }];
}

export default function App() {
  const { ws, actions, error, toast, storageLabel } = useWorkspace();
  const [route, go] = useHashRoute();
  const [dock, setDock] = useState(true);
  useEffect(() => { const f = () => setDock(true); window.addEventListener('copilot-ask', f); return () => window.removeEventListener('copilot-ask', f); }, []);
  const asOf = ws?.settings?.as_of;
  const snap = useMemo(() => (ws ? snapshot(ws, asOf) : null), [ws, asOf]);
  const alerts = useMemo(() => (ws && snap ? buildAlerts(ws, snap, todayIST()) : []), [ws, snap]);

  if (error) return <div className="empty">Could not start: {error}</div>;
  if (!ws || !snap) return <div className="empty">Loading workspace…</div>;
  const page = PAGES.find((p) => p.key === route) || PAGES[0];
  const props = { ws, snap, alerts, actions, go };
  const setAsOf = (d) => d && actions.saveSettings({ as_of: d });
  const showDock = dock && route !== 'copilot';

  return (
    <div className={'app' + (showDock ? ' with-copilot' : '')}>
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">GC</div><div><div className="brand-name">Growth Command Center</div><div className="brand-sub">{snap.event.name} · attendee growth</div></div></div>
        {PAGES.map((p) => (
          <React.Fragment key={p.key}>
            {p.sep && <div className="nav-sep">{p.sep}</div>}
            <button className={'nav-item' + (page.key === p.key ? ' active' : '')} onClick={() => go(p.key)}><span className="nav-ico">{p.ico}</span>{p.label}</button>
          </React.Fragment>
        ))}
        <div className="sidebar-foot">{storageLabel}<br />Source: Attendee_Dataset.xlsx (synthetic)</div>
      </aside>
      <main className="main">
        <div className="topbar">
          <div>
            <h1>{page.label}</h1>
            <div className="sub">Snapshot as of end of {fmtDate(asOf)} IST · phase: <b>{snap.phase}</b> · targets: {snap.targets.version}</div>
          </div>
          <div className="topbar-right">
            <span className="small muted">Snapshot</span>
            <select className="input" style={{ width: 190 }} value={PRESETS.some((p) => p.d === asOf) ? asOf : ''} onChange={(e) => setAsOf(e.target.value)} aria-label="Snapshot preset">
              <option value="">Custom date…</option>
              {PRESETS.map((p) => <option key={p.d} value={p.d}>{p.l}</option>)}
            </select>
            <input className="input" type="date" style={{ width: 150 }} value={asOf} min={snap.event.history_start} max={snap.event.history_end} onChange={(e) => setAsOf(e.target.value)} aria-label="Snapshot date" />
            <button className="btn" onClick={() => (route === 'copilot' ? go('dashboard') : setDock((d) => !d))}>✦ {showDock ? 'Hide' : 'Ask'} AI analyst</button>
          </div>
        </div>
        <div className="content">
          {page.key === 'dashboard' && <Dashboard {...props} />}
          {page.key === 'funnel' && <FunnelPage {...props} />}
          {page.key === 'campaigns' && <Campaigns {...props} />}
          {page.key === 'experiments' && <Experiments {...props} />}
          {page.key === 'tasks' && <Tasks {...props} />}
          {page.key === 'plan' && <Plan {...props} />}
          {page.key === 'copilot' && <div style={{ height: 'calc(100vh - 130px)' }}><Copilot full {...props} /></div>}
          {page.key === 'data' && <DataPage {...props} />}
        </div>
      </main>
      {showDock && <aside className="copilot-dock"><Copilot {...props} onClose={() => setDock(false)} /></aside>}
      <ConfirmHost />
      {toast && <div className={'toast ' + (toast.kind === 'error' ? 'error' : '')}>{toast.msg}</div>}
    </div>
  );
}
