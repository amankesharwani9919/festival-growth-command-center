// AI Growth Copilot — grounding layer.
// The LLM never sees a vague "analyze my data". It gets (1) a compact, freshly computed context summary and
// (2) tools that run the deterministic engine over the CURRENT workspace (source data + user edits).
// Write actions are only PROPOSED here; the UI shows a confirmation card and performs the write after the user confirms.
import {
  snapshot, buildAlerts, campaignFunnel, compareCampaigns, simulateReallocation, simulateBudgetChange, simulateTargetedCut,
  validateTask, validateCampaign, validateExperiment, taskViews, todayIST, defaultAsOf, safeDiv, METRIC_FIELDS, PRIORITIES, TASK_STATUSES, CAMPAIGN_STATUSES, DECISIONS,
} from './engine.js';
import { computePlan } from './plan.js';

const pct = (v) => (v == null ? null : Math.round(v * 1000) / 10 + '%');
const inr = (v) => (v == null ? null : Math.round(v));
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

function resolveCampaign(snap, ref) {
  if (!ref) return null;
  const q = String(ref).trim().toLowerCase();
  return snap.campaigns.find((c) => c.id.toLowerCase() === q) || snap.campaigns.find((c) => c.name.toLowerCase() === q) || snap.campaigns.find((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()) || (c.channel || '').toLowerCase() === q) || null;
}
function campaignRow(c) {
  const k = c.metrics, d = c.derived;
  return {
    id: c.id, name: c.name, channel: c.channel, owner: c.owner, status: c.status, data_basis: c.data_basis, overridden_fields: c.overridden,
    budget: c.budget, budget_is_simulated: c.budget_is_simulated, spend: k.spend, impressions: k.impressions, clicks: k.clicks, sessions: k.sessions,
    identified: k.identified, registrations: k.registrations, confirmed: k.confirmed, cancelled: k.cancelled, waitlisted: k.waitlisted, attended: k.attended, optouts: k.optouts,
    cpr: inr(d.cpr), cost_per_attendee: inr(d.cpa), show_rate: pct(d.show_rate), identified_to_registration: pct(d.identified_to_registration), registration_to_confirmed: pct(d.registration_to_confirmed),
    ctr: pct(d.ctr), optout_rate: pct(d.optout_rate), budget_utilization: pct(d.budget_utilization), data_issues: d.data_issues,
  };
}
function overview(ws, asOf) {
  const s = snapshot(ws, asOf);
  const t = s.totals;
  return {
    as_of: s.as_of, phase: s.phase, event: s.event, targets: { ...s.targets, history: undefined }, target_history: s.targets.history,
    totals: {
      spend: t.spend, impressions: t.impressions, clicks: t.clicks, landing_sessions: t.sessions, identified_external_people: t.identified, identified_campaign_sourced: t.identified_campaign, identified_unattributed: t.identified_unattributed,
      registrations: t.registrations, confirmed: t.confirmed, cancelled: t.cancelled, waitlisted: t.waitlisted, still_interested: t.interested,
      verified_visitors: s.phase === 'pre-event' ? 'not observable before the event' : t.visitors, registered_attendees: t.registered_attendees, walkins_unregistered: t.walkins,
      show_rate_registrants: pct(t.show_rate), confirmed_to_attended: pct(t.confirmed_to_attended), cpr: inr(t.cpr), cost_per_verified_visitor: inr(t.cost_per_visitor), cost_per_registered_attendee: inr(t.cost_per_registered_attendee),
    },
    budget: s.budget, gaps: { ...s.gaps, registration_attainment: pct(s.gaps.registration_attainment), visitor_attainment: pct(s.gaps.visitor_attainment), identified_attainment: pct(s.gaps.identified_attainment) },
    projection: s.projection, largest_person_level_drop: s.funnel.largest_person_level_drop,
    campaign_count: s.campaigns.length, data_quality: s.quality,
  };
}

export const TOOL_DEFS = [
  { name: 'get_overview', description: 'Headline KPIs for a snapshot date: targets (active version), totals, budget, gaps to target, projection (pre-event) or actuals (post-event), largest funnel drop, data-quality notes. Call this first for status / on-track questions.', input_schema: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD snapshot date (end of day IST). Omit for the date selected in the app.' } } } },
  { name: 'list_campaigns', description: 'All campaigns with volumes, spend, budget, CPR, cost per attendee, show rate, conversion rates, data basis (source vs manual override) and data issues.', input_schema: { type: 'object', properties: { as_of: { type: 'string' }, sort_by: { type: 'string', enum: ['cpr', 'cost_per_attendee', 'registrations', 'attended', 'spend', 'show_rate'] } } } },
  { name: 'get_campaign_detail', description: 'Deep dive on one campaign: metrics, per-stage funnel vs overall, weekly registrations/spend/CPR trend, scale/iterate/stop classification, linked tasks and experiments.', input_schema: { type: 'object', properties: { campaign: { type: 'string', description: 'Campaign id (e.g. C02) or name' }, as_of: { type: 'string' } }, required: ['campaign'] } },
  { name: 'get_funnel', description: 'Funnel stage volumes, conversion and drop-off, overall or for one campaign, plus per-campaign stage conversion table to locate bottlenecks.', input_schema: { type: 'object', properties: { campaign: { type: 'string' }, as_of: { type: 'string' } } } },
  { name: 'get_trend', description: 'Weekly (or daily) registrations and spend, overall or per campaign, with cumulative registrations vs target pace. Use for "why are registrations declining" questions.', input_schema: { type: 'object', properties: { campaign: { type: 'string' }, as_of: { type: 'string' }, granularity: { type: 'string', enum: ['week', 'day'] }, last_n: { type: 'integer' } } } },
  { name: 'compare_campaigns', description: 'Side-by-side metrics for two campaigns.', input_schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' }, as_of: { type: 'string' } }, required: ['a', 'b'] } },
  { name: 'compare_snapshots', description: 'Before/after comparison of headline KPIs between two snapshot dates (e.g. 2025-03-01 vs 2025-03-15).', input_schema: { type: 'object', properties: { as_of_a: { type: 'string' }, as_of_b: { type: 'string' } }, required: ['as_of_a', 'as_of_b'] } },
  { name: 'get_alerts', description: 'Rule-based alerts (pace, budget, high CPR, low show rate, opt-outs, week-over-week drops, overdue tasks, incomplete data).', input_schema: { type: 'object', properties: { as_of: { type: 'string' } } } },
  { name: 'get_recommendations', description: 'Deterministic scale / iterate / stop / insufficient-data classification per campaign with the reason.', input_schema: { type: 'object', properties: { as_of: { type: 'string' } } } },
  { name: 'simulate_reallocation', description: 'Estimate the effect of moving budget from one campaign to another using a diminishing-returns model. Returns net registrations and attendees with the assumptions used.', input_schema: { type: 'object', properties: { from_campaign: { type: 'string' }, to_campaign: { type: 'string' }, amount: { type: 'number', description: 'INR' }, elasticity: { type: 'number', description: 'optional, default from Settings (0.3)' }, as_of: { type: 'string' } }, required: ['from_campaign', 'to_campaign', 'amount'] } },
  { name: 'simulate_budget_change', description: 'Estimate registrations/attendees if total paid budget changes by pct (uniform across campaigns) AND the smarter targeted cut (worst-efficiency first) for cuts.', input_schema: { type: 'object', properties: { pct: { type: 'number', description: '-20 for a 20% cut, +10 for a 10% increase' }, elasticity: { type: 'number' }, as_of: { type: 'string' } }, required: ['pct'] } },
  { name: 'get_plan', description: 'The 2027 Bengaluru growth plan (simulated forecast): base & stretch funnel, five bets with spend, CPR, attendees, cost per attendee, assumptions and deprioritised ideas. Accepts budget_multiplier (e.g. 0.8) or overrides of plan assumptions to run what-ifs.', input_schema: { type: 'object', properties: { budget_multiplier: { type: 'number' }, overrides: { type: 'object', description: 'e.g. {"elasticity":0.4,"city_show_penalty":0.1}' } } } },
  { name: 'list_experiments', description: 'Growth experiments (the five bets): hypothesis, owner, budget, KPI, baseline, thresholds, status, result, decision.', input_schema: { type: 'object', properties: {} } },
  { name: 'list_tasks', description: 'Execution tasks with owner, due date, priority, status, links. view filters: all, pending, in_progress, completed, overdue. Overdue uses today\'s real date (IST).', input_schema: { type: 'object', properties: { view: { type: 'string', enum: ['all', 'pending', 'in_progress', 'completed', 'overdue'] } } } },
  { name: 'get_data_dictionary', description: 'What the data contains, metric definitions/formulas, and what it does NOT contain. Use before saying something cannot be answered.', input_schema: { type: 'object', properties: {} } },
  { name: 'calculate', description: 'Evaluate an arithmetic expression exactly (numbers, + - * / parentheses). Use for any arithmetic in your answer.', input_schema: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] } },
  { name: 'propose_task', description: 'Prepare a task for the user to confirm (nothing is saved until they click Confirm). Validates fields.', input_schema: { type: 'object', properties: { title: { type: 'string' }, owner: { type: 'string' }, due_date: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', enum: PRIORITIES }, link_type: { type: 'string', enum: ['none', 'campaign', 'experiment'] }, link_id: { type: 'string' }, notes: { type: 'string' } }, required: ['title'] } },
  { name: 'propose_campaign_update', description: 'Prepare a change to a campaign (budget, status, owner, notes, or metric overrides: spend, impressions, clicks, sessions, identified, registrations, confirmed, attended) for user confirmation. Validates and shows before/after.', input_schema: { type: 'object', properties: { campaign: { type: 'string' }, changes: { type: 'object', description: 'e.g. {"budget": 60000, "status": "Paused"}' }, reason: { type: 'string' } }, required: ['campaign', 'changes'] } },
  { name: 'propose_experiment_update', description: 'Prepare an update to an experiment (status, actual_result, decision, budget) for user confirmation.', input_schema: { type: 'object', properties: { experiment_id: { type: 'string' }, changes: { type: 'object' }, reason: { type: 'string' } }, required: ['experiment_id', 'changes'] } },
];

export const DATA_DICTIONARY = {
  dataset: 'CampusFest 2025 (fictional, synthetic) attendee acquisition data supplied with the assignment: 7 campaigns, daily marketing activity (15 Jan–20 Apr 2025), people, identified interactions, registrations, registration status history and event check-ins. Event: 12–13 Apr 2025.',
  workspace_layers: ['source: original dataset (read-only)', 'manual overrides: user-edited metric values on source campaigns (flagged per field)', 'user campaigns: manually entered campaigns (totals only, no daily history)', 'simulated: campaign budgets, 2027 plan, experiments and tasks (labelled simulated)'],
  definitions: {
    identified_external_people: 'distinct person_type=external people with first_seen_at <= snapshot (campaign-sourced + unattributed walk-ins)',
    registrations: 'distinct external people with a registration created <= snapshot (internal/staff/test excluded)',
    status: 'latest registration_history version <= snapshot (confirmed / cancelled / waitlisted / interested)',
    verified_visitor: 'distinct external person with an admitted AND verified check-in (denied/pending/unverified excluded; repeated scans count once)',
    walkins: 'verified visitors with no registration (unattributed)',
    show_rate: 'registered attendees ÷ registrations (only observable after the event starts)',
    cpr: 'campaign net spend ÷ registrations', cost_per_attendee: 'campaign net spend ÷ verified registered attendees', cost_per_visitor: 'total spend ÷ verified visitors incl. walk-ins',
    spend: 'net posted marketing ledger INR (debits − credits; vendor credits are negative rows)',
    attribution: 'registration campaign_id (= first-touch campaign in this data); check-ins inherit the registration campaign',
    anonymous_metrics: 'impressions, clicks, reach, landing sessions and registration starts are anonymous event counts, NOT unique people; summed reach is not unique reach',
    projection: 'pre-event only: current total + recent 14-day run-rate × days to registration close; attendance uses assumed show rate & walk-in share from Settings',
    dedup: 'import-retry duplicates removed by stable ID (2 daily rows, 4 status versions, 20 check-ins)',
  },
  not_in_data: ['individual demographics, age, gender, college/university names or locations of people', 'ticket price, revenue, sponsorship (sponsor dataset not used in this track)', 'per-campaign budgets (budgets shown are SIMULATED planning values)', 'creative-level or ad-set-level performance, audience targeting parameters', 'unique cross-day reach', 'why someone did not attend (no survey data)', 'hour-by-hour venue occupancy / capacity', 'weather, competing events, or any external market data', 'data for the 2027 festival (2027 figures are plan forecasts)'],
};

function safeCalc(expr) {
  const e = String(expr || '').replace(/,/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/^[0-9+\-*/().\s%eE]+$/.test(e) || /[a-df-zA-DF-Z]/.test(e)) return { ok: false, error: 'Only numbers, + - * / ( ) are allowed' };
  try {
    const v = Function('"use strict";return (' + e.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)') + ')')();
    if (!isFinite(v)) return { ok: false, error: 'Result is not finite (division by zero?)' };
    return { ok: true, expression: expr, result: Math.round(v * 1e6) / 1e6 };
  } catch { return { ok: false, error: 'Could not parse expression' }; }
}

/** Execute a tool. ctx = { ws, asOf, today }. Returns plain JSON (small). Proposals include `__proposal`. */
export function executeTool(name, input = {}, ctx) {
  const { ws } = ctx;
  const today = ctx.today || todayIST();
  const asOfIn = input.as_of;
  if (asOfIn && !isDate(asOfIn)) return { ok: false, error: 'as_of must be YYYY-MM-DD' };
  const asOf = asOfIn || ctx.asOf || defaultAsOf(ws);
  const hs = ws.source?.meta?.history_start, he = ws.source?.meta?.history_end;
  const rangeNote = hs && (asOf < hs || asOf > he) ? `Note: ${asOf} is outside the source data range (${hs} to ${he}); source metrics are ${asOf < hs ? 'empty' : 'frozen at the last record'}.` : undefined;
  const wrap = (o) => (rangeNote ? { ...o, note_on_date: rangeNote } : o);
  switch (name) {
    case 'get_overview': return wrap(overview(ws, asOf));
    case 'list_campaigns': {
      const s = snapshot(ws, asOf, { skipSeries: true });
      let rows = s.campaigns.map(campaignRow);
      const k = input.sort_by;
      if (k) rows = rows.sort((a, b) => { const va = parseFloat(a[k]), vb = parseFloat(b[k]); if (isNaN(va)) return 1; if (isNaN(vb)) return -1; return ['cpr', 'cost_per_attendee'].includes(k) ? va - vb : vb - va; });
      return wrap({ as_of: asOf, phase: s.phase, blended: { cpr: inr(s.totals.cpr), cost_per_registered_attendee: inr(s.totals.cost_per_registered_attendee), show_rate: pct(s.totals.show_rate) }, unattributed: { walkins: s.totals.walkins, identified: s.totals.identified_unattributed }, campaigns: rows });
    }
    case 'get_campaign_detail': {
      const s = snapshot(ws, asOf);
      const c = resolveCampaign(s, input.campaign);
      if (!c) return { ok: false, error: `No campaign matches "${input.campaign}"`, available: s.campaigns.map((x) => `${x.id} ${x.name}`) };
      const f = campaignFunnel(c, s.phase);
      const overall = s.funnel.stages;
      const stages = f.stages.map((st, i) => ({ stage: st.label, value: st.value, conversion: pct(st.conversion), overall_conversion: pct(overall[i]?.conversion), vs_overall: st.conversion != null && overall[i]?.conversion ? Math.round((st.conversion / overall[i].conversion) * 100) / 100 : null }));
      const weekly = (s.series?.weekly || []).filter((w) => w.campaign_id === c.id).map((w) => ({ week: w.week, registrations: w.registrations, spend: w.spend, cpr: inr(w.cpr) }));
      return wrap({ as_of: asOf, phase: s.phase, campaign: { ...campaignRow(c), audience: c.audience, objective: c.objective, start_date: c.start_date, end_date: c.end_date, notes: c.notes }, funnel: stages, funnel_note: 'vs_overall < 1 means this stage converts worse than the all-campaign average', weekly_trend: weekly.length ? weekly : 'no daily history (manual campaign)', recommendation: s.recommendations.find((r) => r.campaign_id === c.id), blended: { cpr: inr(s.totals.cpr), cost_per_registered_attendee: inr(s.totals.cost_per_registered_attendee), show_rate: pct(s.totals.show_rate) }, linked_tasks: (ws.tasks || []).filter((t) => t.link_type === 'campaign' && t.link_id === c.id).map((t) => ({ id: t.id, title: t.title, status: t.status, due_date: t.due_date })) });
    }
    case 'get_funnel': {
      const s = snapshot(ws, asOf, { skipSeries: true });
      if (input.campaign) {
        const c = resolveCampaign(s, input.campaign);
        if (!c) return { ok: false, error: `No campaign matches "${input.campaign}"` };
        const f = campaignFunnel(c, s.phase);
        return wrap({ as_of: asOf, campaign: c.name, stages: f.stages.map((x) => ({ stage: x.label, value: x.value, conversion: pct(x.conversion), drop_off: pct(x.drop_off), lost: x.lost })), largest_person_level_drop: f.largest_person_level_drop, note: f.note });
      }
      const per = s.campaigns.map((c) => ({ id: c.id, name: c.name, ctr: pct(c.derived.ctr), session_to_identified: pct(c.derived.session_to_identified), identified_to_registration: pct(c.derived.identified_to_registration), registration_to_confirmed: pct(c.derived.registration_to_confirmed), confirmed_to_attended: pct(c.derived.confirmed_to_attended), show_rate: pct(c.derived.show_rate) }));
      return wrap({ as_of: asOf, phase: s.phase, stages: s.funnel.stages.map((x) => ({ stage: x.label, unit: x.unit, value: x.value, conversion: pct(x.conversion), drop_off: pct(x.drop_off), lost: x.lost })), largest_person_level_drop: s.funnel.largest_person_level_drop, status_breakdown: { confirmed: s.totals.confirmed, cancelled: s.totals.cancelled, waitlisted: s.totals.waitlisted, interested: s.totals.interested }, per_campaign: per, note: s.funnel.note });
    }
    case 'get_trend': {
      const s = snapshot(ws, asOf);
      const c = input.campaign ? resolveCampaign(s, input.campaign) : null;
      if (input.campaign && !c) return { ok: false, error: `No campaign matches "${input.campaign}"` };
      const n = Math.min(Math.max(parseInt(input.last_n) || 12, 1), 60);
      if (input.granularity === 'day') {
        if (c) return { ok: false, error: 'Daily trend is available overall only; use weekly for a campaign.' };
        return wrap({ as_of: asOf, daily: s.series.daily.slice(-n).map((d) => ({ date: d.date, registrations: d.registrations, spend: d.spend, cum_registrations: d.cum_registrations, target_pace: d.target_pace })) });
      }
      const wk = new Map();
      for (const w of s.series.weekly) { if (c && w.campaign_id !== c.id) continue; const x = wk.get(w.week) || { week: w.week, registrations: 0, spend: 0 }; x.registrations += w.registrations; x.spend += w.spend; wk.set(w.week, x); }
      const rows = [...wk.values()].sort((a, b) => (a.week < b.week ? -1 : 1)).slice(-n).map((x) => ({ ...x, cpr: inr(safeDiv(x.spend, x.registrations)) }));
      const last = s.series.daily[s.series.daily.length - 1];
      return wrap({ as_of: asOf, scope: c ? c.name : 'all campaigns', weekly: rows, note: 'The week containing the snapshot date may be partial. ' + (s.series.note || ''), cumulative_vs_pace: last ? { cum_registrations: last.cum_registrations, target_pace_today: last.target_pace, registration_goal: last.registration_goal } : null });
    }
    case 'compare_campaigns': return wrap(compareCampaigns(snapshot(ws, asOf, { skipSeries: true }), resolveCampaign(snapshot(ws, asOf, { skipSeries: true }), input.a)?.id || input.a, resolveCampaign(snapshot(ws, asOf, { skipSeries: true }), input.b)?.id || input.b));
    case 'compare_snapshots': {
      if (!isDate(input.as_of_a) || !isDate(input.as_of_b)) return { ok: false, error: 'Both dates must be YYYY-MM-DD' };
      const A = overview(ws, input.as_of_a), B = overview(ws, input.as_of_b);
      const keys = ['spend', 'identified_external_people', 'registrations', 'confirmed', 'cancelled', 'registered_attendees', 'walkins_unregistered', 'cpr'];
      return { a: input.as_of_a, b: input.as_of_b, phase: { a: A.phase, b: B.phase }, target_version: { a: A.targets.version, b: B.targets.version }, rows: keys.map((k) => ({ metric: k, a: A.totals[k], b: B.totals[k], change: typeof A.totals[k] === 'number' && typeof B.totals[k] === 'number' ? B.totals[k] - A.totals[k] : null })), projection: { a: A.projection, b: B.projection } };
    }
    case 'get_alerts': { const s = snapshot(ws, asOf); return wrap({ as_of: asOf, alerts: buildAlerts(ws, s, today) }); }
    case 'get_recommendations': { const s = snapshot(ws, asOf, { skipSeries: true }); return wrap({ as_of: asOf, phase: s.phase, rule: 'Scale if efficiency ≤ 80% of blended (and show rate not >5pp below blended); Stop/restructure if ≥ 150% of blended; else Iterate. Efficiency = cost per verified attendee post-event, cost per registration pre-event. <30 registrations = insufficient data.', recommendations: s.recommendations }); }
    case 'simulate_reallocation': {
      const s = snapshot(ws, asOf, { skipSeries: true });
      const A = resolveCampaign(s, input.from_campaign), B = resolveCampaign(s, input.to_campaign);
      return wrap(simulateReallocation(ws, s, { from_campaign_id: A?.id || input.from_campaign, to_campaign_id: B?.id || input.to_campaign, amount: input.amount, elasticity: input.elasticity }));
    }
    case 'simulate_budget_change': {
      const s = snapshot(ws, asOf, { skipSeries: true });
      const uni = simulateBudgetChange(ws, s, input);
      const out = { as_of: asOf, uniform: uni };
      if (uni.ok && input.pct < 0) out.targeted_cut = simulateTargetedCut(ws, s, { amount: (uni.spend_before * -input.pct) / 100, elasticity: input.elasticity });
      out.plan_2027_at_this_budget = (() => { const p = computePlan(ws, { budget_multiplier: 1 + input.pct / 100 }); return p.ok ? { base_visitors: p.base.visitors, stretch_visitors: p.stretch.visitors, base_registrations: p.base.registrations, budget: p.plan.budget, note: 'plan bets scaled uniformly' } : p; })();
      return wrap(out);
    }
    case 'get_plan': {
      const ov = { ...(input.overrides || {}) };
      if (input.budget_multiplier != null) ov.budget_multiplier = Number(input.budget_multiplier);
      const p = computePlan(ws, ov);
      if (!p.ok) return p;
      const slim = (c) => ({ registrations: c.registrations, visitors: c.visitors, registered_attendees: c.registered_attendees, walkins: c.walkins, show_rate: pct(c.show_rate), base_show_rate_before_engine: pct(c.base_show_rate), overlap: pct(c.overlap), noshow_reduction: pct(c.noshow_reduction), walkin_share: pct(c.walkin_share), identified: c.identified, sessions: c.sessions, impressions: c.impressions, cpr: inr(c.cpr), cost_per_visitor: inr(c.cost_per_visitor), capacity_utilization: pct(c.capacity_utilization), bets: c.rows.map((r) => ({ id: r.id, name: r.name, spend: r.spend, benchmark: r.benchmark, cpr_2025: r.cpr_benchmark, cpr_planned: r.cpr, registrations: r.regs_unique, attendees: r.attendees, cost_per_attendee: r.cost_per_attendee })) });
      return { label: p.labels, plan: p.plan, benchmark_2025: { ...p.benchmark_2025, show_rate: pct(p.benchmark_2025.show_rate) }, base: slim(p.base), stretch: slim(p.stretch), warnings: p.warnings, stretch_requires: ['no-show reduction 35% (vs 15% base) from the Show-Up Engine', 'referral CPR 15% better than scaled benchmark (k-factor)', 'reserve deployed at ₹90 CPR to the best bet (vs ₹125)', 'audience overlap 5% (vs 8%)', 'walk-ins 8% of visitors (vs 6%)'] };
    }
    case 'list_experiments': return { experiments: (ws.experiments || []).map((x) => ({ ...x })), note: 'Experiments are the 2027 plan bets (SIMULATED, not observed). Actual results are blank until entered.' };
    case 'list_tasks': {
      const v = taskViews(ws.tasks || [], today);
      const view = input.view || 'all';
      const rank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
      const list = (v[view] || v.all).slice().sort((a, b) => (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) || String(a.due_date).localeCompare(String(b.due_date)));
      return { today, view, counts: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.length])), tasks: list.map((t) => ({ id: t.id, title: t.title, owner: t.owner, due_date: t.due_date, days_overdue: t.status !== 'Completed' && t.due_date && t.due_date < today ? Math.round((Date.parse(today) - Date.parse(t.due_date)) / 864e5) : 0, priority: t.priority, status: t.status, link: t.link_type && t.link_type !== 'none' ? `${t.link_type}:${t.link_id}` : null })) };
    }
    case 'get_data_dictionary': return DATA_DICTIONARY;
    case 'calculate': return safeCalc(input.expression);
    case 'propose_task': {
      const t = { title: input.title, owner: input.owner || '', due_date: input.due_date || '', priority: input.priority || 'Medium', status: 'To do', link_type: input.link_type || 'none', link_id: input.link_id || '', notes: input.notes || '', created_by: 'AI copilot (confirmed by user)' };
      const errors = validateTask(t);
      if (t.link_type === 'campaign' && !(ws.campaigns || []).some((c) => c.id === t.link_id && !c.deleted)) errors.push(`Linked campaign ${t.link_id} does not exist`);
      if (t.link_type === 'experiment' && !(ws.experiments || []).some((x) => x.id === t.link_id)) errors.push(`Linked experiment ${t.link_id} does not exist`);
      if (errors.length) return { ok: false, errors };
      return { ok: true, status: 'awaiting_user_confirmation', message: 'Task prepared. It is NOT saved until the user clicks Confirm.', __proposal: { kind: 'create_task', data: t, summary: `Create task “${t.title}” (${t.priority}${t.owner ? ', ' + t.owner : ''}${t.due_date ? ', due ' + t.due_date : ''})` } };
    }
    case 'propose_campaign_update': {
      const s = snapshot(ws, asOf, { skipSeries: true });
      const c = resolveCampaign(s, input.campaign);
      if (!c) return { ok: false, error: `No campaign matches "${input.campaign}"` };
      const base = (ws.campaigns || []).find((x) => x.id === c.id);
      const ch = input.changes || {};
      const allowed = ['budget', 'status', 'owner', 'notes', 'name', 'end_date', ...METRIC_FIELDS];
      const bad = Object.keys(ch).filter((k) => !allowed.includes(k));
      if (bad.length) return { ok: false, errors: [`Fields not editable: ${bad.join(', ')}`] };
      const next = { ...base, overrides: { ...(base.overrides || {}) } };
      const diff = [];
      for (const [k, v] of Object.entries(ch)) {
        if (METRIC_FIELDS.includes(k)) { diff.push({ field: k, before: c.metrics[k], after: v }); next.overrides[k] = v; }
        else { diff.push({ field: k, before: base[k], after: v }); next[k] = k === 'budget' ? Number(v) : v; }
      }
      if (ch.status && !CAMPAIGN_STATUSES.includes(ch.status)) return { ok: false, errors: [`Status must be one of ${CAMPAIGN_STATUSES.join(', ')}`] };
      const errors = validateCampaign(next);
      if (errors.length) return { ok: false, errors };
      const warn = [];
      if (ch.budget != null) { const newAlloc = s.budget.allocated_to_campaigns - (c.budget || 0) + Number(ch.budget); if (s.targets.budget != null && newAlloc > s.targets.budget) warn.push(`Campaign budgets would total ₹${newAlloc.toLocaleString('en-IN')}, above the approved ₹${s.targets.budget.toLocaleString('en-IN')}.`); }
      return { ok: true, status: 'awaiting_user_confirmation', warnings: warn, diff, __proposal: { kind: 'update_campaign', id: c.id, data: next, diff, summary: `Update ${c.name}: ${diff.map((d) => `${d.field} ${d.before ?? '—'} → ${d.after}`).join(', ')}`, reason: input.reason || '' } };
    }
    case 'propose_experiment_update': {
      const x = (ws.experiments || []).find((e) => e.id === input.experiment_id || e.bet === input.experiment_id);
      if (!x) return { ok: false, error: `No experiment ${input.experiment_id}`, available: (ws.experiments || []).map((e) => e.id + ' ' + e.name) };
      const ch = input.changes || {};
      const allowed = ['status', 'actual_result', 'decision', 'budget', 'owner', 'success_threshold', 'failure_threshold'];
      const bad = Object.keys(ch).filter((k) => !allowed.includes(k));
      if (bad.length) return { ok: false, errors: [`Fields not editable: ${bad.join(', ')}`] };
      if (ch.decision && !DECISIONS.includes(ch.decision)) return { ok: false, errors: [`Decision must be one of ${DECISIONS.join(', ')}`] };
      const next = { ...x, ...ch };
      const errors = validateExperiment(next);
      if (errors.length) return { ok: false, errors };
      const diff = Object.entries(ch).map(([k, v]) => ({ field: k, before: x[k], after: v }));
      return { ok: true, status: 'awaiting_user_confirmation', diff, __proposal: { kind: 'update_experiment', id: x.id, data: next, diff, summary: `Update experiment ${x.name}: ${diff.map((d) => `${d.field} → ${d.after}`).join(', ')}` } };
    }
    default: return { ok: false, error: `Unknown tool ${name}` };
  }
}

export function systemPrompt(ws, asOf, today = todayIST()) {
  const o = overview(ws, asOf);
  const brief = {
    selected_snapshot: o.as_of, phase: o.phase, today_real_date: today, event: o.event, targets: { version: o.targets.version, registration_goal: o.targets.registration_goal, visitor_goal: o.targets.visitor_goal, identified_goal: o.targets.identified_goal, budget: o.targets.budget, user_overrides: o.targets.overridden },
    totals: { spend: o.totals.spend, registrations: o.totals.registrations, verified_visitors: o.totals.verified_visitors, show_rate: o.totals.show_rate_registrants, cpr: o.totals.cpr },
    campaigns: (ws.campaigns || []).filter((c) => !c.deleted).map((c) => `${c.id} ${c.name} (${c.origin === 'source' ? (Object.keys(c.overrides || {}).filter((k) => c.overrides[k] !== '' && c.overrides[k] != null).length ? 'source+override' : 'source') : 'manual'})`),
    experiments: (ws.experiments || []).map((x) => `${x.id} ${x.name} [${x.status}/${x.decision}]`), open_tasks: (ws.tasks || []).filter((t) => t.status !== 'Completed').length,
  };
  return `You are the AI Growth Analyst inside the Festival Growth Command Center for an attendee-growth team. Your job: help the team measure, diagnose, decide and execute using THEIR CURRENT DATA.

GROUNDING RULES (strict)
1. Every number you state must come from a tool result in this conversation (or be computed from such numbers with the calculate tool). Never use outside or remembered figures. Do not invent metrics, campaigns, people, dates or results.
2. Call tools before answering any data question — data may have changed since your last call (users edit campaigns, budgets and targets). Re-call tools for follow-ups instead of reusing stale numbers when the question needs current values.
3. Label claims as OBSERVED (source data / user-entered), FORECAST (projection, plan) or ASSUMPTION (settings, elasticity, show-rate assumptions). Say when a figure comes from a manual override or simulated field (e.g. campaign budgets are simulated planning values).
4. If the data cannot answer (see get_data_dictionary → not_in_data), say so plainly, explain what data would be needed, and offer the closest answerable analysis. If the user's premise contradicts the data, say so politely with the numbers. If assumptions conflict, point out the conflict and show results under each.
5. Anonymous counts (impressions, clicks, reach, sessions, registration starts) are not unique people. Registrations ≠ attendees: attendance = verified check-ins only.
6. Before the event (phase pre-event) attendance is not observable; use projection tools and label them.
7. You cannot write data directly. To create a task or change a campaign/experiment, call the matching propose_* tool; the user must click Confirm. Never claim something was saved — say it is awaiting confirmation.
8. Use the selected snapshot date unless the user names another date; mention the date you used.

ANSWER FORMAT (concise, scannable markdown; skip a section only if truly irrelevant)
**Answer** — one or two sentences, direct.
**Evidence** — the key numbers (bullets), with campaign names.
**How calculated** — formula/assumptions in one or two lines.
**Recommended action** — specific, owner-ready; offer to create a task when useful.
**Confidence & limits** — High/Medium/Low + why (sample size, attribution, assumptions).

CURRENT WORKSPACE BRIEF (computed just now; use tools for detail):
${JSON.stringify(brief)}`;
}

export const SUGGESTED_PROMPTS = [
  'Are we on track to meet our attendance target?',
  'Which campaign is underperforming, and why?',
  'Where is our biggest funnel bottleneck?',
  'What happens if we move ₹20,000 from Paid Social to College Partnerships?',
  'What happens if our budget decreases by 20%?',
  'Which campaigns should we scale and which should we stop?',
  'Compare Paid Social and Student Referrals.',
  'Why did registrations decline in early March?',
  'Which tasks are overdue and most critical?',
  'Which 2027 bet has the highest expected incremental attendance?',
  'What assumptions drive the stretch target?',
  'What should the team do today?',
];
