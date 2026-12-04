// Bible Night Sky — tonight's verse. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/nighttest.mjs.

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

/** The verse index (0 … nVerses-1) that this local date lights. Invalid input is -1. */
export function verseOfTheNight(dateKey, nVerses) {
  if (typeof dateKey !== 'string' || !DATE_KEY.test(dateKey)) return -1;
  if (!Number.isInteger(nVerses) || nVerses <= 0) return -1;
  return dateHash('tonight:' + dateKey) % nVerses;
}

/** "— Psalm 8:3" — the citation on one line, never a translation name. */
export function citeRef(ref) {
  if (typeof ref !== 'string') return '';
  const t = ref.trim();
  return t ? '— ' + t : '';
}
