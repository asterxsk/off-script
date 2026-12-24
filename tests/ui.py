"""Run against a freshly built Linux launcher using an isolated temporary profile."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import os, subprocess, time, json

binary = Path(__file__).resolve().parents[1]/'core/target/release/offscript'
with TemporaryDirectory() as home, sync_playwright() as p:
    process = subprocess.Popen([binary],env={**os.environ, 'HOME':home,'OFFSCRIPT_HEADLESS':'1'})
    try:
        root = Path(home)/'.offscript'
        for _ in range(100):
            if (root/'session').exists():break
            time.sleep(.05)
        browser=p.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-gpu','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        page=browser.new_page(color_scheme='dark',viewport={'width':1280,'height':865})
        page.set_default_timeout(15000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:errors.append(r.url) if not r.url.startswith(('http://127.0.0.1:39764/','blob:','data:')) else None)
        page.goto((root/'session').read_text())
        def shot(s):
            if os.getenv('SHOTS'):
                page.wait_for_timeout(250)
                page.screenshot(path=s+'.png')
        def b(s):
            page.locator('button[aria-label="'+s+'"]:visible').first.click()
        def f(s,v):page.locator('#'+s).fill(v)
        def val(s):return page.locator('#'+s).input_value()
        def no_overflow():assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.locator('.capture').first.wait_for()
        def theme(expected):
            page.wait_for_function("value => document.documentElement.dataset.theme === value",arg=expected)
        theme("dark")
        page.wait_for_function("document.querySelector('.brand img')?.naturalWidth > 0")
        page.emulate_media(color_scheme="light")
        theme("light")
        b("Settings")
        assert page.locator('[data-mode=system]').get_attribute('aria-pressed')=="true"
        page.locator('[data-mode=dark]').click()
        theme("dark")
        page.reload()
        theme("dark")
        b("Settings")
        page.emulate_media(color_scheme="dark")
        page.locator('[data-mode=light]').click()
        theme("light")
        page.locator('[data-mode=system]').click()
        theme("dark")
        b("Notes")
        shot('home')
        for w in [1280,800,600,320,390]:
            page.set_viewport_size({'width':w,'height':844})
            no_overflow()
        shot('phone')
        b('New note')
        f('title','Proof of concept')
        f('body',"I'll send Priya the draft after lunch tomorrow.")
        shot('editor')
        b('Review reminder')
        shot('city')
        assert page.locator('.continue').is_disabled()
        f('city','Mumbai')
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        b('Continue')
        assert val('lunch')=='14:00'
        shot('routine')
        b('Save routine')
        assert val('time')=='14:30' and val('zone')=='Asia/Kolkata'
        shot('review')
        assert page.evaluate('db.alerts.length')==0
        b('Add reminder')
        page.locator('dialog').wait_for(state='hidden')
        b('Done')
        b('Reminders')
        shot('reminders')
        b('Snooze 10 min')
        page.wait_for_timeout(200)
        b('Done')
        page.get_by_text('History',exact=True).wait_for()
        b('Notes')
        b('Meeting')
        page.locator('#live').wait_for()
        page.wait_for_timeout(1100)
        f('body','Keep these words')
        b('Pause')
        shot('recording')
        b('Resume')
        b('Stop')
        b('Transcript')
        b('Play recording 1')
        page.locator("audio").wait_for()
        page.wait_for_timeout(400)
        assert page.locator("audio").evaluate("(el)=>el.duration>0")
        assert not page.locator('audio').evaluate('(el)=>el.error?.message')
        b('Done')
        page.reload()
        page.locator('.entry').filter(has_text='Keep these words').first.wait_for()
        page.keyboard.press('Control+k')
        f('query','Keep these words')
        page.locator('#results .entry button').first.click()
        b('Add task')
        f('task','Prepare agenda')
        b('Add')
        page.get_by_role('checkbox',name='Prepare agenda').check()
        b('Note options')
        with page.expect_download() as download:b('Export Markdown')
        md=Path(download.value.path()).read_text()
        assert '- [x] Prepare agenda' in md and 'Keep these words' in md
        f('body','The demo is Friday from 3 to 4 PM.')
        b('Review event')
        assert val('duration')=='60' and val('time')=='15:00'
        with page.expect_download() as download:b('Save .ics')
        ics=Path(download.value.path()).read_text()
        assert 'SUMMARY:Demo' in ics and 'Prepare agenda' not in ics
        f('body',"I'll call Priya after dinner tomorrow.")
        b('Review reminder')
        b('Change city')
        f('city','New York')
        page.locator('#cityList [role=option]').first.click()
        b('Continue')
        b('Use once')
        assert val('time')=='19:30' and val('zone')=='America/New_York'
        assert page.evaluate('db.routine.zone')=='Asia/Kolkata'
        b('Close')
        b('Dismiss')
        b('Done')
        b('Settings')
        page.locator('.entry').filter(has_text='Offline models').first.click()
        page.get_by_text('TheWhisper',exact=False).first.wait_for()
        shot('models')
        b('Close')
        # Verify welcome note, direct recording, click-off dismissal, Markdown toolbar, dynamic lists, 4-way tables, and keyboard auto-scroll
        b('Notes')
        page.set_viewport_size({'width':390,'height':844})
        assert page.locator('nav .nav-pill').is_visible()
        assert page.locator('nav .fab-record[aria-label="Record"]').is_visible()
        # Click-off closes dialog backdrop
        b('Search')
        page.locator('dialog[open]').wait_for()
        dbox=page.locator('dialog').bounding_box()
        page.mouse.click(20, max(8, dbox['y']-25) if dbox['y']>16 else 4)
        page.locator('dialog').wait_for(state='hidden')
        # Welcome note has paragraph + interactive feature todos, no mode switcher under title, no top Record button
        page.locator('.entry').filter(has_text='Welcome to Off Script').first.click()
        assert page.locator('.meta-row button').count()==0
        assert page.locator('.editor > .bar:first-child button[aria-label="Record"]').count()==0
        assert page.locator('#editorDock .fab-record[aria-label="Record"]').is_visible()
        assert page.locator('#body p').count()>=1 and page.locator('#body input.md-cb').count()>=4
        page.locator('#body input.md-cb').first.click()
        assert '- [x] ' in page.evaluate('note.body')
        # Direct recording inside note without 'Record as' prompt
        page.locator('#editorDock .fab-record[aria-label="Record"]').click()
        page.locator('#live').wait_for()
        assert not page.locator('dialog').is_visible()
        b('Stop')
        page.locator('#editorDock .fmt-bar').wait_for()
        b('Done')
        # New note: formatting toolbar, popovers, click-off, dynamic list, 4-way horizontally scrollable table, and keyboard auto-scroll
        b('New note')
        f('title','Markdown test')
        page.locator('#body').click()
        page.keyboard.type('Section heading')
        page.locator('.fmt-btn[data-fmt="type"]').click()
        page.locator('#fmtPopover:not([hidden])').wait_for()
        page.mouse.click(16, 110)
        page.locator('#fmtPopover').wait_for(state='hidden')
        page.locator('.fmt-btn[data-fmt="type"]').click()
        page.locator('#fmtPopover button[aria-label="Heading 1"]').click()
        assert page.locator('#body h1').count()==1
        page.keyboard.press('Enter')
        page.locator('.fmt-btn[data-fmt="italic"]').click()
        page.keyboard.type('Emphasized')
        page.locator('.fmt-btn[data-fmt="italic"]').click()
        assert page.locator('#body em, #body i').count()>=1 and '*Emphasized*' in page.evaluate('note.body')
        page.keyboard.press('Enter')
        page.locator('.fmt-btn[data-fmt="size"]').click()
        page.locator('#fmtPopover button[aria-label="Large"]').click()
        page.keyboard.type('Large text')
        assert page.locator('#body [data-size="lg"]').count()>=1
        page.keyboard.press('Enter')
        page.locator('.fmt-btn[data-fmt="add"]').click()
        page.locator('#fmtPopover button[aria-label="Bullet list"]').click()
        page.keyboard.type('Item one')
        page.keyboard.press('Enter')
        page.keyboard.type('Item two')
        assert page.locator('#body ul:not(.md-todo) li').count()==2
        page.keyboard.press('Enter')
        page.keyboard.press('Enter')
        page.locator('.fmt-btn[data-fmt="add"]').click()
        page.locator('#fmtPopover button[aria-label="Table"]').click()
        wrap=page.locator('#body .md-table-wrap.selected').first
        wrap.wait_for()
        for c in ['.tbl-add-top','.tbl-add-bottom','.tbl-add-left','.tbl-add-right']:
            assert wrap.locator(c).is_visible()
        r0, c0 = wrap.locator('tr').count(), wrap.locator('thead th').count()
        wrap.locator('.tbl-add-bottom').click()
        wrap.locator('.tbl-add-top').click()
        wrap.locator('.tbl-add-right').click()
        wrap.locator('.tbl-add-left').click()
        wrap.locator('.tbl-add-right').click()
        assert wrap.locator('tr').count()==r0+2 and wrap.locator('thead th').count()==c0+3
        assert page.evaluate("(() => { const s = document.querySelector('.md-table-scroll'); return s.scrollWidth > s.clientWidth; })()")
        no_overflow()
        page.locator('#body h1').click()
        assert page.locator('#body .md-table-wrap.selected').count()==0
        page.set_viewport_size({'width':390,'height':420})
        page.locator('#body > p').last.click()
        for i in range(18):
            page.keyboard.press('Enter')
            page.keyboard.type(f'Auto scroll line {i}')
        page.wait_for_timeout(120)
        assert page.evaluate("(() => { const r = window.getSelection().getRangeAt(0).getClientRects(); const b = (r.length ? r[r.length-1] : window.getSelection().getRangeAt(0).startContainer.parentElement.getBoundingClientRect()).bottom; const d = document.querySelector('#editorDock').getBoundingClientRect().top; return window.scrollY > 80 && b <= d; })()")
        b('Done')
        assert not errors,errors
        print('Passed capture, audio playback, persistence, search, tasks, export, reminders, city search, one-time travel, model setup UI, offline request check, layout widths, Markdown formatting, 4-way tables, floating dock, click-off dismissal and keyboard auto-scroll.')
        browser.close()
    finally:
        process.terminate()
        process.wait()
