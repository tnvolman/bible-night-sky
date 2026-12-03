// Unit tests for chapter bounds and neighbours. Run: node tools/chaptertest.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chapterBounds, chapterTitle, nextChapter, nextInChapter, prevChapter } from '../chapter.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { books } = JSON.parse(readFileSync(join(root, 'data/books.json'), 'utf8'));
const bookStart = [];
let N = 0;
books.forEach((b) => { bookStart.push(N); N += b.chapters.reduce((a, n) => a + n, 0); });
const vBook = new Uint8Array(N), vCh = new Uint16Array(N);
{
  let i = 0;
  books.forEach((b, bi) => b.chapters.forEach((n, ci) => { for (let v = 1; v <= n; v++) { vBook[i] = bi; vCh[i] = ci + 1; i++; } }));
}
const data = { N, books, bookStart, vBook, vCh };
const nameOf = (b) => (b === 18 ? 'Psalm' : books[b].name);
const at = (name, c, v) => {
  const b = books.findIndex((x) => x.name === name);
  return bookStart[b] + books[b].chapters.slice(0, c - 1).reduce((a, n) => a + n, 0) + v - 1;
};

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

const john316 = at('John', 3, 16);
const john3 = chapterBounds(john316, data);
check('John 3:16 is in John 3', john3 && books[john3.book].name === 'John' && john3.ch === 3, john3 && `${books[john3.book].name} ${john3.ch}`);
check('John 3 has 36 verses', john3 && john3.count === 36, john3 && john3.count);
check('John 3 title', chapterTitle(john3, nameOf) === 'John 3', chapterTitle(john3, nameOf));
check('John 3:16 is the 16th verse of the chapter', john316 === john3.start + 15);
check('next verse in John 3 after 3:16 is 3:17', nextInChapter(john316, data) === at('John', 3, 17));
check('no next verse after the last verse of John 3', nextInChapter(john3.end, data) === -1);

check('Genesis 1 has no previous chapter', prevChapter(at('Genesis', 1, 1), data) === -1);
check('Genesis 1 next chapter is Genesis 2:1', nextChapter(at('Genesis', 1, 1), data) === at('Genesis', 2, 1));
check('from the last verse of Genesis 1, next chapter is still Genesis 2:1', nextChapter(at('Genesis', 1, 31), data) === at('Genesis', 2, 1));

check('John 21 next chapter is Acts 1:1 (crosses books)', nextChapter(at('John', 21, 1), data) === at('Acts', 1, 1));
check('Acts 1 previous chapter is John 21:1', prevChapter(at('Acts', 1, 1), data) === at('John', 21, 1));

const malachiLast = at('Malachi', 4, books[books.findIndex((b) => b.name === 'Malachi')].chapters[3]);
check('Malachi 4 next chapter is Matthew 1:1', nextChapter(malachiLast, data) === at('Matthew', 1, 1));
check('Matthew 1 previous chapter is Malachi 4:1', prevChapter(at('Matthew', 1, 1), data) === at('Malachi', 4, 1));

check('Psalm 23 title uses Psalm, not Psalms', chapterTitle(chapterBounds(at('Psalms', 23, 1), data), nameOf) === 'Psalm 23', chapterTitle(chapterBounds(at('Psalms', 23, 1), data), nameOf));
check('Psalm 150 next chapter is Proverbs 1:1', nextChapter(at('Psalms', 150, 1), data) === at('Proverbs', 1, 1));

check('Revelation 22 has no next chapter', nextChapter(at('Revelation', 22, 21), data) === -1);
check('Revelation 22 previous chapter is Revelation 21:1', prevChapter(at('Revelation', 22, 1), data) === at('Revelation', 21, 1));

check('Song of Solomon 2 title keeps the full book name', chapterTitle(chapterBounds(at('Song of Solomon', 2, 1), data), nameOf) === 'Song of Solomon 2');

check('out of range is ignored', chapterBounds(-1, data) === null && chapterBounds(N, data) === null && prevChapter(-1, data) === -1 && nextChapter(N, data) === -1);

const src = readFileSync(join(root, 'chapter.js'), 'utf8');
check('no "KJV" in the helpers', !src.includes('KJV'));

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
