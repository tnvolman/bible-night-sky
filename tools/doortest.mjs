// Unit tests for the Library door helpers. Run: node tools/doortest.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromLibrary, hashQuery, isCleanRef, libraryHref, verseToken, LIBRARY_ORIGIN, LIBRARY_LINKS } from '../door.js';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'style.css'), 'utf8');
const doorUi = readFileSync(join(root, 'door-ui.js'), 'utf8');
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

check('LIBRARY_LINKS is a flag that can be turned back on', LIBRARY_LINKS === false);
check('the header Library door is still in the page', html.includes('id="door"') && html.includes('Return to the Library'));
check('the verse-card Library link is still in the page', html.includes('id="halllink"') && html.includes('Return to the Library'));
check('the footer Living Library link is still in the page', html.includes('credit-lib') && html.includes('Living Library'));
check('CSS hides the Library entry points while the flag is off',
  css.includes('html:not(.library-links) #door') && css.includes('html:not(.library-links) #halllink') && css.includes('html:not(.library-links) .credit-lib'));
check('the door script applies the flag as a root class',
  doorUi.includes('LIBRARY_LINKS') && doorUi.includes("classList.toggle('library-links', LIBRARY_LINKS)"));
check('?from=library is recognised', fromLibrary('?from=library') && !fromLibrary('?from=sky') && !fromLibrary('') && !fromLibrary(null));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
