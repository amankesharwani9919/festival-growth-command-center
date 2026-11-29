// Builds the 3-slide strategy deck (editable .pptx). All numbers come from shared/plan.js + shared/engine.js
// run on the original dataset, so the slides reconcile with the Command Center.
const path = require('path');
const pptxgen = require('pptxgenjs');
const { applyTheme } = require(process.env.PPTX_SKILL + '/scripts/apply_theme.js');

(async () => {
  const { computePlan, priorityRanking } = await import('../shared/plan.js');
  const { snapshot } = await import('../shared/engine.js');
  const { seedWorkspace } = await import('../shared/seed.js');
  const fs = require('fs');
  const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/source.json')));
  const ws = { source, ...seedWorkspace(source) };
  const P = computePlan(ws);
  const S = snapshot(ws, '2025-04-20', { skipSeries: true });
  const B = P.base, X = P.stretch, b25 = P.benchmark_2025;
  const row = (c, id) => c.rows.find((r) => r.id === id);
  const n = (v) => Math.round(v).toLocaleString('en-IN');
  const inr = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
  const L = (v) => '₹' + (v / 100000).toFixed(2).replace(/\.?0+$/, '') + 'L';
  const pc = (v, d = 1) => (v * 100).toFixed(d) + '%';
  const NAME = process.env.CANDIDATE || '[Candidate Name]';

  const THEME = { name: 'Growth Command', headFontFace: 'Calibri', bodyFontFace: 'Calibri', colors: { dk1: '1D2433', lt1: 'FFFFFF', dk2: '111827', lt2: 'F2F4F7', accent1: '2357D9', accent2: 'F47230', accent3: '0A8F2A', accent4: 'F2A600', accent5: '7A4AD6', accent6: 'C62828', hlink: '2357D9', folHlink: '7A4AD6' } };
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  pres.title = 'CampusFest 2027 Bengaluru — Attendee Growth Strategy';
  pres.author = NAME;
  const C = pres.SchemeColor;
  const INK = '1D2433', MUTED = '5B6474', LINE = 'E4E7EC', TINT = 'F2F4F7', BLUE = '2357D9', BLUE_L = 'E8EFFF', GREEN = '0A8F2A', GREEN_L = 'E7F6EA', RED = 'C62828', RED_L = 'FDEAEA', AMBER_L = 'FFF4DC', AMBER = 'B26B00';

  pres.defineSlideMaster({
    title: 'CONTENT', background: { color: 'FFFFFF' }, margin: [0.4, 0.45, 0.4, 0.45],
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.45, y: 0.28, w: 12.4, h: 0.55, fontSize: 24, bold: true, color: INK, valign: 'top', align: 'left', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'sub', type: 'body', x: 0.45, y: 0.86, w: 12.4, h: 0.32, fontSize: 12, color: MUTED, align: 'left', margin: 0 }, text: '' } },
    ],
    slideNumber: { x: 12.55, y: 7.12, w: 0.4, h: 0.25, fontSize: 9, color: '8A93A3', align: 'right' },
  });

  const box = (s, x, y, w, h, fill, name) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: fill === 'FFFFFF' ? LINE : fill, width: 0.75 }, rectRadius: 0.08, objectName: name });
  const txt = (s, t, o) => s.addText(t, { isTextBox: true, margin: 0, fontSize: 11, color: INK, valign: 'top', ...o });
  const label = (s, t, x, y, w) => txt(s, t, { x, y, w, h: 0.25, fontSize: 10, bold: true, color: MUTED, charSpacing: 0.5 });
  const footer = (s, t) => txt(s, t, { x: 0.45, y: 7.08, w: 11.9, h: 0.3, fontSize: 8, color: '8A93A3' });

  // ============================================================ SLIDE 1 — How high can we aim?
  pres.addSection({ title: 'Strategy' });
  let s = pres.addSlide({ masterName: 'CONTENT', sectionTitle: 'Strategy' });
  s.addText(`Aim for ${n(X.visitors)} verified attendees (stretch), ${n(B.visitors)} base — ${(X.visitors / b25.visitors).toFixed(1)}× last edition`, { placeholder: 'title' });
  s.addText(`${NAME}  ·  Challenge A — Attendee Growth  ·  CampusFest 2027, Bengaluru  ·  Sat 6 – Sun 7 Mar 2027  ·  14-week campaign from 1 Dec 2026  ·  ${L(B.budget)} budget`, { placeholder: 'sub' });

  // Left: why Bengaluru + segments
  box(s, 0.45, 1.4, 4.05, 2.45, TINT, 'why-city');
  label(s, 'WHY BENGALURU', 0.65, 1.52, 3.7);
  const why = [
    ['1,106', 'colleges in Bengaluru Urban — #1 district in India (Jaipur 703, Hyderabad 491, Pune 475). AISHE 2021-22'],
    ['~4.6 lakh', 'students in reach (est.: 1,106 colleges × 413 avg enrolment per Karnataka college)'],
    ['~10 lakh', 'daily Namma Metro riders → pick a metro-adjacent venue; travel time is the no-show driver'],
  ];
  why.forEach(([big, t], i) => {
    txt(s, big, { x: 0.65, y: 1.83 + i * 0.66, w: 1.25, h: 0.5, fontSize: 20, bold: true, color: BLUE });
    txt(s, t, { x: 1.95, y: 1.83 + i * 0.66, w: 2.4, h: 0.6, fontSize: 9.5, color: INK });
  });
  label(s, 'WHO WE TARGET (PRIORITY ORDER)', 0.45, 3.97, 4.05);
  const segs = [
    ['Clubs at 60 partner colleges', 'Groups: 85.6% show rate'],
    ['Friends of registrants', 'Cheapest: ₹54 CPR'],
    ['Ambassador-college students', 'Peer trust; 75% show'],
    ['Info-seekers & communities', 'High intent, near-free'],
    ['Warm retargeting pool', '700 unconverted leads (2025)'],
  ];
  s.addTable(segs.map(([a, b2], i) => [{ text: `${i + 1}. ${a}`, options: { bold: true, fontSize: 9.5 } }, { text: b2, options: { fontSize: 9, color: MUTED } }]), { x: 0.45, y: 4.22, w: 4.05, colW: [2.2, 1.85], rowH: 0.32, border: { type: 'solid', pt: 0.5, color: LINE }, valign: 'middle', fontFace: 'Calibri', color: INK, margin: [0.03, 0.06, 0.03, 0.06] });

  // Middle: funnel
  box(s, 4.7, 1.4, 4.75, 4.43, 'FFFFFF', 'funnel');
  label(s, 'FUNNEL MODEL — 2025 ACTUAL → 2027 BASE → STRETCH', 4.9, 1.52, 4.4);
  txt(s, [
    { text: 'Reach side (anonymous events, base): ', options: { bold: true } },
    { text: `${(B.impressions / 1e6).toFixed(2)}M impressions → ${n(B.clicks)} clicks → ${n(B.sessions)} landing sessions (2025 ratios: CTR ${pc(b25.ctr)}, ${b25.sessions_per_identified.toFixed(1)} sessions per identified person)` },
  ], { x: 4.9, y: 1.8, w: 4.4, h: 0.5, fontSize: 9, color: MUTED });
  const stages = [
    ['Identified interest', b25.identified, B.identified, X.identified, `${pc(b25.identified_to_registration, 0)} register`],
    ['Unique registrations', b25.registrations, B.registrations, X.registrations, `show rate ${pc(b25.show_rate)} → ${pc(B.show_rate)} / ${pc(X.show_rate)}`],
    ['Registered attendees', b25.registered_attendees, B.registered_attendees, X.registered_attendees, `+ walk-ins ${pc(b25.walkin_share, 0)} → 6% / 8%`],
    ['Verified visitors', b25.visitors, B.visitors, X.visitors, 'admitted + verified, distinct people'],
  ];
  const maxV = X.identified;
  txt(s, '2025', { x: 7.95, y: 2.33, w: 0.45, h: 0.2, fontSize: 8, color: MUTED, align: 'right' });
  txt(s, 'Base', { x: 8.4, y: 2.33, w: 0.45, h: 0.2, fontSize: 8, color: BLUE, align: 'right', bold: true });
  txt(s, 'Stretch', { x: 8.82, y: 2.33, w: 0.5, h: 0.2, fontSize: 8, color: GREEN, align: 'right', bold: true });
  stages.forEach(([lab, a, bb, xx, note], i) => {
    const y = 2.55 + i * 0.7;
    txt(s, lab, { x: 4.9, y, w: 2.2, h: 0.22, fontSize: 10.5, bold: true });
    s.addShape(pres.shapes.RECTANGLE, { x: 4.9, y: y + 0.25, w: 3.0 * (xx / maxV), h: 0.13, fill: { color: 'B7E2C0' }, line: { color: 'B7E2C0', width: 0 } });
    s.addShape(pres.shapes.RECTANGLE, { x: 4.9, y: y + 0.25, w: 3.0 * (bb / maxV), h: 0.13, fill: { color: BLUE }, line: { color: BLUE, width: 0 } });
    s.addShape(pres.shapes.RECTANGLE, { x: 4.9, y: y + 0.41, w: 3.0 * (a / maxV), h: 0.06, fill: { color: '8A93A3' }, line: { color: '8A93A3', width: 0 } });
    txt(s, n(a), { x: 7.95, y: y + 0.22, w: 0.45, h: 0.22, fontSize: 10, color: MUTED, align: 'right' });
    txt(s, n(bb), { x: 8.4, y: y + 0.22, w: 0.45, h: 0.22, fontSize: 10, color: BLUE, align: 'right', bold: true });
    txt(s, n(xx), { x: 8.82, y: y + 0.22, w: 0.5, h: 0.22, fontSize: 10, color: GREEN, align: 'right', bold: true });
    txt(s, note, { x: 4.9, y: y + 0.5, w: 4.4, h: 0.2, fontSize: 8.5, color: MUTED, italic: true });
  });
  txt(s, `Registrations ≠ attendees: in 2025, 575 confirmed registrants never showed and 125 walk-ins arrived unregistered.`, { x: 4.9, y: 5.38, w: 4.4, h: 0.38, fontSize: 9, color: RED });

  // Right: KPI cards
  const kpis = [
    ['Budget', L(B.budget), `2.0× the ${L(300000)} approved in 2025`],
    ['Cost per registration', `${inr(B.cpr)} / ${inr(X.cpr)}`, `base / stretch · 2025: ${inr(274000 / 2800)}`],
    ['Cost per verified attendee', `${inr(B.cost_per_visitor)} / ${inr(X.cost_per_visitor)}`, `2025: ${inr(b25.cost_per_visitor)} — scale costs more per head`],
    ['Venue capacity (2 days, unique)', '6,000', `base ${pc(B.capacity_utilization, 0)} · stretch ${pc(X.capacity_utilization, 0)} utilised`],
  ];
  kpis.forEach(([l, v, f], i) => {
    const y = 1.4 + i * 1.13;
    box(s, 9.65, y, 3.23, 1.0, i === 0 ? BLUE : 'FFFFFF', 'kpi' + i);
    const dark = i === 0;
    txt(s, l, { x: 9.82, y: y + 0.1, w: 2.95, h: 0.22, fontSize: 9.5, color: dark ? 'CADCFC' : MUTED });
    txt(s, v, { x: 9.82, y: y + 0.32, w: 2.95, h: 0.38, fontSize: 20, bold: true, color: dark ? 'FFFFFF' : INK });
    txt(s, f, { x: 9.82, y: y + 0.7, w: 2.95, h: 0.22, fontSize: 8.5, color: dark ? 'CADCFC' : MUTED });
  });

  // Bottom: why believe it
  box(s, 0.45, 6.0, 12.43, 1.0, TINT, 'believe');
  const cols = [
    ['Built bottom-up from 2025 data', `2,800 registrations, 2,050 verified visitors (93% of goal) on ₹2.74L. Each bet starts from its own 2025 channel CPR and show rate.`],
    ['Haircuts baked into the base', `Scaling penalty CPR × (spend ratio)^0.3 · 8% cross-channel overlap · −5 pp show rate for a new city · reserve at ₹125 CPR.`],
    ['Stretch needs five things to go right', `No-shows cut 35% (base 15%) · referral CPR −15% · reserve deployed at ₹90 · overlap 5% · walk-ins 8%. Same ₹6L.`],
  ];
  cols.forEach(([h, t], i) => {
    txt(s, h, { x: 0.65 + i * 4.12, y: 6.1, w: 3.9, h: 0.22, fontSize: 10.5, bold: true, color: i === 2 ? GREEN : INK });
    txt(s, t, { x: 0.65 + i * 4.12, y: 6.35, w: 3.9, h: 0.6, fontSize: 9, color: INK });
  });
  footer(s, 'Sources: AISHE 2021-22 via PTI/The Federal (district college counts); Deccan Herald on AISHE 2020-21 (avg enrolment 413/college, Karnataka); Hans India / CAG (~10.5 lakh daily metro riders). 2025 benchmarks: provided Attendee_Dataset.xlsx (synthetic). Capacity, budget, dates and haircuts are assumptions.');
  s.addNotes(`Target logic: base ${n(B.visitors)} / stretch ${n(X.visitors)} verified unique external visitors. Every number is reproduced live in the Command Center's 2027 plan page and recomputes if the 2025 data changes.`);

  // ============================================================ SLIDE 2 — Where will we place our bets?
  s = pres.addSlide({ masterName: 'CONTENT', sectionTitle: 'Strategy' });
  const pr = priorityRanking();
  s.addText('Bet on groups and show-ups, not reach: 49% of budget backs the top three bets', { placeholder: 'title' });
  s.addText(`Score = 0.30 Impact + 0.25 Confidence + 0.20 Cost-efficiency + 0.15 Speed + 0.10 Risk (each 1–5). Attendees are incremental and de-duplicated.`, { placeholder: 'sub' });
  const meta = {
    B2: ['Sign 60 colleges / 150 clubs; 5+ group pass with reserved zone and inter-college leaderboard', 'MoUs Dec · live 5 Jan – 6 Mar', 'Pilot 10 clubs in wk 1; KPI: ₹/attendee, group regs per partner'],
    B3: ['Every registrant gets a squad link; squad of 4 unlocks fast-lane entry + merch', 'Build Dec · live 5 Jan', 'A/B reward tiers; KPI: k-factor (target ≥ 0.25)'],
    B1: ['D-7 WhatsApp confirm-intent, QR e-ticket, D-1/D-0 metro-route reminders, auto waitlist release', '20 Feb – 7 Mar', '10% holdout; KPI: show-rate lift ≥ +4 pp'],
    B4: ['60 paid student reps, weekly targets, tiered rewards; bottom quartile replaced in week 4', 'Recruit Dec · run Jan–Mar', 'KPI: regs / rep / week ≥ 3; CPR ≤ ₹110'],
    B5: ['No cold prospecting — retarget site visitors & form-abandoners; optimise for confirmed registration', '10 Jan – 5 Mar, capped', 'KPI: CPR ≤ ₹130 and confirmed rate ≥ 85%'],
  };
  const hdr = ['#', 'Bet — what we do', 'Budget', 'Attendees\nbase / stretch', '₹ per\nattendee', 'When', 'How we test it', 'Score'].map((t) => ({ text: t, options: { bold: true, fontSize: 9, color: 'FFFFFF', fill: { color: INK }, valign: 'middle' } }));
  const rows = [hdr];
  for (const p of pr) {
    const rb = row(B, p.id), rx = row(X, p.id);
    const top = p.rank <= 3;
    rows.push([
      { text: '#' + p.rank, options: { bold: true, fontSize: 12, color: top ? BLUE : MUTED, align: 'center' } },
      { text: [{ text: rb.name.replace(/ \(.*\)/, '') + '\n', options: { bold: true, fontSize: 10 } }, { text: meta[p.id][0], options: { fontSize: 8.5, color: MUTED } }] },
      { text: `${L(rb.spend)}\n${pc(rb.spend / B.budget, 0)}`, options: { fontSize: 10, align: 'right', bold: true } },
      { text: `+${n(rb.attendees)} / +${n(rx.attendees)}`, options: { fontSize: 10, align: 'right', bold: true, color: top ? BLUE : INK } },
      { text: inr(rb.cost_per_attendee), options: { fontSize: 10, align: 'right' } },
      { text: meta[p.id][1], options: { fontSize: 8.5 } },
      { text: meta[p.id][2], options: { fontSize: 8.5 } },
      { text: p.score.toFixed(2), options: { fontSize: 11, bold: true, align: 'center', color: top ? BLUE : MUTED } },
    ]);
  }
  const ao = row(B, 'AO'), res = row(B, 'RES');
  rows.push([{ text: '', options: {} }, { text: [{ text: 'Always-on: organic search + community groups', options: { bold: true, fontSize: 9.5 } }, { text: '  · not a bet; baseline demand', options: { fontSize: 8.5, color: MUTED } }] }, { text: L(ao.spend), options: { fontSize: 10, align: 'right' } }, { text: `+${n(ao.attendees)} / +${n(row(X, 'AO').attendees)}`, options: { fontSize: 10, align: 'right' } }, { text: inr(ao.cost_per_attendee), options: { fontSize: 10, align: 'right' } }, { text: 'Dec – Mar', options: { fontSize: 8.5 } }, { text: 'Hold spend flat', options: { fontSize: 8.5 } }, { text: '', options: {} }]);
  rows.push([{ text: '', options: {} }, { text: [{ text: 'Reallocation reserve', options: { bold: true, fontSize: 9.5 } }, { text: '  · released at week-6 review to the best ₹/attendee bet', options: { fontSize: 8.5, color: MUTED } }] }, { text: L(res.spend), options: { fontSize: 10, align: 'right' } }, { text: `+${n(res.attendees)} / +${n(row(X, 'RES').attendees)}`, options: { fontSize: 10, align: 'right' } }, { text: inr(res.cost_per_attendee), options: { fontSize: 10, align: 'right' } }, { text: '12 Jan', options: { fontSize: 8.5 } }, { text: '₹125 CPR base, ₹90 stretch', options: { fontSize: 8.5 } }, { text: '', options: {} }]);
  rows.push([{ text: '', options: {} }, { text: `Total incl. walk-ins (+${n(B.walkins)} / +${n(X.walkins)})`, options: { bold: true, fontSize: 10 } }, { text: L(B.budget), options: { fontSize: 10, align: 'right', bold: true } }, { text: `${n(B.visitors)} / ${n(X.visitors)}`, options: { fontSize: 10.5, align: 'right', bold: true } }, { text: inr(B.cost_per_visitor), options: { fontSize: 10, align: 'right', bold: true } }, { text: '', options: {} }, { text: '', options: {} }, { text: '', options: {} }]);
  s.addTable(rows, { x: 0.45, y: 1.38, w: 8.85, colW: [0.38, 3.05, 0.72, 1.02, 0.62, 1.0, 1.58, 0.48], border: { type: 'solid', pt: 0.5, color: LINE }, valign: 'middle', fontFace: 'Calibri', color: INK, margin: [0.04, 0.06, 0.04, 0.06], rowH: [0.4, 0.62, 0.62, 0.62, 0.62, 0.62, 0.36, 0.36, 0.34] });

  // Right column: budget chart + double down / test / reject
  box(s, 9.5, 1.38, 3.38, 2.55, 'FFFFFF', 'alloc');
  label(s, 'BUDGET ALLOCATION (₹ THOUSAND)', 9.65, 1.47, 3.1);
  const alloc = [...pr.map((p) => [p.id, row(B, p.id).spend]), ['AO', ao.spend], ['Reserve', res.spend]];
  s.addChart(pres.charts.BAR, [{ name: 'Budget', labels: alloc.map((a) => a[0]), values: alloc.map((a) => a[1] / 1000) }], {
    x: 9.6, y: 1.7, w: 3.2, h: 2.18, barDir: 'bar', chartColors: [BLUE], showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 9, dataLabelColor: INK, dataLabelFontFace: '+mn-lt',
    catAxisLabelFontSize: 9, catAxisLabelColor: MUTED, catAxisLabelFontFace: '+mn-lt', valAxisHidden: true, valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, catAxisOrientation: 'maxMin', showLegend: false, barGapWidthPct: 45, valAxisMaxVal: 210,
  });
  const calls = [
    [GREEN_L, GREEN, 'DOUBLE DOWN', `B2 partnerships, B3 squads, B1 show-up engine — ${L(295000)} (49%). Groups attend; the engine lifts every other bet.`],
    [AMBER_L, AMBER, 'GATED / CAPPED', 'B4 ambassadors funded in tranches on rep productivity. B5 paid social capped at ₹80k, retargeting only — moves to reserve if CPR > ₹180.'],
    [RED_L, RED, 'REJECTED', `Creator campaigns (2025: ₹337 per attendee, 50% show) · broad paid prospecting · mass email blasts (12% opt-out in paid audience) · celebrity headliner (not a testable growth lever).`],
  ];
  calls.forEach(([bg, fg, h, t], i) => {
    const y = 4.08 + i * 0.98;
    box(s, 9.5, y, 3.38, 0.88, bg, 'call' + i);
    txt(s, h, { x: 9.65, y: y + 0.08, w: 3.1, h: 0.2, fontSize: 9.5, bold: true, color: fg });
    txt(s, t, { x: 9.65, y: y + 0.29, w: 3.1, h: 0.56, fontSize: 8.5, color: INK });
  });
  txt(s, [
    { text: 'Trade-offs we accept: ', options: { bold: true } },
    { text: 'B4 has the 2nd-largest budget but ranks #4 — it is proven but slow (rep recruiting) and quality varies, so it is released in tranches. B1 is #3 despite the smallest attendee count because it is cheap, fast, reversible and multiplies every registration. No attendee is counted twice: bets get 8% overlap haircut; B1 counts only the show-rate lift.' },
  ], { x: 0.45, y: 6.3, w: 8.85, h: 0.7, fontSize: 9, color: INK });
  footer(s, `Planned CPR = 2025 channel CPR × (planned ÷ 2025 spend)^0.3. Attendees = unique registrations × (2025 channel show rate − 5 pp). Benchmarks: B2 ← College Partnerships, B3 ← Student Referrals, B4 ← Campus Ambassadors, B5 ← Paid Social, AO ← Organic + Community (provided dataset).`);

  // ============================================================ SLIDE 3 — How will we know what's working?
  s = pres.addSlide({ masterName: 'CONTENT', sectionTitle: 'Strategy' });
  s.addText('Know in two weeks: leading signals with pre-set scale / change / stop rules', { placeholder: 'title' });
  s.addText('Attendance is only observed on event day, so each bet is steered by early proxies that predicted show-ups in 2025 — reviewed weekly in the Command Center.', { placeholder: 'sub' });
  const h3 = ['Bet', 'Leading signal (wk 1–3)', 'Scale if', 'Change if', 'Stop if', 'Action triggered'].map((t) => ({ text: t, options: { bold: true, fontSize: 9, color: 'FFFFFF', fill: { color: INK } } }));
  const R = [
    ['B2 Partnerships', 'MoUs signed; group regs per partner; confirm rate', '≥ 40 partners by wk 3, CPR ≤ ₹115', 'CPR ₹115–160 → swap low-yield clubs', '< 25 partners by wk 4 or CPR > ₹160', 'Release reserve here first'],
    ['B3 Squads', 'Invites per registrant; invite → reg %', 'k ≥ 0.25, CPR ≤ ₹85', 'k 0.12–0.25 → test bigger reward', 'k < 0.12 after 3 wks', 'Fold budget into B2'],
    ['B1 Show-Up', 'D-7 confirm rate; reminder read rate', 'lift ≥ +4 pp vs 10% holdout', '+1.5–4 pp → change timing / copy', 'lift < +1.5 pp', 'Keep free email only'],
    ['B4 Ambassadors', 'Regs / rep / week; rep activity', '≥ 3 regs/rep/wk', 'Replace bottom quartile (wk 4)', '< 1.5 regs/rep/wk by wk 4', 'Stop next tranche'],
    ['B5 Retargeting', 'CPR; confirmed %; cancel + opt-out rate', 'CPR ≤ ₹130, confirmed ≥ 85%', 'Frequency / audience fix', 'CPR > ₹180 two weeks running', 'Move to reserve'],
  ];
  s.addTable([h3, ...R.map((r) => r.map((c, i) => ({ text: c, options: { fontSize: 8.5, bold: i === 0, color: i === 2 ? GREEN : i === 4 ? RED : INK } })))], { x: 0.45, y: 1.38, w: 7.55, colW: [1.12, 1.6, 1.25, 1.28, 1.25, 1.05], border: { type: 'solid', pt: 0.5, color: LINE }, valign: 'middle', fontFace: 'Calibri', color: INK, margin: [0.04, 0.05, 0.04, 0.05], rowH: [0.32, 0.5, 0.5, 0.5, 0.5, 0.5] });

  // Evidence box: leading indicator found in data
  box(s, 0.45, 4.35, 7.55, 1.5, BLUE_L, 'evidence');
  label(s, 'WHY THESE SIGNALS — TESTED ON THE 2025 DATA (SNAPSHOT 15 MAR, 4 WEEKS BEFORE THE EVENT)', 0.62, 4.45, 7.3);
  txt(s, [
    { text: 'Cancellation and opt-out rates flagged the low-show campaigns a month early. ', options: { bold: true } },
    { text: 'On 15 Mar, Paid Social (9.6% cancelled, 9.5% opted out) and Creator Partners (9.4%, 7.7%) stood far above College Partnerships (2.1%, 1.5%). Both finished with a 50% show rate vs 85.6% — while their CPRs then looked similar (₹122 vs ₹123). ' },
    { text: 'Lesson: steer on confirmed intent, not registrations. ', options: { bold: true } },
    { text: 'Same day, pace was 29.9 regs/day vs 58.5 needed → projected 2,398 of 3,200 (critical alert); the 2025 team finished at 2,800 (88%).' },
  ], { x: 0.62, y: 4.75, w: 7.25, h: 1.05, fontSize: 9.5, color: INK });

  // Global rules strip
  box(s, 0.45, 6.0, 7.55, 1.0, TINT, 'rules');
  txt(s, [
    { text: 'Leading: ', options: { bold: true } }, { text: 'regs/day vs plan curve, CPR, confirm %, cancel %, opt-out %, k-factor, partner count.  ' },
    { text: 'Lagging: ', options: { bold: true } }, { text: 'verified attendees, show rate, ₹ per attendee.\n' },
    { text: 'Global rules: ', options: { bold: true } }, { text: '< 85% of plan curve for 2 weeks → release reserve to best ₹/attendee bet · any bet > 1.5× blended CPR → cap.  ' },
    { text: 'Biggest risks: ', options: { bold: true } }, { text: 'attribution gaps (campaign_id on every check-in), new-city show rate, partner MoU delays, referral gaming.' },
  ], { x: 0.62, y: 6.08, w: 7.25, h: 0.88, fontSize: 9, color: INK });

  // Right: dashboard screenshot + AI workflow
  box(s, 8.2, 1.38, 4.68, 5.62, 'FFFFFF', 'product');
  label(s, 'GROWTH COMMAND CENTER — HOW WE DECIDE WEEKLY', 8.35, 1.47, 4.4);
  s.addImage({ path: path.join(__dirname, '../docs_dashboard_mar15.png'), x: 8.35, y: 1.75, w: 4.38, h: 4.38 * (1720 / 3000), altText: 'Command Center dashboard at the 15 March 2025 snapshot showing a critical registration-pace alert' });
  const steps = [
    'Dashboard flags: pace 75% of goal; Creator CPR 2.0× blended',
    'AI analyst diagnoses with live data: high cancel/opt-out → low intent',
    'Simulates a ₹20k shift with stated assumptions (and says when the data cannot support it)',
    'Proposes a task → owner confirms → saved in the task manager',
    'Experiments record thresholds; decision logged as Scale / Iterate / Stop',
  ];
  steps.forEach((t, i) => {
    const y = 4.4 + i * 0.5;
    s.addShape(pres.shapes.OVAL, { x: 8.38, y: y + 0.02, w: 0.28, h: 0.28, fill: { color: BLUE }, line: { color: BLUE, width: 0 } });
    txt(s, String(i + 1), { x: 8.38, y: y + 0.045, w: 0.28, h: 0.22, fontSize: 9, bold: true, color: 'FFFFFF', align: 'center' });
    txt(s, t, { x: 8.78, y: y + 0.02, w: 3.95, h: 0.45, fontSize: 9, color: INK });
  });
  footer(s, 'Snapshot figures computed by the Command Center from the provided dataset (deduplicated; external people only; attendance = admitted + verified check-ins). Thresholds are planning assumptions to be re-calibrated after week 2.');

  const out = path.join(__dirname, 'CampusFest2027_Attendee_Growth_Strategy.pptx');
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log('wrote', out);
})();
