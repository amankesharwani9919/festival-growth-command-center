// Copilot grounding-layer tests: each question type maps to tools whose outputs must be correct, current and honest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { executeTool, systemPrompt, TOOL_DEFS } from '../shared/copilot.js';
import { seedWorkspace } from '../shared/seed.js';

const source = JSON.parse(fs.readFileSync(new URL('../data/source.json', import.meta.url)));
const fresh = () => ({ source, ...structuredClone(seedWorkspace(source)) });
const run = (name, input, ws = fresh(), asOf = '2025-04-20') => executeTool(name, input, { ws, asOf, today: '2026-11-29' });

test('Q1 simple lookup: how many registrations / visitors?', () => {
  const o = run('get_overview', {});
  assert.equal(o.totals.registrations, 2800);
  assert.equal(o.totals.verified_visitors, 2050);
});
test('Q2 lowest cost per registration', () => {
  const r = run('list_campaigns', { sort_by: 'cpr' });
  assert.equal(r.campaigns[0].name, 'Student Referrals');
  assert.equal(r.campaigns[0].cpr, 54);
});
test('Q3 best performer (cost per attendee) and why', () => {
  const r = run('list_campaigns', { sort_by: 'cost_per_attendee' });
  assert.equal(r.campaigns[0].name, 'Student Referrals');
  assert.equal(r.campaigns.at(-1).name, 'Creator Partners');
});
test('Q4 compare two campaigns by name', () => {
  const r = run('compare_campaigns', { a: 'Paid Social', b: 'Student Referrals' });
  assert.ok(r.ok);
  assert.equal(r.rows.find((x) => x.metric === 'spend')['Paid Social'], 93000);
});
test('Q5 biggest funnel bottleneck', () => {
  const r = run('get_funnel', {});
  assert.equal(r.largest_person_level_drop.lost, 575);
});
test('Q6 diagnosis of an underperforming campaign', () => {
  const r = run('get_campaign_detail', { campaign: 'paid social' });
  assert.equal(r.campaign.id, 'C02');
  assert.equal(r.recommendation.decision, 'Stop or restructure');
  assert.ok(r.weekly_trend.length > 5);
});
test('Q7 why registrations declined (early March, weekly trend)', () => {
  const r = run('get_campaign_detail', { campaign: 'C02' }, fresh(), '2025-03-15');
  const w = r.weekly_trend.find((x) => x.week === '2025-03-03');
  assert.equal(w.registrations, 35);
  assert.equal(w.spend, 14400);
});
test('Q8 on track? (pre-event projection, not observed)', () => {
  const o = run('get_overview', {}, fresh(), '2025-03-15');
  assert.equal(o.phase, 'pre-event');
  assert.equal(o.projection.type, 'projection');
  assert.equal(o.totals.verified_visitors, 'not observable before the event');
});
test('Q9 budget reallocation scenario', () => {
  const r = run('simulate_reallocation', { from_campaign: 'Paid Social', to_campaign: 'College Partnerships', amount: 20000 });
  assert.ok(r.ok && r.net_attendees > 0 && r.caveat);
});
test('Q10 budget -20%', () => {
  const r = run('simulate_budget_change', { pct: -20 });
  assert.ok(r.uniform.ok && r.targeted_cut.ok);
  assert.ok(r.targeted_cut.attendees_lost < r.uniform.attendees_before - r.uniform.attendees_after);
  assert.ok(r.plan_2027_at_this_budget.base_visitors < 3868);
});
test('Q11 highest expected incremental attendance bet + stretch assumptions', () => {
  const r = run('get_plan', {});
  const bets = r.base.bets.filter((b) => b.id.startsWith('B')).sort((a, b) => b.attendees - a.attendees);
  assert.equal(bets[0].id, 'B2');
  assert.ok(r.stretch_requires.length >= 4);
});
test('Q12 overdue and critical tasks', () => {
  const r = run('list_tasks', { view: 'overdue' });
  assert.equal(r.counts.overdue, 3);
  assert.equal(r.tasks[0].priority, 'Critical');
});
test('Q13 changed dataset: answers reflect user edits', () => {
  const ws = fresh();
  ws.campaigns.find((c) => c.id === 'C05').overrides = { spend: 80000 };
  const r = run('list_campaigns', { sort_by: 'cpr' }, ws);
  assert.notEqual(r.campaigns[0].name, 'Student Referrals');
  assert.equal(r.campaigns.find((c) => c.id === 'C05').data_basis, 'source + manual override');
});
test('Q14 changed budget/target: gaps update', () => {
  const ws = fresh();
  ws.settings.target_override = { visitor_goal: 3000 };
  assert.equal(run('get_overview', {}, ws).gaps.visitors_needed, 950);
});
test('Q15 missing data: manual campaign with blanks is flagged, not invented', () => {
  const ws = fresh();
  ws.campaigns.push({ id: 'U9', origin: 'user', name: 'Metro posters', start_date: '2025-02-01', overrides: { spend: 12000 }, status: 'auto' });
  const c = run('list_campaigns', {}, ws).campaigns.find((x) => x.id === 'U9');
  assert.equal(c.registrations, null);
  assert.ok(c.data_issues.includes('registrations missing'));
  assert.equal(run('get_recommendations', {}, ws).recommendations.find((x) => x.campaign_id === 'U9').decision, 'Insufficient data');
});
test('Q16 unanswerable: data dictionary lists what is not in the data', () => {
  const d = run('get_data_dictionary', {});
  assert.ok(d.not_in_data.some((x) => x.includes('demographics')));
  assert.ok(d.not_in_data.some((x) => x.includes('ticket price')));
});
test('Q17 contradictory/invalid inputs are rejected with reasons', () => {
  assert.equal(run('simulate_reallocation', { from_campaign: 'C02', to_campaign: 'C04', amount: 500000 }).ok, false);
  assert.equal(run('get_overview', { as_of: '15/03/2025' }).ok, false);
  assert.equal(run('get_campaign_detail', { campaign: 'TikTok' }).ok, false);
  assert.ok(run('get_overview', { as_of: '2026-01-01' }).note_on_date);
});
test('Q18 before/after snapshot comparison', () => {
  const r = run('compare_snapshots', { as_of_a: '2025-03-01', as_of_b: '2025-03-15' });
  assert.equal(r.target_version.a, 'Attendee launch plan');
  assert.equal(r.target_version.b, 'Attendee revised plan');
  assert.ok(r.rows.find((x) => x.metric === 'registrations').change > 0);
});
test('Q19 calculator is exact and safe', () => {
  assert.equal(run('calculate', { expression: '(3200 - 2800) / 28' }).result, 14.285714);
  assert.equal(run('calculate', { expression: 'process.exit()' }).ok, false);
  assert.equal(run('calculate', { expression: '1/0' }).ok, false);
});
test('Q20 task creation is a proposal only, validated', () => {
  const ws = fresh();
  const r = run('propose_task', { title: 'Cap Paid Social at ₹60k', owner: 'Arjun Verma', due_date: '2026-12-05', priority: 'High', link_type: 'campaign', link_id: 'C02' }, ws);
  assert.equal(r.status, 'awaiting_user_confirmation');
  assert.equal(r.__proposal.kind, 'create_task');
  assert.equal(ws.tasks.length, 10, 'nothing written');
  assert.equal(run('propose_task', { title: 'x', link_type: 'campaign', link_id: 'C99' }).ok, false);
  assert.equal(run('propose_task', { title: 'x', due_date: 'tomorrow' }).ok, false);
});
test('Q21 campaign change proposal shows diff and budget warning', () => {
  const r = run('propose_campaign_update', { campaign: 'College Partnerships', changes: { budget: 60000 } });
  assert.ok(r.ok);
  assert.equal(r.diff[0].before, 35000);
  assert.ok(r.warnings.length, 'allocations would exceed approved budget');
  assert.equal(run('propose_campaign_update', { campaign: 'C02', changes: { registrations: -4 } }).ok, false);
  assert.equal(run('propose_campaign_update', { campaign: 'C02', changes: { colour: 'red' } }).ok, false);
});
test('system prompt carries grounding rules and live brief; all tools have schemas', () => {
  const ws = fresh();
  ws.campaigns.find((c) => c.id === 'C01').overrides = { spend: 1 };
  const p = systemPrompt(ws, '2025-03-15', '2026-11-29');
  assert.ok(p.includes('Never use outside or remembered figures'));
  assert.ok(p.includes('C01 Campus Ambassadors (source+override)'));
  assert.ok(p.includes('"phase":"pre-event"'));
  for (const t of TOOL_DEFS) assert.equal(t.input_schema.type, 'object');
});
