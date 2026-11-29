import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { TOOL_DEFS, executeTool, systemPrompt, SUGGESTED_PROMPTS } from '../../shared/copilot.js';
import { todayIST } from '../../shared/engine.js';
import { IS_ARTIFACT } from './store.jsx';

// ---------------------------------------------------------------- chat store (survives page switches)
const chat = { messages: [], busy: false, listeners: new Set(), pending: null };
const emit = () => { chat.snapshot = { messages: chat.messages, busy: chat.busy }; chat.listeners.forEach((f) => f()); };
chat.snapshot = { messages: [], busy: false };
const subscribe = (f) => { chat.listeners.add(f); return () => chat.listeners.delete(f); };
const setMessages = (fn) => { chat.messages = fn(chat.messages); emit(); };
export function askCopilot(text) { chat.pending = text; window.dispatchEvent(new CustomEvent('copilot-ask')); }

// ---------------------------------------------------------------- minimal safe markdown → React (no innerHTML)
function inline(s, key) {
  const out = []; let rest = s; let i = 0;
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/;
  while (rest) {
    const m = rest.match(re);
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const tok = m[0];
    out.push(tok.startsWith('**') ? <b key={key + '-' + i++}>{tok.slice(2, -2)}</b> : <code key={key + '-' + i++}>{tok.slice(1, -1)}</code>);
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}
export function Markdown({ text }) {
  const lines = String(text || '').split('\n');
  const blocks = []; let list = null; let table = null;
  const flush = () => { if (list) { blocks.push(<ul key={'u' + blocks.length}>{list.map((l, i) => <li key={i}>{inline(l, 'l' + i)}</li>)}</ul>); list = null; } if (table) { const rows = table.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map((r) => r.replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => c.trim())); blocks.push(<table key={'t' + blocks.length}><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (i === 0 ? <th key={j}>{inline(c, 'h' + j)}</th> : <td key={j}>{inline(c, 'c' + j)}</td>))}</tr>)}</tbody></table>); table = null; } };
  lines.forEach((ln, idx) => {
    if (/^\s*\|.*\|\s*$/.test(ln)) { if (list) flush(); (table = table || []).push(ln); return; }
    if (table) flush();
    const li = ln.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (li) { (list = list || []).push(li[1]); return; }
    flush();
    const h = ln.match(/^#{1,4}\s+(.*)/);
    if (h) blocks.push(<h4 key={idx}>{inline(h[1], 'h' + idx)}</h4>);
    else if (ln.trim()) blocks.push(<p key={idx}>{inline(ln, 'p' + idx)}</p>);
  });
  flush();
  return <>{blocks}</>;
}

// ---------------------------------------------------------------- LLM transports
async function askServer(history, asOf) {
  const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history, as_of: asOf }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Chat failed (${r.status})`);
  return j;
}
async function askArtifact(history, ws, asOf) {
  const sample = window.claude?.use ? await Promise.race([window.claude.use('sample'), new Promise((res) => setTimeout(() => res(null), 10000))]) : null;
  if (!sample) throw new Error('The AI analyst needs the Claude artifact runtime (open this page in Claude while signed in), or run the full-stack version with an API key.');
  const trace = [], proposals = [];
  const ctx = { ws, asOf, today: todayIST() };
  const tools = TOOL_DEFS.map((t) => ({
    name: t.name, description: t.description, inputSchema: t.input_schema,
    execute: async (input) => {
      let out;
      try { out = executeTool(t.name, input || {}, ctx); } catch (e) { out = { ok: false, error: String(e.message || e) }; }
      if (out && out.__proposal) { proposals.push(out.__proposal); out = { ...out, __proposal: undefined, proposal_index: proposals.length - 1 }; }
      trace.push({ tool: t.name, input, ok: out?.ok !== false });
      return out;
    },
  }));
  const sys = systemPrompt(ws, asOf, ctx.today);
  const msgs = history.map((m, i) => (i === 0 ? { role: 'user', content: `<instructions>\n${sys}\n</instructions>\n\n${m.content}` } : m));
  const res = await sample(msgs, { tools, cache: false, modelTier: 'default' });
  return { reply: res.text, proposals, trace };
}

export default function Copilot({ ws, actions, full, onClose }) {
  const state = useSyncExternalStore(subscribe, () => chat.snapshot);
  const [input, setInput] = useState('');
  const bodyRef = useRef(null);
  const asOf = ws.settings.as_of;
  const wsRef = useRef(ws); wsRef.current = ws;

  const send = async (text) => {
    const q = (text ?? input).trim();
    if (!q || chat.busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: q }]);
    chat.busy = true; emit();
    try {
      const history = chat.messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, content: m.content })).slice(-14);
      while (history.length && history[0].role !== 'user') history.shift();
      for (let k = history.length - 1; k > 0; k--) if (history[k].role === history[k - 1].role) { history[k - 1] = { ...history[k - 1], content: history[k - 1].content + '\n\n' + history[k].content }; history.splice(k, 1); }
      const r = IS_ARTIFACT ? await askArtifact(history, wsRef.current, asOf) : await askServer(history, asOf);
      setMessages((m) => [...m, { role: 'assistant', content: r.reply || '(no answer)', trace: r.trace, proposals: (r.proposals || []).map((p) => ({ ...p, state: 'pending' })), asOf }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', content: String(e.message || e) }]);
    } finally { chat.busy = false; emit(); }
  };
  useEffect(() => {
    const f = () => { if (chat.pending) { const t = chat.pending; chat.pending = null; send(t); } };
    window.addEventListener('copilot-ask', f);
    f();
    return () => window.removeEventListener('copilot-ask', f);
  });
  useEffect(() => { bodyRef.current?.scrollTo({ top: 1e9, behavior: 'smooth' }); }, [state.messages.length, state.busy]);

  const decide = async (mi, pi, ok) => {
    const p = chat.messages[mi].proposals[pi];
    let note;
    if (ok) {
      try {
        if (p.kind === 'create_task') { const d = await actions.create('tasks', p.data); note = `✓ Confirmed by user: task “${d.title}” created (id ${d.id}).`; }
        else if (p.kind === 'update_campaign') { await actions.update('campaigns', p.id, p.data); note = `✓ Confirmed by user: ${p.summary}. Saved.`; }
        else if (p.kind === 'update_experiment') { await actions.update('experiments', p.id, p.data); note = `✓ Confirmed by user: ${p.summary}. Saved.`; }
      } catch (e) { note = `✗ Could not save: ${e.message}`; ok = false; }
    } else note = `User cancelled: ${p.summary}. Nothing was saved.`;
    setMessages((m) => m.map((x, i) => (i === mi ? { ...x, proposals: x.proposals.map((y, j) => (j === pi ? { ...y, state: ok ? 'done' : 'cancelled' } : y)) } : x)).concat([{ role: 'assistant', content: note, note: true }]));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }} className={full ? 'card' : ''}>
      <div className="cp-head">
        <div className="brand-mark" style={{ width: 26, height: 26, fontSize: 12 }}>✦</div>
        <div style={{ flex: 1 }}><div style={{ fontWeight: 650 }}>AI Growth Analyst</div><div className="tiny muted">Grounded in live workspace data · snapshot {asOf} · writes need your confirmation</div></div>
        {state.messages.length > 0 && <button className="btn sm ghost" onClick={() => setMessages(() => [])}>Clear</button>}
        {onClose && <button className="btn sm ghost" onClick={onClose} aria-label="Close analyst">✕</button>}
      </div>
      <div className="cp-body" ref={bodyRef}>
        {!state.messages.length && (
          <>
            <div className="small muted">Ask about performance, bottlenecks, budget moves, forecasts or the 2027 plan. Every answer is computed from current campaigns, targets, budgets, experiments and tasks — including your edits.</div>
            <div className="chips">{SUGGESTED_PROMPTS.map((p) => <button key={p} className="chip" onClick={() => send(p)}>{p}</button>)}</div>
          </>
        )}
        {state.messages.map((m, i) => (
          <div key={i} className={'msg ' + (m.role === 'user' ? 'user' : 'assistant')} style={m.role === 'error' ? { background: 'var(--crit-bg)', color: 'var(--crit)' } : m.note ? { background: 'transparent', padding: '0 4px', color: 'var(--text-2)', fontSize: 12 } : null}>
            {m.role === 'user' ? m.content : <Markdown text={m.content} />}
            {m.proposals?.map((p, j) => (
              <div key={j} className={'proposal ' + p.state} style={{ marginTop: 8 }}>
                <div className="tiny muted" style={{ marginBottom: 4 }}>{p.kind === 'create_task' ? 'PROPOSED TASK' : 'PROPOSED CHANGE'} · awaiting your confirmation</div>
                <div><b>{p.summary}</b></div>
                {p.reason && <div className="small muted">{p.reason}</div>}
                {p.kind === 'create_task' && p.data.notes && <div className="small muted">{p.data.notes}</div>}
                {p.diff && <div className="small" style={{ marginTop: 4 }}>{p.diff.map((d) => <div key={d.field}><code>{d.field}</code> {String(d.before ?? '—')} → <b>{String(d.after)}</b></div>)}</div>}
                {p.state === 'pending' ? <div className="toolbar" style={{ marginTop: 8 }}><button className="btn sm primary" onClick={() => decide(i, j, true)}>Confirm</button><button className="btn sm" onClick={() => decide(i, j, false)}>Cancel</button></div>
                  : <div className="small" style={{ marginTop: 6 }}>{p.state === 'done' ? '✓ Saved' : 'Cancelled'}</div>}
              </div>
            ))}
            {m.trace?.length > 0 && <div className="trace" title="Tools the analyst called to ground this answer">{m.trace.map((t, k) => <span key={k}>{t.tool}{t.ok ? '' : ' ✗'}</span>)}</div>}
          </div>
        ))}
        {state.busy && <div className="typing">Analysing workspace data…</div>}
      </div>
      <div className="cp-foot">
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="row">
          <textarea className="input" rows={2} placeholder="Ask the analyst… (Enter to send, Shift+Enter for new line)" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} style={{ resize: 'none' }} />
          <button className="btn primary" disabled={state.busy || !input.trim()}>Send</button>
        </form>
      </div>
    </div>
  );
}
