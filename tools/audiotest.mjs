// Unit tests for the recorded chapter audio helpers. Run: node tools/audiotest.mjs
import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { AUDIO_BASE, bookSlug, chapterKey, chapterUrl, hasChapter, progressOf, clockText, timingsUrl, verseTiming, versePlayStart, spanFor, offsetInSpan, playFrom, sliderValue, sliderTime, keyStepSeconds, FADE_SECONDS, STOP_MARGIN, IOS_STOP_MARGIN, isIOS, stopMargin, verseStopPoint, msUntil } from '../audio.js';

let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (info !== '' ? `  (${info})` : '')); if (!ok) fails++; };

check('slug for Psalms', bookSlug('Psalms') === 'psalms');
check('slug for 1 Samuel', bookSlug('1 Samuel') === '1-samuel');
check('slug for Song of Solomon', bookSlug('Song of Solomon') === 'song-of-solomon');
check('chapter key', chapterKey('John', 3) === 'john/3');
check('public base is the r2.dev bucket', AUDIO_BASE === 'https://pub-2d86c4864dfd41f5b479c7cbc1df5cd4.r2.dev');
check('chapter url', chapterUrl('psalms/23') === `${AUDIO_BASE}/books/psalms/23.m4a`);

const books = JSON.parse(readFileSync(new URL('../data/books.json', import.meta.url))).books;
const slugs = books.map((b) => bookSlug(b.name));
check('66 distinct book slugs', slugs.length === 66 && new Set(slugs).size === 66);

let manifest = null;
try { manifest = await (await fetch(`${AUDIO_BASE}/manifest.json`)).json(); } catch (e) { console.log('INFO  manifest fetch failed: ' + e); }
if (manifest) {
  const keys = Object.keys(manifest.chapters || {});
  check('manifest lists 1,189 chapters', keys.length === 1189, keys.length);
  const want = [];
  for (const b of books) for (let c = 1; c <= b.chapters.length; c++) want.push(chapterKey(b.name, c));
  const missing = want.filter((k) => !hasChapter(manifest, k));
  check('every Bible chapter is in the manifest', missing.length === 0, missing.slice(0, 5).join(', '));
  check('Psalm 23 and John 3 are present', hasChapter(manifest, 'psalms/23') && hasChapter(manifest, 'john/3'));
}
check('missing chapter is not reported present', !hasChapter({ chapters: { 'psalms/23': {} } }, 'john/3'));
check('no manifest means hidden', !hasChapter(null, 'psalms/23'));

check('progress 0 at start', progressOf(0, 100) === 0);
check('progress half', progressOf(50, 100) === 0.5);
check('progress clamps', progressOf(150, 100) === 1 && progressOf(5, 0) === 0 && progressOf(1, NaN) === 0);
check('clock', clockText(75) === '1:15' && clockText(0) === '0:00' && clockText(605) === '10:05');

const src = readFileSync(new URL('../audio.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
check('no "KJV" in audio.js or index.html', !src.includes('KJV') && !html.includes('KJV'));
check('audio element uses preload="none"', /<audio id="chapteraudio" preload="none"[ >]/.test(html));
check('audio element is crossorigin="anonymous" so the Web Audio fade can read the R2 file', /<audio id="chapteraudio"[^>]* crossorigin="anonymous"/.test(html));
check('two centered controls (verse panel and chapter sheet)', (html.match(/data-caudio/g) || []).length === 2);

// ---------- verse timings ----------
check('timings url', timingsUrl('Psalms') === 'timings/psalms.json' && timingsUrl('1 Samuel') === 'timings/1-samuel.json');
const files = readdirSync(new URL('../timings/', import.meta.url)).filter((f) => f.endsWith('.json'));
check('66 timing files, one per book', files.length === 66 && slugs.every((s) => files.includes(`${s}.json`)), files.length);
let chapters = 0, verses = 0, badTiming = [];
for (const b of books) {
  const slug = bookSlug(b.name);
  const data = JSON.parse(readFileSync(new URL(`../timings/${slug}.json`, import.meta.url)));
  for (let c = 1; c <= b.chapters.length; c++) {
    chapters++;
    const key = chapterKey(b.name, c);
    const list = data[key];
    if (!Array.isArray(list) || list.length !== b.chapters[c - 1]) { badTiming.push(`${key} count`); continue; }
    let prevEnd = 0;
    list.forEach((pair, i) => {
      verses++;
      const v = verseTiming(data, key, i);
      if (!v) badTiming.push(`${key}:${i + 1}`);
      else if (v[0] < prevEnd - 0.001) badTiming.push(`${key}:${i + 1} overlaps`);
      if (v) prevEnd = v[1];
    });
  }
}
check('timings cover all 1,189 chapters', chapters === 1189, chapters);
check('timings cover all 31,102 verses, valid and in order', verses === 31102 && badTiming.length === 0, `${verses} verses; ${badTiming.slice(0, 4).join(', ')}`);
const psalms = JSON.parse(readFileSync(new URL('../timings/psalms.json', import.meta.url)));
const p231 = verseTiming(psalms, 'psalms/23', 0);
check('Psalm 23:1 starts after the spoken heading', p231 && p231[0] > 1 && p231[0] < 2.5, JSON.stringify(p231));
check('verse index out of range is null', verseTiming(psalms, 'psalms/23', 6) === null && verseTiming(psalms, 'psalms/23', -1) === null);
check('unknown chapter is null', verseTiming(psalms, 'psalms/999', 0) === null && verseTiming(null, 'psalms/23', 0) === null);
check('malformed pair is null', verseTiming({ x: [[3, 2]] }, 'x', 0) === null && verseTiming({ x: [['a', 2]] }, 'x', 0) === null);
check('lead is 50 ms and never before 0', versePlayStart(1.58) === 1.58 - 0.05 && versePlayStart(0.02) === 0);

const span = spanFor('verse', [10, 14], 100);
check('verse span starts 50 ms early', span.start === 9.95 && span.end === 14);
const whole = spanFor('chapter', [10, 14], 100);
check('chapter span is the whole chapter', whole.start === 0 && whole.end === 100);
check('offset within span clamps', Math.abs(offsetInSpan(12, span) - 2.05) < 1e-9 && offsetInSpan(3, span) === 0 && Math.abs(offsetInSpan(20, span) - 4.05) < 1e-9);
check('play from the start when at the verse end', playFrom(14, span) === 9.95 && playFrom(14.2, span) === 9.95);
check('play from the start when the media ended', playFrom(12, span, true) === 9.95);
check('play resumes mid-verse', playFrom(12, span) === 12);
check('play from the start when before the verse', playFrom(2, span) === 9.95);
check('slider maps time to 0..1000', sliderValue(9.95, span) === 0 && sliderValue(11.975, span) === 500 && sliderValue(30, span) === 1000);
check('slider maps value back to time', Math.abs(sliderTime(500, span) - 11.975) < 1e-9 && sliderTime(-5, span) === 9.95 && sliderTime(2000, span) === 14);
check('slider on an empty span', sliderValue(3, { start: 0, end: 0 }) === 0);

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
check('dead voice/hint CSS removed', !/#voicebox|#voice\{|^\.hint\{/m.test(css));
check('first-visit hint CSS kept', css.includes('#visithint{'));
check('both controls use a range input', (html.match(/<input type="range" class="caudio-seek"/g) || []).length === 2);
check('no "KJV" in timings file names', !files.some((f) => f.includes('KJV')));

check('arrow step is 5 s, 1 s for spans under 10 s', keyStepSeconds(30) === 5 && keyStepSeconds(10) === 5 && keyStepSeconds(9.9) === 1 && keyStepSeconds(3.5) === 1);
check('focus ring is removed for pointer focus only', /\.caudio-seek\.pointer-focus:focus\{outline:none\}/.test(css) && /\.caudio-seek:focus-visible\{outline/.test(css));
check('phone slider touch area is at least 44 px', /@media \(max-width:640px\),\(pointer:coarse\)\{\.caudio-seek\{height:44px\}\}/.test(css));

// ---------- stopping a verse early, with a fade ----------
check('fade is 100 ms', FADE_SECONDS === 0.10);
check('stop margin is 40 ms, 120 ms on iOS without a fade', STOP_MARGIN === 0.04 && IOS_STOP_MARGIN === 0.12);
check('iPhone, iPad and iPadOS desktop mode are iOS', isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)
  && isIOS('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 'iPad', 5) && isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel', 5));
check('desktop Mac and Android are not iOS', !isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel', 0) && !isIOS('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5));
check('stop margin: 40 ms normally, 120 ms on iOS only when the sound cannot be faded',
  stopMargin(false, true) === 0.04 && stopMargin(false, false) === 0.04 && stopMargin(true, true) === 0.04 && stopMargin(true, false) === 0.12);
check('stop point is the verse end minus the margin, never before 0', verseStopPoint(4.84, 0.04) === 4.8 && verseStopPoint(0.02, 0.04) === 0);
check('ms until a target follows the media clock and the playback rate', msUntil(5, 4, 1) === 1000 && msUntil(5, 4, 2) === 500 && msUntil(4, 5, 1) === 0);

// Psalm 23:1 now ends where its speech ends (4.84 s), before verse 2 starts (5.095 s).
const p23 = JSON.parse(readFileSync(new URL('../timings/psalms.json', import.meta.url)))['psalms/23'];
check('a verse end can be earlier than the next verse start (Psalm 23:1 end 4.84, verse 2 start 5.095)',
  p23[0][1] === 4.84 && p23[1][0] === 5.095 && p23[0][1] < p23[1][0], JSON.stringify(p23.slice(0, 2)));
let gapEnds = 0, totalEnds = 0;
for (const f of files) {
  const data = JSON.parse(readFileSync(new URL(`../timings/${f}`, import.meta.url)));
  for (const list of Object.values(data)) for (let i = 0; i + 1 < list.length; i++) { totalEnds++; if (list[i][1] < list[i + 1][0] - 0.001) gapEnds++; }
}
check('most verse ends sit before the next verse starts (gap in the pause)', gapEnds / totalEnds > 0.9, `${gapEnds} of ${totalEnds}`);

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);

