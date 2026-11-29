import asyncio, re
from playwright.async_api import async_playwright, expect
URL='http://localhost:8787'
results=[]
def ok(name, cond, info=''):
    results.append((name, bool(cond), info)); print(('PASS ' if cond else 'FAIL ')+name, info)
async def kpi(pg, label):
    el = pg.locator('.kpi', has_text=label).first
    return (await el.locator('.kpi-value').inner_text()).strip()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1600,'height':1000})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(URL+'/#dashboard'); await pg.wait_for_selector('.kpi')
        ok('dashboard loads original data', await kpi(pg,'Registrations')=='2,800', await kpi(pg,'Registrations'))
        # snapshot change -> pre-event projection
        await pg.select_option('select[aria-label="Snapshot preset"]', '2025-03-15'); await pg.wait_for_timeout(600)
        ok('snapshot 15 Mar shows 1,562 regs + projection card', await kpi(pg,'Registrations')=='1,562' and await pg.locator('.kpi', has_text='Projected visitors').count()==1)
        await pg.select_option('select[aria-label="Snapshot preset"]', '2025-04-20'); await pg.wait_for_timeout(600)
        # create campaign
        await pg.goto(URL+'/#campaigns'); await pg.wait_for_selector('table.t')
        await pg.click('text=+ New campaign')
        m = pg.locator('.modal')
        await m.locator('label:has-text("Campaign name") input').fill('Hostel WhatsApp blitz')
        await m.locator('label:has-text("Budget") input').fill('12000')
        await m.locator('label:has-text("Start date") input').fill('2025-03-01')
        await m.locator('label:has-text("Spend") input').fill('10000')
        await m.locator('label:has-text("Registrations") input').fill('150')
        await m.locator('label:has-text("Attendance") input').fill('120')
        await m.locator('text=Save campaign').click(); await pg.wait_for_timeout(700)
        ok('campaign created and listed', await pg.locator('tr', has_text='Hostel WhatsApp blitz').count()==1)
        # invalid input
        await pg.click('text=+ New campaign'); await m.locator('label:has-text("Campaign name") input').fill('Bad')
        await m.locator('label:has-text("Registrations") input').fill('-5'); await m.locator('text=Save campaign').click(); await pg.wait_for_timeout(300)
        ok('negative registrations rejected in form', await pg.locator('.errors').count()==1, await pg.locator('.errors').inner_text() if await pg.locator('.errors').count() else '')
        await m.locator('text=Cancel').click()
        # edit source campaign budget + override
        await pg.locator('tr', has_text='Paid Social').locator('text=Edit').click()
        await m.locator('label:has-text("Budget") input').fill('60000')
        await m.locator('label:has-text("Spend") input').fill('70000')
        await m.locator('text=Save campaign').click(); await pg.wait_for_timeout(700)
        row = await pg.locator('tr', has_text='Paid Social').inner_text()
        ok('Paid Social budget+spend override saved', '₹60,000' in row and '₹70,000' in row, row.replace('\n',' ')[:120])
        # status change inline
        await pg.locator('tr', has_text='Creator Partners').locator('select').select_option('Paused'); await pg.wait_for_timeout(500)
        # dashboard reflects
        await pg.goto(URL+'/#dashboard'); await pg.wait_for_selector('.kpi')
        ok('KPI registrations updated (2800+150)', await kpi(pg,'Registrations')=='2,950', await kpi(pg,'Registrations'))
        ok('spend KPI updated (274000-93000+70000+10000)', await kpi(pg,'Spend')=='₹2,61,000', await kpi(pg,'Spend'))
        ok('campaign table/chart shows new campaign', await pg.locator('table.t tr', has_text='Hostel WhatsApp blitz').count()==1)
        # refresh persistence
        await pg.reload(); await pg.wait_for_selector('.kpi')
        ok('persists after refresh', await kpi(pg,'Registrations')=='2,950')
        # tasks
        await pg.goto(URL+'/#tasks'); await pg.wait_for_selector('table.t')
        await pg.click('text=+ New task')
        await m.locator('label:has-text("Title") input').fill('Brief ambassadors on squad passes')
        await m.locator('label:has-text("Owner") input').fill('Meera Iyer')
        await m.locator('label:has-text("Deadline") input').fill('2026-12-02')
        await m.locator('label:has-text("Priority") select').select_option('High')
        await m.locator('text=Save task').click(); await pg.wait_for_timeout(600)
        ok('task created', await pg.locator('tr', has_text='Brief ambassadors').count()==1)
        await pg.locator('tr', has_text='Brief ambassadors').locator('select').select_option('In progress'); await pg.wait_for_timeout(400)
        await pg.locator('tr', has_text='Brief ambassadors').locator('input[type=checkbox]').click(); await pg.wait_for_timeout(700)
        await pg.click('button.tab:has-text("Completed")')
        ok('task completed view', await pg.locator('tr', has_text='Brief ambassadors').count()==1)
        await pg.click('button.tab:has-text("Overdue")')
        ok('overdue view shows 3 seeded overdue', await pg.locator('tbody tr').count()==3)
        # edit task
        await pg.click('button.tab:has-text("All")')
        await pg.locator('tr', has_text='Week-6 review').locator('text=Edit').click()
        await m.locator('label:has-text("Owner") input').fill('Nisha Rao'); await m.locator('text=Save task').click(); await pg.wait_for_timeout(500)
        ok('task edited', 'Nisha Rao' in await pg.locator('tr', has_text='Week-6 review').inner_text())
        # experiments decision
        await pg.goto(URL+'/#experiments'); await pg.wait_for_selector('.card')
        await pg.locator('.card', has_text='Squad referral loop').locator('button:has-text("Iterate")').click(); await pg.wait_for_timeout(500)
        await pg.reload(); await pg.wait_for_selector('.card')
        ok('experiment decision persisted', await pg.locator('.card', has_text='Squad referral loop').locator('.pill.warn', has_text='Iterate').count()>=1)
        # copilot with mock LLM: ask, then task proposal + confirm
        await pg.goto(URL+'/#copilot'); await pg.wait_for_selector('.cp-body')
        await pg.fill('.cp-foot textarea', 'Why is Paid Social underperforming?'); await pg.keyboard.press('Enter')
        await pg.wait_for_selector('.msg.assistant .trace', timeout=10000)
        txt = await pg.locator('.msg.assistant').last.inner_text()
        ok('copilot answer grounded in CURRENT data (edited spend 70k)', 'Paid Social' in txt and '₹206' in txt, txt[:160])
        await pg.fill('.cp-foot textarea', 'Create a task to act on this'); await pg.keyboard.press('Enter')
        await pg.wait_for_selector('.proposal', timeout=10000)
        ok('proposal card shown, not yet saved', await pg.locator('.proposal button:has-text("Confirm")').count()==1)
        await pg.click('.proposal button:has-text("Confirm")'); await pg.wait_for_timeout(800)
        await pg.goto(URL+'/#tasks'); await pg.wait_for_selector('table.t')
        ok('confirmed AI task saved in task manager', await pg.locator('tr', has_text='Cap Paid Social').count()==1)
        await pg.screenshot(path='/tmp/shots/e2e_tasks.png', full_page=True)
        # delete campaign
        await pg.goto(URL+'/#campaigns'); await pg.wait_for_selector('table.t')
        await pg.locator('tr', has_text='Hostel WhatsApp blitz').locator('text=Edit').click(); await m.locator('text=Delete').click(); await pg.wait_for_timeout(300); await pg.locator('.modal button:has-text("Confirm")').click(); await pg.wait_for_timeout(600)
        ok('campaign deleted', await pg.locator('tr', has_text='Hostel WhatsApp blitz').count()==0)
        # target change via settings
        await pg.goto(URL+'/#data'); await pg.wait_for_selector('.card')
        await pg.locator('label:has-text("Registration goal") input').fill('4000'); await pg.click('text=Save targets'); await pg.wait_for_timeout(600)
        await pg.goto(URL+'/#dashboard'); await pg.wait_for_selector('.kpi')
        ft = await pg.locator('.kpi', has_text='Registrations').first.inner_text()
        ok('target change reflected on dashboard', 'Target 4,000' in ft, ft.replace('\n',' '))
        for name in ['plan','funnel','experiments']:
            await pg.goto(URL+'/#'+name); await pg.wait_for_timeout(700)
        ok('no page errors', not errs, str(errs[:3]))
        await b.close()
    print(sum(r[1] for r in results),'/',len(results),'passed')
asyncio.run(main())
