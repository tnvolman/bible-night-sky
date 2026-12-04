// Unit tests for tonight's verse. Run: node tools/nighttest.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { citeRef, dateHash, localDateKey, tonightIndexes, verseOfTheNight } from '../night.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { books } = JSON.parse(readFileSync(join(root, 'data/books.json'), 'utf8'));
const tonight = JSON.parse(readFileSync(join(root, 'data/tonight.json'), 'utf8'));
const bookStart = [];
let N = 0;
books.forEach((b) => { bookStart.push(N); N += b.chapters.reduce((a, n) => a + n, 0); });

function parseRef(q) {
  const m = String(q).trim().match(/^((?:[1-3] )?[A-Za-z]+(?: [A-Za-z]+)*) (\d+):(\d+)$/);
  if (!m) return -1;
  const label = m[1], ch = +m[2], vs = +m[3];
  const name = label === 'Psalm' ? 'Psalms' : label;
  const b = books.findIndex((x) => x.name === name);
  if (b < 0 || ch < 1 || ch > books[b].chapters.length || vs < 1 || vs > books[b].chapters[ch - 1]) return -1;
  return bookStart[b] + books[b].chapters.slice(0, ch - 1).reduce((a, n) => a + n, 0) + vs - 1;
}

const list = tonightIndexes(tonight.verses, parseRef);
const refOf = (k) => {
  if (!Number.isInteger(k) || k < 0 || k >= N) return '';
  let i = 0;
  for (const b of books) {
    const n = b.chapters.reduce((a, c) => a + c, 0);
    if (k < i + n) {
      let c = k - i;
      for (let ch = 0; ch < b.chapters.length; ch++) {
        if (c < b.chapters[ch]) return `${b.name === 'Psalms' ? 'Psalm' : b.name} ${ch + 1}:${c + 1}`;
        c -= b.chapters[ch];
      }
    }
    i += n;
  }
  return '';
};

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

check('the list has 365 entries', tonight.verses.length === 365 && tonight.count === 365, tonight.verses.length);
check('the 365 entries are unique', new Set(tonight.verses).size === 365);
check('every entry resolves to a verse in the sky', list.length === 365 && list.every((k) => k >= 0 && k < N));
check('resolved indexes are unique', new Set(list).size === 365);

const src = tonight.source || {};
check('the source is OpenBible.info\'s 750 Memory Verses', src.credit === 'OpenBible.info' && /750 Memory Verses/.test(src.name || '') && /openbible\.info/.test(src.page || ''));
check('the source data URL and CC BY license are recorded', src.data === 'https://a.openbible.info/blog/2009-05-memory.txt' && /CC BY/.test(src.license || ''), src.license);
check('the first verses are well-known favorites', tonight.verses[0] === 'John 3:16' && tonight.verses[1] === 'Philippians 4:13' && tonight.verses.includes('Psalm 23:1'));
check('Psalms are stored as Psalm, not Psalms', tonight.verses.filter((r) => r.startsWith('Psalm')).every((r) => r.startsWith('Psalm ')) && !tonight.verses.some((r) => r.startsWith('Psalms')));
check('violent or harsh verses were skipped', (tonight.skipped || []).includes('Ezekiel 25:17') && !tonight.verses.includes('Ezekiel 25:17') && !tonight.verses.includes('Revelation 21:8'));

check('localDateKey pads the month and day', localDateKey(new Date(2026, 0, 5, 9, 0, 0)) === '2026-01-05');
check('midnight and late evening on the same local day share a key', localDateKey(new Date(2026, 11, 3, 0, 0, 0)) === '2026-12-03' && localDateKey(new Date(2026, 11, 3, 23, 59, 59)) === '2026-12-03');
check('the next local morning is a new key', localDateKey(new Date(2026, 11, 4, 0, 0, 0)) === '2026-12-04');
check('an invalid date is empty', localDateKey(new Date(NaN)) === '' && localDateKey(null) === '');

const a = verseOfTheNight('2026-12-03', list);
const b = verseOfTheNight('2026-12-03', list);
check('the same date always picks the same verse', a === b && a === 15893, a);
check('that pick comes from the loved-verses list', list.includes(a), refOf(a));
check('3 December 2026 is Psalm 118:24', refOf(a) === 'Psalm 118:24', citeRef(refOf(a)));
const later = verseOfTheNight('2026-12-04', list);
check('a later date picks a different verse from the list', later === 17095 && list.includes(later) && later !== a, refOf(later));
check('the hash is stable', dateHash('tonight:2026-12-03') === 3550956892);

const uniq = new Set();
for (let d = 1; d <= 28; d++) uniq.add(verseOfTheNight(`2026-02-${String(d).padStart(2, '0')}`, list));
check('a month of nights stays on the list and is not the same star over and over', uniq.size >= 20 && [...uniq].every((k) => list.includes(k)), uniq.size);

check('a bad date key is ignored', verseOfTheNight('', list) === -1 && verseOfTheNight('12/03/2026', list) === -1 && verseOfTheNight('2026-12-3', list) === -1);
check('an empty or invalid list is ignored', verseOfTheNight('2026-12-03', []) === -1 && verseOfTheNight('2026-12-03', null) === -1 && verseOfTheNight('2026-12-03', 365) === -1);

check('the citation is on one line in the form "— Psalm 8:3"', citeRef('Psalm 8:3') === '— Psalm 8:3' && !citeRef('Psalm 8:3').includes('\n'));
check('the citation trims spaces and keeps a full book name', citeRef('  Song of Solomon 2:4  ') === '— Song of Solomon 2:4');
check('an empty citation stays empty', citeRef('') === '' && citeRef('   ') === '' && citeRef(null) === '');

const nightSrc = readFileSync(join(root, 'night.js'), 'utf8');
const dataSrc = readFileSync(join(root, 'data/tonight.json'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8');
check('no "KJV" in the helpers or the verse list', !nightSrc.includes('KJV') && !dataSrc.includes('KJV') && !citeRef('Psalm 8:3').includes('KJV'));
check('the footer credits Tonight\'s verses to OpenBible.info under CC BY 3.0', html.includes("Tonight's verses") && html.includes('https://www.openbible.info/blog/2009/05/750-memory-verses-for-you/') && html.includes('https://creativecommons.org/licenses/by/3.0/') && html.includes('CC BY 3.0'));
check('the footer keeps the King James public-domain line', html.includes('Scripture from the King James Bible (1769). Public domain.'));
check('the footer credits the design and code as © 2026 Michael McClanahan (@tnvolman)', html.includes('© 2026 Michael McClanahan (@tnvolman)') && !html.includes('Made by Michael McClanahan'));

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
