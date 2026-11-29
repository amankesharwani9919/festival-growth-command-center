// Festival Growth Command Center — calculation engine (single source of truth).
// Pure functions, no I/O. Runs identically in the browser and in Node (server + copilot + tests).
//
// Conventions
// - All source timestamps are IST wall-clock strings "YYYY-MM-DDTHH:MM:SS"; a snapshot date D means end of D in IST,
//   so the cutoff is `${D}T23:59:59` and string comparison is chronological.
// - Import-retry duplicates are removed by stable ID (activity_id, history_id, event_id, interaction_id, registration_id).
// - Person-level counts are DISTINCT person_id among person_type === 'external'.
// - Attendance = distinct external person with at least one check-in where result='admitted' AND verification='verified'.
// - Registration status = latest status_history version with effective_at <= cutoff (ties broken by history_id).
// - Nothing after the cutoff is used in a snapshot (no later outcome leaks into an earlier snapshot).

export const METRIC_FIELDS = ['spend', 'impressions', 'clicks', 'sessions', 'identified', 'registrations', 'confirmed', 'attended'];

const r1 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10) / 10);
export const safeDiv = (a, b) => (a == null || b == null || !isFinite(a) || !isFinite(b) || b === 0 ? null : a / b);
const num = (v) => (v === '' || v == null || !isFinite(Number(v)) ? null : Number(v));
export const addDays = (d, n) => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const weekStart = (d) => {
  const t = new Date(d + 'T00:00:00Z');
  const dow = (t.getUTCDay() + 6) % 7; // Monday = 0
  t.setUTCDate(t.getUTCDate() - dow);
  return t.toISOString().slice(0, 10);
};
export function todayIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// ---------------------------------------------------------------- source preparation (memoized)
const toObjects = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
function dedupeBy(rows, key) {
  const seen = new Set();
  const out = [];
  let dupes = 0;
  for (const r of rows) {
    if (seen.has(r[key])) { dupes++; continue; }
    seen.add(r[key]);
    out.push(r);
  }
  return { rows: out, dupes };
}
const prepCache = new WeakMap();
export function prepareSource(source) {
  if (!source) return emptyPrepared();
  if (prepCache.has(source)) return prepCache.get(source);
  const daily = dedupeBy(toObjects(source.daily), 'activity_id');
  const hist = dedupeBy(toObjects(source.status_history), 'history_id');
  const chk = dedupeBy(toObjects(source.checkins), 'event_id');
  const inter = dedupeBy(toObjects(source.interactions), 'interaction_id');
  const regs = dedupeBy(toObjects(source.registrations), 'registration_id');
  const people = toObjects(source.people);
  const personType = new Map(people.map((p) => [p.person_id, p.person_type]));
  const isExt = (pid) => personType.get(pid) === 'external';
  hist.rows.sort((a, b) => (a.effective_at < b.effective_at ? -1 : a.effective_at > b.effective_at ? 1 : a.history_id < b.history_id ? -1 : 1));
  const prepared = {
    meta: source.meta,
    targets: toObjects(source.targets).sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1)),
    campaigns: toObjects(source.campaigns),
    daily: daily.rows,
    people,
    extPeople: people.filter((p) => p.person_type === 'external'),
    interactions: inter.rows.filter((r) => isExt(r.person_id)),
    registrations: regs.rows,
    extRegistrations: regs.rows.filter((r) => isExt(r.person_id)),
    history: hist.rows,
    checkins: chk.rows,
    verifiedExtCheckins: chk.rows.filter((c) => c.result === 'admitted' && c.verification === 'verified' && isExt(c.person_id)),
    personType,
    quality: {
      duplicate_daily_rows_removed: daily.dupes,
      duplicate_status_versions_removed: hist.dupes,
      duplicate_checkins_removed: chk.dupes,
      duplicate_interactions_removed: inter.dupes,
      duplicate_registrations_removed: regs.dupes,
      non_external_people_excluded: people.length - people.filter((p) => p.person_type === 'external').length,
      non_external_registrations_excluded: regs.rows.length - regs.rows.filter((r) => isExt(r.person_id)).length,
      checkins_denied_or_pending_or_unverified: chk.rows.filter((c) => !(c.result === 'admitted' && c.verification === 'verified')).length,
      checkins_without_campaign: chk.rows.filter((c) => !c.campaign_id).length,
      negative_spend_rows_vendor_credits: daily.rows.filter((d) => d.marketing_spend_inr < 0).length,
    },
  };
  prepCache.set(source, prepared);
  return prepared;
}
function emptyPrepared() {
  return { meta: null, targets: [], campaigns: [], daily: [], people: [], extPeople: [], interactions: [], registrations: [], extRegistrations: [], history: [], checkins: [], verifiedExtCheckins: [], personType: new Map(), quality: {} };
}

// ---------------------------------------------------------------- workspace helpers
export function defaultAsOf(ws) {
  return ws.settings?.as_of || ws.source?.meta?.history_end || todayIST();
}
export function eventInfo(ws) {
  const m = ws.source?.meta || {};
  const ev = ws.settings?.event || {};
  return {
    name: ev.name || m.event_name || 'Festival',
    starts_at: ev.starts_at || m.event_starts_at || null,
    ends_at: ev.ends_at || m.event_ends_at || null,
    history_start: m.history_start || null,
    history_end: m.history_end || null,
  };
}
/** Active target version at cutoff; a user target override (settings.target_override) wins when effective. */
export function activeTargets(ws, asOf) {
  const P = prepareSource(ws.source);
  const cutoff = asOf + 'T23:59:59';
  const versions = [...P.targets, ...(ws.settings?.target_versions || [])]
    .filter((t) => t.effective_at <= cutoff)
    .sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
  const base = versions[versions.length - 1] || null;
  const ov = ws.settings?.target_override || null;
  const t = {
    version: base?.target_version || (ov ? 'User target' : 'No target set'),
    effective_at: base?.effective_at || null,
    identified_goal: num(base?.identified_external_people_goal),
    registration_goal: num(base?.registration_goal),
    visitor_goal: num(base?.unique_external_visitors_goal),
    budget: num(base?.marketing_budget_inr),
    overridden: [],
  };
  if (ov) {
    for (const [k, src] of [['identified_goal', 'identified_goal'], ['registration_goal', 'registration_goal'], ['visitor_goal', 'visitor_goal'], ['budget', 'budget']]) {
      if (ov[src] != null && ov[src] !== '') { t[k] = num(ov[src]); t.overridden.push(k); }
    }
    if (t.overridden.length) t.version += ' + user override';
  }
  t.history = versions.map((v) => ({ version: v.target_version, effective_at: v.effective_at, registration_goal: v.registration_goal, visitor_goal: v.unique_external_visitors_goal, identified_goal: v.identified_external_people_goal, budget: v.marketing_budget_inr }));
  return t;
}

// ---------------------------------------------------------------- per-campaign source metrics
function sourceMetrics(P, cutoff, asOf) {
  const m = new Map();
  const get = (id) => {
    if (!m.has(id)) m.set(id, { spend: 0, impressions: 0, clicks: 0, reach: 0, sessions: 0, reg_starts: 0, identified: 0, registrations: 0, confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, attended: 0, optouts: 0, emails_sent: 0, emails_opened: 0, emails_clicked: 0, brochure_downloads: 0, questions: 0, active_days: 0, first_activity: null, last_activity: null });
    return m.get(id);
  };
  for (const d of P.daily) {
    if (d.activity_date > asOf) continue;
    const x = get(d.campaign_id);
    x.spend += d.marketing_spend_inr; x.impressions += d.impressions; x.clicks += d.clicks; x.reach += d.reported_reach;
    x.sessions += d.landing_page_sessions; x.reg_starts += d.registration_starts; x.active_days++;
    if (!x.first_activity || d.activity_date < x.first_activity) x.first_activity = d.activity_date;
    if (!x.last_activity || d.activity_date > x.last_activity) x.last_activity = d.activity_date;
  }
  for (const p of P.extPeople) if (p.first_campaign_id && p.first_seen_at <= cutoff) get(p.first_campaign_id).identified++;
  const regPeople = new Map(); // campaign -> Set(person)
  for (const r of P.extRegistrations) {
    if (r.registered_at > cutoff) continue;
    if (!regPeople.has(r.campaign_id)) regPeople.set(r.campaign_id, new Set());
    regPeople.get(r.campaign_id).add(r.person_id);
  }
  for (const [cid, s] of regPeople) get(cid).registrations = s.size;
  const latest = new Map();
  for (const h of P.history) { if (h.effective_at > cutoff) break; latest.set(h.registration_id, h); }
  const regById = new Map(P.extRegistrations.filter((r) => r.registered_at <= cutoff).map((r) => [r.registration_id, r]));
  for (const [rid, h] of latest) { const reg = regById.get(rid); if (reg) get(reg.campaign_id)[h.status] = (get(reg.campaign_id)[h.status] || 0) + 1; }
  const attendedSet = new Set(P.verifiedExtCheckins.filter((c) => c.occurred_at <= cutoff).map((c) => c.person_id));
  const regCampaignOfPerson = new Map(P.extRegistrations.filter((r) => r.registered_at <= cutoff).map((r) => [r.person_id, r.campaign_id]));
  for (const pid of attendedSet) { const cid = regCampaignOfPerson.get(pid); if (cid) get(cid).attended++; }
  const optout = new Map();
  for (const i of P.interactions) {
    if (i.occurred_at > cutoff) continue;
    const x = get(i.campaign_id);
    if (i.event_type === 'opted_out') { if (!optout.has(i.campaign_id)) optout.set(i.campaign_id, new Set()); optout.get(i.campaign_id).add(i.person_id); }
    else if (i.event_type === 'nurture_email_sent') x.emails_sent++;
    else if (i.event_type === 'nurture_email_opened') x.emails_opened++;
    else if (i.event_type === 'nurture_email_clicked') x.emails_clicked++;
    else if (i.event_type === 'brochure_download') x.brochure_downloads++;
    else if (i.event_type === 'event_question_submitted') x.questions++;
  }
  for (const [cid, s] of optout) get(cid).optouts = s.size;
  // unattributed: identified external people without a campaign, and verified visitors without a registration
  const unattributedIdentified = P.extPeople.filter((p) => !p.first_campaign_id && p.first_seen_at <= cutoff).length;
  let walkins = 0;
  for (const pid of attendedSet) if (!regCampaignOfPerson.has(pid)) walkins++;
  return { byCampaign: m, attendedSet, unattributedIdentified, walkins };
}

function derive(c, ctx) {
  const k = c.metrics;
  const postEvent = ctx.phase !== 'pre-event';
  const d = {
    ctr: safeDiv(k.clicks, k.impressions),
    click_to_session: safeDiv(k.sessions, k.clicks),
    session_to_identified: safeDiv(k.identified, k.sessions),
    identified_to_registration: safeDiv(k.registrations, k.identified),
    registration_to_confirmed: safeDiv(k.confirmed, k.registrations),
    show_rate: postEvent ? safeDiv(k.attended, k.registrations) : null,
    confirmed_to_attended: postEvent ? safeDiv(k.attended, k.confirmed) : null,
    cost_per_identified: safeDiv(k.spend, k.identified),
    cpr: safeDiv(k.spend, k.registrations),
    cpa: postEvent ? safeDiv(k.spend, k.attended) : null,
    budget_utilization: safeDiv(k.spend, c.budget),
    budget_remaining: c.budget == null || k.spend == null ? null : c.budget - k.spend,
    optout_rate: safeDiv(k.optouts, k.identified),
    cancel_rate: safeDiv(k.cancelled, k.registrations),
  };
  const issues = [];
  if (k.registrations == null) issues.push('registrations missing');
  else if (k.registrations < 30) issues.push('fewer than 30 registrations (low sample)');
  if (k.spend == null) issues.push('spend missing');
  if (k.spend === 0) issues.push('zero spend — cost metrics not meaningful');
  if (postEvent && k.attended == null) issues.push('attendance missing');
  d.data_issues = issues;
  d.sufficient = !issues.some((i) => i.includes('missing') || i.includes('low sample'));
  return d;
}

/** Event phase for a snapshot date. */
export function phaseOf(ws, asOf) {
  const ev = eventInfo(ws);
  if (!ev.starts_at) return 'pre-event';
  const start = ev.starts_at.slice(0, 10), end = (ev.ends_at || ev.starts_at).slice(0, 10);
  if (asOf < start) return 'pre-event';
  if (asOf <= end) return 'live';
  return 'post-event';
}

// ---------------------------------------------------------------- snapshot
export function snapshot(ws, asOfArg, opts = {}) {
  const P = prepareSource(ws.source);
  const asOf = asOfArg || defaultAsOf(ws);
  const cutoff = asOf + 'T23:59:59';
  const phase = phaseOf(ws, asOf);
  const ev = eventInfo(ws);
  const targets = activeTargets(ws, asOf);
  const S = sourceMetrics(P, cutoff, asOf);
  const filter = opts.campaignIds ? new Set(opts.campaignIds) : null;
  const ctx = { phase };

  const campaigns = [];
  for (const c of ws.campaigns || []) {
    if (c.deleted) continue;
    if (filter && !filter.has(c.id)) continue;
    let metrics;
    const ov = c.overrides || {};
    if (c.origin === 'source') {
      const s = S.byCampaign.get(c.source_id || c.id) || {};
      metrics = { ...{ spend: 0, impressions: 0, clicks: 0, reach: 0, sessions: 0, reg_starts: 0, identified: 0, registrations: 0, confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, attended: 0, optouts: 0, emails_sent: 0, emails_opened: 0, emails_clicked: 0, brochure_downloads: 0, questions: 0, active_days: 0 }, ...s };
      if (phase === 'pre-event') metrics.attended = 0;
    } else {
      const started = !c.start_date || c.start_date <= asOf;
      metrics = Object.fromEntries(METRIC_FIELDS.map((f) => [f, started ? num(ov[f]) : 0]));
      for (const f of ['reach', 'reg_starts', 'cancelled', 'waitlisted', 'interested', 'optouts', 'emails_sent', 'emails_opened', 'emails_clicked', 'brochure_downloads', 'questions']) metrics[f] = null;
    }
    const overridden = [];
    if (c.origin === 'source') for (const f of METRIC_FIELDS) if (ov[f] !== undefined && ov[f] !== null && ov[f] !== '') { metrics[f] = num(ov[f]); overridden.push(f); }
    const row = {
      id: c.id, name: c.name, channel: c.channel, audience: c.audience, objective: c.objective, owner: c.owner,
      start_date: c.start_date, end_date: c.end_date, budget: num(c.budget), budget_is_simulated: !!c.budget_is_simulated,
      status: effectiveStatus(c, asOf), origin: c.origin, overridden, notes: c.notes || '', metrics,
      data_basis: c.origin === 'source' ? (overridden.length ? 'source + manual override' : 'source data') : 'manual entry',
    };
    row.derived = derive(row, ctx);
    campaigns.push(row);
  }

  const sum = (f) => campaigns.reduce((a, c) => a + (c.metrics[f] || 0), 0);
  const includeUnattributed = !filter;
  const totals = {
    spend: sum('spend'), impressions: sum('impressions'), clicks: sum('clicks'), reach_summed_non_unique: sum('reach'), sessions: sum('sessions'), reg_starts_anonymous: sum('reg_starts'),
    identified_campaign: sum('identified'), identified_unattributed: includeUnattributed ? S.unattributedIdentified : 0,
    registrations: sum('registrations'), confirmed: sum('confirmed'), cancelled: sum('cancelled'), waitlisted: sum('waitlisted'), interested: sum('interested'),
    registered_attendees: phase === 'pre-event' ? 0 : sum('attended'), walkins: includeUnattributed && phase !== 'pre-event' ? S.walkins : 0, optouts: sum('optouts'),
  };
  totals.identified = totals.identified_campaign + totals.identified_unattributed;
  totals.visitors = totals.registered_attendees + totals.walkins;
  totals.show_rate = phase === 'pre-event' ? null : safeDiv(totals.registered_attendees, totals.registrations);
  totals.confirmed_to_attended = phase === 'pre-event' ? null : safeDiv(totals.registered_attendees, totals.confirmed);
  totals.cpr = safeDiv(totals.spend, totals.registrations);
  totals.cost_per_visitor = phase === 'pre-event' ? null : safeDiv(totals.spend, totals.visitors);
  totals.cost_per_registered_attendee = phase === 'pre-event' ? null : safeDiv(totals.spend, totals.registered_attendees);
  totals.walkin_share = safeDiv(totals.walkins, totals.visitors);

  const budgetAllocated = campaigns.reduce((a, c) => a + (c.budget || 0), 0);
  const budget = {
    approved: targets.budget, spend_to_date: totals.spend, remaining: targets.budget == null ? null : targets.budget - totals.spend,
    utilization: safeDiv(totals.spend, targets.budget), allocated_to_campaigns: budgetAllocated,
    unallocated: targets.budget == null ? null : targets.budget - budgetAllocated,
  };

  const series = opts.skipSeries ? null : buildSeries(P, ws, campaigns, asOf, filter, targets);
  const projection = project(ws, asOf, phase, totals, targets, series, ev);
  const funnel = buildFunnel(totals, phase);
  const gaps = {
    registrations_needed: targets.registration_goal == null ? null : Math.max(0, targets.registration_goal - totals.registrations),
    visitors_needed: targets.visitor_goal == null ? null : Math.max(0, targets.visitor_goal - totals.visitors),
    identified_needed: targets.identified_goal == null ? null : Math.max(0, targets.identified_goal - totals.identified),
    registration_attainment: safeDiv(totals.registrations, targets.registration_goal),
    visitor_attainment: phase === 'pre-event' ? null : safeDiv(totals.visitors, targets.visitor_goal),
    identified_attainment: safeDiv(totals.identified, targets.identified_goal),
  };
  const snap = { as_of: asOf, phase, event: ev, targets, campaigns, totals, budget, funnel, projection, gaps, series, quality: P.quality, filtered: !!filter };
  snap.recommendations = classifyCampaigns(snap);
  return snap;
}

export function effectiveStatus(c, asOf) {
  if (c.status && c.status !== 'auto') return c.status;
  if (c.start_date && asOf < c.start_date) return 'Planned';
  if (c.end_date && asOf > c.end_date) return 'Completed';
  return 'Active';
}

function buildFunnel(t, phase) {
  const stages = [
    { key: 'impressions', label: 'Impressions', value: t.impressions, unit: 'anonymous events', identified: false },
    { key: 'clicks', label: 'Clicks', value: t.clicks, unit: 'anonymous events', identified: false },
    { key: 'sessions', label: 'Landing-page sessions', value: t.sessions, unit: 'anonymous sessions', identified: false },
    { key: 'identified', label: 'Identified interest', value: t.identified_campaign, unit: 'distinct people (campaign-sourced)', identified: true },
    { key: 'registrations', label: 'Registered', value: t.registrations, unit: 'distinct people', identified: true },
    { key: 'confirmed', label: 'Confirmed (current status)', value: t.confirmed, unit: 'distinct registrations', identified: true },
    { key: 'attended', label: 'Attended (verified)', value: phase === 'pre-event' ? null : t.registered_attendees, unit: 'distinct people', identified: true },
  ];
  return funnelRates(stages);
}
export function funnelRates(stages) {
  let largest = null;
  stages.forEach((s, i) => {
    if (i === 0) { s.conversion = null; s.drop_off = null; return; }
    s.conversion = safeDiv(s.value, stages[i - 1].value);
    s.drop_off = s.conversion == null ? null : 1 - s.conversion;
    s.lost = s.value == null || stages[i - 1].value == null ? null : stages[i - 1].value - s.value;
    // largest drop-off among identified (person-level) transitions; anonymous event ratios are not comparable
    if (s.identified && stages[i - 1].identified && s.drop_off != null && (!largest || s.drop_off > largest.drop_off)) largest = { from: stages[i - 1].label, to: s.label, drop_off: s.drop_off, lost: s.lost };
  });
  return { stages, largest_person_level_drop: largest, note: 'Impressions, clicks and sessions are anonymous event counts (not unique people). Person-level stages start at Identified interest.' };
}
export function campaignFunnel(c, phase) {
  const k = c.metrics;
  return funnelRates([
    { key: 'impressions', label: 'Impressions', value: k.impressions, identified: false },
    { key: 'clicks', label: 'Clicks', value: k.clicks, identified: false },
    { key: 'sessions', label: 'Landing-page sessions', value: k.sessions, identified: false },
    { key: 'identified', label: 'Identified interest', value: k.identified, identified: true },
    { key: 'registrations', label: 'Registered', value: k.registrations, identified: true },
    { key: 'confirmed', label: 'Confirmed', value: k.confirmed, identified: true },
    { key: 'attended', label: 'Attended (verified)', value: phase === 'pre-event' ? null : k.attended, identified: true },
  ]);
}

function buildSeries(P, ws, campaigns, asOf, filter, targets) {
  const ev = eventInfo(ws);
  const start = ev.history_start || asOf;
  const ids = new Set(campaigns.filter((c) => c.origin === 'source').map((c) => c.id));
  const srcOf = new Map(campaigns.filter((c) => c.origin === 'source').map((c) => [ (ws.campaigns.find((w) => w.id === c.id)?.source_id) || c.id, c.id ]));
  const days = new Map();
  const end = asOf;
  for (let d = start; d <= end; d = addDays(d, 1)) days.set(d, { date: d, spend: 0, registrations: 0, sessions: 0, clicks: 0, identified: 0 });
  for (const d of P.daily) {
    if (d.activity_date > asOf || !srcOf.has(d.campaign_id)) continue;
    const x = days.get(d.activity_date); if (!x) continue;
    x.spend += d.marketing_spend_inr; x.sessions += d.landing_page_sessions; x.clicks += d.clicks;
  }
  const weekly = new Map();
  const seenReg = new Set();
  for (const r of P.extRegistrations) {
    if (r.registered_at > asOf + 'T23:59:59' || !srcOf.has(r.campaign_id) || seenReg.has(r.person_id)) continue;
    seenReg.add(r.person_id);
    const d = r.registered_at.slice(0, 10);
    const x = days.get(d); if (x) x.registrations++;
    const cid = srcOf.get(r.campaign_id), wk = weekStart(d);
    const key = wk + '|' + cid;
    if (!weekly.has(key)) weekly.set(key, { week: wk, campaign_id: cid, registrations: 0, spend: 0 });
    weekly.get(key).registrations++;
  }
  for (const d of P.daily) {
    if (d.activity_date > asOf || !srcOf.has(d.campaign_id)) continue;
    const cid = srcOf.get(d.campaign_id), wk = weekStart(d.activity_date);
    const key = wk + '|' + cid;
    if (!weekly.has(key)) weekly.set(key, { week: wk, campaign_id: cid, registrations: 0, spend: 0 });
    weekly.get(key).spend += d.marketing_spend_inr;
  }
  for (const p of P.extPeople) { if (p.first_campaign_id && srcOf.has(p.first_campaign_id) && p.first_seen_at <= asOf + 'T23:59:59') { const x = days.get(p.first_seen_at.slice(0, 10)); if (x) x.identified++; } }
  // cumulative + target pace (linear from history start to event start, using the target version active on each day)
  let cumR = 0, cumS = 0;
  const evStart = ev.starts_at ? ev.starts_at.slice(0, 10) : end;
  const span = Math.max(1, daysBetween(start, evStart));
  const tv = P.targets.concat(ws.settings?.target_versions || []).sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
  const ov = ws.settings?.target_override;
  const daily = [...days.values()].map((x) => {
    cumR += x.registrations; cumS += x.spend;
    const active = tv.filter((t) => t.effective_at <= x.date + 'T23:59:59').pop();
    const goal = ov?.registration_goal ? Number(ov.registration_goal) : active?.registration_goal ?? null;
    const frac = Math.min(1, Math.max(0, daysBetween(start, x.date) / span));
    return { ...x, cum_registrations: cumR, cum_spend: cumS, target_pace: goal == null ? null : Math.round(goal * frac), registration_goal: goal };
  });
  const weeklyRows = [...weekly.values()].sort((a, b) => (a.week < b.week ? -1 : 1)).map((w) => ({ ...w, cpr: safeDiv(w.spend, w.registrations) }));
  return { daily, weekly: weeklyRows, note: ids.size < campaigns.length ? 'Time series include source-data campaigns only; manually entered campaigns have totals but no daily history.' : null };
}

function project(ws, asOf, phase, totals, targets, series, ev) {
  const a = ws.settings?.assumptions || {};
  const showRate = num(a.expected_show_rate) ?? 0.7;
  const walkinShare = num(a.walkin_share) ?? 0.05;
  const lookback = num(a.run_rate_days) ?? 14;
  const regClose = (a.registration_close || ev.starts_at || asOf).slice(0, 10);
  if (phase !== 'pre-event') {
    return { type: 'actual', note: 'Event has started — attendance figures are observed, not projected.', projected_registrations: totals.registrations, projected_visitors: totals.visitors, projected_spend: totals.spend, assumptions: { expected_show_rate: showRate, walkin_share: walkinShare } };
  }
  const daysLeft = Math.max(0, daysBetween(asOf, regClose));
  const recent = (series?.daily || []).slice(-lookback);
  const recentRegs = recent.reduce((s, d) => s + d.registrations, 0);
  const recentSpend = recent.reduce((s, d) => s + d.spend, 0);
  const regRate = recent.length ? recentRegs / recent.length : 0;
  const spendRate = recent.length ? recentSpend / recent.length : 0;
  const projRegs = Math.round(totals.registrations + regRate * daysLeft);
  const projVisitors = Math.round((projRegs * showRate) / (1 - walkinShare));
  const projSpend = Math.round(totals.spend + spendRate * daysLeft);
  const need = targets.registration_goal == null ? null : Math.max(0, targets.registration_goal - totals.registrations);
  return {
    type: 'projection', days_to_registration_close: daysLeft, run_rate_window_days: recent.length,
    registrations_per_day_recent: r1(regRate), spend_per_day_recent: Math.round(spendRate),
    required_registrations_per_day: need == null || daysLeft === 0 ? null : r1(need / daysLeft),
    projected_registrations: projRegs, projected_visitors: projVisitors, projected_spend: projSpend,
    projected_registration_attainment: safeDiv(projRegs, targets.registration_goal),
    projected_visitor_attainment: safeDiv(projVisitors, targets.visitor_goal),
    projected_budget_overrun: targets.budget == null ? null : Math.max(0, projSpend - targets.budget),
    assumptions: { expected_show_rate: showRate, walkin_share: walkinShare, run_rate: `straight-line average of the last ${recent.length} days`, registration_close: regClose },
    note: 'Projection = current total + recent daily run-rate × days left. Attendance uses the ASSUMED show rate and walk-in share from Settings (not observed data).',
  };
}

// ---------------------------------------------------------------- recommendations (scale / iterate / stop)
export function classifyCampaigns(snap) {
  const post = snap.phase !== 'pre-event';
  const blendedCpr = snap.totals.cpr;
  const blendedCpa = snap.totals.cost_per_registered_attendee;
  const blendedShow = snap.totals.show_rate;
  return snap.campaigns.map((c) => {
    const d = c.derived;
    const efficiency = post ? d.cpa : d.cpr;
    const blended = post ? blendedCpa : blendedCpr;
    let decision, reason;
    if (!d.sufficient || efficiency == null || blended == null) {
      decision = 'Insufficient data';
      reason = d.data_issues.join('; ') || 'cost or outcome metric unavailable';
    } else {
      const ratio = efficiency / blended;
      const showOk = !post || d.show_rate == null || blendedShow == null || d.show_rate >= blendedShow - 0.05;
      if (ratio <= 0.8 && showOk) { decision = 'Scale'; reason = `${post ? 'cost per attendee' : 'cost per registration'} is ${Math.round((1 - ratio) * 100)}% below blended`; }
      else if (ratio >= 1.5) { decision = 'Stop or restructure'; reason = `${post ? 'cost per attendee' : 'cost per registration'} is ${Math.round((ratio - 1) * 100)}% above blended`; }
      else { decision = 'Iterate'; reason = `${post ? 'cost per attendee' : 'cost per registration'} within ±50% of blended (${Math.round(ratio * 100)}% of blended)`; }
      if (post && d.show_rate != null && blendedShow != null && d.show_rate < 0.6) reason += `; show rate only ${(d.show_rate * 100).toFixed(1)}%`;
    }
    return { campaign_id: c.id, name: c.name, decision, reason, efficiency_metric: post ? 'cost per verified attendee' : 'cost per registration', efficiency: r1(efficiency), blended: r1(blended) };
  });
}

// ---------------------------------------------------------------- alerts
export function buildAlerts(ws, snap, today = todayIST()) {
  const out = [];
  const t = snap.totals, tg = snap.targets;
  if (snap.phase === 'pre-event' && snap.projection.type === 'projection' && tg.registration_goal) {
    const att = snap.projection.projected_registration_attainment;
    if (att != null && att < 1) out.push({ severity: att < 0.85 ? 'critical' : 'warning', title: 'Registration pace below target', detail: `Projected ${snap.projection.projected_registrations.toLocaleString('en-IN')} registrations vs goal ${tg.registration_goal.toLocaleString('en-IN')} (${(att * 100).toFixed(0)}%). Need ${snap.projection.required_registrations_per_day}/day vs recent ${snap.projection.registrations_per_day_recent}/day.`, action: 'Shift budget to the lowest-CPR campaigns and release reserve.' });
  }
  if (snap.phase !== 'pre-event' && tg.visitor_goal && t.visitors < tg.visitor_goal) out.push({ severity: 'warning', title: 'Visitor goal missed', detail: `${t.visitors.toLocaleString('en-IN')} verified external visitors vs goal ${tg.visitor_goal.toLocaleString('en-IN')} (${((t.visitors / tg.visitor_goal) * 100).toFixed(1)}%).`, action: 'Review show-rate by campaign; registrations alone did not convert.' });
  if (tg.budget != null && t.spend > tg.budget) out.push({ severity: 'critical', title: 'Spend exceeds approved budget', detail: `₹${t.spend.toLocaleString('en-IN')} spent vs ₹${tg.budget.toLocaleString('en-IN')} approved.`, action: 'Pause lowest-efficiency spend.' });
  else if (tg.budget != null && t.spend > 0.95 * tg.budget) out.push({ severity: 'warning', title: 'Budget nearly exhausted', detail: `${((t.spend / tg.budget) * 100).toFixed(1)}% of approved budget spent.`, action: 'Confirm remaining commitments before new spend.' });
  const post = snap.phase !== 'pre-event';
  for (const c of snap.campaigns) {
    const d = c.derived, k = c.metrics;
    if (k.spend != null && c.budget != null && k.spend > c.budget) out.push({ severity: 'serious', campaign_id: c.id, title: `${c.name}: over campaign budget`, detail: `Spend ₹${k.spend.toLocaleString('en-IN')} vs budget ₹${c.budget.toLocaleString('en-IN')}.`, action: 'Raise budget deliberately or pause.' });
    if (d.cpr != null && t.cpr != null && (k.registrations || 0) >= 20 && d.cpr > 1.5 * t.cpr) out.push({ severity: 'serious', campaign_id: c.id, title: `${c.name}: high cost per registration`, detail: `₹${d.cpr.toFixed(0)} vs blended ₹${t.cpr.toFixed(0)} (${(d.cpr / t.cpr).toFixed(1)}×).`, action: 'Cap spend; test retargeting-only or reallocate.' });
    if (post && d.show_rate != null && (k.registrations || 0) >= 30 && d.show_rate < 0.6) out.push({ severity: 'serious', campaign_id: c.id, title: `${c.name}: low show rate`, detail: `${(d.show_rate * 100).toFixed(1)}% of registrants attended vs ${(t.show_rate * 100).toFixed(1)}% overall.`, action: 'Registrations from this source are low-intent; optimise for confirmed attendance.' });
    if (d.cancel_rate != null && (k.registrations || 0) >= 50 && d.cancel_rate > 0.08) out.push({ severity: 'warning', campaign_id: c.id, title: `${c.name}: high cancellation rate`, detail: `${(d.cancel_rate * 100).toFixed(1)}% of registrations cancelled — a leading signal of low show rate (in 2025 the two campaigns above 8% by 15 Mar ended at a 50% show rate).`, action: 'Shift optimisation from registrations to confirmed intent; tighten targeting.' });
    if (d.optout_rate != null && (k.identified || 0) >= 50 && d.optout_rate > 0.08) out.push({ severity: 'warning', campaign_id: c.id, title: `${c.name}: high email opt-outs`, detail: `${(d.optout_rate * 100).toFixed(1)}% of identified people opted out.`, action: 'Reduce nurture frequency; segment messaging.' });
    if (c.origin === 'user' && METRIC_FIELDS.some((f) => k[f] == null)) out.push({ severity: 'info', campaign_id: c.id, title: `${c.name}: incomplete metrics`, detail: `Missing: ${METRIC_FIELDS.filter((f) => k[f] == null).join(', ')}.`, action: 'Update campaign metrics so it can be evaluated.' });
  }
  // week-over-week registration drop with spend held (last two complete weeks)
  const wk = snap.series?.weekly || [];
  const asOfWeek = weekStart(snap.as_of);
  const complete = [...new Set(wk.map((w) => w.week))].filter((w) => w < asOfWeek).sort();
  if (snap.phase === 'pre-event' && complete.length >= 2) {
    const [prev, last] = complete.slice(-2);
    for (const c of snap.campaigns) {
      const a = wk.find((w) => w.week === prev && w.campaign_id === c.id), b = wk.find((w) => w.week === last && w.campaign_id === c.id);
      if (a && b && a.registrations >= 20 && b.registrations < 0.6 * a.registrations && b.spend >= 0.8 * a.spend && b.spend > 0) out.push({ severity: 'warning', campaign_id: c.id, title: `${c.name}: registrations fell ${Math.round((1 - b.registrations / a.registrations) * 100)}% week-over-week`, detail: `Week of ${last}: ${b.registrations} regs on ₹${b.spend.toLocaleString('en-IN')} vs ${a.registrations} regs on ₹${a.spend.toLocaleString('en-IN')} the week before.`, action: 'Check creative fatigue / audience saturation; refresh or pause.' });
    }
  }
  const overdue = (ws.tasks || []).filter((x) => x.status !== 'Completed' && x.due_date && x.due_date < today);
  if (overdue.length) out.push({ severity: 'warning', title: `${overdue.length} overdue task${overdue.length > 1 ? 's' : ''}`, detail: overdue.slice(0, 3).map((x) => `${x.title} (due ${x.due_date}, ${x.owner || 'unassigned'})`).join('; '), action: 'Reassign or re-date in the Task manager.' });
  const rank = { critical: 0, serious: 1, warning: 2, info: 3 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

// ---------------------------------------------------------------- scenario models
/** Diminishing-returns response: registrations scale with spend^(1-e). */
export function responseRegs(regs0, spend0, spend1, e) {
  if (!regs0 || !spend0 || spend0 <= 0) return null;
  if (spend1 <= 0) return 0;
  return regs0 * Math.pow(spend1 / spend0, 1 - e);
}
export function simulateReallocation(ws, snap, { from_campaign_id, to_campaign_id, amount, elasticity }) {
  const e = num(elasticity) ?? num(ws.settings?.assumptions?.elasticity) ?? 0.3;
  const A = snap.campaigns.find((c) => c.id === from_campaign_id), B = snap.campaigns.find((c) => c.id === to_campaign_id);
  const errors = [];
  if (!A) errors.push(`Unknown source campaign ${from_campaign_id}`);
  if (!B) errors.push(`Unknown destination campaign ${to_campaign_id}`);
  amount = num(amount);
  if (amount == null || amount <= 0) errors.push('Amount must be a positive number');
  if (errors.length) return { ok: false, errors };
  if (amount > (A.metrics.spend || 0)) errors.push(`Cannot move ₹${amount} — ${A.name} has only ₹${A.metrics.spend} of spend in this snapshot`);
  for (const c of [A, B]) if (!c.metrics.spend || !c.metrics.registrations) errors.push(`${c.name} has zero/missing spend or registrations, so its spend response cannot be estimated`);
  if (errors.length) return { ok: false, errors };
  const post = snap.phase !== 'pre-event';
  const showA = post ? A.derived.show_rate : num(ws.settings?.assumptions?.expected_show_rate) ?? 0.7;
  const showB = post ? B.derived.show_rate : num(ws.settings?.assumptions?.expected_show_rate) ?? 0.7;
  const aNew = responseRegs(A.metrics.registrations, A.metrics.spend, A.metrics.spend - amount, e);
  const bNew = responseRegs(B.metrics.registrations, B.metrics.spend, B.metrics.spend + amount, e);
  const lostRegs = A.metrics.registrations - aNew, gainRegs = bNew - B.metrics.registrations;
  const lostAtt = lostRegs * (showA ?? 0), gainAtt = gainRegs * (showB ?? 0);
  return {
    ok: true,
    model: `registrations ∝ spend^(1−e), e=${e} (diminishing returns assumption); attendance = registrations × ${post ? 'observed campaign show rate' : 'assumed show rate'}`,
    from: { id: A.id, name: A.name, spend_before: A.metrics.spend, spend_after: A.metrics.spend - amount, registrations_before: A.metrics.registrations, registrations_after: Math.round(aNew), marginal_cpr_lost: r1(amount / lostRegs) },
    to: { id: B.id, name: B.name, spend_before: B.metrics.spend, spend_after: B.metrics.spend + amount, registrations_before: B.metrics.registrations, registrations_after: Math.round(bNew), marginal_cpr_gained: r1(amount / gainRegs) },
    net_registrations: Math.round(gainRegs - lostRegs), net_attendees: Math.round(gainAtt - lostAtt),
    show_rates_used: { from: showA == null ? null : r1(showA * 100) + '%', to: showB == null ? null : r1(showB * 100) + '%' },
    caveat: 'Counterfactual estimate, not an observed result. Ignores audience overlap and channel capacity limits; validate with a holdout or staged shift.',
  };
}
export function simulateBudgetChange(ws, snap, { pct, elasticity }) {
  const e = num(elasticity) ?? num(ws.settings?.assumptions?.elasticity) ?? 0.3;
  const p = num(pct);
  if (p == null || p <= -100) return { ok: false, errors: ['pct must be a number greater than -100 (e.g. -20 for a 20% cut)'] };
  const post = snap.phase !== 'pre-event';
  const f = 1 + p / 100;
  let regs0 = 0, regs1 = 0, att0 = 0, att1 = 0, spend0 = 0;
  const rows = [];
  for (const c of snap.campaigns) {
    const k = c.metrics;
    if (!k.spend || !k.registrations) { rows.push({ id: c.id, name: c.name, note: 'excluded: zero/missing spend or registrations' }); continue; }
    const show = post ? c.derived.show_rate ?? 0 : num(ws.settings?.assumptions?.expected_show_rate) ?? 0.7;
    const nr = responseRegs(k.registrations, k.spend, k.spend * f, e);
    regs0 += k.registrations; regs1 += nr; att0 += k.registrations * show; att1 += nr * show; spend0 += k.spend;
    rows.push({ id: c.id, name: c.name, spend_after: Math.round(k.spend * f), registrations_before: k.registrations, registrations_after: Math.round(nr) });
  }
  return { ok: true, pct: p, spend_before: spend0, spend_after: Math.round(spend0 * f), registrations_before: regs0, registrations_after: Math.round(regs1), registration_change: Math.round(regs1 - regs0), attendees_before: Math.round(att0), attendees_after: Math.round(att1), attendee_change: Math.round(att1 - att0), model: `uniform ${p}% change to every paid campaign; registrations ∝ spend^(1−${e})`, rows, caveat: 'A smarter cut removes the worst-efficiency spend first; this uniform cut is the pessimistic case.' };
}
/** Smarter cut: remove spend from the highest-CPR campaigns first. */
export function simulateTargetedCut(ws, snap, { amount, elasticity }) {
  const e = num(elasticity) ?? num(ws.settings?.assumptions?.elasticity) ?? 0.3;
  let left = num(amount);
  if (left == null || left <= 0) return { ok: false, errors: ['amount must be positive'] };
  const post = snap.phase !== 'pre-event';
  const order = snap.campaigns.filter((c) => c.metrics.spend > 0 && c.metrics.registrations > 0).sort((a, b) => (post ? (b.derived.cpa ?? 0) - (a.derived.cpa ?? 0) : b.derived.cpr - a.derived.cpr));
  const cuts = []; let lostRegs = 0, lostAtt = 0;
  for (const c of order) {
    if (left <= 0) break;
    const take = Math.min(left, c.metrics.spend * 0.8);
    const nr = responseRegs(c.metrics.registrations, c.metrics.spend, c.metrics.spend - take, e);
    const show = post ? c.derived.show_rate ?? 0 : num(ws.settings?.assumptions?.expected_show_rate) ?? 0.7;
    lostRegs += c.metrics.registrations - nr; lostAtt += (c.metrics.registrations - nr) * show;
    cuts.push({ id: c.id, name: c.name, cut: Math.round(take), registrations_lost: Math.round(c.metrics.registrations - nr) });
    left -= take;
  }
  return { ok: true, cuts, registrations_lost: Math.round(lostRegs), attendees_lost: Math.round(lostAtt), unallocated_cut: Math.max(0, Math.round(left)), model: `cut worst-efficiency campaigns first (max 80% of each); registrations ∝ spend^(1−${e})` };
}

// ---------------------------------------------------------------- campaign comparison
export function compareCampaigns(snap, a, b) {
  const A = snap.campaigns.find((c) => c.id === a || c.name.toLowerCase() === String(a).toLowerCase());
  const B = snap.campaigns.find((c) => c.id === b || c.name.toLowerCase() === String(b).toLowerCase());
  if (!A || !B) return { ok: false, errors: [`Campaign not found: ${!A ? a : b}`], available: snap.campaigns.map((c) => `${c.id} ${c.name}`) };
  const keys = ['spend', 'registrations', 'confirmed', 'attended', 'identified', 'sessions'];
  const dkeys = ['cpr', 'cpa', 'show_rate', 'identified_to_registration', 'registration_to_confirmed', 'ctr', 'optout_rate'];
  const rows = [...keys.map((k) => ({ metric: k, [A.name]: A.metrics[k], [B.name]: B.metrics[k] })), ...dkeys.map((k) => ({ metric: k, [A.name]: r4(A.derived[k]), [B.name]: r4(B.derived[k]) }))];
  return { ok: true, a: A.name, b: B.name, rows, data_basis: { [A.name]: A.data_basis, [B.name]: B.data_basis } };
}
const r4 = (v) => (v == null ? null : Math.round(v * 10000) / 10000);

// ---------------------------------------------------------------- validation (shared by UI, API and copilot)
export const CAMPAIGN_STATUSES = ['auto', 'Planned', 'Active', 'Paused', 'Stopped', 'Completed'];
export const TASK_STATUSES = ['To do', 'In progress', 'Blocked', 'Completed'];
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
export const EXPERIMENT_STATUSES = ['Planned', 'Running', 'Analyzing', 'Concluded'];
export const DECISIONS = ['Pending', 'Scale', 'Iterate', 'Stop'];
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
export function validateCampaign(c) {
  const errors = [];
  if (!c.name || !String(c.name).trim()) errors.push('Campaign name is required');
  if (c.start_date && !isDate(c.start_date)) errors.push('Start date must be YYYY-MM-DD');
  if (c.end_date && !isDate(c.end_date)) errors.push('End date must be YYYY-MM-DD');
  if (c.start_date && c.end_date && c.end_date < c.start_date) errors.push('End date is before start date');
  if (c.budget != null && c.budget !== '' && (!isFinite(Number(c.budget)) || Number(c.budget) < 0)) errors.push('Budget must be a non-negative number');
  if (c.status && !CAMPAIGN_STATUSES.includes(c.status)) errors.push(`Status must be one of ${CAMPAIGN_STATUSES.join(', ')}`);
  const o = c.overrides || {};
  for (const f of METRIC_FIELDS) {
    const v = o[f];
    if (v === undefined || v === null || v === '') continue;
    if (!isFinite(Number(v))) errors.push(`${f} must be a number`);
    else if (f !== 'spend' && Number(v) < 0) errors.push(`${f} cannot be negative`);
    else if (f !== 'spend' && !Number.isInteger(Number(v))) errors.push(`${f} must be a whole number`);
  }
  const g = (f) => (o[f] === undefined || o[f] === null || o[f] === '' ? null : Number(o[f]));
  const chain = [['clicks', 'impressions'], ['registrations', 'identified'], ['confirmed', 'registrations'], ['attended', 'registrations']];
  for (const [lo, hi] of chain) if (g(lo) != null && g(hi) != null && g(lo) > g(hi)) errors.push(`${lo} (${g(lo)}) cannot exceed ${hi} (${g(hi)})`);
  return errors;
}
export function validateTask(t) {
  const e = [];
  if (!t.title || !String(t.title).trim()) e.push('Task title is required');
  if (t.due_date && !isDate(t.due_date)) e.push('Due date must be YYYY-MM-DD');
  if (t.status && !TASK_STATUSES.includes(t.status)) e.push(`Status must be one of ${TASK_STATUSES.join(', ')}`);
  if (t.priority && !PRIORITIES.includes(t.priority)) e.push(`Priority must be one of ${PRIORITIES.join(', ')}`);
  return e;
}
export function validateExperiment(x) {
  const e = [];
  if (!x.name || !String(x.name).trim()) e.push('Experiment name is required');
  if (x.budget != null && x.budget !== '' && (!isFinite(Number(x.budget)) || Number(x.budget) < 0)) e.push('Budget must be a non-negative number');
  if (x.status && !EXPERIMENT_STATUSES.includes(x.status)) e.push(`Status must be one of ${EXPERIMENT_STATUSES.join(', ')}`);
  if (x.decision && !DECISIONS.includes(x.decision)) e.push(`Decision must be one of ${DECISIONS.join(', ')}`);
  if (x.start_date && !isDate(x.start_date)) e.push('Start date must be YYYY-MM-DD');
  if (x.end_date && !isDate(x.end_date)) e.push('End date must be YYYY-MM-DD');
  return e;
}
export function taskViews(tasks, today = todayIST()) {
  const open = (t) => t.status !== 'Completed';
  return {
    all: tasks,
    pending: tasks.filter((t) => t.status === 'To do' || t.status === 'Blocked'),
    in_progress: tasks.filter((t) => t.status === 'In progress'),
    completed: tasks.filter((t) => t.status === 'Completed'),
    overdue: tasks.filter((t) => open(t) && t.due_date && t.due_date < today),
  };
}
