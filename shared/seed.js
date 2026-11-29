// Starter workspace. Campaign metadata comes from the source file; everything marked `simulated` is NOT in the source
// data (campaign budgets, the 2027 growth bets/experiments and the execution tasks) and is labelled as such in the UI.
export const SIMULATED_CAMPAIGN_BUDGETS = { C01: 45000, C02: 95000, C03: 62000, C04: 35000, C05: 22000, C06: 18000, C07: 18000 };

export function seedWorkspace(source) {
  const cols = source.campaigns.columns;
  const campaigns = source.campaigns.rows.map((r) => {
    const c = Object.fromEntries(cols.map((k, i) => [k, r[i]]));
    return {
      id: c.campaign_id, source_id: c.campaign_id, origin: 'source', name: c.campaign_name, channel: c.channel,
      audience: c.target_audience, objective: c.objective, owner: c.owner_name,
      start_date: c.planned_start_at.slice(0, 10), end_date: c.planned_end_at.slice(0, 10),
      budget: SIMULATED_CAMPAIGN_BUDGETS[c.campaign_id] ?? null, budget_is_simulated: true,
      status: 'auto', notes: '', overrides: {},
    };
  });
  const experiments = [
    { id: 'X1', bet: 'B2', name: 'College & club partnerships + group passes', strategy: 'Sign 60 Bengaluru colleges / 150 clubs; give clubs a 5+ group pass with a reserved zone and leaderboard.', hypothesis: 'Group registrations through clubs attend at a higher rate (social commitment), so scaling partnerships lifts verified attendance at < ₹160 per attendee.', audience: 'Club & society members at partner colleges', owner: 'Meera Iyer', budget: 170000, expected_impact: '+1,098 attendees (base) / +1,134 (stretch)', kpi: 'Cost per verified attendee; group-pass registrations per partner', baseline: 'College Partnerships 2025: ₹68.9 CPR, 85.6% show rate, ₹80.5 per attendee', success_threshold: 'CPR ≤ ₹115 and ≥ 40 partners signed by week 3', failure_threshold: 'CPR > ₹160 or < 25 partners by week 4', start_date: '2026-12-01', end_date: '2027-03-07', status: 'Running', actual_result: '', decision: 'Pending', simulated: true },
    { id: 'X2', bet: 'B3', name: 'Squad referral loop', strategy: 'Every registrant gets a squad link; squads of 4 unlock fast-lane entry + merch; invite reminders on WhatsApp.', hypothesis: 'Friends invited into a squad register cheaply and show up together; k-factor ≥ 0.25 is reachable.', audience: 'Friends of registered students', owner: 'Dev Malhotra', budget: 80000, expected_impact: '+648 attendees (base) / +788 (stretch)', kpi: 'Referral k-factor (referred regs ÷ referring regs); invite→registration rate', baseline: 'Student Referrals 2025: ₹54.3 CPR, 78.6% show rate', success_threshold: 'k ≥ 0.25 and CPR ≤ ₹85', failure_threshold: 'k < 0.12 after 3 weeks', start_date: '2027-01-05', end_date: '2027-03-05', status: 'Planned', actual_result: '', decision: 'Pending', simulated: true },
    { id: 'X3', bet: 'B1', name: 'Show-Up Engine', strategy: 'WhatsApp confirm-intent at D-7, QR e-ticket, D-1/D-0 reminders with metro route, auto-release of cancelled seats to waitlist.', hypothesis: 'Reminder + commitment nudges cut the confirmed no-show rate (23% in 2025) by ≥ 15%.', audience: 'All registrants (90% treatment / 10% holdout)', owner: 'Nisha Rao', budget: 45000, expected_impact: '+206 attendees (base) / +526 (stretch)', kpi: 'Show rate treatment vs holdout; D-7 confirm rate', baseline: '2025: 68.75% registrant show rate; 575 confirmed registrants did not attend', success_threshold: 'Show-rate lift ≥ +4 pp vs holdout', failure_threshold: 'Lift < +1.5 pp (stop paid messaging, keep free email)', start_date: '2027-02-20', end_date: '2027-03-07', status: 'Planned', actual_result: '', decision: 'Pending', simulated: true },
    { id: 'X4', bet: 'B4', name: 'Campus ambassador network', strategy: '60 ambassadors (1 per partner college), weekly targets, tiered rewards; bottom quartile replaced at week 4.', hypothesis: 'Peer reps in colleges without strong clubs reach students partnerships miss, at ≤ ₹111 CPR.', audience: 'Students at 60 target colleges', owner: 'Meera Iyer', budget: 120000, expected_impact: '+698 attendees (base) / +721 (stretch)', kpi: 'Registrations per ambassador per week; CPR', baseline: 'Campus Ambassadors 2025: ₹80.8 CPR, 75.0% show rate', success_threshold: '≥ 3 regs / ambassador / week and CPR ≤ ₹110', failure_threshold: '< 1.5 regs / ambassador / week by week 4', start_date: '2026-12-10', end_date: '2027-03-05', status: 'Running', actual_result: '', decision: 'Pending', simulated: true },
    { id: 'X5', bet: 'B5', name: 'Paid social — retargeting only', strategy: 'No cold prospecting. Retarget site visitors and form-abandoners; optimise for confirmed registration, frequency cap 3/week.', hypothesis: 'Retargeting warm visitors keeps CPR near ₹130 while lifting show rate above 2025’s 50%.', audience: 'Landing-page visitors and registration-start abandoners', owner: 'Arjun Verma', budget: 80000, expected_impact: '+253 attendees (base) / +262 (stretch)', kpi: 'CPR; confirmed rate of paid registrants', baseline: 'Paid Social 2025: ₹136.8 CPR, 50.0% show rate, 12% opt-out', success_threshold: 'CPR ≤ ₹130 and confirmed rate ≥ 85%', failure_threshold: 'CPR > ₹180 for 2 consecutive weeks → move budget to reserve', start_date: '2027-01-10', end_date: '2027-03-05', status: 'Planned', actual_result: '', decision: 'Pending', simulated: true },
  ];
  const tasks = [
    { id: 'T1', title: 'Finalise venue capacity & metro-access plan with host campus', owner: 'Dev Malhotra', due_date: '2026-11-25', priority: 'Critical', status: 'In progress', link_type: 'none', link_id: '', notes: 'Capacity cap drives the stretch target (6,000 unique over 2 days).', simulated: true },
    { id: 'T2', title: 'Shortlist 60 partner colleges and 150 clubs', owner: 'Meera Iyer', due_date: '2026-11-27', priority: 'High', status: 'In progress', link_type: 'experiment', link_id: 'X1', notes: '', simulated: true },
    { id: 'T3', title: 'Recruit first 30 campus ambassadors', owner: 'Meera Iyer', due_date: '2026-12-10', priority: 'High', status: 'To do', link_type: 'experiment', link_id: 'X4', notes: '', simulated: true },
    { id: 'T4', title: 'Set up WhatsApp Business API templates (confirm, reminder, ticket)', owner: 'Nisha Rao', due_date: '2026-12-15', priority: 'High', status: 'To do', link_type: 'experiment', link_id: 'X3', notes: 'Needs template approval lead time.', simulated: true },
    { id: 'T5', title: 'Build squad referral links + reward tiers into registration flow', owner: 'Dev Malhotra', due_date: '2026-12-20', priority: 'High', status: 'To do', link_type: 'experiment', link_id: 'X2', notes: '', simulated: true },
    { id: 'T6', title: 'Define retargeting audiences and frequency caps', owner: 'Arjun Verma', due_date: '2027-01-05', priority: 'Medium', status: 'To do', link_type: 'experiment', link_id: 'X5', notes: '', simulated: true },
    { id: 'T7', title: 'Instrument funnel: UTM + campaign_id on every registration and check-in', owner: 'Arjun Verma', due_date: '2026-11-28', priority: 'Critical', status: 'To do', link_type: 'none', link_id: '', notes: 'Without this, attribution to bets is impossible.', simulated: true },
    { id: 'T8', title: 'Post-mortem: why Paid Social 2025 show rate was 50%', owner: 'Arjun Verma', due_date: '2026-12-05', priority: 'Medium', status: 'To do', link_type: 'campaign', link_id: 'C02', notes: '', simulated: true },
    { id: 'T9', title: 'Wind down creator partnerships; keep one micro-creator test', owner: 'Nisha Rao', due_date: '2026-12-01', priority: 'Low', status: 'Completed', link_type: 'campaign', link_id: 'C03', notes: '', simulated: true },
    { id: 'T10', title: 'Week-6 review: release ₹55k reserve to best cost-per-attendee bet', owner: 'Dev Malhotra', due_date: '2027-01-12', priority: 'High', status: 'To do', link_type: 'none', link_id: '', notes: '', simulated: true },
  ];
  const settings = {
    id: 'settings',
    as_of: source.meta.history_end,
    target_override: null,
    target_versions: [],
    assumptions: { expected_show_rate: 0.7, walkin_share: 0.05, run_rate_days: 14, elasticity: 0.3, registration_close: null },
    plan: null,
  };
  return { campaigns, experiments, tasks, settings };
}
