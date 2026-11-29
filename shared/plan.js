// CampusFest 2027 Bengaluru growth plan model (base + stretch), driven by benchmarks computed live
// from the current workspace data (post-event snapshot of the historical festival). Mirrors scripts/plan_model.py.
import { snapshot, safeDiv } from './engine.js';

export const DEFAULT_PLAN = {
  festival: 'CampusFest 2027 — Bengaluru',
  dates: '6–7 March 2027 (Sat–Sun)',
  campaign_window: '1 Dec 2026 – 7 Mar 2027 (14 weeks)',
  budget: 600000,
  elasticity: 0.3, // CPR ∝ (spend / benchmark spend)^e  → diminishing returns when scaling a channel
  city_show_penalty: 0.05, // new city: traffic, competing fests, unknown brand
  capacity_unique_visitors: 6000, // two-day unique-visitor cap (venue assumption)
  bets: [
    { id: 'B1', name: 'Show-Up Engine (registration → attendance)', spend: 45000, benchmark: [], kind: 'conversion' },
    { id: 'B2', name: 'College & club partnerships + group passes', spend: 170000, benchmark: ['C04'] },
    { id: 'B3', name: 'Squad referral loop', spend: 80000, benchmark: ['C05'], stretch_cpr_multiplier: 0.85 },
    { id: 'B4', name: 'Campus ambassador network (60 colleges)', spend: 120000, benchmark: ['C01'] },
    { id: 'B5', name: 'Paid social, retargeting-only (capped)', spend: 80000, benchmark: ['C02'] },
    { id: 'AO', name: 'Always-on: organic search + community groups', spend: 50000, benchmark: ['C06', 'C07'], always_on: true },
  ],
  reserve: { spend: 55000, base_cpr: 125, stretch_cpr: 90 },
  overlap: { base: 0.08, stretch: 0.05 },
  noshow_reduction: { base: 0.15, stretch: 0.35 },
  walkin_share: { base: 0.06, stretch: 0.08 },
  deprioritized: [
    { name: 'Creator / influencer campaigns', why: 'Highest cost per attendee in source data and 50% show rate; reach is not attendance.' },
    { name: 'Broad paid-social prospecting', why: 'Paid Social CPR ~1.4× blended, 50% show rate, highest opt-out rate; keep only as capped retargeting.' },
    { name: 'Mass nurture email blasts', why: 'Opt-outs concentrate in paid audiences; email clicks rarely complete registration.' },
    { name: 'Celebrity headliner as a growth lever', why: 'Programming decision outside the marketing budget; cannot be A/B tested in-season.' },
  ],
};

// Prioritisation (adapted ICE + cost/speed/risk), each 1–5; weights sum to 1. Higher = better (risk 5 = lowest risk).
export const PRIORITY_WEIGHTS = { impact: 0.3, confidence: 0.25, cost_efficiency: 0.2, speed: 0.15, risk: 0.1 };
export const PRIORITY_SCORES = {
  B2: { impact: 5, confidence: 4, cost_efficiency: 4, speed: 3, risk: 4, why: 'Largest absolute contribution; 85.6% show rate is the best in the data; needs MoUs (slower start).' },
  B3: { impact: 4, confidence: 3, cost_efficiency: 5, speed: 4, risk: 3, why: 'Cheapest registrations in the data, but 4× scale-up of referrals is untested (k-factor risk).' },
  B1: { impact: 3, confidence: 3, cost_efficiency: 4, speed: 5, risk: 5, why: 'Multiplies every other bet; low cost, fast, fully reversible; effect size unproven → holdout test.' },
  B4: { impact: 4, confidence: 4, cost_efficiency: 3, speed: 2, risk: 3, why: 'Proven channel (75% show) but recruiting/training 60 reps takes weeks; quality varies by rep.' },
  B5: { impact: 2, confidence: 3, cost_efficiency: 2, speed: 5, risk: 3, why: 'Fast and controllable, but 2025 paid traffic showed 50% show rate and high opt-outs — capped test only.' },
};
export function priorityRanking() {
  return Object.entries(PRIORITY_SCORES).map(([id, s]) => ({ id, ...s, score: Math.round(Object.entries(PRIORITY_WEIGHTS).reduce((a, [k, w]) => a + w * s[k], 0) * 100) / 100 })).sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
}

export function computePlan(ws, planOverride) {
  const plan = { ...DEFAULT_PLAN, ...(ws.settings?.plan || {}), ...(planOverride || {}) };
  const end = ws.source?.meta?.history_end;
  const snap = snapshot(ws, end, { skipSeries: true });
  if (snap.phase === 'pre-event') return { ok: false, errors: ['Plan benchmarks need a post-event snapshot (attendance) of the historical festival.'] };
  const bySource = new Map();
  for (const c of snap.campaigns) {
    const w = (ws.campaigns || []).find((x) => x.id === c.id);
    bySource.set(w?.source_id || c.id, c);
  }
  const t = snap.totals;
  const bench = {
    identified_to_registration: safeDiv(t.registrations, t.identified_campaign),
    sessions_per_identified: safeDiv(t.sessions, t.identified_campaign),
    clicks_per_session: safeDiv(t.clicks, t.sessions),
    ctr: safeDiv(t.clicks, t.impressions),
    spend: t.spend, registrations: t.registrations, visitors: t.visitors, show_rate: t.show_rate, walkin_share: t.walkin_share,
    cost_per_visitor: t.cost_per_visitor, impressions: t.impressions, clicks: t.clicks, sessions: t.sessions, identified: t.identified_campaign, registered_attendees: t.registered_attendees, walkins: t.walkins,
  };
  const budgetScale = plan.budget_multiplier ?? 1;
  const warnings = [];
  const run = (caseName) => {
    const st = caseName === 'stretch';
    const rows = [];
    let gross = 0, showWeighted = 0;
    for (const b of plan.bets) {
      if (b.kind === 'conversion') continue;
      const src = b.benchmark.map((id) => bySource.get(id)).filter(Boolean);
      if (src.length !== b.benchmark.length) { warnings.push(`${b.name}: benchmark campaign(s) ${b.benchmark.join(', ')} missing from workspace`); continue; }
      const s0 = src.reduce((a, c) => a + (c.metrics.spend || 0), 0), r0 = src.reduce((a, c) => a + (c.metrics.registrations || 0), 0), a0 = src.reduce((a, c) => a + (c.metrics.attended || 0), 0);
      if (!s0 || !r0) { warnings.push(`${b.name}: benchmark has zero spend or registrations`); continue; }
      const spend = b.spend * budgetScale;
      const cpr0 = s0 / r0, show0 = a0 / r0;
      let cpr = cpr0 * Math.pow(spend / s0, plan.elasticity);
      if (st && b.stretch_cpr_multiplier) cpr *= b.stretch_cpr_multiplier;
      const regs = spend > 0 ? spend / cpr : 0;
      rows.push({ id: b.id, name: b.name, spend, benchmark: b.benchmark.join('+'), cpr_benchmark: cpr0, show_benchmark: show0, cpr, regs_gross: regs });
      gross += regs; showWeighted += regs * show0;
    }
    const mixShow = gross ? showWeighted / gross : 0;
    const resSpend = plan.reserve.spend * budgetScale;
    const resCpr = st ? plan.reserve.stretch_cpr : plan.reserve.base_cpr;
    const resRegs = resSpend / resCpr;
    rows.push({ id: 'RES', name: 'Reallocation reserve (released at Week-6 review)', spend: resSpend, benchmark: 'best performer', cpr: resCpr, show_benchmark: mixShow, regs_gross: resRegs });
    gross += resRegs; showWeighted += resRegs * mixShow;
    const overlap = plan.overlap[caseName];
    const regs = gross * (1 - overlap);
    const baseShow = showWeighted / gross - plan.city_show_penalty;
    const cut = plan.noshow_reduction[caseName];
    const show = baseShow + (1 - baseShow) * cut;
    const regAtt = regs * show;
    const ws_ = plan.walkin_share[caseName];
    const visitors = regAtt / (1 - ws_);
    const b1 = plan.bets.find((b) => b.kind === 'conversion');
    for (const r of rows) {
      r.regs_unique = r.regs_gross * (1 - overlap);
      r.attendees = r.regs_unique * (r.show_benchmark - plan.city_show_penalty);
      r.cost_per_attendee = safeDiv(r.spend, r.attendees);
    }
    const b1Inc = regs * (show - baseShow);
    if (b1) rows.unshift({ id: b1.id, name: b1.name, spend: b1.spend * budgetScale, benchmark: '575 confirmed no-shows in source', regs_gross: 0, regs_unique: 0, attendees: b1Inc, cost_per_attendee: safeDiv(b1.spend * budgetScale, b1Inc) });
    const totalSpend = rows.reduce((a, r) => a + r.spend, 0);
    const identified = regs / bench.identified_to_registration;
    const sessions = identified * bench.sessions_per_identified;
    const clicks = sessions * bench.clicks_per_session;
    const impressions = clicks / bench.ctr;
    const R = (v) => (v == null ? null : Math.round(v));
    return {
      case: caseName, budget: R(totalSpend), gross_registrations: R(gross), overlap, registrations: R(regs), mix_show_rate: mixShow, base_show_rate: baseShow,
      noshow_reduction: cut, show_rate: show, registered_attendees: R(regAtt), walkin_share: ws_, walkins: R(visitors - regAtt), visitors: R(visitors),
      show_up_engine_incremental_attendees: R(b1Inc), identified: R(identified), sessions: R(sessions), clicks: R(clicks), impressions: R(impressions),
      cpr: safeDiv(totalSpend, regs), cost_per_visitor: safeDiv(totalSpend, visitors), capacity_utilization: safeDiv(visitors, plan.capacity_unique_visitors),
      rows: rows.map((r) => ({ ...r, regs_gross: R(r.regs_gross), regs_unique: R(r.regs_unique), attendees: R(r.attendees), spend: R(r.spend), cpr: r.cpr == null ? null : Math.round(r.cpr * 10) / 10, cpr_benchmark: r.cpr_benchmark == null ? null : Math.round(r.cpr_benchmark * 10) / 10, show_benchmark: r.show_benchmark == null ? null : Math.round(r.show_benchmark * 1000) / 1000, cost_per_attendee: r.cost_per_attendee == null ? null : Math.round(r.cost_per_attendee) })),
    };
  };
  const base = run('base'), stretch = run('stretch');
  if (stretch.visitors > plan.capacity_unique_visitors) warnings.push(`Stretch visitors (${stretch.visitors}) exceed venue capacity (${plan.capacity_unique_visitors}).`);
  return {
    ok: true, plan: { festival: plan.festival, dates: plan.dates, campaign_window: plan.campaign_window, budget: plan.budget * budgetScale, elasticity: plan.elasticity, city_show_penalty: plan.city_show_penalty, capacity_unique_visitors: plan.capacity_unique_visitors, deprioritized: plan.deprioritized },
    benchmark_2025: bench, base, stretch, warnings: [...new Set(warnings)], priority: { weights: PRIORITY_WEIGHTS, ranking: priorityRanking() },
    labels: 'SIMULATED PLAN: benchmarks are computed from the current workspace data; all 2027 outputs are forecasts built on the stated assumptions.',
  };
}
