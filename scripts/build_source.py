"""Convert the provided Attendee_Dataset.xlsx into data/source.json (columnar, lossless for the
fields the app uses). Import-retry duplicates are KEPT here; the engine deduplicates by stable ID
so the dedup rule is visible and tested. Usage: python3 -I scripts/build_source.py data/raw/Attendee_Dataset.xlsx data/source.json"""
import sys, json, pandas as pd
src, out = sys.argv[1], sys.argv[2]
x = pd.read_excel(src, sheet_name=None)
def iso(v):
    if pd.isna(v): return None
    if isinstance(v, pd.Timestamp): return v.strftime('%Y-%m-%dT%H:%M:%S')
    return v
def table(df, cols, date_cols=()):
    rows = []
    for r in df[cols].itertuples(index=False):
        row = []
        for c, v in zip(cols, r):
            if c in date_cols: v = iso(v)
            elif isinstance(v, float) and pd.isna(v): v = None
            elif hasattr(v, 'item'): v = v.item()
            row.append(v)
        rows.append(row)
    return {"columns": cols, "rows": rows}
ev = x['Event'].iloc[0]
data = {
  "meta": {"source_file": "Attendee_Dataset.xlsx", "event_name": ev.event_name, "history_start": iso(ev.history_start)[:10],
           "history_end": iso(ev.history_end)[:10], "event_starts_at": iso(ev.event_starts_at), "event_ends_at": iso(ev.event_ends_at),
           "timezone": ev.timezone, "currency": ev.currency, "fictional": bool(ev.fictional),
           "notes": [r.description for r in x['Read me'].itertuples()][1:]},
  "targets": table(x['Targets'], ['effective_at','identified_external_people_goal','registration_goal','unique_external_visitors_goal','marketing_budget_inr','target_version'], ['effective_at']),
  "campaigns": table(x['Campaigns'], ['campaign_id','campaign_name','channel','target_audience','objective','owner_id','owner_name','created_at','planned_start_at','planned_end_at'], ['created_at','planned_start_at','planned_end_at']),
  "daily": table(x['Daily Marketing'], ['activity_id','campaign_id','activity_date','impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr','platform'], ['activity_date']),
  "people": table(x['People'], ['person_id','person_type','first_seen_at','first_touch_source','first_campaign_id'], ['first_seen_at']),
  "interactions": table(x['Interest and Engagement'], ['interaction_id','person_id','campaign_id','occurred_at','event_type'], ['occurred_at']),
  "registrations": table(x['Registrations'], ['registration_id','person_id','campaign_id','registered_at'], ['registered_at']),
  "status_history": table(x['Registration History'], ['history_id','registration_id','person_id','campaign_id','effective_at','status'], ['effective_at']),
  "checkins": table(x['Check-ins'], ['event_id','person_id','registration_id','campaign_id','occurred_at','result','verification','source'], ['occurred_at']),
}
data['daily']['rows'] = [[r[0], r[1], r[2][:10]] + r[3:] for r in data['daily']['rows']]
json.dump(data, open(out, 'w'), separators=(',', ':'))
print({k: len(v['rows']) for k, v in data.items() if isinstance(v, dict) and 'rows' in v})
