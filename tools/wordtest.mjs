// Unit tests for Light up a word. Run: node tools/wordtest.mjs
import { readFileSync } from 'node:fs';
import { fold, normalizeWord, isLightable, findWord, nextHit, prevHit, hitIndex, perBook, markRanges, wordAt, wordParam, wordQuery } from '../words.js';
let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); if (!ok) fails++; };

const { books, text } = JSON.parse(readFileSync(new URL('../data/bible.json', import.meta.url)));
const index = text.map(fold);
const bookOf = new Uint8Array(text.length), start = [];
{ let i = 0; books.forEach((b, bi) => { start.push(i); for (const n of b.chapters) for (let v = 0; v < n; v++) bookOf[i++] = bi; }); }
const at = (b, c, v) => start[b] + books[b].chapters.slice(0, c - 1).reduce((a, n) => a + n, 0) + v - 1;

check('fold keeps the length', text.every((t) => fold(t).length === t.length));
check('fold straightens the apostrophe', fold('LORD’s') === "lord's");
check('normalize: case, apostrophes, spaces', normalizeWord("  Fear   NOT ") === 'fear not' && normalizeWord('Lord’s') === "lord's" && normalizeWord(null) === '');
for (const w of ['light', 'fear not', "lord's", 'well-pleasing']) check(`lightable: "${w}"`, isLightable(w));
for (const w of ['', 'a', '3', '<b>', 'x'.repeat(41), "''", 'light!']) check(`not lightable: ${JSON.stringify(w)}`, !isLightable(w));

const light = findWord(index, 'light');
const whole = text.filter((t) => /\blight\b/i.test(t)).length;
check('"light" lights every verse that contains it', light.length === index.filter((t) => t.includes('light')).length && light.length > 0, light.length);
check('part of a word counts: more than the whole word alone', light.length > whole, `${light.length} vs ${whole}`);
check('"light" lights "delight" (Psalm 1:2)', hitIndex(light, at(18, 1, 2)) >= 0 && /delight/.test(text[at(18, 1, 2)]));
check('"light" lights Genesis 1:3 first', light[0] === at(0, 1, 3), light[0]);
check('hits are in Bible order', light.every((k, i) => i === 0 || light[i - 1] < k));
check('"lord\'s" (straight) finds "LORD’s"', findWord(index, "lord's").length === text.filter((t) => /lord’s/i.test(t)).length && findWord(index, "lord's").length > 0);
check('a phrase: "fear not"', findWord(index, 'fear not').length === text.filter((t) => /fear not/i.test(t)).length);
check('nothing lit for a word that is not there', findWord(index, 'zzyzx').length === 0);
check('nothing lit for one letter', findWord(index, 'a').length === 0);

const lamp = findWord(index, 'lamp'), ps119 = at(18, 119, 105);
const after = nextHit(lamp, ps119), before = prevHit(lamp, ps119);
check('next lit verse after Psalm 119:105', after > ps119 && index[after].includes('lamp') && index.slice(ps119 + 1, after).every((t) => !t.includes('lamp')));
check('previous lit verse before Psalm 119:105', before < ps119 && index[before].includes('lamp') && index.slice(before + 1, ps119).every((t) => !t.includes('lamp')));
check('no next after the last, no previous before the first', nextHit(lamp, lamp[lamp.length - 1]) === -1 && prevHit(lamp, lamp[0]) === -1);
check('next from a verse that is not lit', nextHit(lamp, -1) === lamp[0] && prevHit(lamp, text.length) === lamp[lamp.length - 1]);
check('position among the lit verses', hitIndex(lamp, lamp[3]) === 3 && hitIndex(lamp, lamp[3] + 1) === (lamp[4] === lamp[3] + 1 ? 4 : -1));

const counts = perBook(light, bookOf, books.length);
check('per-book counts add up', counts.reduce((a, n) => a + n, 0) === light.length && counts.length === 66);
check('per-book count for Psalms', counts[18] === light.filter((k) => bookOf[k] === 18).length && counts[18] > 0, counts[18]);

const v = text[ps119];
check('marks "light" in Psalm 119:105', JSON.stringify(markRanges(v, 'light')) === JSON.stringify([[v.indexOf('light'), v.indexOf('light') + 5]]), v);
check('marks part of a word', JSON.stringify(markRanges('his delight is', 'light')) === '[[6,11]]');
check('marks every time, not overlapping', JSON.stringify(markRanges('Light, light', 'light')) === '[[0,5],[7,12]]');

const s = 'Thy word is a lamp unto my feet, and a light unto my path.';
check('tap on "lamp"', wordAt(s, s.indexOf('lamp') + 2) === 'lamp');
check('tap right after a word', wordAt(s, s.indexOf('feet') + 4) === 'feet');
check('tap on a space between words', wordAt('a  b', 2) === '');
check('tap on a possessive lights the word', wordAt('the LORD’s house', 6) === 'lord');
check('tap on punctuation alone', wordAt('Selah. ;', 7) === '');
check('tap out of range', wordAt(s, -1) === '' && wordAt(s, 999) === '' && wordAt(null, 0) === '');

check('word link round trip', wordQuery('fear not') === '?word=fear+not' && wordParam(wordQuery('fear not')) === 'fear not', wordQuery('fear not'));
check('word link with a verse', wordParam('?word=lamp') === 'lamp' && wordQuery('lamp') === '?word=lamp');
check('word link keeps the apostrophe readable', wordQuery("lord's") === "?word=lord's" && wordParam("?word=lord's") === "lord's");
for (const bad of ['?word=%3Cimg%20src%3Dx%3E', '?word=a', '?word=' + 'x'.repeat(60), '?word=%E0%A4%A', '?from=library', '', null]) {
  check(`word link ignores ${JSON.stringify(bad)}`, wordParam(bad) === '');
}
check('no "KJV" in the helpers', !/KJV/.test(readFileSync(new URL('../words.js', import.meta.url), 'utf8')));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
