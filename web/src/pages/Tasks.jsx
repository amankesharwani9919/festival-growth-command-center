import React, { useMemo, useState } from 'react';
import { TASK_STATUSES, PRIORITIES, validateTask, taskViews, todayIST } from '../../../shared/engine.js';
import { Modal, SimTag, confirmDialog } from '../components.jsx';
import { fmtDate } from '../format.js';

const blank = { title: '', owner: '', due_date: '', priority: 'Medium', status: 'To do', link_type: 'none', link_id: '', notes: '' };
const PCLS = { Critical: 'crit', High: 'serious', Medium: 'warn', Low: '' };

function TaskForm({ ws, initial, onSave, onClose, onDelete }) {
  const [f, setF] = useState({ ...blank, ...initial });
  const [errors, setErrors] = useState([]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => { const e = validateTask(f); setErrors(e); if (e.length) return; try { await onSave(f); onClose(); } catch (err) { setErrors([String(err.message || err)]); } };
  const owners = [...new Set([...ws.campaigns.map((c) => c.owner), ...ws.tasks.map((t) => t.owner)].filter(Boolean))];
  return (
    <Modal title={initial.id ? 'Edit task' : 'New task'} onClose={onClose} footer={<>{onDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={onDelete}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save task</button></>}>
      <div className="form-grid">
        <label className="f full">Title<input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
        <label className="f">Owner<input className="input" list="owners" value={f.owner} onChange={(e) => set('owner', e.target.value)} /><datalist id="owners">{owners.map((o) => <option key={o} value={o} />)}</datalist></label>
        <label className="f">Deadline<input className="input" type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} /></label>
        <label className="f">Priority<select className="input" value={f.priority} onChange={(e) => set('priority', e.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="f">Status<select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{TASK_STATUSES.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="f">Linked to<select className="input" value={f.link_type} onChange={(e) => setF({ ...f, link_type: e.target.value, link_id: '' })}><option value="none">Nothing</option><option value="campaign">Campaign</option><option value="experiment">Experiment</option></select></label>
        <label className="f">Item<select className="input" value={f.link_id} disabled={f.link_type === 'none'} onChange={(e) => set('link_id', e.target.value)}><option value="">—</option>
          {(f.link_type === 'campaign' ? ws.campaigns.filter((c) => !c.deleted) : f.link_type === 'experiment' ? ws.experiments : []).map((x) => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}</select></label>
        <label className="f full">Notes<textarea className="input" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></label>
      </div>
      {errors.length > 0 && <div className="errors">{errors.join('; ')}</div>}
    </Modal>
  );
}

export default function Tasks({ ws, actions }) {
  const today = todayIST();
  const [view, setView] = useState('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const views = useMemo(() => taskViews(ws.tasks, today), [ws.tasks, today]);
  const rank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const rows = views[view].filter((t) => !q || (t.title + t.owner + t.notes).toLowerCase().includes(q.toLowerCase())).slice().sort((a, b) => (a.status === 'Completed') - (b.status === 'Completed') || rank[a.priority] - rank[b.priority] || String(a.due_date || '9').localeCompare(String(b.due_date || '9')));
  const linkName = (t) => t.link_type === 'campaign' ? ws.campaigns.find((c) => c.id === t.link_id)?.name : t.link_type === 'experiment' ? ws.experiments.find((x) => x.id === t.link_id)?.name : null;
  const TABS = [['all', 'All'], ['pending', 'Pending'], ['in_progress', 'In progress'], ['completed', 'Completed'], ['overdue', 'Overdue']];
  return (
    <>
      <div className="toolbar">
        <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={'tab' + (view === k ? ' active' : '')} onClick={() => setView(k)}>{l} <span className={'pill' + (k === 'overdue' && views.overdue.length ? ' crit' : '')}>{views[k].length}</span></button>)}</div>
        <input className="input" style={{ width: 220 }} placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="small muted">Overdue is judged against today ({fmtDate(today)} IST).</span>
        <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing({ ...blank })}>+ New task</button>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th style={{ width: 34 }}></th><th>Task</th><th>Owner</th><th>Deadline</th><th>Priority</th><th>Status</th><th>Linked to</th><th></th></tr></thead>
          <tbody>
            {rows.map((t) => {
              const overdue = t.status !== 'Completed' && t.due_date && t.due_date < today;
              return (
                <tr key={t.id} style={t.status === 'Completed' ? { opacity: 0.6 } : null}>
                  <td><input type="checkbox" checked={t.status === 'Completed'} aria-label="Mark completed" onChange={(e) => actions.update('tasks', t.id, { status: e.target.checked ? 'Completed' : 'To do' })} /></td>
                  <td><b style={t.status === 'Completed' ? { textDecoration: 'line-through' } : null}>{t.title}</b>{t.created_by && <span className="pill info" style={{ marginLeft: 6 }}>via AI</span>}{t.simulated && <span style={{ marginLeft: 6 }}><SimTag>plan</SimTag></span>}{t.notes && <div className="tiny muted">{t.notes}</div>}</td>
                  <td>{t.owner || <span className="muted">unassigned</span>}</td>
                  <td style={{ color: overdue ? 'var(--crit)' : undefined, whiteSpace: 'nowrap' }}>{fmtDate(t.due_date)}{overdue && <div className="tiny">overdue</div>}</td>
                  <td><span className={'pill ' + PCLS[t.priority]}>{t.priority}</span></td>
                  <td><select className="input" style={{ width: 125, padding: '3px 6px' }} value={t.status} onChange={(e) => actions.update('tasks', t.id, { status: e.target.value })} aria-label="Task status">{TASK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                  <td className="small">{linkName(t) ? `${t.link_type}: ${linkName(t)}` : <span className="muted">—</span>}</td>
                  <td><button className="btn sm" onClick={() => setEditing(t)}>Edit</button></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="empty">No tasks in this view.</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <TaskForm ws={ws} initial={editing} onClose={() => setEditing(null)} onDelete={editing.id ? async () => { if (await confirmDialog('Delete this task?')) { await actions.remove('tasks', editing.id); setEditing(null); } } : null} onSave={(d) => (d.id ? actions.update('tasks', d.id, d) : actions.create('tasks', d))} />}
    </>
  );
}
