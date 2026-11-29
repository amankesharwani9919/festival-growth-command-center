import React, { useMemo, useState } from 'react';
import { campaignFunnel, safeDiv } from '../../../shared/engine.js';
import { CampaignDot } from '../components.jsx';
import { fmtInt, fmtPct, fmtInr } from '../format.js';
import { askCopilot } from '../Copilot.jsx';

const STAGE_KEYS = [
  ['ctr', 'Impr → Click'], ['click_to_session', 'Click → Session'], ['session_to_identified', 'Session → Identified'],
  ['identified_to_registration', 'Identified → Registered'], ['registration_to_confirmed', 'Registered → Confirmed'], ['confirmed_to_attended', 'Confirmed → Attended'], ['show_rate', 'Registered → Attended'],
];

function FunnelBars({ stages }) {
  const anon = stages.filter((s) => !s.identified), ppl = stages.filter((s) => s.identified);
  const block = (list, cls) => {
    const max = Math.max(...list.map((s) => s.value || 0), 1);
    let worst = null;
    list.forEach((s, i) => { if (i > 0 && s.drop_off != null && (!worst || s.drop_off > worst.drop_off)) worst = s; });
    return list.map((s, i) => (
      <React.Fragment key={s.key}>
        {i > 0 && <div className={'funnel-step' + (worst === s && cls !== 'anon' ? ' worst' : '')}>↓ {fmtPct(s.conversion)} convert · {fmtInt(s.lost)} lost{worst === s && cls !== 'anon' ? ' — largest person-level drop' : ''}</div>}
        <div className="funnel-row">
          <div className="small"><b>{s.label}</b><div className="tiny muted">{s.unit || (s.identified ? 'distinct people' : 'anonymous events')}</div></div>
          <div><div className={'funnel-bar ' + (cls || '')} style={{ width: s.value == null ? 0 : Math.max(0.5, (s.value / max) * 100) + '%' }}>{s.value == null ? '' : fmtInt(s.value)}</div>{s.value == null && <span className="small muted">not observable before the event</span>}</div>
          <div className="funnel-conv">{i === 0 && list === anon ? '' : s.conversion != null ? <><b>{fmtPct(s.conversion)}</b> of previous</> : ''}</div>
        </div>
      </React.Fragment>
    ));
  };
  const bridge = safeDiv(ppl[0]?.value, anon[anon.length - 1]?.value);
  return (
    <>
      <div className="small muted" style={{ marginBottom: 4 }}>Anonymous acquisition (event counts, not people)</div>
      {block(anon, 'anon')}
      <div className="funnel-step">↓ {fmtPct(bridge)} sessions → identified person (identity boundary)</div>
      <div className="small muted" style={{ margin: '8px 0 4px' }}>Identified people</div>
      {block(ppl)}
    </>
  );
}

export default function FunnelPage({ ws, snap }) {
  const [cid, setCid] = useState('all');
  const c = snap.campaigns.find((x) => x.id === cid);
  const funnel = c ? campaignFunnel(c, snap.phase) : snap.funnel;
  const pre = snap.phase === 'pre-event';
  const overall = {
    ctr: safeDiv(snap.totals.clicks, snap.totals.impressions), click_to_session: safeDiv(snap.totals.sessions, snap.totals.clicks), session_to_identified: safeDiv(snap.totals.identified_campaign, snap.totals.sessions),
    identified_to_registration: safeDiv(snap.totals.registrations, snap.totals.identified_campaign), registration_to_confirmed: safeDiv(snap.totals.confirmed, snap.totals.registrations), confirmed_to_attended: snap.totals.confirmed_to_attended, show_rate: snap.totals.show_rate,
  };
  const keys = STAGE_KEYS.filter(([k]) => !(pre && (k === 'confirmed_to_attended' || k === 'show_rate')));
  const best = useMemo(() => Object.fromEntries(keys.map(([k]) => {
    const vals = snap.campaigns.filter((x) => x.derived.sufficient).map((x) => [x.id, x.derived[k]]).filter(([, v]) => v != null);
    vals.sort((a, b) => b[1] - a[1]);
    return [k, vals[0]?.[0]];
  })), [snap]);
  const bottlenecks = snap.campaigns.map((x) => {
    let worst = null;
    for (const [k, l] of keys.slice(2)) {
      if (k === 'show_rate') continue;
      const v = x.derived[k], o = overall[k];
      if (v == null || !o) continue;
      const ratio = v / o;
      if (!worst || ratio < worst.ratio) worst = { k, l, ratio, v, o };
    }
    return { c: x, worst };
  });
  const endKey = pre ? 'identified_to_registration' : 'show_rate';
  const bestEnd = snap.campaigns.filter((x) => x.derived.sufficient && x.derived[endKey] != null).sort((a, b) => b.derived[endKey] - a.derived[endKey])[0];
  const shade = (v, o) => { if (v == null || !o) return {}; const r = v / o; const a = Math.min(1, Math.abs(r - 1) * 1.6); return { background: r >= 1 ? `rgba(37,125,224,${0.08 + a * 0.32})` : `rgba(236,70,71,${0.06 + a * 0.3})` }; };

  return (
    <>
      <div className="grid g-3">
        <div className="card"><div className="kpi-label">Largest person-level drop-off</div><div className="kpi-value" style={{ fontSize: 18 }}>{snap.funnel.largest_person_level_drop ? `${snap.funnel.largest_person_level_drop.from} → ${snap.funnel.largest_person_level_drop.to}` : '—'}</div><div className="kpi-foot">{snap.funnel.largest_person_level_drop ? `${fmtPct(snap.funnel.largest_person_level_drop.drop_off)} drop · ${fmtInt(snap.funnel.largest_person_level_drop.lost)} people lost` : 'insufficient data'}</div></div>
        <div className="card"><div className="kpi-label">Best converting channel ({pre ? 'identified → registered' : 'registered → attended'})</div><div className="kpi-value" style={{ fontSize: 18 }}>{bestEnd ? <span className="row"><CampaignDot ws={ws} id={bestEnd.id} />{bestEnd.name}</span> : '—'}</div><div className="kpi-foot">{bestEnd ? `${fmtPct(bestEnd.derived[endKey])} vs ${fmtPct(overall[endKey])} overall · cost/attendee ${fmtInr(bestEnd.derived.cpa)}` : ''}</div></div>
        <div className="card"><div className="kpi-label">Registrations not converting</div><div className="kpi-value" style={{ fontSize: 18 }}>{fmtInt(snap.totals.cancelled)} cancelled · {fmtInt(snap.totals.waitlisted)} waitlisted</div><div className="kpi-foot">{fmtInt(snap.totals.interested)} still “interested” (never confirmed){!pre && ` · ${fmtInt(snap.totals.confirmed - snap.totals.registered_attendees)} confirmed no-shows`}</div></div>
      </div>
      <div className="grid g-2">
        <div className="card">
          <div className="card-h"><h3 className="card-t">Acquisition → attendance funnel</h3>
            <select className="input" style={{ width: 220 }} value={cid} onChange={(e) => setCid(e.target.value)}><option value="all">All campaigns</option>{snap.campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </div>
          <FunnelBars stages={funnel.stages} />
          <div className="tiny muted" style={{ marginTop: 8 }}>{snap.funnel.note} Bar widths are relative within each block. Unattributed walk-ins ({fmtInt(snap.totals.walkins)}) are visitors outside this funnel.</div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => askCopilot(c ? `Diagnose the funnel for ${c.name}: where is its bottleneck versus the overall funnel, and what should we change?` : 'Where is our biggest funnel bottleneck, and what should we do about it?')}>✦ Ask AI to diagnose this funnel</button>
        </div>
        <div className="card">
          <div className="card-h"><h3 className="card-t">Bottleneck by campaign</h3><span className="card-s">stage converting worst vs. the all-campaign rate</span></div>
          <div className="scroll-x"><table className="t"><thead><tr><th>Campaign</th><th>Weakest stage</th><th className="n">Rate</th><th className="n">All</th><th className="n">Index</th></tr></thead>
            <tbody>{bottlenecks.map(({ c: x, worst }) => (
              <tr key={x.id}><td><div className="row"><CampaignDot ws={ws} id={x.id} />{x.name}</div></td><td>{worst ? worst.l : <span className="muted">insufficient data</span>}</td><td className="n">{worst ? fmtPct(worst.v) : '—'}</td><td className="n">{worst ? fmtPct(worst.o) : '—'}</td><td className="n" style={{ color: worst && worst.ratio < 0.85 ? 'var(--crit)' : undefined }}>{worst ? Math.round(worst.ratio * 100) : '—'}</td></tr>
            ))}</tbody></table></div>
          <div className="tiny muted" style={{ marginTop: 8 }}>Index 100 = overall rate. Below 85 is flagged red.</div>
        </div>
      </div>
      <div className="card">
        <div className="card-h"><h3 className="card-t">Stage conversion by campaign</h3><span className="card-s">blue = above overall, red = below · ★ best per stage (sufficient data only)</span></div>
        <div className="scroll-x"><table className="t">
          <thead><tr><th>Campaign</th>{keys.map(([k, l]) => <th key={k} className="n">{l}</th>)}</tr></thead>
          <tbody>
            {snap.campaigns.map((x) => (
              <tr key={x.id}><td><div className="row"><CampaignDot ws={ws} id={x.id} />{x.name}</div></td>{keys.map(([k]) => <td key={k} className="n" style={shade(x.derived[k], overall[k])}>{fmtPct(x.derived[k])}{best[k] === x.id ? ' ★' : ''}</td>)}</tr>
            ))}
            <tr><td><b>Overall</b></td>{keys.map(([k]) => <td key={k} className="n"><b>{fmtPct(overall[k])}</b></td>)}</tr>
          </tbody>
        </table></div>
      </div>
    </>
  );
}
