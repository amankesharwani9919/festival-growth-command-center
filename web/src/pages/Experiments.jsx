import React, { useMemo, useState } from 'react';
import { EXPERIMENT_STATUSES, DECISIONS, validateExperiment } from '../../../shared/engine.js';
import { computePlan } from '../../../shared/plan.js';
import { Modal, SimTag, DecisionPill, confirmDialog } from '../components.jsx';
import { fmtInr, fmtInt, fmtDate } from '../format.js';
import { askCopilot } from '../Copilot.jsx';

const FIELDS = [
  ['name', 'Experiment name', 'full'], ['strategy', 'Strategy / what we do', 'full', 'area'], ['hypothesis', 'Hypothesis', 'full', 'area'], ['audience', 'Target audience', 'full'],
  ['owner', 'Owner'], ['budget', 'Budget (₹)', '', 'number'], ['expected_impact', 'Expected impact', 'full'], ['kpi', 'Primary KPI', 'full'], ['baseline', 'Baseline', 'full'],
  ['success_threshold', 'Success threshold (scale)'], ['failure_threshold', 'Failure threshold (stop)'], ['start_date', 'Start', '', 'date'], ['end_date', 'End', '', 'date'],
  ['status', 'Status', '', 'status'], ['decision', 'Decision', '', 'decision'], ['actual_result', 'Actual result (observed)', 'full', 'area'],
];
const blank = { name: '', strategy: '', hypothesis: '', audience: '', owner: '', budget: '', expected_impact: '', kpi: '', baseline: '', success_threshold: '', failure_threshold: '', start_date: '', end_date: '', status: 'Planned', decision: 'Pending', actual_result: '' };

function ExperimentForm({ initial, onSave, onClose, onDelete }) {
  const [f, setF] = useState({ ...blank, ...initial });
  const [errors, setErrors] = useState([]);
  const save = async () => {
    const doc = { ...f, budget: f.budget === '' ? null : Number(f.budget) };
    const e = validateExperiment(doc); setErrors(e); if (e.length) return;
    try { await onSave(doc); onClose(); } catch (err) { setErrors([String(err.message || err)]); }
  };
  return (
    <Modal title={initial.id ? `Edit: ${initial.name}` : 'New growth experiment'} sub="Record the hypothesis and thresholds before launch; fill in the actual result and decision when the test reads out." onClose={onClose}
      footer={<>{onDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={onDelete}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="form-grid">
        {FIELDS.map(([k, l, w, type]) => (
          <label key={k} className={'f ' + (w || '')}>{l}
            {type === 'area' ? <textarea className="input" rows={2} value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              : type === 'status' ? <select className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{EXPERIMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              : type === 'decision' ? <select className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{DECISIONS.map((s) => <option key={s}>{s}</option>)}</select>
              : <input className="input" type={type || 'text'} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
          </label>
        ))}
      </div>
      {errors.length > 0 && <div className="errors">{errors.join('; ')}</div>}
    </Modal>
  );
}

export default function Experiments({ ws, actions }) {
  const [editing, setEditing] = useState(null);
  const plan = useMemo(() => computePlan(ws), [ws]);
  const modelFor = (bet) => { if (!plan.ok) return null; const b = plan.base.rows.find((r) => r.id === bet), s = plan.stretch.rows.find((r) => r.id === bet); return b ? { b, s } : null; };
  const total = ws.experiments.reduce((a, x) => a + (Number(x.budget) || 0), 0);
  return (
    <>
      <div className="banner sim">⚗ These are the five 2027 growth bets from the strategy (Slide 2). Budgets, hypotheses and thresholds are <b>planning data (simulated)</b>; baselines cite the observed 2025 source data. “Model (live)” is recomputed from current workspace data.</div>
      <div className="toolbar"><span className="small muted">{ws.experiments.length} experiments · total budget {fmtInr(total)}</span><button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({ ...blank })}>+ New experiment</button></div>
      <div className="grid g-2">
        {ws.experiments.map((x) => {
          const m = modelFor(x.bet);
          return (
            <div key={x.id} className="card">
              <div className="card-h"><div><div className="row"><span className="pill accent">{x.bet || x.id}</span><h3 className="card-t">{x.name}</h3>{x.simulated && <SimTag>plan</SimTag>}</div><div className="small muted" style={{ marginTop: 4 }}>{x.owner} · {fmtInr(x.budget)} · {fmtDate(x.start_date)} → {fmtDate(x.end_date)}</div></div>
                <div className="row"><span className="pill">{x.status}</span><DecisionPill d={x.decision} /></div></div>
              <div className="small" style={{ marginBottom: 8 }}><b>Hypothesis.</b> {x.hypothesis}</div>
              <div className="stat-line"><span className="muted">KPI</span><span style={{ textAlign: 'right', maxWidth: '70%' }}>{x.kpi}</span></div>
              <div className="stat-line"><span className="muted">Baseline (observed 2025)</span><span style={{ textAlign: 'right', maxWidth: '65%' }}>{x.baseline}</span></div>
              <div className="stat-line"><span className="muted">Scale if</span><span style={{ color: 'var(--good)', textAlign: 'right', maxWidth: '70%' }}>{x.success_threshold}</span></div>
              <div className="stat-line"><span className="muted">Stop if</span><span style={{ color: 'var(--crit)', textAlign: 'right', maxWidth: '70%' }}>{x.failure_threshold}</span></div>
              <div className="stat-line"><span className="muted">Model (live)</span><span>{m ? `+${fmtInt(m.b.attendees)} attendees base / +${fmtInt(m.s.attendees)} stretch · ${fmtInr(m.b.cost_per_attendee)}/attendee` : x.expected_impact}</span></div>
              <div className="stat-line"><span className="muted">Actual result</span><span>{x.actual_result || <span className="muted">not yet observed</span>}</span></div>
              <div className="toolbar" style={{ marginTop: 10 }}>
                <span className="small muted">Decision:</span>
                {['Scale', 'Iterate', 'Stop'].map((d) => <button key={d} className={'btn sm' + (x.decision === d ? ' primary' : '')} onClick={() => actions.update('experiments', x.id, { decision: d })}>{d}</button>)}
                <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setEditing(x)}>Edit</button>
                <button className="btn sm ghost" onClick={() => askCopilot(`Review experiment ${x.id} (${x.name}): is the design sound, are the thresholds right given our data, and what would make us scale or stop it?`)}>✦</button>
              </div>
            </div>
          );
        })}
      </div>
      {editing && <ExperimentForm initial={editing} onClose={() => setEditing(null)} onDelete={editing.id ? async () => { if (await confirmDialog('Delete this experiment?')) { await actions.remove('experiments', editing.id); setEditing(null); } } : null} onSave={(d) => (d.id ? actions.update('experiments', d.id, d) : actions.create('experiments', d))} />}
    </>
  );
}
