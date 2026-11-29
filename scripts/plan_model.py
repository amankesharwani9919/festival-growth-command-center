import json
# 2025 source benchmarks (computed in analyze.py from Attendee_Dataset.xlsx)
bench = {  # spend, regs, attended(registered ext verified)
 'C01':(42000,520,390),'C02':(93000,680,340),'C03':(59000,350,175),'C04':(31000,450,385),
 'C05':(19000,350,275),'C06':(14000,250,195),'C07':(16000,200,165)}
def agg(ids):
    s=sum(bench[i][0] for i in ids); r=sum(bench[i][1] for i in ids); a=sum(bench[i][2] for i in ids); return s,r,a
BUDGET=600000; ELAST=0.30; CITY_SHOW_PENALTY=0.05
bets=[ # id, name, spend, benchmark campaigns
 ('B1','Show-Up Engine (registration to attendance)',45000,None),
 ('B2','College & club partnerships + group passes',170000,['C04']),
 ('B3','Squad referral loop',80000,['C05']),
 ('B4','Campus ambassador network (60 colleges)',120000,['C01']),
 ('B5','Paid social, retargeting-only (capped)',80000,['C02']),
 ('AO','Always-on: organic search + community groups',50000,['C06','C07']),
 ('RES','Reallocation reserve (released at Week-6 review)',55000,None)]
def run(case):
    st = case=='stretch'
    rows=[]; gross=0; showsum=0
    for bid,name,spend,src in bets:
        if not src: continue
        s0,r0,a0=agg(src); cpr0=s0/r0; show0=a0/r0
        cpr=cpr0*(spend/s0)**ELAST
        if st and bid=='B3': cpr*=0.85   # stronger squad mechanic (k-factor) 
        regs=spend/cpr
        rows.append(dict(id=bid,name=name,spend=spend,cpr2025=round(cpr0,1),show2025=round(show0,3),cpr=round(cpr,1),regs_gross=regs))
        gross+=regs; showsum+=regs*show0
    # reserve
    res_cpr = 90.0 if st else 125.0
    res_regs = 55000/res_cpr
    mix_show = showsum/gross
    rows.append(dict(id='RES',name=bets[-1][1],spend=55000,cpr=res_cpr,regs_gross=res_regs,show2025=round(mix_show,3)))
    gross+=res_regs; showsum+=res_regs*mix_show
    overlap = 0.05 if st else 0.08
    regs = gross*(1-overlap)
    base_show = showsum/gross - CITY_SHOW_PENALTY
    noshow_cut = 0.35 if st else 0.15
    show = base_show + (1-base_show)*noshow_cut
    reg_att = regs*show
    walkin_share = 0.08 if st else 0.06
    visitors = reg_att/(1-walkin_share)
    # show-up engine incremental
    b1_inc = regs*(show-base_show)
    ident = regs/0.80
    sessions = ident*(24645/3500); clicks = sessions*(32070/24645); impressions = clicks/(32070/1029015)
    for r in rows:
        r['regs_unique']=round(r['regs_gross']*(1-overlap)); r['attendees']=round(r['regs_gross']*(1-overlap)*(r['show2025']-CITY_SHOW_PENALTY+(1-(r['show2025']-CITY_SHOW_PENALTY))*0)); r['regs_gross']=round(r['regs_gross'])
    return dict(case=case,budget=BUDGET,gross_regs=round(gross),overlap=overlap,regs=round(regs),mix_show=round(showsum/gross,4),base_show=round(base_show,4),
        noshow_cut=noshow_cut,show=round(show,4),registered_attendees=round(reg_att),walkin_share=walkin_share,walkins=round(visitors-reg_att),visitors=round(visitors),
        b1_incremental_attendees=round(b1_inc),identified=round(ident),sessions=round(sessions),clicks=round(clicks),impressions=round(impressions),
        cpr=round(BUDGET/regs,1),cost_per_visitor=round(BUDGET/visitors,1),rows=rows)
out={c:run(c) for c in ['base','stretch']}
for c,v in out.items():
    print(c,{k:v[k] for k in v if k!='rows'})
    for r in v['rows']: print('   ',r)
json.dump(out,open('plan_output.json','w'),indent=1)
