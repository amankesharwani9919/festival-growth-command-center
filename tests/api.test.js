// API + persistence + chat-loop tests. Runs the real server as a child process against a temp SQLite file and a
// mock Anthropic endpoint (scripted tool_use turns) to verify the tool loop, grounding and proposal plumbing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 8899, MOCK = 8898;
const DB = path.join(os.tmpdir(), `gcc-test-${Date.now()}.db`);
let srv, mock;
const seen = [];
const base = `http://localhost:${PORT}`;
const j = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };

function startServer() {
  return new Promise((res) => {
    srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT), DB_PATH: DB, ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_API_URL: `http://localhost:${MOCK}`, LLM_PROVIDER: 'anthropic' }, cwd: path.resolve(import.meta.dirname, '..') });
    srv.stdout.on('data', (d) => { if (String(d).includes('Growth Command Center')) res(); });
    srv.stderr.on('data', () => {});
  });
}
before(async () => {
  // Mock LLM: turn 1 → call list_campaigns; turn 2 → propose_task; turn 3 → final text quoting a tool number.
  mock = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const body = JSON.parse(b); seen.push(body);
      const last = body.messages.at(-1);
      const results = Array.isArray(last.content) ? last.content.filter((x) => x.type === 'tool_result') : [];
      let reply;
      if (!results.length) reply = { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'list_campaigns', input: { sort_by: 'cpr' } }] };
      else if (results[0].tool_use_id === 'tu1') reply = { stop_reason: 'tool_use', content: [{ type: 'text', text: 'checking' }, { type: 'tool_use', id: 'tu2', name: 'propose_task', input: { title: 'Shift ₹20k to College Partnerships', priority: 'High', link_type: 'campaign', link_id: 'C04' } }] };
      else { const top = JSON.parse(body.messages.at(-3).content[0].content).campaigns[0]; reply = { stop_reason: 'end_turn', content: [{ type: 'text', text: `**Answer** — Lowest CPR is ${top.name} at ₹${top.cpr}. Task prepared for your confirmation.` }] }; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply));
    });
  }).listen(MOCK);
  await startServer();
});
after(() => { srv?.kill(); mock?.close(); fs.rmSync(DB, { force: true }); });

test('health + seeded workspace + snapshot', async () => {
  assert.equal((await j('GET', '/api/health')).body.llm, 'anthropic');
  const w = (await j('GET', '/api/workspace')).body;
  assert.equal(w.campaigns.length, 7);
  assert.equal(w.tasks.length, 10);
  assert.equal((await j('GET', '/api/snapshot?as_of=2025-04-20')).body.totals.visitors, 2050);
});

test('campaign CRUD, budget change, metric update, delete — persisted and reflected in KPIs', async () => {
  const c = await j('POST', '/api/campaigns', { name: 'Hostel WhatsApp blitz', channel: 'whatsapp', start_date: '2025-03-01', end_date: '2025-04-12', budget: 10000, overrides: { spend: 8000, registrations: 100, attended: 70 } });
  assert.equal(c.status, 201);
  let s = (await j('GET', '/api/snapshot?as_of=2025-04-20')).body;
  assert.equal(s.totals.registrations, 2900);
  assert.equal(s.totals.spend, 282000);
  assert.equal((await j('PUT', `/api/campaigns/${c.body.id}`, { budget: 15000, overrides: { spend: 9000, registrations: 120, attended: 80 } })).status, 200);
  s = (await j('GET', '/api/snapshot?as_of=2025-04-20')).body;
  assert.equal(s.totals.registrations, 2920);
  assert.equal(s.campaigns.find((x) => x.id === c.body.id).budget, 15000);
  assert.equal((await j('PUT', '/api/campaigns/C02', { status: 'Paused' })).status, 200);
  assert.equal((await j('PUT', '/api/campaigns/C02', { overrides: { registrations: -3 } })).status, 400, 'invalid metric rejected');
  assert.equal((await j('POST', '/api/campaigns', { name: '' })).status, 400);
  assert.equal((await j('DELETE', `/api/campaigns/${c.body.id}`)).status, 200);
  assert.equal((await j('DELETE', '/api/campaigns/C07')).status, 200);
  s = (await j('GET', '/api/snapshot?as_of=2025-04-20')).body;
  assert.equal(s.totals.spend, 274000 - 16000);
  assert.equal(s.campaigns.find((x) => x.id === 'C02').status, 'Paused');
});

test('task create/edit/complete persists across a server restart', async () => {
  const t = await j('POST', '/api/tasks', { title: 'Brief ambassadors', owner: 'Meera Iyer', due_date: '2026-12-02', priority: 'High', status: 'To do' });
  assert.equal(t.status, 201);
  await j('PUT', `/api/tasks/${t.body.id}`, { status: 'In progress' });
  await j('PUT', `/api/tasks/${t.body.id}`, { status: 'Completed' });
  assert.equal((await j('PUT', '/api/tasks/T1', { priority: 'Urgent' })).status, 400);
  srv.kill(); await new Promise((r) => setTimeout(r, 300)); await startServer();
  const w = (await j('GET', '/api/workspace')).body;
  assert.equal(w.tasks.find((x) => x.id === t.body.id).status, 'Completed');
  assert.equal(w.campaigns.find((x) => x.id === 'C02').status, 'Paused');
});

test('experiment decision update + settings (target override) persist', async () => {
  assert.equal((await j('PUT', '/api/experiments/X1', { decision: 'Scale', actual_result: 'CPR ₹98 at week 3' })).status, 200);
  assert.equal((await j('PUT', '/api/experiments/X1', { decision: 'Maybe' })).status, 400);
  const st = (await j('GET', '/api/workspace')).body.settings;
  await j('PUT', '/api/settings/settings', { ...st, target_override: { registration_goal: 3500 } });
  assert.equal((await j('GET', '/api/snapshot?as_of=2025-04-20')).body.gaps.registrations_needed, 900, 'C07 deleted earlier: 2600 regs vs 3500');
});

test('chat: tool loop runs server-side, answers from tool data, returns proposals without writing', async () => {
  const before = (await j('GET', '/api/workspace')).body.tasks.length;
  const r = await j('POST', '/api/chat', { messages: [{ role: 'user', content: 'Which campaign has the lowest cost per registration? Create a task to act on it.' }], as_of: '2025-04-20' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.reply, /Student Referrals at ₹54/);
  assert.deepEqual(r.body.trace.map((t) => t.tool), ['list_campaigns', 'propose_task']);
  assert.equal(r.body.proposals[0].kind, 'create_task');
  assert.equal((await j('GET', '/api/workspace')).body.tasks.length, before, 'proposal not saved until confirmed');
  assert.ok(seen[0].system.includes('GROUNDING RULES'));
  assert.ok(!JSON.stringify(seen[0]).includes('test-key'), 'key never in prompt');
  assert.equal(seen[0].tools.length, 19);
});

test('chat input validation and reset', async () => {
  assert.equal((await j('POST', '/api/chat', { messages: [] })).status, 400);
  await j('POST', '/api/reset');
  const w = (await j('GET', '/api/workspace')).body;
  assert.equal(w.campaigns.filter((c) => !c.deleted).length, 7);
  assert.equal(w.settings.target_override, null);
});
