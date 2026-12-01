"""Headless browser proof for Bible Night Sky.
Run from /workspace/bible-sky:  python3 tools/browsertest.py   (serves on :8765 itself)
"""
import glob, json, subprocess, sys, time, os
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
man = json.load(open(os.path.join(ROOT, 'data/manifest.json')))
exe = (glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome')) or [None])[0]
fails = 0
def check(name, ok, info=''):
    global fails
    print(('PASS' if ok else 'FAIL') + '  ' + name + (f'  ({info})' if info != '' else '')); fails += 0 if ok else 1
def run(page, errors):
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000)
    page.wait_for_timeout(2500)
    return page.evaluate('window.__sky.stats')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=exe, headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        # desktop
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        st = run(page, errors)
        check('stars rendered == verses in data', st['stars'] == man['verses'], f"{st['stars']} vs {man['verses']}")
        check('links loaded == links in data', st['links'] == man['links'], f"{st['links']} vs {man['links']}")
        check('every link drawn as an arc', st['lineVertices'] == man['links'] * 6 * 2, st['lineVertices'])
        gl = page.evaluate("(()=>{const c=document.querySelector('#sky');const g=c.getContext('webgl2')||c.getContext('webgl');return !!g})()")
        check('WebGL context alive', gl)
        page.screenshot(path=os.path.join(ROOT, 'shots/overview.png'))
        r = page.evaluate("window.__sky.parseRef('John 3:16')"); check('parse "John 3:16"', r >= 0 and page.evaluate(f"window.__sky.refOf({r})") == 'John 3:16')
        for q, want in [('1 Cor 13:4', '1 Corinthians 13:4'), ('Psalm 23', 'Psalm 23:1'), ('rev 22:21', 'Revelation 22:21'), ('II Kings 2:11', '2 Kings 2:11'), ('Song of Songs 2:4', 'Song of Solomon 2:4')]:
            k = page.evaluate(f"window.__sky.parseRef({json.dumps(q)})")
            got = page.evaluate(f"window.__sky.refOf({k})") if k >= 0 else None
            check(f'parse "{q}"', got == want, got)
        page.fill('#q', 'John 3:16'); page.press('#q', 'Enter')
        page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(1200)
        ref = page.inner_text('#vref'); check('search flies to John 3:16, ref line', ref == '— John 3:16', ref)
        check('no "KJV" label on citation', 'KJV' not in page.inner_text('#panel'))
        want = 'https://tnvolman-logos.vercel.app/?from=sky&verse=John+3:16'
        hl = page.locator('#halllink a')
        check('verse panel door carries the verse', hl.count() == 1 and hl.get_attribute('href') == want and hl.inner_text() == 'Return to the Library', hl.get_attribute('href') if hl.count() else None)
        door = page.locator('#door')
        check('header door visible and carries the verse', door.is_visible() and door.get_attribute('href') == want, door.get_attribute('href'))
        check('header door accessible name', door.get_attribute('aria-label') == 'Return to the Library, bringing John 3:16', door.get_attribute('aria-label'))
        fl = page.locator('#credit .credit-line a[data-door]')
        check('footer Living Library door', fl.count() == 1 and fl.inner_text() == 'Living Library' and fl.get_attribute('href') == want, fl.count())
        check('footer Scripture line', page.inner_text('#credit .credit-line').startswith('Scripture from the King James Bible (1769). Public domain.'), page.inner_text('#credit .credit-line'))
        check('shooting-star mark in the header wordmark', page.locator('#brand svg.mark').count() == 1 and page.inner_text('#brand').strip() == 'Bible Night Sky')
        check('no logos.tnvolman.com link', page.locator('a[href*="logos.tnvolman.com"]').count() == 0)
        check('no "KJV" anywhere on the page', 'KJV' not in page.inner_text('body'))
        nlinks = page.locator('#links li').count(); nb = page.evaluate('window.__sky.neighbors(window.__sky.selected).length')
        check('connected verses listed == lit paths', nlinks == nb and nb > 0, nlinks)
        page.screenshot(path=os.path.join(ROOT, 'shots/selected-john-3-16.png'))
        # tap a connected star on the canvas -> travels there
        target = page.evaluate('''(()=>{const s=window.__sky, me=s.project(s.selected);
            return s.neighbors(s.selected).find(k=>{const p=s.project(k);return p.x>40&&p.x<innerWidth-40&&p.y>80&&p.y<innerHeight-80&&Math.hypot(p.x-me.x,p.y-me.y)>40;});})()''')
        xy = page.evaluate(f'window.__sky.project({target})')
        page.locator('#panel').evaluate('e=>e.hidden=true')
        page.mouse.click(xy['x'], xy['y'])
        page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(500)
        sel = page.evaluate('window.__sky.selected')
        check('tapping a connected star travels there', sel == target, page.evaluate(f'window.__sky.refOf({sel})') if sel >= 0 else sel)
        page.locator('#panel').evaluate('e=>e.hidden=false')
        page.click('#home'); page.wait_for_timeout(1800)
        check('door with no verse just opens the hall', page.locator('#door').get_attribute('href') == 'https://tnvolman-logos.vercel.app/?from=sky', page.locator('#door').get_attribute('href'))
        page.fill('#q', 'light'); page.press('#q', 'Enter'); page.wait_for_timeout(1500)
        meta = page.inner_text('#results .meta'); check('word search lists matches', 'verses' in meta, meta)
        page.screenshot(path=os.path.join(ROOT, 'shots/word-light.png'))
        voices = page.evaluate('window.__sky.voices || []'); print('INFO  voices in headless Chromium:', len(voices), voices[:5])
        page.goto('http://127.0.0.1:8765/index.html#%E0%A4%A'); page.reload()
        page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000); page.wait_for_timeout(1500)
        check('malformed hash is ignored without errors', page.evaluate('window.__sky.selected') == -1 and page.locator('#door').get_attribute('href') == 'https://tnvolman-logos.vercel.app/?from=sky')
        page.goto('http://127.0.0.1:8765/index.html#%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E'); page.reload()
        page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000); page.wait_for_timeout(1500)
        check('hostile hash is ignored and not injected', page.locator('img').count() == 0 and page.locator('#door').get_attribute('href') == 'https://tnvolman-logos.vercel.app/?from=sky')
        check('no console errors (desktop)', not errors, errors[:3])
        ctx.close()
        # mobile
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                            user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        st = run(page, errors)
        check('mobile: stars == verses', st['stars'] == man['verses'])
        check('mobile: arcs use 4 segments', st['lineVertices'] == man['links'] * 4 * 2, st['lineVertices'])
        page.screenshot(path=os.path.join(ROOT, 'shots/mobile-overview.png'))
        page.goto('http://127.0.0.1:8765/index.html#Psalm+23:1'); page.reload()
        page.wait_for_function('window.__sky.ready && window.__sky.selected >= 0', timeout=20000)
        page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(1500)
        check('mobile: deep link opens Psalm 23:1', page.inner_text('#vref') == '— Psalm 23:1', page.inner_text('#vref'))
        # real touch tap on the screen center star area
        k = page.evaluate('window.__sky.neighbors(window.__sky.selected)[0]'); xy = page.evaluate(f'window.__sky.project({k})')
        page.screenshot(path=os.path.join(ROOT, 'shots/mobile-selected.png'))
        md = page.locator('#door')
        check('mobile: header door visible, short label', md.is_visible() and md.inner_text().strip() == 'Library' and md.get_attribute('href').endswith('&verse=Psalm+23:1'), md.get_attribute('href'))
        check('no console errors (mobile)', not errors, errors[:3])
        b.close()
finally:
    srv.terminate()
print('\nALL PASS' if not fails else f'\n{fails} FAILED'); sys.exit(1 if fails else 0)
