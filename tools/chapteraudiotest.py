"""Headless proof for the recorded chapter audio control (local preview only).
Run from the repo root:  python3 tools/chapteraudiotest.py
Serves the site on 127.0.0.1:8788, opens Psalm 23 and John 3, presses the chapter audio play button,
and checks that the native <audio> currentTime advances with no console errors. Saves desktop and mobile shots."""
import glob, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = '/workspace/bns-chapter-audio-shots'
PORT = 8788
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
exe = (glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome')) or [None])[0]
fails = 0
def check(name, ok, info=''):
    global fails
    print(('PASS' if ok else 'FAIL') + '  ' + name + (f'  ({info})' if info != '' else '')); fails += 0 if ok else 1

STATE = """() => { const a = document.querySelector('#chapteraudio');
  const vis = (sel) => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getClientRects().length > 0; };
  const playingCls = (sel) => { const e = document.querySelector(sel); return !!e && e.classList.contains('is-playing'); };
  const fill = (sel) => { const e = document.querySelector(sel + ' .caudio-fill'); return e ? e.style.width : null; };
  return { paused: a.paused, t: a.currentTime, dur: a.duration, src: a.getAttribute('src'), preload: a.getAttribute('preload'),
           panelVisible: vis('#panel [data-caudio]'), chapterVisible: vis('#chapter [data-caudio]'),
           panelPlaying: playingCls('#panel [data-caudio]'), chapterPlaying: playingCls('#chapter [data-caudio]'),
           panelFill: fill('#panel [data-caudio]'), chapterFill: fill('#chapter [data-caudio]'),
           panelLabel: document.querySelector('#panel .caudio-btn')?.getAttribute('aria-label'),
           chapterLabel: document.querySelector('#chapter .caudio-btn')?.getAttribute('aria-label') }; }"""

def open_ref(page, ref):
    page.fill('#q', ref)
    page.press('#q', 'Enter')
    page.wait_for_selector('#panel:not([hidden])', timeout=20000)

def run(b, name, viewport, mobile):
    kw = dict(viewport=viewport)
    if mobile:
        kw.update(device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx = b.new_context(**kw)
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{PORT}/index.html')
    page.wait_for_function('window.__sky && window.__sky.ready', timeout=90000)
    page.mouse.click(viewport['width'] / 2, viewport['height'] * 0.8)  # skip the opening
    page.wait_for_timeout(800)

    # Psalm 23 in the verse panel
    open_ref(page, 'Psalm 23:1')
    page.wait_for_function("!document.querySelector('#panel [data-caudio]').hidden", timeout=20000)
    s = page.evaluate(STATE)
    check(f'{name}: Psalm 23 panel shows the chapter audio control', s['panelVisible'], s['panelLabel'])
    check(f'{name}: audio element is preload="none" and has no src before play', s['preload'] == 'none' and not s['src'], s['src'])
    page.screenshot(path=f'{SHOTS}/{name}-psalm23-panel-before.png')
    page.click('#panel .caudio-btn')
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 0.5", timeout=30000)
    t1 = page.evaluate(STATE)['t']
    page.wait_for_timeout(2500)
    s = page.evaluate(STATE)
    check(f'{name}: Psalm 23 audio currentTime advances', s['t'] > t1 and not s['paused'], f'{t1:.2f}s -> {s["t"]:.2f}s')
    check(f'{name}: Psalm 23 src is the R2 chapter file', s['src'] == 'https://pub-2d86c4864dfd41f5b479c7cbc1df5cd4.r2.dev/books/psalms/23.m4a', s['src'])
    check(f'{name}: panel control shows playing and progress', s['panelPlaying'] and s['panelFill'] not in (None, '', '0%'), f'fill {s["panelFill"]}')
    page.screenshot(path=f'{SHOTS}/{name}-psalm23-panel-playing.png')

    # pause
    page.click('#panel .caudio-btn')
    page.wait_for_timeout(400)
    s = page.evaluate(STATE)
    check(f'{name}: pressing again pauses', s['paused'] and not s['panelPlaying'], s['panelLabel'])

    # John 3 in the full chapter view
    open_ref(page, 'John 3:16')
    page.wait_for_timeout(300)
    s = page.evaluate(STATE)
    check(f'{name}: changing chapter stops the old audio', s['paused'] and s['t'] == 0, f'paused={s["paused"]} t={s["t"]}')
    page.click('#chapterbtn')
    page.wait_for_selector('#chapter:not([hidden])', timeout=10000)
    page.wait_for_function("!document.querySelector('#chapter [data-caudio]').hidden", timeout=20000)
    page.screenshot(path=f'{SHOTS}/{name}-john3-chapter-before.png')
    page.click('#chapter [data-caudio] .caudio-btn')
    page.wait_for_function("document.querySelector('#chapteraudio').currentTime > 0.5", timeout=30000)
    t1 = page.evaluate(STATE)['t']
    page.wait_for_timeout(2500)
    s = page.evaluate(STATE)
    check(f'{name}: John 3 chapter audio currentTime advances', s['t'] > t1 and not s['paused'], f'{t1:.2f}s -> {s["t"]:.2f}s')
    check(f'{name}: John 3 src is the R2 chapter file', s['src'] == 'https://pub-2d86c4864dfd41f5b479c7cbc1df5cd4.r2.dev/books/john/3.m4a', s['src'])
    check(f'{name}: chapter-sheet control shows playing and progress', s['chapterPlaying'] and s['panelPlaying'], f'fill {s["chapterFill"]}')
    page.screenshot(path=f'{SHOTS}/{name}-john3-chapter-playing.png')

    body = page.inner_text('body')
    check(f'{name}: no "KJV" on the page', 'KJV' not in body)
    check(f'{name}: no console errors', not errors, ' | '.join(errors)[:300])
    ctx.close()

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=exe, args=['--autoplay-policy=no-user-gesture-required'])
        run(b, 'desktop', {'width': 1280, 'height': 800}, False)
        run(b, 'mobile', {'width': 390, 'height': 844}, True)
        b.close()
finally:
    srv.terminate()
print(f'\n{fails} FAILED' if fails else '\nall passed')
sys.exit(1 if fails else 0)
