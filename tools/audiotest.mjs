// Unit tests for the recorded chapter audio helpers. Run: node tools/audiotest.mjs
import { readFileSync } from 'node:fs';
import { AUDIO_BASE, bookSlug, chapterKey, chapterUrl, hasChapter, progressOf, clockText } from '../audio.js';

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
check('audio element uses preload="none"', /<audio id="chapteraudio" preload="none">/.test(html));
check('two centered controls (verse panel and chapter sheet)', (html.match(/data-caudio/g) || []).length === 2);

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
