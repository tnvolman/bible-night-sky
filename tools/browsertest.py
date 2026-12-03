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
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
CREDIT_ROWS = "new Set([...document.querySelectorAll('#credit .credit-scripture, #credit .credit-lib, #credit .credit-xref, #credit .credit-by')].map(e => Math.round(e.getBoundingClientRect().top))).size"
CREDIT_LINKS = "[...document.querySelectorAll('#credit .credit-sub a')].map(a => [a.textContent, a.getAttribute('href')])"
# When the sky is ready, when the meteors start, and each title state, in page time.
MARKS = """(() => { const tl = (window.__tl = {}); const mark = (k) => { if (!(k in tl)) tl[k] = performance.now(); };
  new MutationObserver(() => { const l = document.querySelector('#loading');
    if (l && l.classList.contains('sky-ready')) mark('ready');
    if (document.querySelector('#title-flight')) mark('meteors');
    const f = document.body && document.body.dataset.titleFlight; if (f) mark(f);
  }).observe(document, { subtree: true, childList: true, attributes: true }); })()"""
# Visible book labels that touch a box of on-screen words (the words' own box, not their full-width container).
LABELS_UNDER = """(sel) => { const el = document.querySelector(sel); if (!el) return []; const r = document.createRange(); r.selectNodeContents(el);
  const b = r.getBoundingClientRect();
  return [...document.querySelectorAll('.lbl')].filter(l => +l.style.opacity >= 0.1).filter(l => { const a = l.getBoundingClientRect();
    return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom; }).map(l => l.textContent); }"""
# The touch area of a control: the run of points through its centre that still land on it.
TOUCH = """(sel) => { const el = document.querySelector(sel); el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const on = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
  const run = (f) => { let a = 0, b = 0; while (a < 60 && on(...f(-(a + 1)))) a++; while (b < 60 && on(...f(b + 1))) b++; return [a, b]; };
  const [up, down] = run((k) => [cx, cy + k]); const midY = cy + (down - up) / 2; const [left, right] = run((k) => [cx + k, midY]);
  return [left + right + 1, up + down + 1]; }"""

def round1_phone(b, name, w, h, inset_top, inset_bottom):
    """Dec 2, 2026 review, round 1: the opening, star line, help line, credits, search hint, close button and touch areas."""
    def new_page():
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        if inset_top or inset_bottom:
            try:
                ctx.new_cdp_session(page).send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': inset_top, 'topMax': inset_top, 'bottom': inset_bottom, 'bottomMax': inset_bottom, 'left': 0, 'leftMax': 0, 'right': 0, 'rightMax': 0}})
            except Exception as e:
                print(f'INFO  {name}: safe-area emulation not available ({e})')
        page.add_init_script(MARKS)
        return ctx, page, errors
    # first visit in a new session: the full opening, with its 3.4 s hold
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function('window.__tl && window.__tl.ready', timeout=60000)
    page.wait_for_timeout(500)
    star = ' '.join(page.text_content('#loading .starline').split())
    check(f'{name}: star line under the title', star == 'Every star is a verse. Every line is a cross-reference.', star)
    check(f'{name}: star line clear of book labels', page.evaluate(LABELS_UNDER, '#loading .starline') == [], page.evaluate(LABELS_UNDER, '#loading .starline'))
    page.wait_for_function('window.__tl.condense', timeout=30000)
    hold = page.evaluate('window.__tl.condense - window.__tl.ready')
    check(f'{name}: first visit keeps the 3.4 s hold', hold >= 3350, round(hold))
    page.wait_for_function("document.body.dataset.titleFlight === 'done'", timeout=30000); page.wait_for_timeout(800)
    help_text = page.text_content('#help')
    check(f'{name}: help line text', help_text == 'Drag to turn · pinch to zoom · tap a star', help_text)
    lines = page.evaluate("(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#help')); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; })()")
    check(f'{name}: help line on one line', lines == 1, lines)
    check(f'{name}: help line clear of book labels', page.evaluate(LABELS_UNDER, '#help') == [], page.evaluate(LABELS_UNDER, '#help'))
    gap = page.evaluate("(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#help')); return document.querySelector('#credit').getBoundingClientRect().top - r.getBoundingClientRect().bottom; })()")
    check(f'{name}: help line clears the credits', gap > 0, round(gap, 1))
    check(f'{name}: credits clear of book labels', page.evaluate(LABELS_UNDER, '#credit') == [], page.evaluate(LABELS_UNDER, '#credit'))
    size = page.evaluate("Math.min(...[...document.querySelectorAll('#credit, #credit *')].map(e => parseFloat(getComputedStyle(e).fontSize)))")
    check(f'{name}: credits at least 11 px', size >= 11, size)
    check(f'{name}: credits on three lines', page.evaluate(CREDIT_ROWS) == 3, page.evaluate(CREDIT_ROWS))
    hint = page.get_attribute('#q', 'placeholder')
    check(f'{name}: search hint', hint == 'Romans 5:8 or a word…' and page.evaluate("getComputedStyle(document.querySelector('#q'), '::placeholder').color") == 'rgb(138, 147, 176)', hint)
    page.reload()
    page.wait_for_function("window.__sky && window.__sky.ready && document.body.dataset.titleFlight === 'done'", timeout=60000); page.wait_for_timeout(800)
    check(f'{name}: same session, the opening does not play again', not page.evaluate('!!window.__tl.meteors') and page.locator('#loading').count() == 0)
    check(f'{name}: no console errors', not errors, errors[:3])
    ctx.close()
    # any tap skips the opening (a new session, tapping the search box during the hold)
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function('window.__tl && window.__tl.ready', timeout=60000); page.wait_for_timeout(300)
    box = page.locator('#q').bounding_box(); page.touchscreen.tap(box['x'] + 30, box['y'] + box['height'] / 2)
    page.wait_for_function("document.body.dataset.titleFlight === 'done'", timeout=5000)
    check(f'{name}: a tap skips the opening', not page.evaluate('!!window.__tl.meteors'))
    ctx.close()
    # from the Library's moon: nothing covers the verse
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html?from=library#Psalm+8:3')
    page.wait_for_function('window.__sky && window.__sky.ready && window.__sky.selected >= 0', timeout=60000)
    page.wait_for_timeout(300)
    check(f'{name}: Library link skips the opening', not page.evaluate('!!window.__tl.meteors') and page.locator('#loading').count() == 0 and page.inner_text('#vref') == '— Psalm 8:3', page.inner_text('#vref'))
    check(f'{name}: help line hidden while a verse is open', page.evaluate("getComputedStyle(document.querySelector('#help')).opacity") == '0')
    page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(500)
    gap = page.evaluate("(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#vtext')); return document.querySelector('#close').getBoundingClientRect().left - Math.max(...[...r.getClientRects()].map(x => x.right)); })()")
    check(f'{name}: close button clear of the verse text', gap > 0, round(gap, 1))
    for label, sel in [('×', '#close'), ('Library', '#door'), ('‹', '#prev'), ('›', '#next'), ('Voice', '#voicebox summary')]:
        tw, th = page.evaluate(TOUCH, sel)
        check(f'{name}: {label} touch area at least 44×44', tw >= 44 and th >= 44, f'{tw}×{th}')
    check(f'{name}: no "KJV" anywhere on the page', 'KJV' not in page.inner_text('body'))
    check(f'{name}: no console errors (from the Library)', not errors, errors[:3])
    ctx.close()

# Holds data/bible.json back so the test can act while only the sky has loaded.
SLOW_TEXT = """(() => { const f = window.fetch; window.fetch = (u, ...a) => String(u).includes('bible.json')
  ? new Promise((r) => setTimeout(r, 8000)).then(() => f(u, ...a)) : f(u, ...a); })()"""
# A stepped clock for requestAnimationFrame, setTimeout and performance.now (60 steps a second), so frames drawn
# per second show what the app asks for, not how fast this machine's software GPU is.
STEPPED_CLOCK = """(() => { const realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window);
  let now = performance.now(), raf = [], timers = [], seq = 1;
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { raf.push(cb); return raf.length; };
  window.setTimeout = (cb, ms = 0, ...a) => { if (typeof cb !== 'function') return realST(cb, ms, ...a); timers.push({ id: seq, at: now + (+ms || 0), cb, a }); return 1e6 + seq++; };
  window.clearTimeout = (id) => { if (id > 1e6) timers = timers.filter((t) => t.id !== id - 1e6); else realCT(id); };
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60;
    for (;;) { timers.sort((x, y) => x.at - y.at); if (!timers.length || timers[0].at > now) break; const t = timers.shift(); t.cb(...t.a); }
    const q = raf; raf = []; for (const cb of q) cb(now); } }; })()"""

def round2(b):
    """Dec 2, 2026 review, round 2: sky before the verse text, keyboard and screen readers, reduced motion, idle redraw."""
    def new_page(**opts):
        ctx = b.new_context(**opts)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        return ctx, page, errors
    phone = dict(viewport={'width': 393, 'height': 852}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
    # 3. the sky draws before the verse text; a verse opened early says "Loading verse…", then fills in
    ctx, page, errors = new_page(**phone)
    page.add_init_script(SLOW_TEXT)
    page.goto('http://127.0.0.1:8765/index.html?from=library')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000)
    check('sky draws before the verse text arrives', page.evaluate('window.__sky.textLoaded') is False)
    k = page.evaluate("window.__sky.parseRef('Psalm 8:3')"); page.evaluate(f'window.__sky.select({k})')
    early = page.evaluate("[document.querySelector('#vtext').textContent, document.querySelector('#vref').textContent, document.querySelector('#speak').disabled, document.querySelectorAll('#links .link').length]")
    check('verse opened early says "Loading verse…"', early[0] == 'Loading verse…' and early[1] == '— Psalm 8:3' and early[2] is True and early[3] > 0, early)
    page.fill('#q', 'heavens'); page.press('#q', 'Enter')
    waiting = page.inner_text('#results .meta')
    check('word search waits for the verse text', 'still loading' in waiting, waiting)
    page.wait_for_function('window.__sky.textLoaded', timeout=60000); page.wait_for_timeout(300)
    filled = page.evaluate("[document.querySelector('#vtext').textContent, document.querySelector('#speak').disabled, document.querySelector('#links .link span') !== null]")
    check('verse fills in when the text arrives', filled[0].startswith('When I consider thy heavens') and filled[1] is False and filled[2], filled[0][:40])
    meta = page.inner_text('#results .meta')
    check('the waiting word search runs when the text arrives', 'shines in' in meta, meta)
    check('no console errors (verse text loading late)', not errors, errors[:3])
    ctx.close()
    # 7. keyboard and screen readers
    ctx, page, errors = new_page(viewport={'width': 1280, 'height': 800})
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("window.__sky && window.__sky.ready && window.__sky.textLoaded", timeout=60000)
    page.keyboard.press('Escape'); page.wait_for_function("document.body.dataset.titleFlight === 'done'", timeout=10000)
    check('sky canvas has a label', page.get_attribute('#sky', 'role') == 'img' and page.get_attribute('#sky', 'aria-label') == 'Night sky of Bible verses. Each star is a verse; each line is a cross-reference.')
    check('page zoom is no longer blocked', 'user-scalable' not in page.get_attribute('meta[name=viewport]', 'content'))
    page.focus('#q'); page.keyboard.type('John 3:16'); page.keyboard.press('Enter'); page.wait_for_timeout(300)
    check('opening a verse moves focus to the panel', page.evaluate("document.activeElement.id") == 'panel' and page.get_attribute('#panel', 'role') == 'dialog')
    page.wait_for_timeout(200)
    check('opening a verse is announced', page.inner_text('#announce').startswith('John 3:16. For God so loved the world'), page.inner_text('#announce')[:40])
    for _ in range(10):
        if page.evaluate("document.activeElement.classList.contains('link')"): break
        page.keyboard.press('Tab')
    check('Tab reaches the connected verses', page.evaluate("document.activeElement.tagName === 'BUTTON' && document.activeElement.classList.contains('link')"))
    before = page.evaluate('window.__sky.selected'); page.keyboard.press('Enter'); page.wait_for_timeout(300)
    check('Enter on a connected verse opens it', page.evaluate('window.__sky.selected') not in (before, -1))
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check('Escape closes the verse and focus goes back to the search box', page.evaluate("document.querySelector('#panel').hidden && document.activeElement.id === 'q'"))
    page.fill('#q', 'light'); page.press('#q', 'Enter'); page.wait_for_timeout(300)
    check('search results are buttons', page.evaluate("[...document.querySelectorAll('#results .item')].every(e => e.tagName === 'BUTTON')"))
    for _ in range(8):
        if page.evaluate("document.activeElement.classList.contains('item')"): break
        page.keyboard.press('Tab')
    page.keyboard.press('Enter'); page.wait_for_timeout(300)
    check('Enter on a search result opens it', page.evaluate("window.__sky.selected >= 0 && document.querySelector('#results').hidden"))
    check('no console errors (keyboard)', not errors, errors[:3])
    ctx.close()
    # 10. reduced motion: no camera swings
    ctx, page, errors = new_page(reduced_motion='reduce', **phone)
    page.add_init_script("(() => { window.__fades = []; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { window.__fades.push([this.id, o && o.duration]); return a.call(this, k, o); }; })()")
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("window.__sky && window.__sky.ready && window.__sky.textLoaded && document.body.dataset.titleFlight === 'done'", timeout=60000)
    home = page.evaluate('window.__sky.project(0)')
    for label, act in [('Wander', lambda: page.click('#wander')), ('Sky', lambda: page.click('#home'))]:
        act()
        flying = page.evaluate('window.__sky.flying')
        fades = page.evaluate('window.__fades.splice(0)')
        check(f'reduced motion: {label} jumps and fades in 0.2 s or less', flying is False and len(fades) > 0 and all(d <= 200 for _, d in fades), fades)
    back = page.evaluate('window.__sky.project(0)')
    check('reduced motion: Sky lands exactly on the whole sky', abs(back['x'] - home['x']) < 0.5 and abs(back['y'] - home['y']) < 0.5)
    check('no console errors (reduced motion)', not errors, errors[:3])
    ctx.close()
    # 11. idle redraw: frames drawn per second, idle vs moving
    ctx, page, errors = new_page(**phone)
    page.add_init_script(STEPPED_CLOCK)
    page.goto('http://127.0.0.1:8765/index.html?from=library')
    for _ in range(600):
        if page.evaluate('!!(window.__sky && window.__sky.ready && window.__sky.textLoaded)'): break
        time.sleep(0.1)
    page.evaluate('window.__step(90)')
    def fps(frames):
        f0 = page.evaluate('window.__sky.frames')
        for _ in range(frames): page.evaluate('window.__step(1)')
        return round((page.evaluate('window.__sky.frames') - f0) * 60 / frames, 1)
    idle = fps(120)
    check('idle: the twinkle draws 20 to 30 frames a second', 20 <= idle <= 30, idle)
    page.evaluate("window.__sky.select(25000)")
    moving = fps(30)
    check('moving: every frame is drawn', moving >= 58, moving)
    check('no console errors (idle redraw)', not errors, errors[:3])
    ctx.close()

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
        check('credits on two lines (desktop)', page.evaluate(CREDIT_ROWS) == 2, page.evaluate(CREDIT_ROWS))
        check('credits: OpenBible.info and CC BY 4.0 links', page.evaluate(CREDIT_LINKS) == [['OpenBible.info', 'https://openbible.info/'], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/']], page.evaluate(CREDIT_LINKS))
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
        ctx.close()
        # round 1 review fixes at iPhone SE and iPhone 15 Pro (59 px top / 34 px bottom safe area)
        round1_phone(b, 'iPhone SE', 375, 667, 0, 0)
        round1_phone(b, 'iPhone 15 Pro', 393, 852, 59, 34)
        # round 2 review fixes
        round2(b)
        b.close()
finally:
    srv.terminate()
print('\nALL PASS' if not fails else f'\n{fails} FAILED'); sys.exit(1 if fails else 0)
