// Unit tests for my constellation. Run: node tools/constellationtest.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_STARS, STORAGE_KEY, addStar, clearStars, constellationEdges, loadStars, normalizeStars, saveStars } from '../constellation.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const N = 31102;

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

const mem = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
};

check('an empty list stays empty', normalizeStars([], N).length === 0);
check('stars stay in the order they were first saved', normalizeStars([10, 3, 7], N).join() === '10,3,7');
check('a star is kept only once, at its first place', addStar([10, 3, 7], 3, N).join() === '10,3,7');
check('a new star is appended', addStar([10, 3], 7, N).join() === '10,3,7');
check('tonight\'s verse joins like any other opened star', addStar([10], 10450, N).join() === '10,10450');
check('out of range and non-integers are dropped', normalizeStars([-1, 0, N, 1.5, '3', null, 8], N).join() === '0,8');
check('odd input is safe', normalizeStars(null, N).length === 0 && addStar(null, 4, 0).length === 0);

check('one star has no lines yet', constellationEdges([10]).length === 0);
check('two stars make one line, in saved order', JSON.stringify(constellationEdges([10, 3])) === '[[10,3]]');
check('three stars make two lines, in saved order', JSON.stringify(constellationEdges([10, 3, 7])) === '[[10,3],[3,7]]');

const store = mem();
check('a missing store loads as empty', loadStars(store, N).length === 0);
const saved = saveStars(store, [10, 3, 7, 3], N);
check('save writes the clean list once', saved.join() === '10,3,7' && store.getItem(STORAGE_KEY) === '[10,3,7]');
check('load reads the list back', loadStars(store, N).join() === '10,3,7');
check('clear empties the store', clearStars(store).length === 0 && store.getItem(STORAGE_KEY) === null);
check('corrupt JSON loads as empty', (() => { store.setItem(STORAGE_KEY, '{nope'); return loadStars(store, N).length === 0; })());
check('a missing storage object is safe', loadStars(null, N).length === 0 && saveStars(null, [1], N).join() === '1' && clearStars(undefined).length === 0);

const many = addStar(Array.from({ length: MAX_STARS }, (_, i) => i), MAX_STARS, N);
check('the list stops at 200 stars', many.length === MAX_STARS && !many.includes(MAX_STARS), many.length);

const src = readFileSync(join(root, 'constellation.js'), 'utf8');
check('no "KJV" in the helpers', !src.includes('KJV'));
check('the storage key is local to this sky', STORAGE_KEY === 'sky.constellation');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
