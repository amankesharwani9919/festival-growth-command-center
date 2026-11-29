import pandas as pd, sys
pd.set_option('display.width',250); pd.set_option('display.max_columns',40)
x=pd.read_excel(sys.argv[1],sheet_name=None)
dm=x['Daily Marketing'].drop_duplicates('activity_id')
print('daily dup exact rows', x['Daily Marketing'].duplicated().sum(), 'dup ids', x['Daily Marketing'].activity_id.duplicated().sum())
ppl=x['People']; ie=x['Interest and Engagement']; reg=x['Registrations']
rh=x['Registration History']; print('rh dup ids',rh.history_id.duplicated().sum(),'exact',rh.duplicated().sum()); rh=rh.drop_duplicates('history_id')
ci=x['Check-ins']; print('ci dup ids',ci.event_id.duplicated().sum(),'exact',ci.duplicated().sum()); ci=ci.drop_duplicates('event_id')
print(dm[dm.platform!='campaign link analytics'].groupby(['campaign_id','platform']).size())
print(dm[dm.marketing_spend_inr<0][['campaign_id','activity_date','marketing_spend_inr','platform']])
print('date range',dm.activity_date.min(),dm.activity_date.max())
ext=set(ppl[ppl.person_type=='external'].person_id)
print('ppl by type x touch'); print(pd.crosstab(ppl.person_type,ppl.first_touch_source))
reg['ext']=reg.person_id.isin(ext); print('reg ext',reg.ext.sum(),'nonext',(~reg.ext).sum(), 'reg date range',reg.registered_at.min(),reg.registered_at.max())
# latest status
last=rh.sort_values(['registration_id','effective_at','history_id']).groupby('registration_id').tail(1)
print('latest status',last.status.value_counts().to_dict())
print('final status ext', last[last.person_id.isin(ext)].status.value_counts().to_dict())
v=ci[(ci.result=='admitted')&(ci.verification=='verified')]
print('verified admitted events',len(v),'distinct persons',v.person_id.nunique(),'distinct ext',v[v.person_id.isin(ext)].person_id.nunique())
va=v[v.person_id.isin(ext)]
print('ext verified with reg',va[va.registration_id.notna()].person_id.nunique(),'without reg',va[va.registration_id.isna()].person_id.nunique())
print('checkin dates',ci.occurred_at.dt.date.value_counts().sort_index().to_dict())
print(pd.crosstab(ci.source,[ci.result,ci.verification]))
# person type in checkins
ci['ptype']=ci.person_id.map(ppl.set_index('person_id').person_type)
print(pd.crosstab(ci.ptype,ci.result))
# attended by status
att=set(va.person_id)
last['att']=last.person_id.isin(att)
print(pd.crosstab(last[last.person_id.isin(ext)].status,last[last.person_id.isin(ext)].att))
# per campaign
g=dm.groupby('campaign_id').agg(spend=('marketing_spend_inr','sum'),impr=('impressions','sum'),clicks=('clicks','sum'),reach=('reported_reach','sum'),sessions=('landing_page_sessions','sum'),rstarts=('registration_starts','sum'),days=('activity_date','nunique'))
er=reg[reg.ext]
g['identified']=ppl[ppl.person_type=='external'].groupby('first_campaign_id').size()
g['regs']=er.groupby('campaign_id').person_id.nunique()
lx=last[last.person_id.isin(ext)]
g['confirmed']=lx[lx.status=='confirmed'].groupby('campaign_id').size()
g['cancelled']=lx[lx.status=='cancelled'].groupby('campaign_id').size()
g['waitlisted']=lx[lx.status=='waitlisted'].groupby('campaign_id').size()
g['interested']=lx[lx.status=='interested'].groupby('campaign_id').size()
er2=er.assign(att=er.person_id.isin(att))
g['attended']=er2[er2.att].groupby('campaign_id').person_id.nunique()
g['optouts']=ie[ie.event_type=='opted_out'].groupby('campaign_id').person_id.nunique()
g=g.fillna(0)
g['ctr%']=100*g.clicks/g.impr; g['reg/identified%']=100*g.regs/g.identified; g['att/reg%']=100*g.attended/g.regs
g['CPR']=g.spend/g.regs; g['CPA']=g.spend/g.attended
print(g.round(1).to_string()); print(g.sum(numeric_only=True).round(0).to_string())
# identified people first_campaign vs registration campaign
m=er.merge(ppl[['person_id','first_campaign_id']],on='person_id')
print('reg campaign == first campaign', (m.campaign_id==m.first_campaign_id).mean())
# weekly trends
dm['wk']=dm.activity_date.dt.to_period('W')
print(dm.pivot_table(index='wk',columns='campaign_id',values='marketing_spend_inr',aggfunc='sum').fillna(0).astype(int).to_string())
er['wk']=er.registered_at.dt.to_period('W')
print(er.pivot_table(index='wk',columns='campaign_id',values='person_id',aggfunc='count').fillna(0).astype(int).to_string())
print('cum spend before 3/15', dm[dm.activity_date<'2025-03-15'].marketing_spend_inr.sum())
print('ie event types by campaign'); print(pd.crosstab(ie.campaign_id,ie.event_type))
print('L-prefix ppl', ppl.person_id.str.startswith('L').sum())
