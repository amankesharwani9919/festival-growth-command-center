import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar, ReferenceLine, Legend } from 'recharts';
import { snapshot } from '../../../shared/engine.js';
import { Kpi, AlertList, ChartTip, CampaignDot, DecisionPill, ProjTag, SimTag, ObsTag } from '../components.jsx';
import { fmtInt, fmtInr, fmtPct, fmtShort, campaignColor, fmtInrK } from '../format.js';
import { askCopilot } from '../Copilot.jsx';

export default function Dashboard({ ws, snap: fullSnap, alerts, go }) {
  const [sel, setSel] = useState([]); // campaign filter
  const snap = useMemo(() => (sel.length ? snapshot(ws, fullSnap.as_of, { campaignIds: sel }) : fullSnap), [ws, fullSnap, sel]);
  const t = snap.totals, tg = snap.targets, pj = snap.projection, pre = snap.phase === 'pre-event';
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const daily = snap.series.daily.map((d) => ({ ...d, label: d.date }));
  const weeks = useMemo(() => {
    const m = new Map();
    for (const w of snap.series.weekly) { const r = m.get(w.week) || { week: w.week }; r[w.campaign_id] = w.registrations; m.set(w.week, r); }
    return [...m.values()].sort((a, b) => (a.week < b.week ? -1 : 1));
  }, [snap]);
  const srcCampaigns = snap.campaigns.filter((c) => c.origin === 'source');
  const maxEff = Math.max(...snap.campaigns.map((c) => (pre ? c.derived.cpr : c.derived.cpa) || 0), 1);
  const blendedEff = pre ? t.cpr : t.cost_per_registered_attendee;

  return (
    <>
      <div className="toolbar">
        <span className="small muted">Campaign filter:</span>
        <button className={'chip' + (!sel.length ? ' active' : '')} style={!sel.length ? { borderColor: 'var(--accent)', color: 'var(--accent-ink)' } : null} onClick={() => setSel([])}>All campaigns</button>
        {fullSnap.campaigns.map((c) => (
          <button key={c.id} className="chip row" style={sel.includes(c.id) ? { borderColor: 'var(--accent)', background: 'var(--accent-weak)' } : null} onClick={() => toggle(c.id)}><CampaignDot ws={ws} id={c.id} />{c.name}</button>
        ))}
        {sel.length > 0 && <span className="small muted">Unattributed walk-ins excluded while filtered.</span>}
      </div>

      <div className="grid g-6">
        <Kpi label="Registrations" tag={<ObsTag />} value={fmtInt(t.registrations)} foot={tg.registration_goal ? `Target ${fmtInt(tg.registration_goal)} · ${fmtPct(snap.gaps.registration_attainment, 0)}` : 'No target'} progress={snap.gaps.registration_attainment} />
        {pre ? (
          <Kpi label="Projected visitors" tag={<ProjTag />} value={fmtInt(pj.projected_visitors)} foot={`Goal ${fmtInt(tg.visitor_goal)} · assumes ${fmtPct(pj.assumptions.expected_show_rate, 0)} show rate`} progress={pj.projected_visitor_attainment} />
        ) : (
          <Kpi label="Verified visitors" tag={<ObsTag />} value={fmtInt(t.visitors)} foot={`Goal ${fmtInt(tg.visitor_goal)} · ${fmtInt(t.walkins)} walk-ins`} progress={snap.gaps.visitor_attainment} />
        )}
        <Kpi label={pre ? 'Projected registrations' : 'Attendance rate'} tag={pre ? <ProjTag /> : null} value={pre ? fmtInt(pj.projected_registrations) : fmtPct(t.show_rate)} foot={pre ? `${pj.registrations_per_day_recent}/day now · need ${pj.required_registrations_per_day ?? '—'}/day` : `${fmtInt(t.registered_attendees)} of ${fmtInt(t.registrations)} registrants attended`} progress={pre ? pj.projected_registration_attainment : null} />
        <Kpi label="Spend" value={fmtInr(t.spend)} foot={`Remaining ${fmtInr(snap.budget.remaining)} of ${fmtInr(tg.budget)}`} progress={snap.budget.utilization} />
        <Kpi label="Cost / registration" value={fmtInr(t.cpr)} foot="net spend ÷ registrations" />
        <Kpi label={pre ? 'Cost / identified lead' : 'Cost / verified visitor'} value={pre ? fmtInr(t.spend / (t.identified_campaign || NaN)) : fmtInr(t.cost_per_visitor)} foot={pre ? 'attendance not yet observable' : `₹${Math.round(t.cost_per_registered_attendee || 0)} per registered attendee`} />
      </div>

      <div className="grid g-2-1">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Cumulative registrations vs target pace</h3><span className="card-s">target pace = linear path to the goal active each day</span></div>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <LineChart data={daily} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtShort} tick={{ fontSize: 11, fill: '#5b6474' }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11, fill: '#5b6474' }} width={44} />
                <Tooltip content={<ChartTip labelFmt={fmtShort} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line isAnimationActive={false} type="monotone" dataKey="cum_registrations" name="Registrations (cumulative)" stroke="#257de0" strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} type="stepAfter" dataKey="target_pace" name="Target pace" stroke="#8a93a3" strokeDasharray="5 4" strokeWidth={2} dot={false} />
                {tg.registration_goal && <ReferenceLine y={tg.registration_goal} stroke="#c62828" strokeDasharray="2 3" label={{ value: `Goal ${fmtInt(tg.registration_goal)}`, fontSize: 11, fill: '#c62828', position: 'insideTopLeft' }} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {snap.series.note && <div className="tiny muted">{snap.series.note}</div>}
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Alerts & insights</h3><span className="card-s">{alerts.length} rule-based</span></div>
          <AlertList alerts={sel.length ? alerts.filter((a) => !a.campaign_id || sel.includes(a.campaign_id)) : alerts} limit={20} onAsk={askCopilot} />
        </div>
      </div>

      <div className="grid g-2">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Weekly registrations by campaign</h3><span className="card-s">week starting Monday</span></div>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={weeks} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="week" tickFormatter={fmtShort} tick={{ fontSize: 11, fill: '#5b6474' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5b6474' }} width={36} />
                <Tooltip content={<ChartTip labelFmt={(l) => 'Week of ' + fmtShort(l)} />} />
                {srcCampaigns.map((c) => <Bar key={c.id} dataKey={c.id} name={c.name} isAnimationActive={false} stackId="a" fill={campaignColor(ws, c.id)} stroke="#fff" strokeWidth={1} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="legend">{srcCampaigns.map((c) => <span key={c.id}><CampaignDot ws={ws} id={c.id} />{c.name}</span>)}</div>
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Target vs actual</h3><span className="card-s">{tg.version}</span></div>
          {[
            ['Identified external people', t.identified, tg.identified_goal],
            ['Registrations', t.registrations, tg.registration_goal],
            [pre ? 'Verified visitors (projected)' : 'Verified visitors', pre ? pj.projected_visitors : t.visitors, tg.visitor_goal],
            ['Marketing spend vs budget', t.spend, tg.budget, true],
          ].map(([l, a, g, money]) => (
            <div key={l} style={{ marginBottom: 14 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span className="small">{l}</span><span className="small"><b>{money ? fmtInr(a) : fmtInt(a)}</b> / {money ? fmtInr(g) : fmtInt(g)} · {g ? fmtPct(a / g, 0) : '—'}</span></div>
              <div className="bar-track" style={{ height: 8 }}><div className="bar-fill" style={{ width: Math.min(100, g ? (a / g) * 100 : 0) + '%', background: !money && g && a >= g ? 'var(--good)' : money && a > g ? 'var(--crit)' : undefined }} /></div>
            </div>
          ))}
          <div className="small muted">Gap: {fmtInt(snap.gaps.registrations_needed)} more registrations and {pre ? '—' : fmtInt(snap.gaps.visitors_needed)} more verified visitors needed. Target history: {tg.history.map((h) => `${h.version} (${h.effective_at.slice(0, 10)})`).join(' → ')}{tg.overridden.length ? ' → user override' : ''}.</div>
        </div>
      </div>

      <div className="card">
        <div className="card-h"><h3 className="card-t">Campaign performance</h3><span className="card-s">efficiency = {pre ? 'cost per registration (attendance not yet observable)' : 'cost per verified attendee'} · blended {fmtInr(blendedEff)}</span></div>
        <div className="scroll-x">
          <table className="t">
            <thead><tr><th>Campaign</th><th className="n">Spend</th><th className="n" title="Simulated planning budgets">Budget*</th><th className="n">Identified</th><th className="n">Registered</th><th className="n">Confirmed</th><th className="n">Attended</th><th className="n">Show rate</th><th className="n">CPR</th><th style={{ minWidth: 130 }}>{pre ? 'Cost / registration' : 'Cost / attendee'}</th><th>Call</th></tr></thead>
            <tbody>
              {snap.campaigns.map((c) => {
                const eff = pre ? c.derived.cpr : c.derived.cpa;
                const rec = snap.recommendations.find((r) => r.campaign_id === c.id);
                return (
                  <tr key={c.id}>
                    <td><div className="row"><CampaignDot ws={ws} id={c.id} /><a href="#campaigns">{c.name}</a></div><div className="tiny muted">{c.owner} · {c.data_basis}</div></td>
                    <td className="n">{fmtInr(c.metrics.spend)}</td><td className="n">{fmtInr(c.budget)}</td><td className="n">{fmtInt(c.metrics.identified)}</td><td className="n">{fmtInt(c.metrics.registrations)}</td><td className="n">{fmtInt(c.metrics.confirmed)}</td><td className="n">{pre ? '—' : fmtInt(c.metrics.attended)}</td><td className="n">{fmtPct(c.derived.show_rate)}</td><td className="n">{fmtInr(c.derived.cpr)}</td>
                    <td><div className="row" title={fmtInr(eff)}><div className="bar-track" style={{ flex: 1, marginTop: 0, height: 8 }}><div className="bar-fill" style={{ width: ((eff || 0) / maxEff) * 100 + '%', background: eff && blendedEff && eff > 1.5 * blendedEff ? 'var(--crit)' : eff && blendedEff && eff <= 0.8 * blendedEff ? 'var(--good)' : '#84b9f3' }} /></div><span className="small" style={{ width: 50, textAlign: 'right' }}>{fmtInr(eff)}</span></div></td>
                    <td title={rec?.reason}><DecisionPill d={rec?.decision} /></td>
                  </tr>
                );
              })}
              {!sel.length && <tr><td><div className="row"><span className="dot" style={{ background: '#c0c5ce' }} />Unattributed walk-ins</div><div className="tiny muted">verified visitors with no registration</div></td><td className="n">—</td><td className="n">—</td><td className="n">{fmtInt(t.identified_unattributed)}</td><td className="n">—</td><td className="n">—</td><td className="n">{pre ? '—' : fmtInt(t.walkins)}</td><td colSpan={4}></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>Scale ≤ 80% of blended efficiency; Stop/restructure ≥ 150%; otherwise Iterate; &lt; 30 registrations = insufficient data. Campaign budgets are simulated planning values (the source has only a total approved budget).</div>
      </div>
    </>
  );
}
