import React, { useMemo, useState } from 'react';
import { METRIC_FIELDS, CAMPAIGN_STATUSES, validateCampaign } from '../../../shared/engine.js';
import { CampaignDot, Modal, SimTag, DecisionPill, confirmDialog } from '../components.jsx';
import { fmtInt, fmtInr, fmtPct, fmtDate } from '../format.js';
import { askCopilot } from '../Copilot.jsx';

const LABELS = { spend: 'Spend (₹)', impressions: 'Impressions / reach', clicks: 'Clicks', sessions: 'Landing sessions', identified: 'Identified leads', registrations: 'Registrations', confirmed: 'Confirmed', attended: 'Attendance (verified)' };
const CHANNELS = ['ambassadors', 'paid_social', 'creators', 'college_partners', 'referrals', 'organic', 'community', 'whatsapp', 'hyperlocal', 'email', 'other'];
const blank = { name: '', channel: 'other', audience: '', objective: '', owner: '', start_date: '', end_date: '', budget: '', status: 'auto', notes: '', overrides: {} };

function CampaignForm({ initial, snapRow, onSave, onClose, onDelete }) {
  const [f, setF] = useState(() => ({ ...blank, ...initial, overrides: { ...(initial.overrides || {}) } }));
  const [errors, setErrors] = useState([]);
  const isSource = initial.origin === 'source';
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setM = (k, v) => setF((x) => ({ ...x, overrides: { ...x.overrides, [k]: v } }));
  const save = async () => {
    const doc = { ...f, budget: f.budget === '' ? null : Number(f.budget) };
    const ov = {};
    for (const k of METRIC_FIELDS) if (doc.overrides[k] !== '' && doc.overrides[k] != null) ov[k] = Number(doc.overrides[k]);
    doc.overrides = ov;
    const e = validateCampaign(doc);
    setErrors(e);
    if (e.length) return;
    try { await onSave(doc); onClose(); } catch (err) { setErrors([String(err.message || err)]); }
  };
  return (
    <Modal title={initial.id ? `Edit ${initial.name}` : 'New campaign'} sub={isSource ? 'Source-data campaign: metrics are computed from the dataset. Typing a value below overrides that field (flagged everywhere as “manual override”); clear it to return to source data.' : 'Manually entered campaign: metrics are totals you enter. Leave unknown fields blank — they are treated as missing, not zero.'} onClose={onClose}
      footer={<>{onDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={onDelete}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save campaign</button></>}>
      <div className="form-grid">
        <label className="f full">Campaign name<input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Hostel WhatsApp blitz" /></label>
        <label className="f">Channel<select className="input" value={f.channel} onChange={(e) => set('channel', e.target.value)}>{[...new Set([f.channel, ...CHANNELS])].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="f">Owner<input className="input" value={f.owner} onChange={(e) => set('owner', e.target.value)} /></label>
        <label className="f full">Audience<input className="input" value={f.audience} onChange={(e) => set('audience', e.target.value)} /></label>
        <label className="f full">Objective<input className="input" value={f.objective} onChange={(e) => set('objective', e.target.value)} /></label>
        <label className="f">Start date<input className="input" type="date" value={f.start_date || ''} onChange={(e) => set('start_date', e.target.value)} /></label>
        <label className="f">End date<input className="input" type="date" value={f.end_date || ''} onChange={(e) => set('end_date', e.target.value)} /></label>
        <label className="f">Budget (₹) {f.budget_is_simulated && <SimTag />}<input className="input" type="number" min="0" value={f.budget ?? ''} onChange={(e) => set('budget', e.target.value)} /></label>
        <label className="f">Status<select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{CAMPAIGN_STATUSES.map((s) => <option key={s} value={s}>{s === 'auto' ? 'Auto (from dates)' : s}</option>)}</select></label>
      </div>
      <div className="section-title" style={{ margin: '18px 0 8px' }}>Performance metrics</div>
      <div className="form-grid">
        {METRIC_FIELDS.map((k) => (
          <label key={k} className="f">{LABELS[k]}{isSource && f.overrides[k] !== undefined && f.overrides[k] !== '' && <span className="pill warn">override</span>}
            <input className="input" type="number" value={f.overrides[k] ?? ''} placeholder={isSource ? `source: ${snapRow ? fmtInt(snapRow.metrics[k]) : '—'}` : 'blank = unknown'} onChange={(e) => setM(k, e.target.value)} />
          </label>
        ))}
      </div>
      {isSource && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setF((x) => ({ ...x, overrides: {} }))}>Reset all metrics to source data</button>}
      <label className="f full" style={{ marginTop: 12 }}>Notes<textarea className="input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></label>
      {errors.length > 0 && <div className="errors">{errors.map((e) => <div key={e}>{e}</div>)}</div>}
    </Modal>
  );
}

export default function Campaigns({ ws, snap, actions }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [editing, setEditing] = useState(null);
  const rows = useMemo(() => snap.campaigns.filter((c) => (!q || (c.name + c.owner + c.channel + c.audience).toLowerCase().includes(q.toLowerCase())) && (!status || c.status === status) && (!channel || c.channel === channel)), [snap, q, status, channel]);
  const wsCampaign = (id) => ws.campaigns.find((c) => c.id === id);
  const deleted = ws.campaigns.filter((c) => c.deleted);
  const pre = snap.phase === 'pre-event';
  const del = async (c) => { if (await confirmDialog(`Delete “${c.name}”? It will be removed from all analytics.${c.origin === 'source' ? ' Source data is kept and can be restored.' : ''}`)) { await actions.remove('campaigns', c.id); setEditing(null); } };

  return (
    <>
      <div className="toolbar">
        <input className="input" style={{ width: 260 }} placeholder="Search name, owner, channel, audience…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['Planned', 'Active', 'Paused', 'Stopped', 'Completed'].map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input" style={{ width: 170 }} value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All channels</option>{[...new Set(snap.campaigns.map((c) => c.channel))].map((s) => <option key={s}>{s}</option>)}</select>
        <span className="small muted">{rows.length} of {snap.campaigns.length}</span>
        <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({ ...blank })}>+ New campaign</button>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="scroll-x"><table className="t">
          <thead><tr><th>Campaign</th><th>Status</th><th>Dates</th><th className="n">Budget</th><th className="n">Spend</th><th className="n">Used</th><th className="n">Clicks</th><th className="n">Registered</th><th className="n">Attended</th><th className="n">CPR</th><th className="n">Cost/attendee</th><th>Call</th><th></th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const rec = snap.recommendations.find((r) => r.campaign_id === c.id);
              const w = wsCampaign(c.id);
              return (
                <tr key={c.id}>
                  <td style={{ minWidth: 220 }}><div className="row"><CampaignDot ws={ws} id={c.id} /><b>{c.name}</b></div><div className="tiny muted">{c.channel} · {c.owner || 'no owner'} · {c.data_basis}{c.overridden.length ? ` (${c.overridden.join(', ')})` : ''}</div></td>
                  <td><select className="input" style={{ width: 130, padding: '3px 6px' }} value={w.status || 'auto'} onChange={(e) => actions.update('campaigns', c.id, { status: e.target.value })} aria-label="Status">{CAMPAIGN_STATUSES.map((s) => <option key={s} value={s}>{s === 'auto' ? `Auto · ${c.status}` : s}</option>)}</select></td>
                  <td className="small">{fmtDate(c.start_date)}<br /><span className="muted">→ {fmtDate(c.end_date)}</span></td>
                  <td className="n">{fmtInr(c.budget)}{c.budget_is_simulated && <div><SimTag /></div>}</td>
                  <td className="n">{fmtInr(c.metrics.spend)}</td>
                  <td className="n" style={{ color: c.derived.budget_utilization > 1 ? 'var(--crit)' : undefined }}>{fmtPct(c.derived.budget_utilization, 0)}</td>
                  <td className="n">{fmtInt(c.metrics.clicks)}</td>
                  <td className="n">{fmtInt(c.metrics.registrations)}</td>
                  <td className="n">{pre ? '—' : fmtInt(c.metrics.attended)}</td>
                  <td className="n">{fmtInr(c.derived.cpr)}</td>
                  <td className="n">{fmtInr(c.derived.cpa)}</td>
                  <td><DecisionPill d={rec?.decision} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="btn sm" onClick={() => setEditing(w)}>Edit</button> <button className="btn sm ghost" title="Ask AI about this campaign" onClick={() => askCopilot(`How is ${c.name} performing and why? What should we do with it?`)}>✦</button></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={13} className="empty">No campaigns match these filters.</td></tr>}
          </tbody>
        </table></div>
      </div>
      {deleted.length > 0 && <div className="small muted">Deleted source campaigns (excluded from analytics): {deleted.map((c) => <button key={c.id} className="btn sm" style={{ marginLeft: 6 }} onClick={() => actions.update('campaigns', c.id, { deleted: false })}>Restore {c.name}</button>)}</div>}
      {editing && <CampaignForm initial={editing} snapRow={snap.campaigns.find((c) => c.id === editing.id)} onClose={() => setEditing(null)} onDelete={editing.id ? () => del(editing) : null}
        onSave={(doc) => (doc.id ? actions.update('campaigns', doc.id, doc) : actions.create('campaigns', doc))} />}
    </>
  );
}
