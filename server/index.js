// Festival Growth Command Center — API server (Express + SQLite via node:sqlite) and AI copilot endpoint.
// Secrets stay here; the browser never sees an API key.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { seedWorkspace } from '../shared/seed.js';
import { snapshot, buildAlerts, validateCampaign, validateTask, validateExperiment, todayIST } from '../shared/engine.js';
import { computePlan } from '../shared/plan.js';
import { TOOL_DEFS, executeTool, systemPrompt } from '../shared/copilot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8787);
const DB_PATH = process.env.DB_PATH || path.join(ROOT, 'data', 'workspace.db');
const SOURCE = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'source.json'), 'utf8'));

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`CREATE TABLE IF NOT EXISTS docs (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (collection, id));`);
const COLLECTIONS = ['campaigns', 'experiments', 'tasks', 'settings', 'activity'];

const all = (col) => db.prepare('SELECT data FROM docs WHERE collection = ? ORDER BY rowid').all(col).map((r) => JSON.parse(r.data));
const get = (col, id) => { const r = db.prepare('SELECT data FROM docs WHERE collection = ? AND id = ?').get(col, id); return r ? JSON.parse(r.data) : null; };
const put = (col, doc) => db.prepare('INSERT INTO docs (collection, id, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(col, doc.id, JSON.stringify(doc), new Date().toISOString());
const del = (col, id) => db.prepare('DELETE FROM docs WHERE collection = ? AND id = ?').run(col, id);
const logActivity = (action, detail) => put('activity', { id: 'A' + Date.now() + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), action, detail });

export function reseed() {
  db.exec('DELETE FROM docs');
  const s = seedWorkspace(SOURCE);
  for (const c of s.campaigns) put('campaigns', c);
  for (const x of s.experiments) put('experiments', x);
  for (const t of s.tasks) put('tasks', t);
  put('settings', s.settings);
  logActivity('reset', 'Workspace reset to the original dataset + starter plan');
}
if (!get('settings', 'settings')) reseed();

const workspace = () => ({ source: SOURCE, campaigns: all('campaigns'), experiments: all('experiments'), tasks: all('tasks'), settings: get('settings', 'settings') || {} });
const newId = (prefix) => prefix + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
const validators = { campaigns: validateCampaign, tasks: validateTask, experiments: validateExperiment };

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, llm: llmConfig().provider || null, db: path.basename(DB_PATH) }));
app.get('/api/source', (req, res) => res.sendFile(path.join(ROOT, 'data', 'source.json')));
app.get('/api/workspace', (req, res) => { const w = workspace(); delete w.source; w.activity = all('activity').slice(-50).reverse(); res.json(w); });
app.get('/api/snapshot', (req, res) => {
  const ws = workspace();
  const s = snapshot(ws, req.query.as_of || ws.settings.as_of);
  res.json({ ...s, series: undefined, alerts: buildAlerts(ws, s, todayIST()) });
});
app.get('/api/plan', (req, res) => res.json(computePlan(workspace())));
app.post('/api/reset', (req, res) => { reseed(); res.json({ ok: true }); });

app.post('/api/:collection', (req, res, next) => {
  const { collection } = req.params;
  if (!['campaigns', 'experiments', 'tasks'].includes(collection)) return next();
  const doc = { ...req.body };
  doc.id = doc.id && !get(collection, doc.id) ? String(doc.id) : newId(collection === 'campaigns' ? 'U' : collection === 'tasks' ? 'T' : 'X');
  if (collection === 'campaigns') { doc.origin = 'user'; doc.overrides = doc.overrides || {}; doc.status = doc.status || 'auto'; }
  const errors = validators[collection](doc);
  if (errors.length) return res.status(400).json({ errors });
  put(collection, doc);
  logActivity('create', `${collection}/${doc.id}: ${doc.name || doc.title}`);
  res.status(201).json(doc);
});
app.put('/api/:collection/:id', (req, res) => {
  const { collection, id } = req.params;
  if (!COLLECTIONS.includes(collection) || collection === 'activity') return res.status(404).json({ errors: ['Unknown collection'] });
  const prev = get(collection, id);
  if (!prev) return res.status(404).json({ errors: ['Not found'] });
  const doc = { ...prev, ...req.body, id };
  if (collection === 'campaigns') { doc.origin = prev.origin; doc.source_id = prev.source_id; }
  const errors = validators[collection] ? validators[collection](doc) : [];
  if (errors.length) return res.status(400).json({ errors });
  put(collection, doc);
  logActivity('update', `${collection}/${id}: ${Object.keys(req.body).join(', ')}`);
  res.json(doc);
});
app.delete('/api/:collection/:id', (req, res) => {
  const { collection, id } = req.params;
  const prev = get(collection, id);
  if (!prev || !['campaigns', 'experiments', 'tasks'].includes(collection)) return res.status(404).json({ errors: ['Not found'] });
  // Source campaigns are soft-deleted so the original dataset is never destroyed (restore via reset or PUT deleted:false).
  if (collection === 'campaigns' && prev.origin === 'source') put(collection, { ...prev, deleted: true });
  else del(collection, id);
  logActivity('delete', `${collection}/${id}`);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- AI copilot
function llmConfig() {
  const p = (process.env.LLM_PROVIDER || (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.OPENAI_API_KEY ? 'openai' : '')).toLowerCase();
  if (p === 'anthropic' && process.env.ANTHROPIC_API_KEY) return { provider: 'anthropic', key: process.env.ANTHROPIC_API_KEY, model: process.env.LLM_MODEL || 'claude-sonnet-5-5', base: process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com' };
  if (p === 'openai' && process.env.OPENAI_API_KEY) return { provider: 'openai', key: process.env.OPENAI_API_KEY, model: process.env.LLM_MODEL || 'gpt-4.1-mini', base: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '') };
  return {};
}
const MAX_STEPS = 8;
async function runAnthropic(cfg, system, messages, ctx, trace, proposals) {
  const tools = TOOL_DEFS.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await fetch(cfg.base + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: cfg.model, max_tokens: 2000, system, tools, messages: msgs }) });
    if (!r.ok) throw new Error(`Anthropic API ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    msgs.push({ role: 'assistant', content: j.content });
    const uses = j.content.filter((b) => b.type === 'tool_use');
    if (!uses.length || j.stop_reason !== 'tool_use') return j.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    const results = uses.map((u) => ({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(runTool(u.name, u.input, ctx, trace, proposals)) }));
    msgs.push({ role: 'user', content: results });
  }
  return 'I stopped after too many analysis steps. Please narrow the question.';
}
async function runOpenAI(cfg, system, messages, ctx, trace, proposals) {
  const tools = TOOL_DEFS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  const msgs = [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.content }))];
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await fetch(cfg.base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` }, body: JSON.stringify({ model: cfg.model, messages: msgs, tools, temperature: 0.2 }) });
    if (!r.ok) throw new Error(`LLM API ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    const m = j.choices[0].message;
    msgs.push(m);
    if (!m.tool_calls?.length) return (m.content || '').trim();
    for (const tc of m.tool_calls) {
      let input = {};
      try { input = JSON.parse(tc.function.arguments || '{}'); } catch { /* keep empty */ }
      msgs.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(runTool(tc.function.name, input, ctx, trace, proposals)) });
    }
  }
  return 'I stopped after too many analysis steps. Please narrow the question.';
}
function runTool(name, input, ctx, trace, proposals) {
  let out;
  try { out = executeTool(name, input, ctx); } catch (e) { out = { ok: false, error: String(e.message || e) }; }
  if (out && out.__proposal) { proposals.push(out.__proposal); out = { ...out, __proposal: undefined, proposal_index: proposals.length - 1 }; }
  trace.push({ tool: name, input, ok: out?.ok !== false });
  return out;
}
app.post('/api/chat', async (req, res) => {
  const cfg = llmConfig();
  if (!cfg.provider) return res.status(503).json({ error: 'No LLM configured. Set ANTHROPIC_API_KEY (or OPENAI_API_KEY + OPENAI_BASE_URL + LLM_MODEL for OpenAI/Gemini-compatible APIs) in the server environment.' });
  const messages = (req.body.messages || []).filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim()).slice(-16);
  if (!messages.length || messages[messages.length - 1].role !== 'user') return res.status(400).json({ error: 'Last message must be from the user' });
  const ws = workspace();
  const asOf = req.body.as_of || ws.settings.as_of;
  const ctx = { ws, asOf, today: todayIST() };
  const trace = [], proposals = [];
  try {
    const system = systemPrompt(ws, asOf, ctx.today);
    const reply = cfg.provider === 'anthropic' ? await runAnthropic(cfg, system, messages, ctx, trace, proposals) : await runOpenAI(cfg, system, messages, ctx, trace, proposals);
    res.json({ reply, proposals, trace, model: cfg.model });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), trace });
  }
});

// ---------------------------------------------------------------- static frontend
const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
if (process.env.NODE_ENV !== 'test') app.listen(PORT, () => console.log(`Growth Command Center on http://localhost:${PORT}  (LLM: ${llmConfig().provider || 'not configured'})`));
export { app, workspace };
