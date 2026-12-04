// Bible Night Sky — tonight's verse. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/nighttest.mjs.
//
// Tonight's verse is drawn from data/tonight.json: 365 well-loved verses, based on
// OpenBible.info's 750 Memory Verses (https://www.openbible.info/blog/2009/05/750-memory-verses-for-you/,
// CC BY 3.0), ranked by popularity on that site. The data file records the source,
// the range choices, and the verses we skipped. The ESV wording from the source is not used.

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar date as YYYY-MM-DD, so everyone in the same place sees the same verse that night. */
export function localDateKey(d = new Date()) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** A stable unsigned 32-bit hash, the same on every device. */
export function dateHash(key) {
  let h = 2166136261;
  const s = String(key);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Turn citation strings ("John 3:16") into sky verse indexes with the caller's parseRef. */
export function tonightIndexes(refs, parseRef) {
  if (!Array.isArray(refs) || typeof parseRef !== 'function') return [];
  const out = [], seen = new Set();
  for (const ref of refs) {
    if (typeof ref !== 'string') continue;
    const k = parseRef(ref);
    if (!Number.isInteger(k) || k < 0 || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}

/** The sky verse index this local date lights from the loved-verses list. Invalid input is -1. */
export function verseOfTheNight(dateKey, list) {
  if (typeof dateKey !== 'string' || !DATE_KEY.test(dateKey)) return -1;
  if (!Array.isArray(list) || list.length === 0) return -1;
  const pick = list[dateHash('tonight:' + dateKey) % list.length];
  return Number.isInteger(pick) && pick >= 0 ? pick : -1;
}

/** "— Psalm 8:3" — the citation on one line, never a translation name. */
export function citeRef(ref) {
  if (typeof ref !== 'string') return '';
  const t = ref.trim();
  return t ? '— ' + t : '';
}
