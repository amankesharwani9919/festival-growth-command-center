import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';
import { computePlan, DEFAULT_PLAN } from '../../../shared/plan.js';
import { SimTag, ChartTip } from '../components.jsx';
import { fmtInt, fmtInr, fmtPct } from '../format.js';
import { askCopilot } from '../Copilot.jsx';

export default function Plan({ ws, actions }) {
  const p = useMemo(() => computePlan(ws), [ws]);
  const cur = { ...DEFAULT_PLAN, ...(ws.settings.plan || {}) };
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(null);
  if (!p.ok) return <div className="card">{p.errors.join('; ')}</div>;
  const { base, stretch, benchmark_2025: b } = p;
  const funnelRows = [
    ['Impressions (anonymous)', 'impressions'], ['Clicks', 'clicks'], ['Landing sessions', 'sessions'], ['Identified interest', 'identified'], ['Unique registrations', 'registrations'], ['Registered attendees', 'registered_attendees'], ['Walk-ins', 'walkins'], ['Verified visitors', 'visitors'],
  ];
  const betChart = base.rows.map((r) => ({ id: r.id, name: r.id, attendees: r.attendees, spend: r.spend, cpa: r.cost_per_attendee }));
  const startEdit = () => { setDraft({ budget: cur.budget, elasticity: cur.elasticity, city_show_penalty: cur.city_show_penalty, capacity_unique_visitors: cur.capacity_unique_visitors, bets: cur.bets.map((x) => ({ ...x })), reserve: { ...cur.reserve } }); setEdit(true); };
  const saveDraft = async () => {
    const bets = draft.bets.map((x) => ({ ...x, spend: Number(x.spend) || 0 }));
    const reserve = { ...draft.reserve, spend: Number(draft.reserve.spend) || 0 };
    const budget = bets.reduce((a, x) => a + x.spend, 0) + reserve.spend;
    await actions.saveSettings({ plan: { ...(ws.settings.plan || {}), bets, reserve, budget, elasticity: Number(draft.elasticity), city_show_penalty: Number(draft.city_show_penalty), capacity_unique_visitors: Number(draft.capacity_unique_visitors) } });
    setEdit(false); actions.notify('Plan assumptions saved — model recomputed');
  };
  return (
    <>
      <div className="banner sim">↗ <span><b>{p.plan.festival}</b> · {p.plan.dates} · campaign {p.plan.campaign_window}. All 2027 figures are <b>forecasts</b>. Benchmarks (CPR, show rate, funnel ratios) are computed live from the current workspace’s 2025 data — edit a campaign and this plan changes.</span></div>
      <div className="grid g-4">
        <div className="card kpi"><div className="kpi-label">Base case — verified visitors <SimTag>forecast</SimTag></div><div className="kpi-value">{fmtInt(base.visitors)}</div><div className="kpi-foot">{fmtInt(base.registrations)} registrations · {fmtPct(base.show_rate)} show</div></div>
        <div className="card kpi"><div className="kpi-label">Stretch — verified visitors <SimTag>forecast</SimTag></div><div className="kpi-value">{fmtInt(stretch.visitors)}</div><div className="kpi-foot">{fmtInt(stretch.registrations)} registrations · {fmtPct(stretch.show_rate)} show · {fmtPct(stretch.capacity_utilization, 0)} of capacity</div></div>
        <div className="card kpi"><div className="kpi-label">Budget</div><div className="kpi-value">{fmtInr(base.budget)}</div><div className="kpi-foot">CPR {fmtInr(base.cpr)} base / {fmtInr(stretch.cpr)} stretch</div></div>
        <div className="card kpi"><div className="kpi-label">Cost per verified visitor</div><div className="kpi-value">{fmtInr(base.cost_per_visitor)}</div><div className="kpi-foot">stretch {fmtInr(stretch.cost_per_visitor)} · 2025 actual {fmtInr(b.cost_per_visitor)}</div></div>
      </div>
      <div className="grid g-2">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Funnel: 2025 actual → 2027 base → stretch</h3></div>
          <table className="t"><thead><tr><th>Stage</th><th className="n">2025 actual</th><th className="n">2027 base</th><th className="n">2027 stretch</th></tr></thead><tbody>
            {funnelRows.map(([l, k]) => {
              const act = b[k];
              return <tr key={k}><td>{l}</td><td className="n">{act == null ? <span className="muted">see dashboard</span> : fmtInt(act)}</td><td className="n">{fmtInt(base[k])}</td><td className="n"><b>{fmtInt(stretch[k])}</b></td></tr>;
            })}
            <tr><td>Show rate (registered → attended)</td><td className="n">{fmtPct(b.show_rate)}</td><td className="n">{fmtPct(base.show_rate)}</td><td className="n">{fmtPct(stretch.show_rate)}</td></tr>
          </tbody></table>
          <div className="tiny muted" style={{ marginTop: 8 }}>Upper funnel derived from 2025 ratios: identified→registration {fmtPct(b.identified_to_registration)}, {b.sessions_per_identified.toFixed(2)} sessions per identified person, {b.clicks_per_session.toFixed(2)} clicks per session, CTR {fmtPct(b.ctr, 2)}.</div>
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Expected attendees by bet (base)</h3><span className="card-s">incremental, after overlap; B1 = show-rate lift on all registrations</span></div>
          <div style={{ height: 240 }}><ResponsiveContainer><BarChart data={betChart} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#eef0f3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} width={40} />
            <Tooltip content={<ChartTip />} /><Bar dataKey="attendees" name="Attendees" radius={[4, 4, 0, 0]}>{betChart.map((r) => <Cell key={r.id} fill={r.id === 'RES' || r.id === 'AO' ? '#b6d5f8' : '#257de0'} />)}</Bar>
          </BarChart></ResponsiveContainer></div>
        </div>
      </div>
      <div className="card">
        <div className="card-h"><h3 className="card-t">Bets, budget and prioritisation</h3><div className="row"><button className="btn sm" onClick={startEdit}>Edit plan assumptions</button><button className="btn sm ghost" onClick={() => askCopilot('Walk me through the 2027 plan: which bet has the highest expected incremental attendance and what assumptions drive the stretch target?')}>✦ Ask AI</button></div></div>
        <div className="scroll-x"><table className="t"><thead><tr><th>Rank</th><th>Bet</th><th className="n">Spend</th><th className="n">Share</th><th>Benchmark</th><th className="n">CPR 2025 → plan</th><th className="n">Registrations</th><th className="n">Attendees base / stretch</th><th className="n">₹ / attendee</th><th className="n">Score</th></tr></thead><tbody>
          {base.rows.map((r) => {
            const pr = p.priority.ranking.find((x) => x.id === r.id);
            const s = stretch.rows.find((x) => x.id === r.id);
            return <tr key={r.id}><td>{pr ? <span className="pill accent">#{pr.rank}</span> : <span className="pill">{r.id === 'RES' ? 'reserve' : 'always-on'}</span>}</td><td className="wrap" style={{ minWidth: 300 }}><b>{r.id}</b> {r.name}{pr && <div className="tiny muted" style={{ maxWidth: 360 }}>{pr.why}</div>}</td><td className="n">{fmtInr(r.spend)}</td><td className="n">{fmtPct(r.spend / base.budget, 0)}</td><td className="small wrap" style={{ maxWidth: 140 }}>{r.benchmark}</td><td className="n">{r.cpr_benchmark ? `${fmtInr(r.cpr_benchmark)} → ${fmtInr(r.cpr)}` : r.cpr ? fmtInr(r.cpr) : '—'}</td><td className="n">{fmtInt(r.regs_unique)}</td><td className="n">{fmtInt(r.attendees)} / {fmtInt(s?.attendees)}</td><td className="n">{fmtInr(r.cost_per_attendee)}</td><td className="n">{pr ? pr.score.toFixed(2) : '—'}</td></tr>;
          })}
          <tr><td></td><td><b>Walk-ins (unattributed)</b></td><td className="n">—</td><td></td><td className="small">{fmtPct(base.walkin_share, 0)} / {fmtPct(stretch.walkin_share, 0)} of visitors</td><td></td><td></td><td className="n">{fmtInt(base.walkins)} / {fmtInt(stretch.walkins)}</td><td></td><td></td></tr>
          <tr><td></td><td><b>Total</b></td><td className="n"><b>{fmtInr(base.budget)}</b></td><td></td><td></td><td></td><td className="n"><b>{fmtInt(base.registrations)}</b></td><td className="n"><b>{fmtInt(base.visitors)} / {fmtInt(stretch.visitors)}</b></td><td className="n">{fmtInr(base.cost_per_visitor)}</td><td></td></tr>
        </tbody></table></div>
        <div className="tiny muted" style={{ marginTop: 8 }}>Score = 0.30·Impact + 0.25·Confidence + 0.20·Cost-efficiency + 0.15·Speed + 0.10·Risk (1–5 each, 5 = best). Planned CPR = 2025 CPR × (planned spend ÷ 2025 spend)^{p.plan.elasticity} (diminishing returns). Overlap haircut {fmtPct(base.overlap, 0)} base / {fmtPct(stretch.overlap, 0)} stretch; new-city show-rate penalty −{fmtPct(p.plan.city_show_penalty, 0)}; Show-Up Engine cuts no-shows by {fmtPct(base.noshow_reduction, 0)} base / {fmtPct(stretch.noshow_reduction, 0)} stretch.</div>
        {p.warnings.length > 0 && <div className="errors">{p.warnings.join(' ')}</div>}
      </div>
      <div className="card"><div className="card-h"><h3 className="card-t">Deliberately deprioritised</h3></div>
        <div className="grid g-2">{p.plan.deprioritized.map((d) => <div key={d.name} className="alert"><div className="a-ico" style={{ color: 'var(--text-3)' }}>✕</div><div><div className="alert-t">{d.name}</div><div className="alert-d">{d.why}</div></div></div>)}</div>
      </div>
      {edit && draft && (
        <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && setEdit(false)}><div className="modal">
          <h2>Plan assumptions</h2><div className="small muted" style={{ marginBottom: 12 }}>Change spend per bet or model assumptions; total budget = sum of bets + reserve.</div>
          <div className="form-grid">
            {draft.bets.map((x, i) => <label key={x.id} className="f">{x.id} {x.name} (₹)<input className="input" type="number" min="0" value={x.spend} onChange={(e) => { const bets = draft.bets.slice(); bets[i] = { ...x, spend: e.target.value }; setDraft({ ...draft, bets }); }} /></label>)}
            <label className="f">Reserve (₹)<input className="input" type="number" min="0" value={draft.reserve.spend} onChange={(e) => setDraft({ ...draft, reserve: { ...draft.reserve, spend: e.target.value } })} /></label>
            <label className="f">Diminishing-returns elasticity<input className="input" type="number" step="0.05" min="0" max="0.9" value={draft.elasticity} onChange={(e) => setDraft({ ...draft, elasticity: e.target.value })} /></label>
            <label className="f">New-city show-rate penalty (0–1)<input className="input" type="number" step="0.01" min="0" max="0.5" value={draft.city_show_penalty} onChange={(e) => setDraft({ ...draft, city_show_penalty: e.target.value })} /></label>
            <label className="f">Venue capacity (unique visitors)<input className="input" type="number" min="0" value={draft.capacity_unique_visitors} onChange={(e) => setDraft({ ...draft, capacity_unique_visitors: e.target.value })} /></label>
          </div>
          <div className="modal-foot"><button className="btn" style={{ marginRight: 'auto' }} onClick={async () => { await actions.saveSettings({ plan: null }); setEdit(false); }}>Restore defaults</button><button className="btn" onClick={() => setEdit(false)}>Cancel</button><button className="btn primary" onClick={saveDraft}>Save & recompute</button></div>
        </div></div>
      )}
    </>
  );
}
