// Share card: Open Graph and Twitter meta tags, and the 1200x630 preview image.
// Run: node tools/sharetest.mjs
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

const meta = (kind, name) => {
  const attrs = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of attrs) {
    const attr = (key) => {
      const m = tag.match(new RegExp(`\\b${key}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
      return m ? (m[2] ?? m[3]) : '';
    };
    if (attr(kind) === name) return attr('content');
  }
  return null;
};

const pngPath = join(root, 'og-image.png');
const jpgPath = join(root, 'og-image.jpg');
const png = readFileSync(pngPath);
const pngSize = { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
const pngOk = png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const pngBytes = statSync(pngPath).size;

check('og:title is Bible Night Sky', meta('property', 'og:title') === 'Bible Night Sky', meta('property', 'og:title'));
check('og:description is set', !!meta('property', 'og:description') && meta('property', 'og:description').includes('Every verse a star'), meta('property', 'og:description'));
check('og:type is website', meta('property', 'og:type') === 'website');
check('og:url is the absolute site URL', meta('property', 'og:url') === 'https://legac.si/');
check('og:image is an absolute URL to og-image.png', meta('property', 'og:image') === 'https://legac.si/og-image.png');
check('og:image:width is 1200', meta('property', 'og:image:width') === '1200');
check('og:image:height is 630', meta('property', 'og:image:height') === '630');
check('og:image:alt describes the sky', !!(meta('property', 'og:image:alt') && meta('property', 'og:image:alt').includes('Bible Night Sky')));
check('twitter:card is summary_large_image', meta('name', 'twitter:card') === 'summary_large_image');
check('twitter:title is Bible Night Sky', meta('name', 'twitter:title') === 'Bible Night Sky');
check('twitter:description is set', !!meta('name', 'twitter:description') && meta('name', 'twitter:description').includes('Every verse a star'));
check('twitter:image is an absolute URL to og-image.png', meta('name', 'twitter:image') === 'https://legac.si/og-image.png');
check('share image URLs are absolute https', [meta('property', 'og:url'), meta('property', 'og:image'), meta('name', 'twitter:image')].every((u) => /^https:\/\/legac\.si\//.test(u || '')));

check('og-image.png is a PNG', pngOk);
check('og-image.png is 1200x630', pngSize.w === 1200 && pngSize.h === 630, `${pngSize.w}x${pngSize.h}`);
check('og-image.png is under 300 KB', pngBytes < 300 * 1024, `${pngBytes} bytes`);

if (existsSync(jpgPath)) {
  const jpg = readFileSync(jpgPath);
  const jpgBytes = statSync(jpgPath).size;
  let jw = 0, jh = 0;
  // SOF0/2 marker
  let i = 2;
  while (i < jpg.length - 8) {
    if (jpg[i] !== 0xff) break;
    const m = jpg[i + 1], len = jpg.readUInt16BE(i + 2);
    if (m === 0xc0 || m === 0xc2) { jh = jpg.readUInt16BE(i + 5); jw = jpg.readUInt16BE(i + 7); break; }
    i += 2 + len;
  }
  check('og-image.jpg is 1200x630', jw === 1200 && jh === 630, `${jw}x${jh}`);
  check('og-image.jpg is under 300 KB', jpgBytes < 300 * 1024, `${jpgBytes} bytes`);
}

const blockers = ['vercel.json', 'sw.js', 'service-worker.js', '_headers'];
for (const f of blockers) {
  check(`${f} is not present to block or mis-cache the share image`, !existsSync(join(root, f)));
}
check('no service worker is registered', !/serviceWorker/.test(html + readFileSync(join(root, 'app.js'), 'utf8')));

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log('\nALL PASS');
