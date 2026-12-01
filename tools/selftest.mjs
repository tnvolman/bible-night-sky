// Data self-test for Bible Night Sky. Run: node tools/selftest.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const dir = new URL('../data/', import.meta.url);
const bj = readFileSync(new URL('bible.json', dir)), lb = readFileSync(new URL('links.bin', dir));
const man = JSON.parse(readFileSync(new URL('manifest.json', dir)));
const { books, text } = JSON.parse(bj);
let fails = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) fails++; };
check('66 books', books.length === 66, books.length);
check('31,102 verses (KJV)', text.length === 31102, text.length);
const sum = books.reduce((s, b) => s + b.chapters.reduce((a, n) => a + n, 0), 0);
check('chapter verse counts sum to verse count', sum === text.length, sum);
check('1,189 chapters', books.reduce((s, b) => s + b.chapters.length, 0) === 1189);
check('no empty verse text', text.every((t) => t.trim().length > 0));
const idx = (b, c, v) => books.slice(0, b).reduce((s, x) => s + x.chapters.reduce((a, n) => a + n, 0), 0) + books[b].chapters.slice(0, c - 1).reduce((a, n) => a + n, 0) + v - 1;
check('Genesis 1:1 text', text[idx(0, 1, 1)] === 'In the beginning God created the heaven and the earth.');
check('John 3:16 text', text[idx(42, 3, 16)].startsWith('For God so loved the world'));
check('Revelation 22:21 is last verse', text[text.length - 1].startsWith('The grace of our Lord Jesus Christ'));
check('links.bin is whole uint16 triples', lb.length % 6 === 0, lb.length + ' bytes');
const L = new Uint16Array(lb.buffer, lb.byteOffset, lb.length / 2), M = L.length / 3;
check('link count matches manifest', M === man.links, `${M} vs ${man.links}`);
let bad = 0, self = 0, dup = 0, lowVotes = 0; const seen = new Set();
for (let j = 0; j < M; j++) {
  const a = L[3 * j], b = L[3 * j + 1], v = L[3 * j + 2];
  if (a >= text.length || b >= text.length) bad++;
  if (a === b) self++;
  const key = a * 40000 + b; if (seen.has(key)) dup++; seen.add(key);
  if (v < man.minVotes) lowVotes++;
}
check('every link resolves to a real verse', bad === 0, `${bad} bad`);
check('no self-links', self === 0);
check('no duplicate links', dup === 0);
check(`every link has >= ${man.minVotes} votes`, lowVotes === 0);
check('manifest verse count matches', man.verses === text.length);
check('sha256 bible.json matches manifest', createHash('sha256').update(bj).digest('hex') === man.sha256['bible.json']);
check('sha256 links.bin matches manifest', createHash('sha256').update(lb).digest('hex') === man.sha256['links.bin']);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
