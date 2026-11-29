// Data + calculation tests. Expected values were computed independently with pandas (scripts/analyze.py) from the xlsx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { snapshot, buildAlerts, simulateReallocation, simulateBudgetChange, validateCampaign, validateTask, taskViews, campaignFunnel, prepareSource } from '../shared/engine.js';
import { computePlan } from '../shared/plan.js';
import { seedWorkspace } from '../shared/seed.js';

const source = JSON.parse(fs.readFileSync(new URL('../data/source.json', import.meta.url)));
const fresh = () => ({ source, ...structuredClone(seedWorkspace(source)) });
const byId = (s, id) => s.campaigns.find((c) => c.id === id);

test('source loads every sheet with expected raw row counts (duplicates kept in source)', () => {
  assert.equal(source.daily.rows.length, 483);
  assert.equal(source.people.rows.length, 3685);
  assert.equal(source.registrations.rows.length, 2840);
  assert.equal(source.status_history.rows.length, 5911);
  assert.equal(source.checkins.rows.length, 3390);
  assert.equal(source.interactions.rows.length, 11650);
});

test('deduplication by stable IDs', () => {
  const q = prepareSource(source).quality;
  assert.equal(q.duplicate_daily_rows_removed, 2);
  assert.equal(q.duplicate_status_versions_removed, 4);
  assert.equal(q.duplicate_checkins_removed, 20);
  assert.equal(q.non_external_people_excluded, 60);
  assert.equal(q.non_external_registrations_excluded, 40);
});

test('final snapshot totals match independent pandas calculation', () => {
  const s = snapshot(fresh(), '2025-04-20');
  const t = s.totals;
  assert.equal(s.phase, 'post-event');
  assert.equal(t.spend, 274000);
  assert.equal(t.identified, 3625);
  assert.equal(t.registrations, 2800);
  assert.equal(t.confirmed, 2500);
  assert.equal(t.cancelled, 183);
  assert.equal(t.waitlisted, 88);
  assert.equal(t.interested, 29);
  assert.equal(t.registered_attendees, 1925);
  assert.equal(t.walkins, 125);
  assert.equal(t.visitors, 2050);
  assert.ok(Math.abs(t.show_rate - 0.6875) < 1e-9);
  assert.ok(Math.abs(t.cpr - 274000 / 2800) < 1e-9);
  assert.ok(Math.abs(t.cost_per_visitor - 274000 / 2050) < 1e-9);
  assert.equal(s.targets.registration_goal, 3200);
  assert.equal(s.targets.visitor_goal, 2200);
  assert.equal(s.budget.remaining, 26000);
});

test('per-campaign metrics match pandas', () => {
  const s = snapshot(fresh(), '2025-04-20');
  const exp = { C01: [42000, 520, 390], C02: [93000, 680, 340], C03: [59000, 350, 175], C04: [31000, 450, 385], C05: [19000, 350, 275], C06: [14000, 250, 195], C07: [16000, 200, 165] };
  for (const [id, [sp, r, a]] of Object.entries(exp)) {
    const c = byId(s, id);
    assert.deepEqual([c.metrics.spend, c.metrics.registrations, c.metrics.attended], [sp, r, a], id);
  }
  // no double counting: campaign attendees + walk-ins = distinct verified external visitors
  assert.equal(s.campaigns.reduce((a, c) => a + c.metrics.attended, 0) + s.totals.walkins, 2050);
});

test('conversion rates are mathematically consistent and divide-by-zero safe', () => {
  const s = snapshot(fresh(), '2025-04-20');
  const st = s.funnel.stages;
  for (let i = 1; i < st.length; i++) assert.ok(Math.abs(st[i].conversion - st[i].value / st[i - 1].value) < 1e-12);
  assert.equal(s.funnel.largest_person_level_drop.lost, 575);
});

test('snapshots never leak later outcomes; targets switch by effective date', () => {
  const ws = fresh();
  const early = snapshot(ws, '2025-03-01');
  assert.equal(early.phase, 'pre-event');
  assert.equal(early.totals.registered_attendees, 0);
  assert.equal(early.totals.visitors, 0);
  assert.equal(early.targets.version, 'Attendee launch plan');
  assert.equal(early.targets.registration_goal, 2800);
  const mid = snapshot(ws, '2025-03-15');
  assert.equal(mid.targets.version, 'Attendee revised plan');
  assert.equal(mid.totals.registrations, 1562);
  assert.equal(mid.totals.spend, 189575);
  assert.equal(mid.projection.type, 'projection');
  assert.ok(mid.projection.projected_registrations < 3200);
  const before = snapshot(ws, '2025-01-01');
  assert.equal(before.totals.registrations, 0);
  assert.equal(before.totals.spend, 0);
  assert.equal(before.totals.cpr, null);
});

test('manual overrides flow into totals, KPIs and alerts', () => {
  const ws = fresh();
  ws.campaigns.find((c) => c.id === 'C02').overrides = { spend: 150000, registrations: 300 };
  const s = snapshot(ws, '2025-04-20');
  assert.equal(byId(s, 'C02').metrics.spend, 150000);
  assert.deepEqual(byId(s, 'C02').overridden.sort(), ['registrations', 'spend']);
  assert.equal(s.totals.spend, 274000 - 93000 + 150000);
  assert.equal(s.totals.registrations, 2800 - 680 + 300);
  assert.ok(buildAlerts(ws, s, '2026-11-29').some((a) => a.title.includes('Paid Social: high cost per registration')));
});

test('new manual campaign with missing fields, zero spend, zero registrations', () => {
  const ws = fresh();
  ws.campaigns.push({ id: 'U1', origin: 'user', name: 'Hostel WhatsApp', channel: 'whatsapp', start_date: '2025-03-01', budget: 5000, status: 'auto', overrides: { spend: 0, registrations: 0 } });
  const s = snapshot(ws, '2025-04-20');
  const u = byId(s, 'U1');
  assert.equal(u.derived.cpr, null);
  assert.equal(u.metrics.clicks, null);
  assert.ok(u.derived.data_issues.length > 0);
  assert.equal(s.recommendations.find((r) => r.campaign_id === 'U1').decision, 'Insufficient data');
  assert.equal(s.totals.registrations, 2800);
  const f = campaignFunnel(u, s.phase);
  assert.ok(f.stages.every((x) => x.conversion === null || isFinite(x.conversion)));
});

test('deleted campaign is excluded from analytics', () => {
  const ws = fresh();
  ws.campaigns.find((c) => c.id === 'C03').deleted = true;
  const s = snapshot(ws, '2025-04-20');
  assert.equal(s.campaigns.length, 6);
  assert.equal(s.totals.spend, 274000 - 59000);
});

test('empty dataset does not crash', () => {
  const empty = { meta: source.meta, targets: { columns: source.targets.columns, rows: [] } };
  for (const k of ['campaigns', 'daily', 'people', 'interactions', 'registrations', 'status_history', 'checkins']) empty[k] = { columns: source[k].columns, rows: [] };
  const s = snapshot({ source: empty, campaigns: [], experiments: [], tasks: [], settings: {} }, '2025-04-20');
  assert.equal(s.totals.registrations, 0);
  assert.equal(s.totals.cpr, null);
  assert.equal(s.targets.registration_goal, null);
});

test('target override changes gaps and attainment', () => {
  const ws = fresh();
  ws.settings.target_override = { registration_goal: 4000, budget: 250000 };
  const s = snapshot(ws, '2025-04-20');
  assert.equal(s.targets.registration_goal, 4000);
  assert.equal(s.gaps.registrations_needed, 1200);
  assert.ok(buildAlerts(ws, s, '2026-11-29').some((a) => a.title === 'Spend exceeds approved budget'));
});

test('validation rejects negative/invalid inputs', () => {
  assert.ok(validateCampaign({ name: '', overrides: {} }).length);
  assert.ok(validateCampaign({ name: 'x', budget: -5, overrides: {} }).some((e) => e.includes('Budget')));
  assert.ok(validateCampaign({ name: 'x', overrides: { registrations: -1 } }).some((e) => e.includes('negative')));
  assert.ok(validateCampaign({ name: 'x', overrides: { registrations: 10, attended: 20 } }).some((e) => e.includes('cannot exceed')));
  assert.ok(validateCampaign({ name: 'x', start_date: '2025-05-01', end_date: '2025-04-01', overrides: {} }).length);
  assert.deepEqual(validateCampaign({ name: 'ok', overrides: { spend: -500 } }), []); // vendor credits allowed
  assert.ok(validateTask({ title: 'x', priority: 'Urgent' }).length);
});

test('scenario models: reallocation and budget cut behave sensibly', () => {
  const ws = fresh();
  const s = snapshot(ws, '2025-04-20');
  const r = simulateReallocation(ws, s, { from_campaign_id: 'C02', to_campaign_id: 'C04', amount: 20000 });
  assert.ok(r.ok);
  assert.ok(r.net_attendees > 0);
  assert.ok(!simulateReallocation(ws, s, { from_campaign_id: 'C02', to_campaign_id: 'C04', amount: -5 }).ok);
  assert.ok(!simulateReallocation(ws, s, { from_campaign_id: 'C02', to_campaign_id: 'C04', amount: 999999 }).ok);
  const b = simulateBudgetChange(ws, s, { pct: -20 });
  assert.ok(b.ok && b.registrations_after < b.registrations_before);
  assert.ok(!simulateBudgetChange(ws, s, { pct: -150 }).ok);
});

test('2027 plan reproduces the slide numbers and reacts to data changes', () => {
  const ws = fresh();
  const p = computePlan(ws);
  assert.equal(p.base.registrations, 4801);
  assert.equal(p.base.visitors, 3868);
  assert.equal(p.stretch.registrations, 5280);
  assert.equal(p.stretch.visitors, 4677);
  assert.equal(p.base.budget, 600000);
  const sumAtt = p.base.rows.reduce((a, r) => a + r.attendees, 0) + p.base.walkins;
  assert.ok(Math.abs(sumAtt - p.base.visitors) <= 3, 'bet attendees + walk-ins reconcile to visitors (rounding)');
  ws.campaigns.find((c) => c.id === 'C04').overrides = { registrations: 300 };
  assert.ok(computePlan(ws).base.visitors < p.base.visitors);
  assert.ok(computePlan(fresh(), { budget_multiplier: 0.8 }).base.visitors < p.base.visitors);
});

test('task views: overdue uses today', () => {
  const v = taskViews(fresh().tasks, '2026-11-29');
  assert.deepEqual(v.overdue.map((t) => t.id).sort(), ['T1', 'T2', 'T7']);
  assert.equal(v.completed.length, 1);
});
