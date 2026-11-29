import React, { useState } from 'react';
import { DATA_DICTIONARY } from '../../../shared/copilot.js';
import { IS_ARTIFACT, useWorkspace } from '../store.jsx';
import { fmtInt, fmtInr, fmtPct } from '../format.js';

export default function DataPage({ ws, snap, actions }) {
  const { storageLabel } = useWorkspace();
  const ov = ws.settings.target_override || {};
  const as = ws.settings.assumptions || {};
  const [t, setT] = useState({ registration_goal: ov.registration_goal ?? '', visitor_goal: ov.visitor_goal ?? '', identified_goal: ov.identified_goal ?? '', budget: ov.budget ?? '' });
  const [a, setA] = useState({ expected_show_rate: as.expected_show_rate ?? 0.7, walkin_share: as.walkin_share ?? 0.05, run_rate_days: as.run_rate_days ?? 14, elasticity: as.elasticity ?? 0.3 });
  const [err, setErr] = useState('');
  const saveTargets = async () => {
    const vals = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v === '' ? null : Number(v)]));
    if (Object.values(vals).some((v) => v != null && (!isFinite(v) || v < 0))) return setErr('Targets must be non-negative numbers (blank = use dataset target).');
    setErr('');
    const any = Object.values(vals).some((v) => v != null);
    await actions.saveSettings({ target_override: any ? vals : null });
    actions.notify(any ? 'Target override saved' : 'Using dataset targets');
  };
  const saveAssumptions = async () => {
    const v = { ...as, expected_show_rate: Number(a.expected_show_rate), walkin_share: Number(a.walkin_share), run_rate_days: Math.round(Number(a.run_rate_days)), elasticity: Number(a.elasticity) };
    if (!(v.expected_show_rate > 0 && v.expected_show_rate <= 1) || !(v.walkin_share >= 0 && v.walkin_share < 1) || !(v.run_rate_days >= 1 && v.run_rate_days <= 60) || !(v.elasticity >= 0 && v.elasticity < 1)) return setErr('Show rate must be in (0,1], walk-in share in [0,1), run-rate window 1–60 days, elasticity in [0,1).');
    setErr('');
    await actions.saveSettings({ assumptions: v }); actions.notify('Assumptions saved');
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), campaigns: ws.campaigns, experiments: ws.experiments, tasks: ws.tasks, settings: ws.settings }, null, 2)], { type: 'application/json' });
    const u = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = u; el.download = 'growth-workspace.json'; el.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
  const q = snap.quality;
  return (
    <>
      <div className="grid g-2">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Targets</h3><span className="card-s">active: {snap.targets.version}</span></div>
          <div className="small muted" style={{ marginBottom: 10 }}>Dataset target versions apply by effective date ({snap.targets.history.map((h) => `${h.version}: ${fmtInt(h.registration_goal)} regs / ${fmtInt(h.visitor_goal)} visitors / ${fmtInr(h.budget)} from ${h.effective_at.slice(0, 10)}`).join('; ')}). Enter a value to override it everywhere (dashboard, alerts, AI); leave blank to use the dataset.</div>
          <div className="form-grid">
            <label className="f">Registration goal<input className="input" type="number" value={t.registration_goal} placeholder={String(snap.targets.history.at(-1)?.registration_goal ?? '')} onChange={(e) => setT({ ...t, registration_goal: e.target.value })} /></label>
            <label className="f">Verified visitor goal<input className="input" type="number" value={t.visitor_goal} onChange={(e) => setT({ ...t, visitor_goal: e.target.value })} /></label>
            <label className="f">Identified people goal<input className="input" type="number" value={t.identified_goal} onChange={(e) => setT({ ...t, identified_goal: e.target.value })} /></label>
            <label className="f">Approved budget (₹)<input className="input" type="number" value={t.budget} onChange={(e) => setT({ ...t, budget: e.target.value })} /></label>
          </div>
          <div className="toolbar" style={{ marginTop: 10 }}><button className="btn primary" onClick={saveTargets}>Save targets</button><button className="btn" onClick={() => { setT({ registration_goal: '', visitor_goal: '', identified_goal: '', budget: '' }); actions.saveSettings({ target_override: null }); }}>Use dataset targets</button></div>
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Forecast assumptions</h3><span className="card-s">used only for projections & scenarios</span></div>
          <div className="form-grid">
            <label className="f">Expected show rate (pre-event)<input className="input" type="number" step="0.01" value={a.expected_show_rate} onChange={(e) => setA({ ...a, expected_show_rate: e.target.value })} /></label>
            <label className="f">Walk-in share of visitors<input className="input" type="number" step="0.01" value={a.walkin_share} onChange={(e) => setA({ ...a, walkin_share: e.target.value })} /></label>
            <label className="f">Run-rate window (days)<input className="input" type="number" value={a.run_rate_days} onChange={(e) => setA({ ...a, run_rate_days: e.target.value })} /></label>
            <label className="f">Spend elasticity (diminishing returns)<input className="input" type="number" step="0.05" value={a.elasticity} onChange={(e) => setA({ ...a, elasticity: e.target.value })} /></label>
          </div>
          <div className="toolbar" style={{ marginTop: 10 }}><button className="btn primary" onClick={saveAssumptions}>Save assumptions</button></div>
          <div className="tiny muted" style={{ marginTop: 8 }}>Defaults are deliberately not taken from final 2025 attendance, so earlier snapshots never use later outcomes.</div>
        </div>
      </div>
      {err && <div className="errors">{err}</div>}
      <div className="grid g-2">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Data quality (applied automatically)</h3></div>
          {[['Import-retry duplicate daily rows removed', q.duplicate_daily_rows_removed], ['Duplicate registration-status versions removed', q.duplicate_status_versions_removed], ['Duplicate check-in events removed', q.duplicate_checkins_removed], ['Internal / staff / test people excluded', q.non_external_people_excluded], ['Non-external registrations excluded', q.non_external_registrations_excluded], ['Check-ins denied / pending / unverified (not attendance)', q.checkins_denied_or_pending_or_unverified], ['Check-ins without campaign (walk-ins)', q.checkins_without_campaign], ['Negative spend rows (vendor credits, kept as net)', q.negative_spend_rows_vendor_credits]].map(([l, v]) => <div key={l} className="stat-line"><span>{l}</span><b>{fmtInt(v)}</b></div>)}
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Workspace</h3></div>
          <div className="stat-line"><span>Storage</span><b>{storageLabel}</b></div>
          <div className="stat-line"><span>Mode</span><b>{IS_ARTIFACT ? 'Hosted artifact (single file)' : 'Full-stack (Express + SQLite)'}</b></div>
          <div className="stat-line"><span>Campaigns / experiments / tasks</span><b>{ws.campaigns.filter((c) => !c.deleted).length} / {ws.experiments.length} / {ws.tasks.length}</b></div>
          <div className="toolbar" style={{ marginTop: 12 }}>
            {!IS_ARTIFACT && <button className="btn" onClick={exportJson}>Export workspace JSON</button>}
            <button className="btn danger" onClick={async () => (await confirmDialog('Reset all campaigns, experiments, tasks and settings to the original dataset + starter plan? Your edits will be lost.')) && actions.reset()}>Reset to original data</button>
          </div>
          {ws.activity?.length > 0 && <><div className="section-title" style={{ marginTop: 14 }}>Recent changes</div>{ws.activity.slice(0, 8).map((x) => <div key={x.id} className="tiny muted">{x.at.slice(0, 16).replace('T', ' ')} · {x.action} · {x.detail}</div>)}</>}
        </div>
      </div>
      <div className="card">
        <div className="card-h"><h3 className="card-t">Data dictionary</h3><span className="card-s">the same definitions the AI analyst uses</span></div>
        <p className="small">{DATA_DICTIONARY.dataset}</p>
        <table className="t"><tbody>{Object.entries(DATA_DICTIONARY.definitions).map(([k, v]) => <tr key={k}><td style={{ width: 220 }}><code>{k}</code></td><td className="small">{v}</td></tr>)}</tbody></table>
        <div className="section-title" style={{ marginTop: 14 }}>Not in the data (the AI will say so)</div>
        <ul className="small">{DATA_DICTIONARY.not_in_data.map((x) => <li key={x}>{x}</li>)}</ul>
        <div className="section-title">Workspace layers</div>
        <ul className="small">{DATA_DICTIONARY.workspace_layers.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
    </>
  );
}
