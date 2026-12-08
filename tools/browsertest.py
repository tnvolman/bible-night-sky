"""Headless browser proof for Bible Night Sky.
Run from /workspace/bible-sky:  python3 tools/browsertest.py   (serves on :8765 itself)
"""
import glob, json, subprocess, sys, tempfile, time, os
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
CREDIT_ROWS = "new Set([...document.querySelectorAll('#credit .credit-scripture, #credit .credit-lib, #credit .credit-xref, #credit .credit-by')].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().top))).size"
CREDIT_LINKS = "[...document.querySelectorAll('#credit .credit-sub a')].map(a => [a.textContent, a.getAttribute('href')])"
# When the sky is ready, when the meteors start, and each title state, in page time.
MARKS = """(() => { const tl = (window.__tl = {}); const mark = (k) => { if (!(k in tl)) tl[k] = performance.now(); };
  addEventListener('pointerdown', () => mark('tap'), true);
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
    def new_page(*scripts):
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        if inset_top or inset_bottom:
            try:
                ctx.new_cdp_session(page).send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': inset_top, 'topMax': inset_top, 'bottom': inset_bottom, 'bottomMax': inset_bottom, 'left': 0, 'leftMax': 0, 'right': 0, 'rightMax': 0}})
            except Exception as e:
                print(f'INFO  {name}: safe-area emulation not available ({e})')
        for s in scripts: page.add_init_script(s)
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
    # any tap skips the opening (a new session, tapping the search box 0.3 s into the hold). The page runs on a stepped
    # clock here: in this software-rendered browser the first frames can take longer than the 3.4 s hold itself, so a
    # tap sent in real time could land after the hold and race the meteors (it did, on main as well, Dec 3, 2026).
    ctx, page, errors = new_page(STEPPED_CLOCK)
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function('window.__tl && window.__tl.ready', timeout=60000)
    page.evaluate('window.__step(18)')
    box = page.locator('#q').bounding_box(); page.touchscreen.tap(box['x'] + 30, box['y'] + box['height'] / 2)
    page.evaluate('window.__advance(3500); window.__step(2)')  # past the end of the hold
    st = page.evaluate("[Math.round(window.__tl.tap - window.__tl.ready), !!window.__tl.meteors, document.body.dataset.titleFlight]")
    check(f'{name}: a tap skips the opening', st[0] < 3400 and st[1] is False and st[2] == 'done', st)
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
    targets = [('×', '#close'), ('‹', '#prev'), ('›', '#next'), ('Voice', '#voicebox summary')]
    if library_links(page):
        targets.insert(1, ('Library', '#door'))
    else:
        check(f'{name}: Library door is hidden', not page.locator('#door').is_visible())
    for label, sel in targets:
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
    const q = raf; raf = []; for (const cb of q) cb(now); } };
  // the clock moves on by ms, running timers only (no frames drawn)
  window.__advance = (ms) => { const end = now + ms;
    for (;;) { timers.sort((x, y) => x.at - y.at); if (!timers.length || timers[0].at > end) break; const t = timers.shift(); now = Math.max(now, t.at); t.cb(...t.a); }
    now = end; }; })()"""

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
    page.wait_for_function('window.__sky.textLoaded', timeout=60000); page.wait_for_timeout(300)
    filled = page.evaluate("[document.querySelector('#vtext').textContent, document.querySelector('#speak').disabled, document.querySelector('#links .link span') !== null, document.querySelector('#panel').hidden]")
    check('verse fills in when the text arrives', filled[0].startswith('When I consider thy heavens') and filled[1] is False and filled[2] and filled[3] is False, filled[0][:40])
    check('no console errors (verse text loading late)', not errors, errors[:3])
    # A word typed before the text arrives waits for it. Since Dec 3, 2026 (round 4) a typed word lights the
    # sky and its list opens from the word bar, so this runs on a page of its own, with no verse open.
    page.close(); page = ctx.new_page()
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(SLOW_TEXT)
    page.goto('http://127.0.0.1:8765/index.html?from=library')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000)
    page.fill('#q', 'heavens'); page.press('#q', 'Enter')
    waiting = page.inner_text('#results .meta')
    check('word search waits for the verse text', 'still loading' in waiting and page.evaluate('window.__sky.textLoaded') is False, waiting)
    page.wait_for_function('window.__sky.textLoaded && window.__sky.lit !== null', timeout=60000); page.wait_for_timeout(300)
    ran = page.evaluate("[window.__sky.lit.word, window.__sky.lit.count, document.querySelector('#results').hidden, document.querySelector('#wb-count').textContent]")
    check('the waiting word search runs when the text arrives', ran == ['heavens', 127, True, '127 verses'], ran)
    check('no console errors (word typed before the text)', not errors, errors[:3])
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
    # Since round 4 the list of a lit word opens from List in the word bar; from the keyboard, focus moves into it.
    for _ in range(6):
        if page.evaluate("document.activeElement.id") == 'wb-list': break
        page.keyboard.press('Tab')
    page.keyboard.press('Enter'); page.wait_for_timeout(300)
    check('search results are buttons', page.evaluate("(() => { const a = [...document.querySelectorAll('#results .item')]; return a.length === 80 && a.every(e => e.tagName === 'BUTTON'); })()"))
    check('Enter on List moves focus to the first verse in it', page.evaluate("document.activeElement === document.querySelector('#results .item')"))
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

# Round 4 helpers. A stand-in for the device's speech: it records what is read, and the test ends each verse.
FAKE_SPEECH = """(() => { let cur = null; window.__said = [];
  const synth = { speaking: false, pending: false, paused: false, getVoices: () => [], addEventListener() {}, removeEventListener() {},
    speak(u) { window.__said.push(u.text); cur = u; this.speaking = true; this.paused = false; },
    pause() { if (this.speaking) this.paused = true; },
    resume() { if (this.speaking) this.paused = false; },
    cancel() { const u = cur; cur = null; this.speaking = false; this.paused = false; if (u && u.onerror) u.onerror({ error: 'interrupted' }); } };
  window.__endVerse = () => { const u = cur; cur = null; synth.speaking = false; if (u && u.onend) u.onend({}); };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; }; })()"""
# A phone's share sheet, recorded.
SHARE_SHEET = "(() => { window.__shared = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__shared.push(d); return Promise.resolve(); }, configurable: true }); })()"
# No share sheet (most desktop browsers): the link is copied instead, recorded.
NO_SHARE_SHEET = """(() => { try { delete Navigator.prototype.share; } catch (e) {} window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } }, configurable: true }); })()"""
# Michael's iPhone list: Samantha twice, plus novelty voices that should be hidden.
IPHONE_VOICES = """(() => { const list = [
  { name: 'Bad News', lang: 'en-US', localService: true }, { name: 'Bahh', lang: 'en-US', localService: true },
  { name: 'Bells', lang: 'en-US', localService: true }, { name: 'Boing', lang: 'en-US', localService: true },
  { name: 'Samantha', lang: 'en-US', localService: true }, { name: 'Samantha', lang: 'en-US', localService: true },
  { name: 'Siri Female', lang: 'en-US', localService: true }, { name: 'Google US English', lang: 'en-US', localService: false }
]; const apply = () => { if (window.speechSynthesis) window.speechSynthesis.getVoices = () => list; };
apply(); addEventListener('DOMContentLoaded', apply); })()"""
OPENING_PLAYED = "try { sessionStorage.setItem('sky.opening', 'played'); } catch (e) {}"
# The middle of the first place a word appears in the open verse.
WORD_POINT = """(w) => { const walker = document.createTreeWalker(document.querySelector('#vtext'), NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) { const i = t.nodeValue.indexOf(w); if (i < 0) continue;
    const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } return null; }"""
ONE_LINE = """(sel) => [...document.querySelectorAll(sel)].every((el) => { const r = document.createRange(); r.selectNodeContents(el);
  return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size === 1; })"""
RECT = "(sel) => JSON.parse(JSON.stringify(document.querySelector(sel).getBoundingClientRect()))"
MARKED = "[...document.querySelectorAll('#vtext mark')].map((m) => m.textContent)"
BOOKS = json.load(open(os.path.join(ROOT, 'data/books.json')))['books']
BOOK_START = [0]
for _b in BOOKS: BOOK_START.append(BOOK_START[-1] + sum(_b['chapters']))
REF_TOKEN = lambda ref: ref.replace(' ', '+').replace(':', '%3A')

def library_links(page):
    return page.evaluate("document.documentElement.classList.contains('library-links')")

def round4(b):
    """Dec 3, 2026, round 4: Light up a word. A word lights every verse that holds it, part of a word too ("light" also
    lights "delight"). Tap a word in a verse to light it; ‹ › and Read aloud walk the lit verses; the word bar shows where
    the word appears from Genesis to Revelation and its first and last verse; Share gives a ?word= link that skips the
    opening, like a verse link (Michael, Dec 3, 2026: "Part of the word as well. Yes")."""
    base = 'http://127.0.0.1:8765/index.html'
    def new_page(phone=True, w=375, h=667, inset_top=0, inset_bottom=0, scripts=(OPENING_PLAYED,), **opts):
        if phone:
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA, **opts)
        else:
            ctx = b.new_context(viewport={'width': w, 'height': h}, **opts)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        if inset_top or inset_bottom:
            try:
                ctx.new_cdp_session(page).send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': inset_top, 'topMax': inset_top, 'bottom': inset_bottom, 'bottomMax': inset_bottom, 'left': 0, 'leftMax': 0, 'right': 0, 'rightMax': 0}})
            except Exception as e:
                print(f'INFO  round 4: safe-area emulation not available ({e})')
        for s in scripts: page.add_init_script(s)
        return ctx, page, errors
    def ready(page):
        page.wait_for_function("window.__sky && window.__sky.ready && window.__sky.textLoaded && document.body.dataset.titleFlight === 'done'", timeout=60000)
    def settle(page):
        page.wait_for_function('!window.__sky.flying', timeout=15000); page.wait_for_timeout(300)
    def type_word(page, w):
        page.fill('#q', w); page.press('#q', 'Enter'); settle(page)
    def touch_areas(page, name, which):
        for label, sel in which:
            tw, th = page.evaluate(TOUCH, sel)
            check(f'{name}: {label} touch area at least 44×44', tw >= 44 and th >= 44, f'{tw}×{th}')
    def first_in_book(hits, bi):
        return next(k for k in hits if BOOK_START[bi] <= k < BOOK_START[bi + 1])
    shots = os.path.join(tempfile.gettempdir(), 'bible-night-sky-round4')  # kept out of the repo
    os.makedirs(shots, exist_ok=True); print('INFO  round 4 screenshots:', shots)

    # iPhone SE: type a word
    ctx, page, errors = new_page(scripts=(OPENING_PLAYED, FAKE_SPEECH, SHARE_SHEET))
    page.goto(base); ready(page)
    type_word(page, 'light')
    lit = page.evaluate('window.__sky.lit')
    check('a typed word lights every verse that holds it ("light": 414)', bool(lit) and lit['count'] == 414 and page.evaluate('window.__sky.litStars') == 414, lit and lit['count'])
    check('part of a word lights too: "delight" in Psalm 1:2', page.evaluate("window.__sky.parseRef('Psalm 1:2')") in lit['hits'])
    check('a typed word shows the whole sky, list closed', page.evaluate("window.__sky.selected === -1 && document.querySelector('#results').hidden && !document.querySelector('#wordbar').hidden"))
    title = ' '.join(page.inner_text('#wordbar .wb-title').split())
    check('word bar: the word and its count', title == '“light” 414 verses', title)
    ends = [page.inner_text('#wb-first .wb-ref'), page.inner_text('#wb-last .wb-ref')]
    check('word bar: first and last verse', ends == ['Genesis 1:3', 'Revelation 22:5'], ends)
    strip = page.evaluate("[document.querySelectorAll('#wb-strip .wb-bar').length, document.querySelectorAll('#wb-strip .wb-bar:not(.none)').length, document.querySelector('#wb-strip').getAttribute('aria-label')]")
    nbooks = sum(1 for n in lit['counts'] if n)
    check('word bar: where it appears, Genesis to Revelation', strip[0] == 66 and strip[1] == nbooks and strip[2].startswith(f'Where “light” appears: {nbooks} books, most in '), strip)
    check('the address carries the word', page.evaluate('location.search + location.hash') == '?word=light', page.evaluate('location.search + location.hash'))
    box = page.evaluate(RECT, '#wordbar')
    check('word bar fits the screen', box['left'] >= 0 and box['right'] <= 375, f"{box['left']:.0f}–{box['right']:.0f}")
    check('verse references in the word bar stay on one line', page.evaluate(ONE_LINE, '#wordbar .wb-ref'))
    touch_areas(page, 'iPhone SE word bar', [('List', '#wb-list'), ('Share', '#wb-share'), ('× (clear)', '#wb-clear'), ('First', '#wb-first'), ('Last', '#wb-last')])
    page.screenshot(path=os.path.join(shots, 'r4-se-light.png'))
    page.click('#wb-list'); page.wait_for_timeout(200)
    meta = page.inner_text('#results .meta')
    lay = page.evaluate("[document.querySelector('#results').getBoundingClientRect().top - document.querySelector('#wordbar').getBoundingClientRect().bottom, document.querySelectorAll('#results .item').length, document.querySelector('#wb-list').getAttribute('aria-expanded')]")
    check('List opens the lit verses under the word bar', meta == '“light” shines in 414 verses · showing the first 80' and lay[0] >= 0 and lay[1] == 80 and lay[2] == 'true', [meta] + lay)
    page.screenshot(path=os.path.join(shots, 'r4-se-list.png'))
    page.click('#wb-list'); page.wait_for_timeout(150)
    check('List again closes it', page.evaluate("document.querySelector('#results').hidden && document.querySelector('#wb-list').getAttribute('aria-expanded') === 'false'"))

    # tap a word in a verse
    k = page.evaluate("window.__sky.parseRef('Psalm 119:105')")
    page.evaluate(f'window.__sky.select({k})'); settle(page)
    hint = page.evaluate("[document.querySelector('#taphint').hidden, document.querySelector('#taphint').textContent]")
    check('the tap hint shows under a verse', hint == [False, 'Tap a word to light it across the Bible.'], hint)
    check('the lit word is marked in the verse', page.evaluate(MARKED) == ['light'], page.evaluate(MARKED))
    pt = page.evaluate(WORD_POINT, 'lamp')
    page.touchscreen.tap(pt['x'], pt['y']); page.wait_for_timeout(400)
    lit = page.evaluate('window.__sky.lit')
    check('tap a word: it lights across the Bible ("lamp": 44)', bool(lit) and lit['word'] == 'lamp' and lit['count'] == 44 and page.evaluate('window.__sky.litStars') == 44, lit and [lit['word'], lit['count']])
    st = page.evaluate(f"[window.__sky.selected, {MARKED}, document.querySelector('#wb-count').textContent, document.querySelector('#q').value, location.search + location.hash]")
    check('tap a word: the verse stays open with "lamp" marked, 29 of 44', st[0] == k and st[1] == ['lamp'] and st[2] == '29 of 44' and st[3] == 'lamp', st[1:4])
    check('tap a word: the address carries the word and the verse', st[4] == '?word=lamp#Psalm+119%3A105', st[4])
    check('tap a word: the hint goes away for good', page.evaluate("document.querySelector('#taphint').hidden && localStorage.getItem('sky.tapword') === 'used'"))
    page.screenshot(path=os.path.join(shots, 'r4-se-tap-lamp.png'))
    hits = lit['hits']

    # walk the lit verses
    label = page.get_attribute('#next', 'aria-label')
    page.click('#next'); settle(page)
    check('› goes to the next verse with the word', page.evaluate('window.__sky.selected') == page.evaluate("window.__sky.parseRef('Psalm 132:17')") and label == 'Next verse with “lamp”' and page.inner_text('#wb-count') == '30 of 44', [page.inner_text('#vref'), label])
    page.click('#prev'); settle(page)
    check('‹ goes back', page.evaluate('window.__sky.selected') == k and page.inner_text('#wb-count') == '29 of 44', page.inner_text('#vref'))
    page.evaluate(f'window.__sky.select({hits[0]})'); settle(page)
    dis = page.get_attribute('#prev', 'aria-disabled')
    page.click('#prev', force=True); page.wait_for_timeout(250)
    check('at the first lit verse, ‹ stays and says so', dis == 'true' and page.evaluate('window.__sky.selected') == hits[0] and page.inner_text('#announce') == 'That was the first verse with “lamp”.', page.inner_text('#announce'))

    # Read aloud walks the lit verses
    page.click('#speak'); page.wait_for_timeout(100)
    said = page.evaluate('window.__said')
    page.evaluate('window.__endVerse()'); settle(page)
    a = page.evaluate("[window.__sky.selected, window.__said.length, window.__sky.speaking, document.querySelector('#speak').textContent]")
    check('Read aloud reads a lit verse, flies to the next and reads on', len(said) == 1 and 'chapter 15, verse 17' in said[0] and a == [hits[1], 2, True, '■ Stop'], [said[-1][-40:] if said else None] + a)
    page.evaluate('window.__endVerse()'); settle(page)
    check('…and on to the next lit verse', page.evaluate('[window.__sky.selected, window.__said.length]') == [hits[2], 3])
    page.click('#speak'); page.wait_for_timeout(100)
    stopped = page.evaluate("[window.__sky.speaking, document.querySelector('#speak').textContent]")
    page.evaluate('window.__endVerse()'); page.wait_for_timeout(200)
    check('Stop ends the walk', stopped == [False, '▶ Read aloud'] and page.evaluate('[window.__sky.selected, window.__said.length]') == [hits[2], 3], stopped)
    page.click('#speak'); page.wait_for_timeout(100); page.click('#next'); settle(page)
    check('› during Read aloud stops it', page.evaluate('[window.__sky.speaking, window.__sky.selected]') == [False, hits[3]])
    page.evaluate(f'window.__sky.select({hits[-1]})'); settle(page)
    page.click('#speak'); page.wait_for_timeout(100); page.evaluate('window.__endVerse()'); page.wait_for_timeout(250)
    check('Read aloud stops after the last lit verse', page.evaluate('[window.__sky.selected, window.__sky.speaking]') == [hits[-1], False])

    # Share: the phone's share sheet gets the word link, with the open verse
    page.click('#wb-share'); page.wait_for_timeout(200)
    shared = page.evaluate('window.__shared')
    want = base + '?word=lamp#' + REF_TOKEN('Revelation 8:10')
    check('Share opens the share sheet with the word link', len(shared) == 1 and shared[0]['url'] == want and shared[0]['title'] == 'Bible Night Sky' and 'KJV' not in json.dumps(shared), shared)

    # where it appears: a tap on the strip opens the first lit verse in that book, or in the nearest book that has one
    counts = lit['counts']
    def strip_tap(bi):
        page.click('#close'); page.wait_for_timeout(250)
        r = page.evaluate(RECT, '#wb-strip')
        page.touchscreen.tap(r['left'] + (bi + 0.5) * r['width'] / 66, r['top'] + r['height'] / 2); settle(page)
        return page.evaluate('window.__sky.selected')
    got = strip_tap(18)
    check('the strip opens the first lit verse in a book (Psalms)', got == first_in_book(hits, 18), page.inner_text('#vref'))
    empty = next(bi for bi, n in enumerate(counts) if n == 0)
    near = next(bb for d in range(66) for bb in (empty - d, empty + d) if 0 <= bb < 66 and counts[bb])
    got = strip_tap(empty)
    check(f'the strip on a book without the word ({BOOKS[empty]["name"]}) opens the nearest one ({BOOKS[near]["name"]})', got == first_in_book(hits, near), page.inner_text('#vref'))

    # First and Last
    page.click('#close'); page.wait_for_timeout(250)
    page.click('#wb-first'); settle(page); first = page.inner_text('#vref')
    page.click('#close'); page.wait_for_timeout(250)
    page.click('#wb-last'); settle(page); last = page.inner_text('#vref')
    check('First and Last open the first and last lit verse', [first, last] == ['— Genesis 15:17', '— Revelation 8:10'], [first, last])

    # Sky keeps the word lit; Wander picks among the lit verses
    page.click('#home'); settle(page)
    st = page.evaluate("[window.__sky.selected, window.__sky.lit && window.__sky.lit.word, window.__sky.litStars, location.search + location.hash, document.querySelector('#wb-count').textContent]")
    check('Sky keeps the word lit and shows the whole sky', st == [-1, 'lamp', 44, '?word=lamp', '44 verses'], st)
    picks = []
    for _ in range(5):
        page.click('#wander'); page.wait_for_timeout(200); picks.append(page.evaluate('window.__sky.selected'))
    check('Wander picks among the lit verses', all(p in hits for p in picks), [page.evaluate(f'window.__sky.refOf({p})') for p in picks])
    settle(page)

    # × clears the word; the verse stays open; a tap does not pop up the phone's keyboard
    page.click('#wb-clear'); page.wait_for_timeout(250)
    st = page.evaluate(f"[window.__sky.lit, window.__sky.litStars, document.querySelector('#wordbar').hidden, location.search, document.querySelector('#q').value, document.activeElement.id, {MARKED}.length, window.__sky.selected >= 0]")
    check('× clears the lit word, the verse stays open', st[:5] == [None, 0, True, '', ''] and st[5] != 'q' and st[6] == 0 and st[7] is True, st)
    page.click('#speak'); page.wait_for_timeout(100); sel = page.evaluate('window.__sky.selected'); page.evaluate('window.__endVerse()'); page.wait_for_timeout(250)
    check('with no word lit, Read aloud reads the one verse', page.evaluate('[window.__sky.selected, window.__sky.speaking]') == [sel, False])

    # messages, a straight apostrophe, a phrase
    page.fill('#q', 'a'); page.press('#q', 'Enter'); page.wait_for_timeout(200)
    m1 = page.inner_text('#results .meta')
    check('one letter asks for two', m1 == 'Type two letters or more to light a word.', m1)
    page.fill('#q', 'xyzzy'); page.press('#q', 'Enter'); page.wait_for_timeout(200)
    m2 = page.inner_text('#results .meta')
    check('a word that is not there says so and lights nothing', m2 == 'No verse or reference matches “xyzzy”.' and page.evaluate('window.__sky.lit') is None, m2)
    type_word(page, "lord's")
    lit = page.evaluate('window.__sky.lit'); p241 = page.evaluate("window.__sky.parseRef('Psalm 24:1')")
    page.evaluate(f'window.__sky.select({p241})'); settle(page)
    check('"lord\'s" finds "Lord’s" (Psalm 24:1) and marks it', lit['count'] == 131 and p241 in lit['hits'] and page.evaluate(MARKED) == ['Lord’s'], [lit['count'], page.evaluate(MARKED)])
    type_word(page, 'Fear  NOT')
    check('a phrase lights too, and its link reads ?word=fear+not', page.evaluate('[window.__sky.lit.word, window.__sky.lit.count, location.search]') == ['fear not', 62, '?word=fear+not'], page.evaluate('location.search'))
    check('no "KJV" anywhere on the page (round 4)', 'KJV' not in page.inner_text('body'))
    check('no console errors (round 4, iPhone SE)', not errors, errors[:3])
    ctx.close()

    # iPhone 15 Pro: a shared word link skips the opening, like a verse link
    ctx, page, errors = new_page(w=393, h=852, inset_top=59, inset_bottom=34, scripts=(MARKS,))
    page.goto(base + '?word=light')
    page.wait_for_function("window.__sky && window.__sky.ready && window.__sky.lit && document.body.dataset.titleFlight === 'done'", timeout=60000); page.wait_for_timeout(600)
    st = page.evaluate("[!!window.__tl.meteors, !!document.querySelector('#loading'), window.__sky.lit.count, document.querySelector('#q').value, document.querySelector('#wordbar').hidden]")
    check('a shared word link skips the opening and lights the word', st == [False, False, 414, 'light', False], st)
    top = page.evaluate(RECT, '#wordbar')['top']
    check('iPhone 15 Pro: word bar clears the top safe area', top >= 59, top)
    touch_areas(page, 'iPhone 15 Pro word bar', [('List', '#wb-list'), ('Share', '#wb-share'), ('× (clear)', '#wb-clear'), ('First', '#wb-first'), ('Last', '#wb-last')])
    page.screenshot(path=os.path.join(shots, 'r4-15pro-shared.png'))
    page.goto(base + '?word=lamp#Psalm+119:105')
    page.wait_for_function('window.__sky && window.__sky.ready && window.__sky.lit && window.__sky.selected >= 0', timeout=60000); settle(page)
    st = page.evaluate(f"[document.querySelector('#vref').textContent, {MARKED}, document.querySelector('#wb-count').textContent]")
    check('a shared word link with a verse opens it with the word marked', st == ['— Psalm 119:105', ['lamp'], '29 of 44'], st)
    gap = page.evaluate(RECT, '#panel')['top'] - page.evaluate(RECT, '#wordbar')['bottom']
    check('iPhone 15 Pro: the open verse sits clear of the word bar', gap > 0, round(gap))
    check('verse reference stays on one line', page.evaluate(ONE_LINE, '#vref'))
    touch_areas(page, 'iPhone 15 Pro, verse open', [('List', '#wb-list'), ('Share', '#wb-share'), ('× (clear)', '#wb-clear')])
    page.screenshot(path=os.path.join(shots, 'r4-15pro-verse.png'))
    check('no console errors (round 4, iPhone 15 Pro)', not errors, errors[:3])
    ctx.close()

    # a word link waits for the verse text, then lights
    ctx, page, errors = new_page(scripts=(OPENING_PLAYED, SLOW_TEXT))
    page.goto(base + '?word=light')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000); page.wait_for_timeout(300)
    w = page.evaluate("[window.__sky.textLoaded, document.querySelector('#wordbar').hidden, document.querySelector('#wordbar').classList.contains('waiting'), document.querySelector('#wb-count').textContent]")
    check('a word link waits for the verse text', w == [False, False, True, 'lighting… the verses are still loading'], w)
    page.wait_for_function('window.__sky.lit !== null', timeout=60000); page.wait_for_timeout(200)
    check('…then lights the word', page.evaluate("[window.__sky.lit.count, document.querySelector('#wb-count').textContent, document.querySelector('#wordbar').classList.contains('waiting')]") == [414, '414 verses', False])
    check('no console errors (word link, text loading late)', not errors, errors[:3])
    ctx.close()

    # reduced motion: a typed word jumps to the whole sky
    ctx, page, errors = new_page(reduced_motion='reduce')
    page.goto(base); ready(page)
    page.fill('#q', 'light'); page.press('#q', 'Enter')
    check('reduced motion: a typed word jumps to the whole sky', page.evaluate('[window.__sky.flying, window.__sky.lit.count]') == [False, 414])
    check('no console errors (round 4, reduced motion)', not errors, errors[:3])
    ctx.close()

    # idle redraw with a word lit
    ctx, page, errors = new_page(scripts=(STEPPED_CLOCK,))
    page.goto(base + '?word=light')
    for _ in range(600):
        if page.evaluate('!!(window.__sky && window.__sky.ready && window.__sky.lit)'): break
        time.sleep(0.1)
    page.evaluate('window.__step(90)')
    f0 = page.evaluate('window.__sky.frames')
    for _ in range(120): page.evaluate('window.__step(1)')
    idle = round((page.evaluate('window.__sky.frames') - f0) * 60 / 120, 1)
    check('idle with a word lit: the twinkle still draws 20 to 30 frames a second', 20 <= idle <= 30, idle)
    check('no console errors (round 4, idle)', not errors, errors[:3])
    ctx.close()

    # desktop: keyboard, click a word, copy the link, panel under the word bar, odd word links
    ctx, page, errors = new_page(phone=False, w=1280, h=800, scripts=(OPENING_PLAYED, NO_SHARE_SHEET))
    page.goto(base); ready(page)
    page.focus('#q'); page.keyboard.type('light'); page.keyboard.press('Enter'); settle(page)
    for _ in range(6):
        if page.evaluate('document.activeElement.id') == 'wb-list': break
        page.keyboard.press('Tab')
    page.keyboard.press('Enter'); page.wait_for_timeout(200)
    into = page.evaluate("document.activeElement === document.querySelector('#results .item')")
    page.keyboard.press('Escape'); page.wait_for_timeout(150)
    check('keyboard: List opens the list with focus on its first verse; Escape closes it and returns to List', into and page.evaluate("document.querySelector('#results').hidden && document.activeElement.id === 'wb-list'"))
    page.keyboard.press('Enter'); page.wait_for_timeout(200); page.keyboard.press('Enter'); settle(page)
    opened = page.evaluate('window.__sky.selected')
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check('keyboard: a verse picked from the list opens; Escape goes back to List', opened == page.evaluate('window.__sky.lit.hits[0]') and page.evaluate("document.querySelector('#panel').hidden && document.activeElement.id === 'wb-list'"))
    k = page.evaluate("window.__sky.parseRef('Psalm 119:105')")
    page.evaluate(f'window.__sky.select({k})'); settle(page)
    gap = page.evaluate(RECT, '#panel')['top'] - page.evaluate(RECT, '#wordbar')['bottom']
    check('desktop: the verse panel sits below the word bar', gap >= 0, round(gap))
    hint = page.inner_text('#taphint')
    pt = page.evaluate(WORD_POINT, 'path')
    page.mouse.click(pt['x'], pt['y']); page.wait_for_timeout(300)
    check('desktop: click a word to light it', hint == 'Click a word to light it across the Bible.' and page.evaluate('window.__sky.lit.word') == 'path', hint)
    a, z = page.evaluate(WORD_POINT, 'Thy'), page.evaluate(WORD_POINT, 'feet')
    page.mouse.move(a['x'] - 12, a['y']); page.mouse.down(); page.mouse.move(z['x'], z['y'], steps=6); page.mouse.up(); page.wait_for_timeout(200)
    check('desktop: selecting words to copy them lights nothing new', page.evaluate('window.__sky.lit.word') == 'path')
    page.evaluate('getSelection().removeAllRanges()')
    page.click('#wb-share'); page.wait_for_timeout(200)
    copied, note = page.evaluate('window.__copied'), page.inner_text('#wb-note')
    check('desktop: Share copies the link where there is no share sheet', copied == [base + '?word=path#' + REF_TOKEN('Psalm 119:105')] and note == 'Link copied', [copied, note])
    page.screenshot(path=os.path.join(shots, 'r4-desktop.png'))
    page.focus('#wb-clear'); page.keyboard.press('Enter'); page.wait_for_timeout(200)
    check('keyboard: × clears the word and puts focus in the search box', page.evaluate("window.__sky.lit === null && document.activeElement.id === 'q'"))
    check('no console errors (round 4, desktop)', not errors, errors[:3])
    for q in ['%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E', 'a', 'x' * 41, '%E0%A4%A']:
        page.goto(base + '?word=' + q)
        page.wait_for_function('window.__sky && window.__sky.ready && window.__sky.textLoaded', timeout=60000); page.wait_for_timeout(300)
        ok = page.evaluate("window.__sky.lit === null && document.querySelector('#wordbar').hidden && document.querySelectorAll('img').length === 0 && document.querySelector('#q').value === ''")
        check(f'odd word link is ignored: ?word={q[:28]}', ok)
    check('no console errors (odd word links)', not errors, errors[:3])
    ctx.close()

def round5(p):
    """Dec 3, 2026: coming back from the Library on the iPhone home screen app. The Library opens in iOS's in-app sheet and
    this page stays alive underneath; the gold 'leaving' veil used to stay up when the sheet closed, leaving only the navy
    and a gold glow (Michael: "I clicked library from night sky iphone icon and it opened a pop up screen. Then I clicked
    X and it takes me back to this."). WebKit keeps the page alive when the jump is cancelled, as the sheet does. Chromium
    would swap in an error page, so this round runs in WebKit like the phone does."""
    wk = (glob.glob(os.path.expanduser('~/.cache/ms-playwright/webkit-*/pw_run.sh')) or [None])[0]
    try:
        bw = p.webkit.launch()
    except Exception:
        bw = p.webkit.launch(executable_path=wk) if wk else None
    if bw is None:
        check('round 5: WebKit available', False, 'install it: playwright install webkit'); return
    base = 'http://127.0.0.1:8765/index.html'
    STATE = """() => ({ leaving: document.body.classList.contains('leaving'), veil: +getComputedStyle(document.getElementById('depart')).opacity,
      top: +getComputedStyle(document.getElementById('top')).opacity, frames: window.__sky.frames, intro: !!document.getElementById('loading'),
      shown: document.body.dataset.titleFlight || '' })"""
    def new_page(standalone):
        ctx = bw.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(OPENING_PLAYED)
        if standalone: page.add_init_script("Object.defineProperty(navigator, 'standalone', { value: true })")
        page.route('https://tnvolman-logos.vercel.app/**', lambda r: r.abort())  # the jump never lands: the page stays, as under the sheet
        page.goto(base); page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000); page.wait_for_timeout(1500)
        return ctx, page, errors
    # 1. home screen app: tap Library; the sheet opens over the page. No veil, and the sky is there when the sheet closes.
    ctx, page, errors = new_page(True)
    page.evaluate("document.getElementById('door').click()"); page.wait_for_timeout(1800)
    st = page.evaluate(STATE)
    check('round 5: home screen app: Library tap puts up no veil', not st['leaving'] and st['veil'] == 0, st)
    f0 = page.evaluate('window.__sky.frames'); page.wait_for_timeout(600)
    check('round 5: home screen app: sky still drawing after the sheet', page.evaluate('window.__sky.frames') > f0 and st['top'] == 1, st)
    ctx.close()
    # 2. browser: the veil still plays on the way out, and comes off when the page is shown again (back-forward cache, sheet)
    for how, js in [('pageshow from the cache', "dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))"),
                    ('page visible again', "Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")]:
        ctx, page, errors = new_page(False)
        page.evaluate("document.getElementById('door').click()"); page.wait_for_timeout(500)
        check(f'round 5: browser: the veil still plays on the way out ({how})', page.evaluate(STATE)['leaving'])
        page.evaluate(js); page.wait_for_timeout(1500)
        st = page.evaluate(STATE)
        check(f'round 5: browser: veil comes off on {how}', not st['leaving'] and st['veil'] == 0, st)
        check(f'round 5: browser: no opening replay on {how}', not st['intro'] and st['shown'] == 'done', st)
        ctx.close()
    # 3. a jump that never took over is undone on its own
    ctx, page, errors = new_page(False)
    page.evaluate("document.getElementById('door').click()"); page.wait_for_timeout(1500)
    check('round 5: veil is up while the jump is pending', page.evaluate(STATE)['leaving'])
    page.wait_for_timeout(4500)
    # restore() drops .leaving at 5 s; the veil then fades for 0.95 s. Wait for the fade to finish.
    page.wait_for_function("() => +getComputedStyle(document.getElementById('depart')).opacity === 0", timeout=2000)
    st = page.evaluate(STATE)
    check('round 5: a jump that never lands lifts the veil by itself', not st['leaving'] and st['veil'] == 0, st)
    check('round 5: no console errors', not errors, errors[:3])
    ctx.close()
    # 4. the sky survives a lost and restored WebGL context, a hide and show, and a resize to nothing and back
    ctx, page, errors = new_page(False)
    page.evaluate("(() => { const c = document.getElementById('sky'); const g = window.__g = c.getContext('webgl2') || c.getContext('webgl'); window.__lose = g.getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()")
    page.wait_for_timeout(400); page.evaluate('window.__lose.restoreContext()'); page.wait_for_timeout(1500)
    f0 = page.evaluate('window.__sky.frames'); page.wait_for_timeout(500)
    check('round 5: sky drawing after a lost and restored WebGL context', page.evaluate('window.__sky.frames') > f0 and not page.evaluate('window.__g.isContextLost()'))
    page.set_viewport_size({'width': 1, 'height': 1}); page.wait_for_timeout(300); page.set_viewport_size({'width': 390, 'height': 844}); page.wait_for_timeout(800)
    size = page.evaluate("[document.getElementById('sky').width, document.getElementById('sky').height]")
    check('round 5: sky resized back after a resize to nothing', size == [780, 1688], size)
    ctx.close(); bw.close()



def title_home(b):
    """The Bible Night Sky title zooms back out to the full home-page sky, without replaying the opening."""
    ctx = b.new_context(viewport={'width': 1280, 'height': 800})
    page = ctx.new_page(); errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(OPENING_PLAYED)
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function("window.__sky && window.__sky.ready && window.__sky.textLoaded && document.body.dataset.titleFlight === 'done'", timeout=60000)
    page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(300)
    home = page.evaluate('window.__sky.cam')
    home_star = page.evaluate('window.__sky.project(0)')
    btn = page.locator('#brandbtn')
    check('title is a Back to the full sky button', btn.count() == 1 and btn.get_attribute('aria-label') == 'Back to the full sky' and btn.get_attribute('type') == 'button')
    box = btn.bounding_box()
    check('title touch area is at least 44 px tall', box and box['height'] >= 44, None if not box else f"{round(box['width'])}×{round(box['height'])}")
    page.evaluate("window.__sky.select(window.__sky.parseRef('John 3:16'))")
    page.wait_for_function('window.__sky.selected >= 0 && !window.__sky.flying && !document.querySelector("#panel").hidden', timeout=15000); page.wait_for_timeout(300)
    check('title home: John 3:16 is open', page.evaluate("window.__sky.selected >= 0 && !document.querySelector('#panel').hidden && document.querySelector('#vref')?.textContent.includes('John 3:16')"))
    away = page.evaluate('window.__sky.cam')
    check('title home: the camera has left the home view', abs(away['y'] - home['y']) > 20 or abs(away['z'] - home['z']) > 20, away)
    page.click('#brandbtn')
    page.wait_for_function('!window.__sky.flying && window.__sky.selected < 0', timeout=15000); page.wait_for_timeout(250)
    after = page.evaluate("""(() => ({
      selected: window.__sky.selected, panel: document.querySelector('#panel')?.hidden,
      chapter: document.querySelector('#chapter')?.hidden, lit: window.__sky.lit,
      href: location.href, hash: location.hash, search: location.search, q: document.querySelector('#q')?.value,
      cam: window.__sky.cam, star: window.__sky.project(0), flight: document.body.dataset.titleFlight, loading: !!document.querySelector('#loading')
    }))()""")
    check('title home: the verse card is closed', after['selected'] == -1 and after['panel'] is True, after)
    check('title home: the chapter view is closed', after['chapter'] is True)
    check('title home: the hash and word query are cleared', after['hash'] == '' and after['search'] == '' and after['lit'] is None and after['q'] == '', after)
    cam, star = after['cam'], after['star']
    check('title home: the zoom matches the home view',
          abs(cam['x'] - home['x']) < 2 and abs(cam['y'] - home['y']) < 2 and abs(cam['z'] - home['z']) < 2
          and abs(cam['tx'] - home['tx']) < 2 and abs(cam['ty'] - home['ty']) < 2 and abs(cam['tz'] - home['tz']) < 2
          and abs(star['x'] - home_star['x']) < 2 and abs(star['y'] - home_star['y']) < 2,
          {'home': home, 'cam': cam, 'home_star': home_star, 'star': star})
    check('title home: the opening was not replayed', after['flight'] == 'done' and after['loading'] is False, after)
    check('title home: the Sky button is still there', page.locator('#home').is_visible() and page.locator('#home').inner_text().strip() == 'Sky')
    check('title home: the Library door is hidden', not page.locator('#door').is_visible())
    check('no console errors (title home)', not errors, errors[:3])
    ctx.close()

def round6(b):
    """Dec 3, 2026: Read full chapter. With a verse open, a button opens a scrollable view of the whole
    chapter, highlights the open verse, steps to the neighbouring chapter (across books too), and Escape
    or × closes it. While it is open, Read aloud walks the chapter in order (Michael, Dec 3, 2026:
    "Wondering if we could add a 'read the full chapter' option")."""
    base = 'http://127.0.0.1:8765/index.html'
    john316 = None
    for i, book in enumerate(BOOKS):
        if book['name'] == 'John':
            john316 = BOOK_START[i] + sum(book['chapters'][:2]) + 15
            break
    def new_page(phone=True, w=393, h=852, scripts=(OPENING_PLAYED,)):
        if phone:
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        else:
            ctx = b.new_context(viewport={'width': w, 'height': h})
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        for sc in scripts: page.add_init_script(sc)
        page.goto(base + '#John+3:16')
        page.wait_for_function('window.__sky && window.__sky.ready && window.__sky.selected >= 0 && window.__sky.textLoaded', timeout=60000)
        page.wait_for_function('!window.__sky.flying', timeout=10000); page.wait_for_timeout(400)
        return ctx, page, errors
    def ch(page):
        return page.evaluate("""() => { const el = document.querySelector('.cv-verse.is-current'); if (!el) return null;
          const r = el.getBoundingClientRect(), box = document.querySelector('#cv-body').getBoundingClientRect();
          return { title: document.querySelector('#cv-title').textContent, count: document.querySelectorAll('.cv-verse').length,
            k: +el.dataset.k, num: el.querySelector('.cv-num').textContent,
            inView: r.bottom > box.top + 4 && r.top < box.bottom - 4,
            hidden: document.querySelector('#chapter').hidden,
            sel: window.__sky.selected, sky: window.__sky.chapter }; }""")
    # desktop: open John 3, highlight 16, Escape closes the chapter but leaves the verse
    ctx, page, errors = new_page(phone=False, w=1280, h=800, scripts=(OPENING_PLAYED, IPHONE_VOICES))
    btn = page.locator('#chapterbtn')
    check('chapter: Read full chapter is on the open verse', btn.is_visible() and btn.inner_text().strip() == 'Read full chapter')
    voices = page.evaluate('window.__sky.voices || []')
    opts = page.evaluate("[...document.querySelectorAll('#voice option')].map((o) => o.value)")
    check('chapter: voice picker hides novelty voices and keeps one Samantha', voices == opts and voices.count('Samantha') == 1 and 'Siri Female' in voices and not any(n in voices for n in ('Bad News', 'Bahh', 'Bells', 'Boing')), voices)

    check('chapter: the sheet starts closed', page.evaluate("document.querySelector('#chapter').hidden") is True)
    page.click('#chapterbtn')
    page.wait_for_timeout(400)
    st = ch(page)
    check('chapter: John 3 opens with 36 verses', st and st['title'] == 'John 3' and st['count'] == 36 and st['sky']['count'] == 36, st)
    check('chapter: the highlight is on 3:16 and in view', st and st['k'] == john316 and st['num'] == '16' and st['sel'] == john316 and st['inView'], st)
    check('chapter: no translation label on the title', st and st['title'] == 'John 3' and 'KJV' not in page.inner_text('#chapter'))
    # centred sheet
    mid = page.evaluate("""() => { const r = document.querySelector('.cv-sheet').getBoundingClientRect();
      return Math.abs((r.left + r.right) / 2 - innerWidth / 2); }""")
    check('chapter: the sheet is centred', mid <= 8, mid)
    # tap verse 17's number
    page.locator('.cv-verse').nth(16).locator('.cv-num').click()
    page.wait_for_timeout(300)
    st = ch(page)
    check('chapter: tapping a verse number selects that star', st and st['k'] == john316 + 1 and st['num'] == '17' and st['sel'] == john316 + 1 and not st['hidden'], st)
    # previous / next chapter, including across books
    page.click('#cv-prev')
    page.wait_for_timeout(300)
    st = ch(page)
    check('chapter: Prev goes to John 2', st and st['title'] == 'John 2' and st['num'] == '1', st)
    page.click('#cv-next')
    page.wait_for_timeout(300)
    st = ch(page)
    check('chapter: Next returns to John 3', st and st['title'] == 'John 3' and st['num'] == '1', st)
    # first/last book edges
    page.evaluate('window.__sky.select(0, false)')
    page.wait_for_timeout(200)
    st = ch(page)
    check('chapter: Genesis 1 has no previous chapter', st and st['title'] == 'Genesis 1' and page.get_attribute('#cv-prev', 'aria-disabled') == 'true', st)
    last = page.evaluate('window.__sky.stats.stars - 1')
    page.evaluate(f'window.__sky.select({last}, false)')
    page.wait_for_timeout(200)
    st = ch(page)
    check('chapter: Revelation 22 has no next chapter', st and st['title'] == 'Revelation 22' and page.get_attribute('#cv-next', 'aria-disabled') == 'true', st)
    # John 21 -> Acts 1
    john21 = page.evaluate("""() => { const s = window.__sky; const k = s.search ? null : 0; 
      /* find first verse whose ref starts with John 21: */
      for (let i = 0; i < s.stats.stars; i++) { if (s.refOf(i) === 'John 21:1') return i; } return -1; }""")
    # search is the search function; use a direct evaluate via refOf loop is slow? 31k is ok
    check('chapter: found John 21:1', john21 >= 0, john21)
    page.evaluate(f'window.__sky.select({john21}, false)')
    page.wait_for_timeout(200)
    page.click('#cv-next')
    page.wait_for_timeout(300)
    st = ch(page)
    check('chapter: Next from John 21 opens Acts 1', st and st['title'] == 'Acts 1' and st['num'] == '1' and page.evaluate('window.__sky.refOf(window.__sky.selected)') == 'Acts 1:1', st)
    # Escape closes the chapter, not the verse
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    check('chapter: Escape closes the chapter and leaves the verse open',
          page.evaluate("document.querySelector('#chapter').hidden && !document.querySelector('#panel').hidden && window.__sky.selected >= 0 && window.__sky.chapter === null"))
    check('chapter: no console errors (desktop)', not errors, errors[:3])
    ctx.close()

    # phone: touch targets, highlight, read aloud walks the chapter, pause and stop
    ctx, page, errors = new_page(phone=True, w=393, h=852, scripts=(OPENING_PLAYED, FAKE_SPEECH))
    tw, th = page.evaluate(TOUCH, '#chapterbtn')
    check('chapter (phone): Read full chapter touch area at least 44×44', tw >= 44 and th >= 44, f'{tw}×{th}')
    page.click('#chapterbtn'); page.wait_for_timeout(400)
    st = ch(page)
    check('chapter (phone): John 3 opens with 3:16 in view', st and st['title'] == 'John 3' and st['count'] == 36 and st['num'] == '16' and st['inView'], st)
    for label, sel in [('Prev', '#cv-prev'), ('Next', '#cv-next'), ('Close', '#cv-close'), ('Read aloud', '#cv-speak'), ('verse 16', '.cv-verse.is-current .cv-num')]:
        tw, th = page.evaluate(TOUCH, sel)
        check(f'chapter (phone): {label} touch area at least 44×44', tw >= 44 and th >= 44, f'{tw}×{th}')
    # Read aloud from 3:16 walks 16, then 17
    page.click('#cv-speak'); page.wait_for_timeout(150)
    said = page.evaluate('window.__said')
    check('chapter (phone): Read aloud starts on the open verse', bool(said) and 'chapter 3, verse 16' in said[-1], said[-1][-50:] if said else None)
    check('chapter (phone): the verse being read is marked', page.evaluate("document.querySelector('.cv-verse.is-reading .cv-num')?.textContent") == '16')
    page.click('#cv-pause'); page.wait_for_timeout(100)
    check('chapter (phone): Pause pauses the reading', page.evaluate('[window.__sky.paused, window.__sky.speaking, document.querySelector("#cv-pause").textContent]') == [True, True, '▶ Resume'])
    page.click('#cv-pause'); page.wait_for_timeout(100)
    check('chapter (phone): Resume continues', page.evaluate('[window.__sky.paused, window.__sky.speaking]') == [False, True])
    page.evaluate('window.__endVerse()'); page.wait_for_timeout(300)
    check('chapter (phone): after a verse it reads the next in the chapter',
          page.evaluate("[window.__sky.refOf(window.__sky.selected), window.__said.length, document.querySelector('.cv-verse.is-current .cv-num').textContent]") == ['John 3:17', 2, '17'])
    page.click('#cv-stop'); page.wait_for_timeout(150)
    check('chapter (phone): Stop ends the reading', page.evaluate("[window.__sky.speaking, document.querySelector('#cv-speak').textContent]") == [False, '▶ Read aloud'])
    page.locator('#cv-close').click(); page.wait_for_timeout(200)
    check('chapter (phone): × closes the chapter and leaves the verse',
          page.evaluate("document.querySelector('#chapter').hidden && !document.querySelector('#panel').hidden && window.__sky.selected >= 0"))
    check('chapter (phone): no console errors', not errors, errors[:3])
    ctx.close()


# WCAG 2 contrast (sRGB). AA for normal text is 4.5:1.
def rel_lum(r, g, b):
    def ch(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)

def contrast_ratio(c1, c2):
    l1, l2 = rel_lum(*c1), rel_lum(*c2)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)

def parse_css_color(s):
    s = (s or '').strip()
    if s.startswith('rgba'):
        parts = s[s.find('(') + 1:s.rfind(')')].split(',')
        return tuple(float(parts[i]) for i in range(4))
    if s.startswith('rgb'):
        parts = s[s.find('(') + 1:s.rfind(')')].split(',')
        return tuple(float(parts[i]) for i in range(3)) + (1.0,)
    raise ValueError(f'unparsed color: {s}')

def composite_over(fg, bg):
    r, g, b, a = fg
    br, bg_, bb, ba = bg if len(bg) == 4 else (*bg, 1.0)
    return (a * r + (1 - a) * br, a * g + (1 - a) * bg_, a * b + (1 - a) * bb)

LINE_WORDS = """(sel) => { const el = document.querySelector(sel); const node = el && el.firstChild;
  if (!node || node.nodeType !== 3) return { lines: 0, last: [], lastCount: 0 };
  const text = node.textContent, words = text.trim().split(/\\s+/); let i = 0, rows = [];
  for (const w of words) { const start = text.indexOf(w, i); const r = document.createRange();
    r.setStart(node, start); r.setEnd(node, start + w.length);
    rows.push({ w, top: Math.round(r.getBoundingClientRect().top) }); i = start + w.length; }
  const tops = [...new Set(rows.map(x => x.top))].sort((a, b) => a - b);
  const last = rows.filter(x => x.top === tops[tops.length - 1]);
  return { lines: tops.length, last: last.map(x => x.w), lastCount: last.length, words: words.length }; }"""

def visithint(b, shot_dir=None):
    """First-visit hint: exact copy, first visit only, dismissed by a star tap or a search, wraps without a lone last word, AA contrast."""
    shot_dir = shot_dir or os.path.join(tempfile.gettempdir(), 'bns-visithint')
    os.makedirs(shot_dir, exist_ok=True)
    LINE1, LINE2 = 'Every star is a verse.', 'Tap one to read it, or search a word and watch it light up.'

    def new_page(w=1280, h=800, scripts=(OPENING_PLAYED,), **opts):
        ctx = b.new_context(viewport={'width': w, 'height': h}, **opts)
        page = ctx.new_page(); errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        for s in scripts: page.add_init_script(s)
        return ctx, page, errors

    def wait_ready(page):
        page.wait_for_function("window.__sky && window.__sky.ready && document.body.dataset.titleFlight === 'done'", timeout=60000)
        page.wait_for_function("!document.querySelector('#loading')", timeout=10000)
        page.wait_for_timeout(200)

    def copy_of(page):
        return [page.inner_text('#visithint .vh-line1').strip(), page.inner_text('#visithint .vh-line2').strip()]

    def shown(page):
        return page.evaluate("!document.querySelector('#visithint').hidden && getComputedStyle(document.querySelector('#visithint')).display !== 'none'")

    # first visit at 1280 and 390: the hint is shown, copy is exact, no close button, wrap and contrast
    for name, w, h, opts in (
        ('1280', 1280, 800, {}),
        ('390', 390, 844, dict(device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)),
    ):
        ctx, page, errors = new_page(w, h, **opts)
        page.goto('http://127.0.0.1:8765/index.html')
        wait_ready(page)
        page.wait_for_function("!document.querySelector('#visithint').hidden", timeout=5000)
        check(f'visit hint ({name}): shown on a first visit', shown(page))
        check(f'visit hint ({name}): exact copy', copy_of(page) == [LINE1, LINE2], copy_of(page))
        check(f'visit hint ({name}): no close button', page.locator('#visithint button, #visithint [aria-label*="close" i], #visithint [aria-label*="dismiss" i]').count() == 0)
        wrap = page.evaluate(LINE_WORDS, '#visithint .vh-line2')
        check(f'visit hint ({name}): line 2 has no single word alone on the last line',
              wrap['lines'] == 1 or wrap['lastCount'] >= 2, wrap)
        wrap1 = page.evaluate(LINE_WORDS, '#visithint .vh-line1')
        check(f'visit hint ({name}): line 1 has no single word alone on the last line',
              wrap1['lines'] == 1 or wrap1['lastCount'] >= 2, wrap1)
        tw = page.evaluate("getComputedStyle(document.querySelector('#visithint .vh-line2')).textWrap")
        check(f'visit hint ({name}): text-wrap is balance', tw == 'balance', tw)
        style = page.evaluate("""(() => { const el = document.querySelector('#visithint'); const cs = getComputedStyle(el);
          return { color: cs.color, backgroundColor: cs.backgroundColor }; })()""")
        fg = parse_css_color(style['color'])
        bg = parse_css_color(style['backgroundColor'])
        sky = (2, 3, 10, 1.0)
        white = (255, 255, 255, 1.0)
        on_sky = contrast_ratio(fg[:3], composite_over(bg, sky))
        on_white = contrast_ratio(fg[:3], composite_over(bg, white))
        check(f'visit hint ({name}): contrast vs the sky passes WCAG AA', on_sky >= 4.5, round(on_sky, 2))
        check(f'visit hint ({name}): contrast vs a white star under the scrim passes WCAG AA', on_white >= 4.5, round(on_white, 2))
        if name == '1280':
            # stash the measured ratios for the report
            visithint.ratios = {'sky': on_sky, 'white': on_white, 'fg': style['color'], 'bg': style['backgroundColor']}
        check(f'visit hint ({name}): no "KJV" on the page', 'KJV' not in page.inner_text('body'))
        page.screenshot(path=os.path.join(shot_dir, f'hint-{name}.png'))
        check(f'visit hint ({name}): no console errors', not errors, errors[:3])
        ctx.close()

    # a star tap dismisses the hint for good
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html')
    wait_ready(page)
    page.wait_for_function("!document.querySelector('#visithint').hidden", timeout=5000)
    # pick a star in the open sky, not under the header or footer
    xy = page.evaluate("""(() => { const s = window.__sky; let best = 0, bestD = 1e9;
      const cx = innerWidth / 2, cy = innerHeight / 2 + 40;
      for (let k = 0; k < s.stats.stars; k++) {
        const p = s.project(k);
        if (p.x < 40 || p.x > innerWidth - 40 || p.y < 180 || p.y > innerHeight - 90) continue;
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (d < bestD) { bestD = d; best = k; }
      }
      const p = s.project(best); return { k: best, x: p.x, y: p.y }; })()""")
    page.mouse.click(xy['x'], xy['y'])
    page.wait_for_function('window.__sky.selected >= 0', timeout=10000)
    page.wait_for_timeout(200)
    stored = page.evaluate("localStorage.getItem('sky.visithint')")
    check('visit hint: a star tap hides it', page.evaluate("document.querySelector('#visithint').hidden") is True, stored)
    check('visit hint: a star tap stores the dismissed flag', stored == 'used', stored)
    page.reload()
    wait_ready(page)
    check('visit hint: stays hidden after reload once dismissed by a tap', page.evaluate("document.querySelector('#visithint').hidden") is True and page.evaluate("localStorage.getItem('sky.visithint')") == 'used')
    check('visit hint: no console errors (tap dismiss)', not errors, errors[:3])
    ctx.close()

    # a search dismisses the hint for good (fresh storage)
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html')
    wait_ready(page)
    page.wait_for_function("!document.querySelector('#visithint').hidden", timeout=5000)
    page.fill('#q', 'light'); page.press('#q', 'Enter')
    page.wait_for_function('window.__sky.lit && window.__sky.lit.count > 0', timeout=20000)
    page.wait_for_timeout(200)
    stored = page.evaluate("localStorage.getItem('sky.visithint')")
    check('visit hint: a search hides it', page.evaluate("document.querySelector('#visithint').hidden") is True, stored)
    check('visit hint: a search stores the dismissed flag', stored == 'used', stored)
    page.reload()
    wait_ready(page)
    check('visit hint: stays hidden after reload once dismissed by a search', page.evaluate("document.querySelector('#visithint').hidden") is True and page.evaluate("localStorage.getItem('sky.visithint')") == 'used')
    check('visit hint: no console errors (search dismiss)', not errors, errors[:3])
    ctx.close()

    # arriving on a verse or a lit word does not show the hint, and does not spend the first visit
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html#John+3:16')
    wait_ready(page)
    page.wait_for_function('window.__sky.selected >= 0', timeout=15000)
    check('visit hint: hidden when a deep-linked verse is already open', page.evaluate("document.querySelector('#visithint').hidden") is True)
    check('visit hint: a deep link does not store the dismissed flag', page.evaluate("localStorage.getItem('sky.visithint')") is None)
    ctx.close()
    ctx, page, errors = new_page()
    page.goto('http://127.0.0.1:8765/index.html?word=light')
    wait_ready(page)
    check('visit hint: hidden when a shared word is already lit', page.evaluate("document.querySelector('#visithint').hidden") is True)
    check('visit hint: a word link does not store the dismissed flag', page.evaluate("localStorage.getItem('sky.visithint')") is None)
    check('visit hint: no console errors (deep link)', not errors, errors[:3])
    ctx.close()

    # the full opening plays with no skip (nothing marks it as played): the hint must still appear once the opening ends
    for name, w, h, opts in (
        ('1280', 1280, 800, {}),
        ('390', 390, 844, dict(device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)),
    ):
        ctx, page, errors = new_page(w, h, scripts=(), **opts)
        page.goto('http://127.0.0.1:8765/index.html')
        page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000)
        page.wait_for_function("document.body.dataset.titleFlight === 'done' && !document.querySelector('#loading')", timeout=60000)
        page.wait_for_timeout(1500)
        played = page.evaluate("sessionStorage.getItem('sky.opening')")
        check(f'visit hint ({name}): the full opening played (not skipped)', played == 'played', played)
        check(f'visit hint ({name}): shown after the full opening plays with no skip', shown(page), page.evaluate("localStorage.getItem('sky.visithint')"))
        check(f'visit hint ({name}): exact copy after the full opening', copy_of(page) == [LINE1, LINE2] if shown(page) else False)
        page.screenshot(path=os.path.join(shot_dir, f'hint-full-opening-{name}.png'))
        check(f'visit hint ({name}): no console errors (full opening)', not errors, errors[:3])
        ctx.close()

def run(page, errors):
    page.goto('http://127.0.0.1:8765/index.html')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=60000)
    page.wait_for_timeout(2500)
    return page.evaluate('window.__sky.stats')
try:
    with sync_playwright() as p:
        if os.environ.get('ROUND5_ONLY'):  # just the home screen app return checks
            round5(p); print('\nALL PASS' if not fails else f'\n{fails} FAILED'); srv.terminate(); sys.exit(1 if fails else 0)
        b = p.chromium.launch(executable_path=exe, headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        if os.environ.get('TITLE_HOME_ONLY'):
            title_home(b); print('\nALL PASS' if not fails else f'\n{fails} FAILED'); srv.terminate(); sys.exit(1 if fails else 0)
        if os.environ.get('CHAPTER_ONLY'):
            round6(b); print('\nALL PASS' if not fails else f'\n{fails} FAILED'); srv.terminate(); sys.exit(1 if fails else 0)
        if os.environ.get('VISITHINT_ONLY'):
            visithint(b); print('\nALL PASS' if not fails else f'\n{fails} FAILED'); srv.terminate(); sys.exit(1 if fails else 0)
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
        door = page.locator('#door')
        fl = page.locator('#credit .credit-line a[data-door]')
        if library_links(page):
            check('verse panel door carries the verse', hl.count() == 1 and hl.get_attribute('href') == want and hl.inner_text() == 'Return to the Library', hl.get_attribute('href') if hl.count() else None)
            check('header door visible and carries the verse', door.is_visible() and door.get_attribute('href') == want, door.get_attribute('href'))
            check('header door accessible name', door.get_attribute('aria-label') == 'Return to the Library, bringing John 3:16', door.get_attribute('aria-label'))
            check('footer Living Library door', fl.count() == 1 and fl.inner_text() == 'Living Library' and fl.get_attribute('href') == want, fl.count())
        else:
            check('header Library door is hidden', not door.is_visible())
            check('verse panel Library link is hidden', not page.locator('#halllink').is_visible())
            check('footer Living Library link is hidden', not page.locator('#credit .credit-lib').is_visible())
            check('hidden door still carries the verse', door.get_attribute('href') == want, door.get_attribute('href'))
            check('hidden door accessible name is still set', door.get_attribute('aria-label') == 'Return to the Library, bringing John 3:16', door.get_attribute('aria-label'))
        check('footer Scripture line', page.inner_text('#credit .credit-line').startswith('Scripture from the King James Bible (1769). Public domain.'), page.inner_text('#credit .credit-line'))
        check('footer copyright is © 2026 Michael McClanahan', '© 2026 Michael McClanahan (@tnvolman)' in page.inner_text('#credit') and 'Made by Michael McClanahan' not in page.inner_text('#credit'), page.inner_text('#credit'))
        check('credits on two lines (desktop)', page.evaluate(CREDIT_ROWS) == 2, page.evaluate(CREDIT_ROWS))
        check('credits: OpenBible.info and CC BY 4.0 links', page.evaluate(CREDIT_LINKS) == [["Tonight's verses", 'https://www.openbible.info/blog/2009/05/750-memory-verses-for-you/'], ['OpenBible.info', 'https://openbible.info/'], ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'], ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/']], page.evaluate(CREDIT_LINKS))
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
        if not library_links(page): check('Library door stays hidden at home', not page.locator('#door').is_visible())
        page.fill('#q', 'light'); page.press('#q', 'Enter'); page.wait_for_timeout(1500)
        lit = page.evaluate('window.__sky.lit')
        check('word search lights the matching stars', bool(lit) and lit['count'] == 414 and page.evaluate('window.__sky.litStars') == 414, lit and lit['count'])
        page.screenshot(path=os.path.join(ROOT, 'shots/word-light.png'))
        page.click('#wb-list'); page.wait_for_timeout(200)
        meta = page.inner_text('#results .meta'); check('word search lists matches', meta == '“light” shines in 414 verses · showing the first 80', meta)
        page.click('#wb-list')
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
        if library_links(page):
            check('mobile: header door visible, short label', md.is_visible() and md.inner_text().strip() == 'Library' and md.get_attribute('href').endswith('&verse=Psalm+23:1'), md.get_attribute('href'))
        else:
            check('mobile: header Library door is hidden', not md.is_visible())
            check('mobile: hidden door still carries the verse', md.get_attribute('href').endswith('&verse=Psalm+23:1'), md.get_attribute('href'))

        check('no console errors (mobile)', not errors, errors[:3])
        ctx.close()
        # round 1 review fixes at iPhone SE and iPhone 15 Pro (59 px top / 34 px bottom safe area)
        round1_phone(b, 'iPhone SE', 375, 667, 0, 0)
        round1_phone(b, 'iPhone 15 Pro', 393, 852, 59, 34)
        # round 2 review fixes
        round2(b)
        # round 4: Light up a word
        round4(b)
        # round 5: coming back from the Library on the home screen app
        round5(p)
        # round 6: Read full chapter
        round6(b)
        title_home(b)
        visithint(b)
        b.close()
finally:
    srv.terminate()
print('\nALL PASS' if not fails else f'\n{fails} FAILED'); sys.exit(1 if fails else 0)
