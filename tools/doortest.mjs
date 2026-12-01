// Unit tests for the Library door helpers. Run: node tools/doortest.mjs
import { fromLibrary, hashQuery, isCleanRef, libraryHref, verseToken, LIBRARY_ORIGIN } from '../door.js';
let fails = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); if (!ok) fails++; };

check('library origin is the public hall', LIBRARY_ORIGIN === 'https://tnvolman-logos.vercel.app');
check('door with no verse faces the moon', libraryHref(null) === 'https://tnvolman-logos.vercel.app/?from=sky', libraryHref(null));
check('door carries John 3:16', libraryHref('John 3:16') === 'https://tnvolman-logos.vercel.app/?from=sky&verse=John+3:16', libraryHref('John 3:16'));
check('door carries numbered books', libraryHref('1 Corinthians 13:4').endsWith('&verse=1+Corinthians+13:4'));
check('door carries multi-word books', libraryHref('Song of Solomon 2:4').endsWith('&verse=Song+of+Solomon+2:4'));
check('door carries Psalm', libraryHref('Psalm 23:1').endsWith('&verse=Psalm+23:1'));
for (const bad of ['<script>alert(1)</script>', 'John 3:16"><img src=x>', 'John 3:16&from=evil', 'javascript:alert(1)', '', null, undefined, 42, 'John 3:16'.repeat(8)]) {
  check(`door drops unclean verse ${JSON.stringify(bad)}`, libraryHref(bad) === 'https://tnvolman-logos.vercel.app/?from=sky');
}
check('clean ref shape', isCleanRef('Revelation 22:21') && !isCleanRef('Revelation 22') && !isCleanRef('Rev<b> 1:1'));
check('verse token keeps the colon', verseToken('John 1:1') === 'John+1:1');
check('hash with plus signs', hashQuery('#John+3:16') === 'John 3:16', hashQuery('#John+3:16'));
check('hash percent-encoded', hashQuery('#John%203%3A16') === 'John 3:16');
check('malformed percent-encoding is ignored, not thrown', hashQuery('#%E0%A4%A') === '');
check('empty hash', hashQuery('') === '' && hashQuery('#') === '' && hashQuery(null) === '');
check('over-long hash ignored', hashQuery('#' + 'a'.repeat(200)) === '');
check('?from=library is recognised', fromLibrary('?from=library') && !fromLibrary('?from=sky') && !fromLibrary('') && !fromLibrary(null));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
