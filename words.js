// Bible Night Sky — Light up a word. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/wordtest.mjs.
// A word lights every verse that contains it, part of a word included: "light" also lights "delight" and "lightning"
// (Michael, Dec 3, 2026: "Part of the word as well.").

export const MIN_WORD = 2;
export const MAX_WORD = 40;

/** Lower case with straight apostrophes, so "LORD’s" and "lord's" are the same. The length never changes. */
export function fold(s) {
  return String(s).toLowerCase().replace(/[‘’]/g, "'");
}

/** A typed or tapped word as the sky compares it: folded, single spaces, trimmed. */
export function normalizeWord(q) {
  return typeof q === 'string' ? fold(q).replace(/\s+/g, ' ').trim() : '';
}

/** Letters, spaces, apostrophes and hyphens, 2 to 40 long, with at least one letter. */
export function isLightable(w) {
  return typeof w === 'string' && w.length >= MIN_WORD && w.length <= MAX_WORD && /^[a-z' -]+$/.test(w) && /[a-z]/.test(w);
}

/** Every verse whose folded text contains the word, in Bible order. */
export function findWord(index, w) {
  const hits = [];
  if (!isLightable(w)) return new Int32Array(0);
  for (let i = 0; i < index.length; i++) if (index[i].includes(w)) hits.push(i);
  return Int32Array.from(hits);
}

/** The first lit verse after k, or -1. hits are in Bible order. */
export function nextHit(hits, k) {
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m] <= k) lo = m + 1; else hi = m; }
  return lo < hits.length ? hits[lo] : -1;
}

/** The last lit verse before k, or -1. */
export function prevHit(hits, k) {
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m] < k) lo = m + 1; else hi = m; }
  return lo > 0 ? hits[lo - 1] : -1;
}

/** Where verse k sits among the lit verses (0-based), or -1 if it is not lit. */
export function hitIndex(hits, k) {
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m] < k) lo = m + 1; else hi = m; }
  return lo < hits.length && hits[lo] === k ? lo : -1;
}

/** How many lit verses each book holds. */
export function perBook(hits, bookOf, nBooks) {
  const counts = new Array(nBooks).fill(0);
  for (const k of hits) counts[bookOf[k]]++;
  return counts;
}

/** Where the word sits in a verse as written: [start, end) pairs, not overlapping. */
export function markRanges(verse, w) {
  const f = fold(verse);
  if (!isLightable(w) || f.length !== verse.length) return [];
  const out = [];
  for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) out.push([i, i + w.length]);
  return out;
}

const isWordChar = (ch) => /[A-Za-z'’]/.test(ch);

/** The word under a tap at this offset: letters with inner apostrophes. A possessive is dropped, so "LORD’s" lights "lord". */
export function wordAt(s, offset) {
  if (typeof s !== 'string' || !(offset >= 0) || offset > s.length) return '';
  let a = offset;
  if ((a >= s.length || !isWordChar(s[a])) && a > 0 && isWordChar(s[a - 1])) a--; // just after the last letter
  if (a >= s.length || !isWordChar(s[a])) return '';
  let b = a;
  while (a > 0 && isWordChar(s[a - 1])) a--;
  while (b < s.length && isWordChar(s[b])) b++;
  return fold(s.slice(a, b)).replace(/^'+|'+$/g, '').replace(/'s$/, '');
}

/** The word in a shared link (?word=light), or '' when there is none or it is not a word the sky can light. */
export function wordParam(search) {
  try {
    const w = normalizeWord(new URLSearchParams(typeof search === 'string' ? search : '').get('word') || '');
    return isLightable(w) ? w : '';
  } catch { return ''; }
}

/** "?word=fear+not" for a shared link. */
export function wordQuery(w) {
  return '?word=' + encodeURIComponent(w).replace(/%20/g, '+').replace(/%27/g, "'");
}
