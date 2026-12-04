// Unit tests for tonight's verse. Run: node tools/nighttest.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { citeRef, dateHash, localDateKey, verseOfTheNight } from '../night.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { books } = JSON.parse(readFileSync(join(root, 'data/books.json'), 'utf8'));
const N = books.reduce((s, b) => s + b.chapters.reduce((a, n) => a + n, 0), 0);

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

check('the sky has 31,102 verses', N === 31102, N);
check('localDateKey pads the month and day', localDateKey(new Date(2026, 0, 5, 9, 0, 0)) === '2026-01-05');
check('midnight and late evening on the same local day share a key', localDateKey(new Date(2026, 11, 3, 0, 0, 0)) === '2026-12-03' && localDateKey(new Date(2026, 11, 3, 23, 59, 59)) === '2026-12-03');
check('the next local morning is a new key', localDateKey(new Date(2026, 11, 4, 0, 0, 0)) === '2026-12-04');
check('an invalid date is empty', localDateKey(new Date(NaN)) === '' && localDateKey(null) === '');

const a = verseOfTheNight('2026-12-03', N);
const b = verseOfTheNight('2026-12-03', N);
check('the same date always picks the same verse', a === b && a === 10450, a);
check('that verse sits inside the sky', a >= 0 && a < N, a);
check('a later date picks a different verse', verseOfTheNight('2026-12-04', N) === 27911, verseOfTheNight('2026-12-04', N));
check('the hash is stable', dateHash('tonight:2026-12-03') === 3550956892);

const uniq = new Set();
for (let d = 1; d <= 28; d++) uniq.add(verseOfTheNight(`2026-02-${String(d).padStart(2, '0')}`, N));
check('a month of nights is not the same star over and over', uniq.size >= 26, uniq.size);

check('a bad date key is ignored', verseOfTheNight('', N) === -1 && verseOfTheNight('12/03/2026', N) === -1 && verseOfTheNight('2026-12-3', N) === -1);
check('a bad verse count is ignored', verseOfTheNight('2026-12-03', 0) === -1 && verseOfTheNight('2026-12-03', -1) === -1 && verseOfTheNight('2026-12-03', 3.5) === -1);

check('the citation is on one line in the form "— Psalm 8:3"', citeRef('Psalm 8:3') === '— Psalm 8:3' && !citeRef('Psalm 8:3').includes('\n'));
check('the citation trims spaces and keeps a full book name', citeRef('  Song of Solomon 2:4  ') === '— Song of Solomon 2:4');
check('an empty citation stays empty', citeRef('') === '' && citeRef('   ') === '' && citeRef(null) === '');

const src = readFileSync(join(root, 'night.js'), 'utf8');
check('no "KJV" in the helpers', !src.includes('KJV') && !citeRef('Psalm 8:3').includes('KJV'));

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
