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
        assert not errors,errors
        print('Passed capture, audio playback, persistence, search, tasks, export, reminders, city search, one-time travel, model setup UI, offline request check and layout widths.')
        browser.close()
    finally:
        process.terminate()
        process.wait()
