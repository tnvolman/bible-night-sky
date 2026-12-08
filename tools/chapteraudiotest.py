"""Headless proof for the recorded audio controls (local preview only).
Run from the repo root:  python3 tools/chapteraudiotest.py
Serves the site on 127.0.0.1:18788 and checks, on desktop and mobile:
  - the verse panel plays only the open verse (Psalm 23:1, John 3:16) and stops at the verse end;
  - pressing play after the verse end starts the verse over;
  - the progress slider seeks by keyboard, by tap/click and by drag (touch on mobile);
  - the chapter sheet ("Read full chapter") still plays the whole chapter;
  - if the verse timings cannot be loaded, the verse panel plays the chapter and its labels say "chapter audio";
  - no console errors and no "KJV" on the page.
Screenshots go to $BNS_SHOTS (default: a folder in the system temp dir)."""
import glob, json, os, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.environ.get('BNS_SHOTS') or os.path.join(tempfile.gettempdir(), 'bns-audio-shots')
PORT = 18788
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
exe = (glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome')) or [None])[0]
fails = 0
def check(name, ok, info=''):
    global fails
    print(('PASS' if ok else 'FAIL') + '  ' + name + (f'  ({info})' if info != '' else '')); fails += 0 if ok else 1

PANEL = '#panel [data-caudio]'
CHAPTER = '#chapter [data-caudio]'
LEAD = 0.05
timings = lambda slug: json.load(open(os.path.join(ROOT, 'timings', f'{slug}.json')))

STATE = """(sel) => { const a = document.querySelector('#chapteraudio');
  const c = document.querySelector(sel);
  const vis = (s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0; };
  const seek = c && c.querySelector('.caudio-seek');
  return { paused: a.paused, ended: a.ended, t: a.currentTime, dur: a.duration, src: a.getAttribute('src'), preload: a.getAttribute('preload'),
           visible: vis(sel), playing: !!c && c.classList.contains('is-playing'),
           slider: seek ? +seek.value : null, sliderType: seek ? seek.type : null,
           time: c ? c.querySelector('.caudio-time').textContent : null,
           label: c ? c.querySelector('.caudio-btn').getAttribute('aria-label') : null,
           seekLabel: seek ? seek.getAttribute('aria-label') : null, valuetext: seek ? seek.getAttribute('aria-valuetext') : null,
           muted: a.muted, volume: a.volume, crossorigin: a.getAttribute('crossorigin') }; }"""

def st(page, sel=PANEL):
    return page.evaluate(STATE, sel)

def open_ref(page, ref):
    page.fill('#q', ref)
    page.press('#q', 'Enter')
    page.wait_for_selector('#panel:not([hidden])', timeout=20000)
    page.wait_for_selector(PANEL + ':not([hidden])', timeout=20000)
    page.wait_for_timeout(700)  # let the book timings arrive

def new_page(b, viewport, mobile, block_timings=False):
    kw = dict(viewport=viewport)
    if mobile:
        kw.update(device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx = b.new_context(**kw)
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("(() => { window.__audioContexts = 0; for (const n of ['AudioContext', 'webkitAudioContext']) { const C = window[n]; if (!C) continue; const W = function (...a) { window.__audioContexts++; return new C(...a); }; W.prototype = C.prototype; window[n] = W; } })()")
    if block_timings:
        page.route('**/timings/*.json', lambda r: r.abort())
    page.goto(f'http://127.0.0.1:{PORT}/index.html')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=90000)
    page.mouse.click(viewport['width'] / 2, viewport['height'] * 0.8)  # skip the opening
    page.wait_for_timeout(800)
    return ctx, page, errors

def press(page, sel, mobile):
    (page.tap if mobile else page.click)(sel + ' .caudio-btn')

def wait_paused(page, timeout=15000):
    page.wait_for_function("document.querySelector('#chapteraudio').paused", timeout=timeout)

def verse_case(b, name, viewport, mobile, ref, slug, ch, vi):
    ctx, page, errors = new_page(b, viewport, mobile)
    v_start, v_end = timings(slug)[f'{slug}/{ch}'][vi]
    open_ref(page, ref)
    s = st(page)
    check(f'{name} {ref}: verse panel shows the audio control', s['visible'], s['label'])
    check(f'{name} {ref}: audio element is preload="none" and has no src before play', s['preload'] == 'none' and not s['src'], s['src'])
    check(f'{name} {ref}: control is labelled as verse audio', s['label'] == f'Play verse audio, {ref}', s['label'])
    check(f'{name} {ref}: progress is a range input with an aria label', s['sliderType'] == 'range' and s['seekLabel'] == 'Verse audio position', s['seekLabel'])
    press(page, PANEL, mobile)
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 0.3", timeout=30000)
    s = st(page)
    check(f'{name} {ref}: playback starts at the verse start (50 ms lead)', abs(s['t'] - max(0, v_start - LEAD)) < 0.6, f't={s["t"]:.2f}, verse start {v_start}')
    check(f'{name} {ref}: src is the R2 chapter file', s['src'] == f'https://pub-2d86c4864dfd41f5b479c7cbc1df5cd4.r2.dev/books/{slug}/{ch}.m4a', s['src'])
    wait_paused(page, 30000)
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: stops at the verse end, not the chapter end', abs(s['t'] - v_end) < 0.15 and s['t'] < s['dur'] - 1,
          f'stopped at {s["t"]:.2f}s, verse end {v_end}, chapter {s["dur"]:.2f}s')
    check(f'{name} {ref}: slider is at the end and the button offers play again', s['slider'] == 1000 and not s['playing'] and s['label'].startswith('Play'), f'slider {s["slider"]}, {s["label"]}')
    check(f'{name} {ref}: after the stop: not muted, volume 1, plain <audio> (no crossorigin), no AudioContext made',
          not s['muted'] and s['volume'] == 1 and s['crossorigin'] is None and page.evaluate('window.__audioContexts') == 0,
          f'muted {s["muted"]}, volume {s["volume"]}, crossorigin {s["crossorigin"]}, AudioContexts {page.evaluate("window.__audioContexts")}')
    page.screenshot(path=f'{SHOTS}/{name}-{slug}{ch}-{vi+1}-verse-end.png')

    # restart after the end
    press(page, PANEL, mobile)
    page.wait_for_timeout(800)
    s = st(page)
    check(f'{name} {ref}: pressing play after the end starts the verse over', not s['paused'] and s['t'] < v_start + 1.5 and s['t'] >= v_start - LEAD - 0.1, f't={s["t"]:.2f}')
    page.wait_for_timeout(600)
    s = st(page)
    check(f'{name} {ref}: while the replay plays: not muted, volume 1, no AudioContext made', not s['paused'] and not s['muted'] and s['volume'] == 1 and page.evaluate('window.__audioContexts') == 0,
          f'paused {s["paused"]}, muted {s["muted"]}, volume {s["volume"]}, AudioContexts {page.evaluate("window.__audioContexts")}')
    wait_paused(page, 30000)
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: the replay stops at the verse end, not muted, volume 1', abs(s['t'] - v_end) < 0.15 and not s['muted'] and s['volume'] == 1,
          f'stopped at {s["t"]:.2f}s, verse end {v_end}, muted {s["muted"]}, volume {s["volume"]}')
    check(f'{name} {ref}: slider shows the end after the replay', s['slider'] == 1000, s['slider'])

    # keyboard seek: Home, then arrows, then End
    page.focus(PANEL + ' .caudio-seek')
    page.keyboard.press('Home')
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: Home on the slider goes to the verse start', s['slider'] == 0 and abs(s['t'] - max(0, v_start - LEAD)) < 0.1, f'slider {s["slider"]}, t={s["t"]:.2f}')
    span_len = v_end - max(0, v_start - LEAD)
    step = 1 if span_len < 10 else 5
    t_before = st(page)['t']
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: ArrowRight steps {step} s (verse span {span_len:.1f} s)', abs((s['t'] - t_before) - step) < 0.15, f'{t_before:.2f} -> {s["t"]:.2f}')
    t_before = s['t']
    page.keyboard.press('ArrowLeft')
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: ArrowLeft steps back {step} s', abs((t_before - s['t']) - step) < 0.15, f'{t_before:.2f} -> {s["t"]:.2f}')
    page.keyboard.press('Home')
    page.wait_for_timeout(200)
    t_before = st(page)['t']
    page.keyboard.press('PageUp')
    page.wait_for_timeout(300)
    s = st(page)
    moved = s['t'] - t_before
    check(f'{name} {ref}: PageUp steps 15 s (or to the verse end)', abs(moved - min(15, v_end - t_before)) < 0.15, f'{t_before:.2f} -> {s["t"]:.2f}')
    page.keyboard.press('PageDown')
    page.wait_for_timeout(300)
    s = st(page)
    check(f'{name} {ref}: PageDown steps back', s['t'] < v_end - 0.05 and abs(s['t'] - t_before) < 0.15, f'-> {s["t"]:.2f}')

    # touch area and focus ring on the slider
    h = page.evaluate("document.querySelector('#panel .caudio-seek').getBoundingClientRect().height")
    if mobile:
        check(f'{name} {ref}: phone slider touch area is at least 44 px tall', h >= 44, f'{h:.0f} px')
    line = page.evaluate("""() => { const cs = getComputedStyle(document.querySelector('.caudio-seek'));
        const h = (sel) => { for (const r of document.styleSheets) { try { for (const q of r.cssRules) if (q.selectorText === sel) return q.style.height; } catch {} } return null; };
        return h('.caudio-seek::-webkit-slider-runnable-track') + ' / ' + h('.caudio-seek::-moz-range-track'); }""")
    check(f'{name} {ref}: the visible line stays thin (3 px)', line.startswith('3px'), line)
    RING = "(() => { const e = document.querySelector('#panel .caudio-seek'); return getComputedStyle(e).outlineStyle + ' ' + getComputedStyle(e).outlineWidth; })()"
    page.evaluate("document.activeElement && document.activeElement.blur()")
    page.keyboard.press('Tab')
    page.evaluate("document.querySelector('#panel .caudio-seek').focus()")
    page.keyboard.press('Shift')  # a key press marks focus as keyboard focus in Chromium
    kbd = page.evaluate(RING)
    bx = page.locator(PANEL + ' .caudio-seek').bounding_box()
    if mobile:
        page.touchscreen.tap(bx['x'] + bx['width'] * 0.5, bx['y'] + bx['height'] / 2)
    else:
        page.mouse.click(bx['x'] + bx['width'] * 0.5, bx['y'] + bx['height'] / 2)
    page.wait_for_timeout(200)
    ptr = page.evaluate(RING)
    check(f'{name} {ref}: focus ring shows for keyboard focus', kbd.startswith('solid'), kbd)
    check(f'{name} {ref}: no focus ring after a {"tap" if mobile else "click"}', ptr.startswith('none'), ptr)

    # tap / click on the slider at 50%
    box = page.locator(PANEL + ' .caudio-seek').bounding_box()
    span_start, span_end = max(0, v_start - LEAD), v_end
    x50 = box['x'] + box['width'] * 0.5
    ymid = box['y'] + box['height'] / 2
    if mobile:
        page.touchscreen.tap(x50, ymid)
    else:
        page.mouse.click(x50, ymid)
    page.wait_for_timeout(400)
    s = st(page)
    want = span_start + 0.5 * (span_end - span_start)
    check(f'{name} {ref}: {"tap" if mobile else "click"} on the slider seeks to the middle of the verse', abs(s['slider'] - 500) < 80 and abs(s['t'] - want) < 0.6,
          f'slider {s["slider"]}, t={s["t"]:.2f}, expected {want:.2f}')

    # drag from 20% to 75%
    x0 = box['x'] + box['width'] * 0.2
    x1 = box['x'] + box['width'] * 0.75
    if mobile:
        cdp = ctx.new_cdp_session(page)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': ymid}]})
        for i in range(1, 9):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / 8, 'y': ymid}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    else:
        page.mouse.move(x0, ymid)
        page.mouse.down()
        page.mouse.move(x1, ymid, steps=8)
        page.mouse.up()
    page.wait_for_timeout(400)
    s = st(page)
    want = span_start + 0.75 * (span_end - span_start)
    check(f'{name} {ref}: {"touch " if mobile else ""}drag on the slider seeks', abs(s['slider'] - 750) < 80 and abs(s['t'] - want) < 0.6,
          f'slider {s["slider"]}, t={s["t"]:.2f}, expected {want:.2f}')
    check(f'{name} {ref}: time shows position within the verse', '/' in (s['time'] or '') and s['time'].split('/')[1].strip() <= '0:20', s['time'])
    page.screenshot(path=f'{SHOTS}/{name}-{slug}{ch}-{vi+1}-verse-slider.png')

    # setting the range directly (as a script or assistive tech would)
    page.eval_on_selector(PANEL + ' .caudio-seek', """(el) => { el.value = '250'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }""")
    page.wait_for_timeout(400)
    s = st(page)
    want = span_start + 0.25 * (span_end - span_start)
    check(f'{name} {ref}: setting the range value seeks', abs(s['t'] - want) < 0.3, f't={s["t"]:.2f}, expected {want:.2f}')

    body = page.inner_text('body')
    check(f'{name} {ref}: no "KJV" on the page', 'KJV' not in body)
    check(f'{name} {ref}: no console errors', not errors, ' | '.join(errors)[:300])
    ctx.close()

def chapter_case(b, name, viewport, mobile):
    ctx, page, errors = new_page(b, viewport, mobile)
    open_ref(page, 'John 3:16')
    page.click('#chapterbtn')
    page.wait_for_selector('#chapter:not([hidden])', timeout=10000)
    page.wait_for_selector(CHAPTER + ':not([hidden])', timeout=20000)
    s = st(page, CHAPTER)
    check(f'{name}: chapter sheet control is labelled as chapter audio', s['label'] == 'Play chapter audio, John 3', s['label'])
    press(page, CHAPTER, mobile)
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 0.3", timeout=30000)
    page.wait_for_timeout(2000)
    s = st(page, CHAPTER)
    v_end = timings('john')['john/3'][15][1]
    check(f'{name}: chapter sheet starts at the beginning of the chapter', s['t'] < 4, f't={s["t"]:.2f}')
    page.wait_for_timeout(max(0, (v_end + 3) * 1000 - s['t'] * 1000))
    s = st(page, CHAPTER)
    check(f'{name}: chapter sheet keeps playing past the end of verse 16', not s['paused'] and s['t'] > v_end + 1, f't={s["t"]:.2f}, verse 16 ends {v_end}')
    check(f'{name}: chapter sheet slider and time cover the whole chapter', s['time'].endswith(f'{int(s["dur"] // 60)}:{int(s["dur"] % 60):02d}'), f'{s["time"]} dur {s["dur"]:.1f}')
    page.screenshot(path=f'{SHOTS}/{name}-john3-chapter-playing.png')
    check(f'{name}: chapter sheet: no console errors', not errors, ' | '.join(errors)[:300])
    ctx.close()

def switch_case(b, name, viewport, mobile, how):
    """A verse is playing; opening the chapter sheet (how='open') or pressing its play (how='press') continues as the chapter."""
    ctx, page, errors = new_page(b, viewport, mobile)
    vt = timings('john')['john/3']
    v_end = vt[15][1]
    open_ref(page, 'John 3:16')
    press(page, PANEL, mobile)
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 98.5", timeout=30000)
    if how == 'open':
        (page.tap if mobile else page.click)('#chapterbtn')
    else:
        page.evaluate("document.querySelector('#chapter').hidden = false")  # sheet already open, verse still playing
        press(page, CHAPTER, mobile)
    page.wait_for_selector('#chapter:not([hidden])', timeout=10000)
    t_switch = st(page, CHAPTER)['t']
    page.wait_for_timeout(int((v_end + 3 - t_switch) * 1000) + 500)
    s = st(page, CHAPTER)
    label = 'opening the chapter sheet' if how == 'open' else 'pressing the chapter sheet play button'
    check(f'{name}: {label} while verse 16 plays: keeps playing past the verse end (chapter mode)', not s['paused'] and s['t'] > v_end + 1,
          f't={s["t"]:.2f}, verse 16 ends {v_end}')
    check(f'{name}: {label}: sheet button shows pause and the sheet time covers the whole chapter',
          s['label'].startswith('Pause chapter audio') and s['time'].endswith(f'{int(s["dur"] // 60)}:{int(s["dur"] % 60):02d}'), f'{s["label"]} | {s["time"]}')
    check(f'{name}: {label}: no console errors', not errors, ' | '.join(errors)[:300])
    page.screenshot(path=f'{SHOTS}/{name}-switch-{how}.png')
    ctx.close()

def long_verse_case(b, name, viewport, mobile):
    """Esther 8:9 is about 31 s long, so the arrow keys should step 5 s."""
    ctx, page, errors = new_page(b, viewport, mobile)
    v_start, v_end = timings('esther')['esther/8'][8]
    open_ref(page, 'Esther 8:9')
    press(page, PANEL, mobile)  # load the audio
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 1", timeout=30000)  # playback really started at the verse
    press(page, PANEL, mobile)  # pause
    page.focus(PANEL + ' .caudio-seek')
    page.keyboard.press('Home')
    try:
        page.wait_for_function(f"Math.abs(document.querySelector('#chapteraudio').currentTime - {max(0, v_start - LEAD)}) < 0.3", timeout=8000)
    except Exception:
        pass
    t0 = st(page)['t']
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(300)
    t1 = st(page)['t']
    check(f'{name}: Esther 8:9 ({v_end - v_start:.0f} s verse): ArrowRight steps 5 s', abs((t1 - t0) - 5) < 0.15, f'{t0:.2f} -> {t1:.2f}')
    page.keyboard.press('PageUp')
    page.wait_for_timeout(300)
    t2 = st(page)['t']
    check(f'{name}: Esther 8:9: PageUp steps 15 s', abs((t2 - t1) - 15) < 0.15, f'{t1:.2f} -> {t2:.2f}')
    page.keyboard.press('PageDown')
    page.wait_for_timeout(300)
    t3 = st(page)['t']
    check(f'{name}: Esther 8:9: PageDown steps back 15 s', abs((t2 - t3) - 15) < 0.15, f'{t2:.2f} -> {t3:.2f}')
    check(f'{name}: Esther 8:9: no console errors', not errors, ' | '.join(errors)[:300])
    ctx.close()

def fallback_case(b, name, viewport, mobile):
    ctx, page, errors = new_page(b, viewport, mobile, block_timings=True)
    open_ref(page, 'Psalm 23:1')
    page.wait_for_timeout(800)
    s = st(page)
    check(f'{name}: timings blocked: verse panel labels itself chapter audio', s['label'] == 'Play chapter audio, Psalm 23' and s['seekLabel'] == 'Chapter audio position', f'{s["label"]} / {s["seekLabel"]}')
    press(page, PANEL, mobile)
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 0.3", timeout=30000)
    v_end = timings('psalms')['psalms/23'][0][1]
    page.wait_for_timeout(int((v_end + 2.5) * 1000))
    s = st(page)
    check(f'{name}: timings blocked: verse panel plays on past the verse end (whole chapter)', not s['paused'] and s['t'] > v_end + 1, f't={s["t"]:.2f}, verse end {v_end}')
    unexpected = [e for e in errors if 'ERR_FAILED' not in e]  # the blocked timings request itself is logged by the browser
    check(f'{name}: timings blocked: no unexpected console errors', not unexpected, ' | '.join(unexpected)[:300])
    ctx.close()

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=exe, args=['--autoplay-policy=no-user-gesture-required'])
        for name, vp, mobile in [('desktop', {'width': 1280, 'height': 800}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
            verse_case(b, name, vp, mobile, 'Psalm 23:1', 'psalms', 23, 0)
            verse_case(b, name, vp, mobile, 'John 3:16', 'john', 3, 15)
            chapter_case(b, name, vp, mobile)
            fallback_case(b, name, vp, mobile)
            switch_case(b, name, vp, mobile, 'open')
            switch_case(b, name, vp, mobile, 'press')
            long_verse_case(b, name, vp, mobile)
        b.close()
finally:
    srv.terminate()
print(f'\n{fails} FAILED' if fails else '\nall passed')
sys.exit(1 if fails else 0)
