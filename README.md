# Festival Growth Command Center — RISA Labs Growth APM Assignment

**Challenge A — Attendee Growth.** A growth strategy for *CampusFest 2027, Bengaluru* (3 slides) and a working Growth Command Center: an analytics dashboard, a campaign/experiment/task manager and an AI Growth Analyst grounded in live application data.

| Deliverable | Where |
|---|---|
| 3-slide strategy (PDF + editable PPTX) | `slides/CampusFest2027_Attendee_Growth_Strategy.pdf` / `.pptx` (rebuild: `slides/build_deck.cjs`) |
| Working product (hosted demo) | Claude-hosted artifact build of the same app (link shared alongside this repo) — data stored per viewer; the AI analyst runs on Claude |
| Working product (full-stack) | This repo: `npm install && npm run build && npm start` → http://localhost:8787 |
| Original data | `data/raw/Attendee_Dataset.xlsx` (untouched) → `data/source.json` (lossless conversion, duplicates kept) |

> **Candidate name:** slide 1 shows the placeholder `[Candidate Name]`. To fill it in, run `CANDIDATE="Your Name" PPTX_SKILL=<pptx-skill-dir> node slides/build_deck.cjs` or edit the text in the PPTX.

---

## 1. Project overview

The festival team needs to know **how many people will actually walk through the gate**, which campaigns create *attendees* (not just sign-ups), and what to do about it this week. The product follows the loop **Measure → Diagnose → Decide → Execute**:

- **Executive dashboard** – registrations, verified visitors, attendance rate, spend, remaining budget, CPR, cost per visitor, target vs. actual, cumulative-vs-pace chart, weekly campaign chart, campaign efficiency table with Scale / Iterate / Stop calls, rule-based alerts. A **snapshot date** replays any day of the campaign (e.g. 15 Mar 2025, four weeks before the event) without leaking later outcomes.
- **Growth funnel** – impressions → clicks → sessions → identified → registered → confirmed → attended, with the largest person-level drop, best-converting channel, per-campaign bottleneck index and a stage-conversion heatmap.
- **Campaigns** – add / edit / delete / change status / adjust budget / override any metric / search / filter. Every change persists and flows into every KPI, chart, alert, plan number and AI answer.
- **Growth bets (experiments)** – the five 2027 bets with hypothesis, owner, budget, KPI, baseline, success & failure thresholds, timeline, status, actual result and decision (Scale / Iterate / Stop).
- **Tasks** – create / edit / delete / assign / deadline / priority / status / link to campaign or experiment; views: All, Pending, In progress, Completed, Overdue.
- **2027 Bengaluru plan** – the slide-1/slide-2 model, recomputed live from current data, with editable assumptions.
- **AI Growth Analyst** – tool-using LLM over a deterministic calculation engine; proposes tasks and campaign/experiment changes that execute only after the user clicks **Confirm**.
- **Data & settings** – target overrides, forecast assumptions, data-quality report, data dictionary, reset.

## 2. Chosen challenge

Challenge A — maximise people who **actually attend**. The North Star metric is **verified unique external visitors** (admitted + verified check-ins, distinct people, internal/staff/test excluded), not registrations.

## 3. Growth strategy (summary)

The 2025 data says reach-led channels manufacture registrations that do not show up: Paid Social and Creator Partners produced 37% of registrations but only 27% of registered attendees, with a 50% show rate against 85.6% for College Partnerships. The strategy therefore **buys groups and commitment, not reach**:

1. Scale college & club partnerships with group passes (highest show rate).
2. Build a squad referral loop (cheapest registrations).
3. Run a Show-Up Engine (WhatsApp confirm-intent, QR ticket, reminders, waitlist release) on every registration.
4. Grow the campus ambassador network in tranches.
5. Keep paid social only as capped retargeting.

## 4. City selection — Bengaluru

| Fact (sourced) | Why it matters |
|---|---|
| Bengaluru Urban has **1,106 colleges**, the most of any district in India; Jaipur 703, Hyderabad 491, Pune 475 (AISHE 2021-22, reported by PTI / The Federal) | Partnerships and ambassadors scale with the number of campuses within reach |
| Karnataka has the country's highest college density, and AISHE reports an **average enrolment of 413 per college** in the state (Deccan Herald on AISHE 2020-21) | Lets us estimate the addressable student population |
| Namma Metro carries **~10.5 lakh passengers a day** (Hans India, citing CAG and BMRCL figures) | Travel time drives no-shows; a metro-adjacent venue shrinks the show-up problem |

Mumbai and Delhi NCR have larger populations but are more spread out and have more festival competition; Hyderabad and Pune have less than half the colleges. *Assumptions (not sourced):* venue capacity of 6,000 unique visitors over two days, a metro-adjacent host campus, dates Sat 6 – Sun 7 Mar 2027 (after December semester exams), a 14-week campaign from 1 Dec 2026.

## 5. Target audience and addressable size

- **Total addressable:** 1,106 colleges × 413 average enrolment ≈ **4.57 lakh students** (estimate; Bengaluru colleges are probably larger than the state average, so this is conservative).
- **Serviceable (assumption):** about 40% are within roughly 60 minutes of a metro-adjacent venue ≈ **1.8 lakh**.
- The base case needs 6,001 identified people, which is **3.3% of the serviceable base**. That is ambitious but plausible.

| Priority segment | Evidence from 2025 data |
|---|---|
| 1. Club & society members at 60 partner colleges | College Partnerships: 85.6% show rate, ₹80.5 per attendee |
| 2. Friends of registrants (squads) | Student Referrals: ₹54.3 CPR (lowest) |
| 3. Students at ambassador colleges | Campus Ambassadors: 75% show rate |
| 4. Info-seekers and community groups | Organic/Community: ₹56–80 CPR, 78–83% show rate |
| 5. Warm retargeting pool | 700 identified people never registered; 275 abandoned registration |

## 6. Funnel calculations (2025 actual → 2027 base → stretch)

| Stage | 2025 actual | 2027 base | 2027 stretch | Rule |
|---|---:|---:|---:|---|
| Impressions (anonymous) | 1,029,015 | 1,764,304 | 1,940,564 | clicks ÷ CTR 3.12% |
| Clicks | 32,070 | 54,986 | 60,479 | sessions × 1.30 |
| Landing sessions | 24,645 | 42,255 | 46,477 | identified × 7.04 |
| Identified interest | 3,500 | 6,001 | 6,600 | registrations ÷ 80% |
| Unique registrations | 2,800 | 4,801 | 5,280 | bottom-up by bet (below) |
| Registered attendees | 1,925 | 3,636 | 4,303 | registrations × show rate |
| Walk-ins | 125 | 232 | 374 | 6% / 8% of visitors |
| **Verified visitors** | **2,050** | **3,868** | **4,677** | |
| Show rate | 68.75% | 75.74% | 81.50% | mix − 5 pp city penalty, then no-show cut 15% / 35% |
| Cost per registration | ₹97.9 | ₹125.0 | ₹113.6 | ₹6L ÷ registrations |
| Cost per verified visitor | ₹133.7 | ₹155.1 | ₹128.3 | ₹6L ÷ visitors |

**Registrations vs. attendees.** A registration is a person who completed the form. An attendee is a distinct external person with at least one *admitted and verified* check-in. In 2025, 575 confirmed registrants never came, 183 cancelled, 88 stayed waitlisted and 29 never confirmed. Meanwhile 125 people walked in without registering.

**Bottom-up registrations per bet.** Planned CPR = 2025 channel CPR × (planned spend ÷ 2025 spend)^0.3 (diminishing returns). Registrations = spend ÷ planned CPR, then an 8% cross-channel overlap haircut (5% in stretch). Attendees per bet = unique registrations × (2025 channel show rate − 5 pp new-city penalty). The Show-Up Engine (B1) is counted **only** as the show-rate lift applied to all registrations, so nothing is double-counted. Bet attendees + B1 lift + walk-ins = total visitors: in the base case, 206 + 1,098 + 648 + 698 + 253 + 444 + 289 + 232 = 3,868.

## 7. Base case and stretch case

- **Base: 3,868 verified visitors** (1.9× 2025) using 2025 channel efficiencies with every haircut applied.
- **Stretch: 4,677** (2.3×) on the same ₹6L budget. It needs five things: (1) the Show-Up Engine cuts no-shows by 35% instead of 15%; (2) referral CPR is 15% better than the scaled benchmark; (3) the reserve is deployed at ₹90 CPR to the winning bet instead of ₹125; (4) overlap is 5% instead of 8%; (5) walk-ins reach 8% of visitors.
- **Capacity:** the stretch case uses 78% of the assumed 6,000-visitor venue.

## 8. Five growth bets and 9. Prioritisation

Score = 0.30·Impact + 0.25·Confidence + 0.20·Cost-efficiency + 0.15·Speed + 0.10·Risk (each scored 1–5, 5 = best).

| Rank | Bet | Budget | Attendees base / stretch | ₹ per attendee | I·C·E·S·R | Score |
|---|---|---:|---:|---:|---|---:|
| 1 | B2 College & club partnerships + group passes | ₹1,70,000 | 1,098 / 1,133 | ₹155 | 5·4·4·3·4 | 4.15 |
| 2 | B3 Squad referral loop | ₹80,000 | 648 / 787 | ₹123 | 4·3·5·4·3 | 3.85 |
| 3 | B1 Show-Up Engine | ₹45,000 | 206 / 526 | ₹219 / ₹86 | 3·3·4·5·5 | 3.70 |
| 4 | B4 Campus ambassador network (60) | ₹1,20,000 | 698 / 721 | ₹172 | 4·4·3·2·3 | 3.40 |
| 5 | B5 Paid social, retargeting only (capped) | ₹80,000 | 253 / 262 | ₹316 | 2·3·2·5·3 | 2.80 |
| — | Always-on organic + community | ₹50,000 | 444 / 458 | ₹113 | baseline | — |
| — | Reallocation reserve (released at week-6 review) | ₹55,000 | 289 / 415 | ₹190 | — | — |

- **Double down:** B2, B3 and B1, with ₹2.95L (49%) of the budget.
- **Gated or capped:** B4 is funded in tranches tied to reps' productivity. B5 is capped at ₹80k and moves to the reserve if CPR goes above ₹180.
- **Rejected:**
  - Creator campaigns: ₹337 per attendee and a 50% show rate in 2025.
  - Broad paid prospecting.
  - Mass email blasts: 12% opt-out among the Paid Social audience.
  - A celebrity headliner: a programming decision, not a testable growth lever.

## 10. Budget allocation

₹6,00,000 = B2 28% · B4 20% · B3 13% · B5 13% · Reserve 9% · AO 8% · B1 8%. The total is 2× the ₹3L approved in 2025; the larger city and the doubled target justify it, and diminishing returns are priced in.

## 11. Assumptions (all editable in the app)

| Assumption | Value | Where |
|---|---|---|
| Diminishing-returns elasticity | 0.30 | Plan + scenario tools |
| New-city show-rate penalty | −5 pp | Plan |
| Cross-channel overlap | 8% base / 5% stretch | Plan |
| No-show reduction from Show-Up Engine | 15% / 35% | Plan |
| Walk-in share | 6% / 8% (2025 actual 6.1%) | Plan |
| Pre-event expected show rate (projections) | 70% | Settings |
| Run-rate window | 14 days | Settings |
| Campaign-level budgets for 2025 campaigns | simulated (the source has only a total budget) | Campaigns |
| Venue capacity, dates, ₹6L budget | assumptions | Plan |

Default projection assumptions are *not* taken from the final 2025 attendance. That way an earlier snapshot never uses a later outcome.

## 12. Data dictionary (source → app)

The source workbook has 11 sheets: Read me, Field guide, Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History and Check-ins.

| Table | Rows | Key | Used for |
|---|---:|---|---|
| Event | 1 | — | Dates (event 12–13 Apr 2025; history 15 Jan – 20 Apr) |
| Targets | 2 | effective_at | Launch plan (2,800 registrations / 1,800 visitors / ₹2.4L) → revised plan from 15 Mar (3,200 / 2,200 / ₹3L) |
| Campaigns | 7 | campaign_id | Campaign metadata |
| Daily Marketing | 483 (2 duplicates) | activity_id | Spend, impressions, clicks, reach, sessions, registration starts |
| People | 3,685 | person_id | Identity, person type (3,625 external), first-touch campaign |
| Interest and Engagement | 11,650 | interaction_id | Opt-outs, email engagement, brochure downloads, questions |
| Registrations | 2,840 (2,800 external) | registration_id | Registrations by acquisition campaign |
| Registration History | 5,911 (4 duplicates) | history_id | Latest status as of the snapshot |
| Check-ins | 3,390 (20 duplicates) | event_id | Verified attendance |

**Metric definitions (one engine: `shared/engine.js`).**
- **Spend:** net ledger INR; four negative rows are vendor credits.
- **Identified:** distinct external people first seen on or before the snapshot.
- **Registrations:** distinct external registrants.
- **Status:** latest status version on or before the snapshot.
- **Attended:** distinct external person with an admitted + verified check-in. Repeated scans count once; 50 denied and 30 pending/unverified check-ins are excluded.
- **Walk-ins:** verified visitors with no registration.
- **Attribution:** the registration's campaign_id, which equals the first-touch campaign in 100% of this data.
- **Reach / impressions / clicks / sessions / registration starts:** anonymous event counts, never treated as people.

## 13. Original data sources

`data/raw/Attendee_Dataset.xlsx` is the provided workbook (synthetic; the event is fictional). It is converted by `scripts/build_source.py` into `data/source.json` without dropping rows, so deduplication stays visible and tested. The sponsorship dataset was not used (Challenge B).

## 14. Simulated data

Everything not in the source is labelled **simulated**, **plan** or **forecast** in the UI:
- campaign budgets (₹2.95L allocated of the ₹3L approved);
- the five 2027 experiments;
- the 10 starter tasks (three are overdue relative to today, so the overdue view is meaningful);
- all 2027 plan outputs.

User-entered metric overrides are flagged per field as `source + manual override`. Manual campaigns are flagged as `manual entry`.

## 15. KPI formulas

| KPI | Formula |
|---|---|
| CPR | net spend ÷ registrations |
| Cost per attendee | campaign spend ÷ verified registered attendees |
| Cost per verified visitor | total spend ÷ (registered attendees + walk-ins) |
| Show rate | registered attendees ÷ registrations (post-event only) |
| Confirmed → attended | registered attendees ÷ confirmed |
| Stage conversion | stage ÷ previous stage (null-safe; no division by zero) |
| Largest drop-off | max(1 − conversion) among person-level stages |
| Attainment | actual ÷ active target |
| Projection | current total + mean daily registrations over the last 14 days × days to registration close; visitors = registrations × assumed show rate ÷ (1 − walk-in share) |
| Scale / Iterate / Stop | efficiency ≤ 80% of blended → Scale; ≥ 150% → Stop or restructure; otherwise Iterate; < 30 registrations or missing data → Insufficient data |
| Reallocation scenario | registrations ∝ spend^(1−e); attendees use the observed campaign show rate after the event, the assumed show rate before it |

## 16. Application architecture

```
data/raw/*.xlsx ──build_source.py──► data/source.json  (read-only source layer)
                                         │
shared/engine.js  ◄── single source of truth for every KPI, funnel, alert, projection, scenario, validation
shared/plan.js    ◄── 2027 plan model (uses engine benchmarks)
shared/copilot.js ◄── AI tools (19), data dictionary, system prompt — all call engine.js
shared/seed.js    ◄── starter workspace (simulated layer)
        │                                   │
server/index.js (Express + SQLite)     web/ (React + Recharts)
  REST CRUD, validation, activity log     same engine runs in the browser for instant recalculation
  /api/chat: LLM tool loop (key server-side)
```

The browser and the server import the **same** engine, so the dashboard, the API, the AI and the tests cannot disagree.

## 17. Tech stack

Node 22 (built-in `node:sqlite`), Express 4, React 18, Vite 6, Recharts 2 and plain CSS. The chart palette is a CVD-validated categorical palette, and each campaign keeps a fixed colour. The deck is built with pptxgenjs and converted to PDF with LibreOffice. Tests use `node:test` and Playwright (headless Chrome). LLM: Anthropic Messages API, or any OpenAI-compatible endpoint such as OpenAI or Gemini via Google AI Studio. The hosted demo is a single-file build running as a Claude artifact, with the Claude artifact runtime providing per-viewer storage and the LLM.

## 18. AI chatbot architecture and 19. How it accesses data

1. **Structured data:** the current workspace = source records + the user's campaigns, overrides, budgets, targets, assumptions, experiments and tasks, read fresh from the database on every question.
2. **Deterministic calculation functions:** the engine computes every number. The LLM never does arithmetic from memory; it has a `calculate` tool.
3. **Context builder:** the system prompt carries the grounding rules, the answer format and a compact live brief (snapshot, phase, targets, totals, campaigns flagged source / override / manual, experiments, open tasks).
4. **Tools (19):**
   - Lookups: `get_overview`, `list_campaigns`, `get_campaign_detail`, `get_funnel`, `get_trend`, `get_alerts`, `get_recommendations`, `list_experiments`, `list_tasks`, `get_data_dictionary`.
   - Comparisons: `compare_campaigns`, `compare_snapshots`.
   - Scenarios: `simulate_reallocation`, `simulate_budget_change` (uniform and worst-first cuts, plus the effect on the 2027 plan), `get_plan` (what-ifs on plan assumptions).
   - Arithmetic: `calculate`.
   - Actions: `propose_task`, `propose_campaign_update`, `propose_experiment_update`.
5. **LLM reasoning:** the model picks tools, reads JSON results and answers in the format *Answer / Evidence / How calculated / Recommended action / Confidence & limits*. It labels each figure observed, forecast or assumption.
6. **Validated actions with confirmation:** `propose_*` tools validate input and return a diff, plus warnings such as campaign budgets exceeding the approved total. The UI renders a card. Nothing is written until the user clicks **Confirm**, after which the normal CRUD path saves it and the confirmation note goes back into the conversation for follow-ups.
7. **Honesty:** the data dictionary lists what is *not* in the data (demographics, college names, ticket price, per-campaign budgets, unique reach, reasons for no-shows, 2027 actuals). Out-of-range dates, unknown campaigns, impossible reallocations and invalid inputs return explicit errors. Pre-event attendance is reported as not observable.

Follow-up questions work because the last 14 turns are sent each time and the model re-calls tools for current values.

## 20. How persistence works

- **Full-stack:** SQLite file (`DB_PATH`) with table `docs(collection, id, data JSON)`. Source campaigns are soft-deleted (restorable); the source file is never modified. Changes survive refresh and server restart (tested). An activity log records each change.
- **Hosted artifact:** each signed-in viewer gets a private workspace in the artifact database. When writing there is not allowed (for example a view-only visitor), the app falls back to this browser's local storage and says so in the sidebar.
- **Reset to original data** is available in *Data & settings*.

## 21. Setup instructions

```bash
npm install
npm run build              # React → dist/
cp .env.example .env       # add ANTHROPIC_API_KEY (or OpenAI/Gemini-compatible settings)
export $(grep -v '^#' .env | xargs) && npm start   # http://localhost:8787
npm test                   # 43 automated tests
npm run dev                # optional: API on 8787 + Vite dev server with hot reload
```

To regenerate the data: `python3 -I scripts/build_source.py data/raw/Attendee_Dataset.xlsx data/source.json`. Without an API key, everything except the chat works; the chat says which variable to set.

## 22. Environment variables

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Enables the AI analyst (Anthropic) |
| `LLM_PROVIDER` | `anthropic` (default when that key is set) or `openai` |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | OpenAI-compatible endpoint (e.g. Gemini: `https://generativelanguage.googleapis.com/v1beta/openai`) |
| `LLM_MODEL` | Model id (default `claude-sonnet-5-5` / `gpt-4.1-mini`) |
| `PORT` | Default 8787 |
| `DB_PATH` | SQLite file; put it on a persistent disk |

## 23. Deployment

**Render (recommended):** push the repo, create a Blueprint from `render.yaml` (Node web service + 1 GB persistent disk at `/var/data`), and set `ANTHROPIC_API_KEY`. A persistent disk requires a paid instance; on a free instance the app runs, but data resets on redeploy. Railway and Fly.io work the same way with a volume. Vercel is not a fit as-is, because its serverless functions have no persistent disk; that would need SQLite swapped for Supabase/Postgres behind the same `docs` table.

The hosted demo needs no deployment: it is a Claude artifact built with `npm run build:artifact` (single file in `dist-artifact/`).

## 24. Testing performed and 25. Results

| Suite | What | Result |
|---|---|---|
| `tests/engine.test.js` (15) | All sheets load; dedup counts; totals and per-campaign spend / registrations / attendees match an independent pandas calculation; conversion maths; no future leakage; target versions switch on 15 Mar; overrides flow into totals and alerts; manual campaign with missing fields / zero spend / zero registrations; deleted campaign; **empty dataset**; target override; invalid/negative inputs; reallocation & budget scenarios; plan reproduces slide numbers and reacts to data changes; overdue logic | **15/15 pass** |
| `tests/copilot.test.js` (22) | 21 question types at the tool layer: metric lookup, lowest CPR, best performer, comparison, bottleneck, diagnosis, decline (early March), on-track projection, reallocation, −20% budget, best bet & stretch assumptions, overdue tasks, **changed dataset**, **changed target**, **missing data**, **unanswerable**, **invalid/contradictory input**, before/after snapshots, safe calculator, task proposal (not saved), campaign proposal with diff/warning; plus prompt grounding | **22/22 pass** |
| `tests/api.test.js` (6) | Real server + temp SQLite: health/seed; campaign create/edit/budget/metrics/status/delete reflected in KPIs; invalid input → 400; task create → in progress → completed **survives a server restart**; experiment decision + target override; chat tool loop against a scripted mock LLM (tool order, answer quotes tool data, proposal returned but not saved, key never in prompt); reset | **6/6 pass** |
| Playwright end-to-end (20 checks) | Dashboard loads original data; snapshot switch → projection; create campaign via form; negative value rejected; edit budget + override; inline status change; KPI cards and tables update; **refresh persistence**; task create / status / complete / edit; overdue view; experiment decision persists; AI answer reflects the *edited* spend; proposal card → Confirm → task appears; delete campaign; target change on dashboard; no page errors | **20/20 pass** |

**Not tested here (honest limits):**
- No LLM API key was available in the build environment, so a live model's answers to the 15+ chatbot questions were **not** run end-to-end. The tool layer those answers depend on *is* fully tested, the tool loop is tested against a scripted mock, and the hosted artifact runs the same tools on Claude.
- Answer *quality* (phrasing, judgement) still needs a manual pass with a real key.
- The hosted artifact was published but not exercised in a browser from this environment.

## 26. Known limitations

- The source attributes each registration to one campaign (first touch = registration campaign), so multi-touch effects are invisible. The 8% overlap haircut in the plan is an assumption.
- Manual campaigns have totals but no daily history, so they appear in totals and tables but not in time-series charts (the UI says so).
- Projections are straight-line run rates; they ignore the late-registration surge seen in 2025.
- The diminishing-returns elasticity (0.3) is assumed, not fitted; there is too little spend variation per channel to estimate it reliably.
- The data has no ticket price, revenue or sponsorship figures, and no geography or college of attendees, so the city-level segment sizes are estimates.
- No authentication or roles; anyone with access to the full-stack app can edit.
- The hosted artifact keeps each viewer's workspace private; reviewers do not see each other's edits.

## 27. Future improvements

- Multi-touch attribution with UTM and campaign_id on every check-in, plus holdout-based incrementality.
- Bayesian pacing forecast with a late-surge curve fitted on history; a fitted elasticity per channel.
- WhatsApp Business and ticketing integrations so the Show-Up Engine's confirm rate streams in live.
- Roles and an audit trail per user; Supabase/Postgres for multi-tenant hosting.
- Scheduled AI briefs ("what changed since Monday") pushed to Slack or WhatsApp.

## 28. Research references

- AISHE 2021-22 district college counts (Bengaluru Urban 1,106; Jaipur 703; Hyderabad 491; Pune 475): PTI via The Federal — https://thefederal.com/category/news/up-home-to-most-colleges-in-india-maharashtra-distant-second-107681 ; Careers360 — https://news.careers360.com/up-has-highest-number-of-colleges-in-country-followed-maharashtra-karnataka-aishe-report
- Karnataka college density and average enrolment of 413 per college (AISHE): Deccan Herald — https://www.deccanherald.com/india/karnataka/state-s-gross-enrolment-ratio-up-by-0-2-in-2021-22-2867728
- Namma Metro average daily ridership of ~10.5 lakh (CAG / BMRCL): The Hans India — https://www.thehansindia.com/news/cities/bengaluru/namma-metro-ridership-falls-short-of-dpr-targets-cag-1136216
- Assignment brief: *IIT Kanpur – RISA Labs Growth APM Assignment* (PDF); dataset: *Attendee_Dataset.xlsx* (synthetic).

## Tools used and what was reused

Built with Claude (Anthropic) as the AI pair-programmer, plus open-source libraries: React, Recharts, Express, Vite, vite-plugin-singlefile, pptxgenjs and Playwright. No templates were reused. All analysis code, the engine, the UI and the tests were written for this assignment and checked against an independent pandas computation (`/scripts` in the working notes: `analyze.py`, `plan_model.py`; the JS plan model reproduces the Python model).
