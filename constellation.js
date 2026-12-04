// Bible Night Sky — my constellation. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/constellationtest.mjs.
// Stars the visitor opens are saved on this device, in the order they were first opened. No account.

export const STORAGE_KEY = 'sky.constellation';
export const MAX_STARS = 200;

/** A clean list of verse indexes in the order they were first saved. */
export function normalizeStars(list, nVerses) {
  if (!Array.isArray(list) || !Number.isInteger(nVerses) || nVerses <= 0) return [];
  const out = [], seen = new Set();
  for (const k of list) {
    if (!Number.isInteger(k) || k < 0 || k >= nVerses || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= MAX_STARS) break;
  }
  return out;
}

/** Add a verse the first time it is opened. Already-saved stars keep their place. */
export function addStar(list, k, nVerses) {
  const cur = normalizeStars(list, nVerses);
  if (!Number.isInteger(k) || k < 0 || k >= nVerses) return cur;
  if (cur.includes(k) || cur.length >= MAX_STARS) return cur;
  return cur.concat(k);
}

/** Consecutive pairs for the faint lines, in the order the stars were saved. */
export function constellationEdges(list) {
  if (!Array.isArray(list) || list.length < 2) return [];
  const edges = [];
  for (let i = 1; i < list.length; i++) edges.push([list[i - 1], list[i]]);
  return edges;
}

export function loadStars(storage, nVerses) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return normalizeStars(JSON.parse(raw), nVerses);
  } catch { return []; }
}

export function saveStars(storage, list, nVerses) {
  const stars = normalizeStars(list, nVerses);
  if (!storage || typeof storage.setItem !== 'function') return stars;
  try { storage.setItem(STORAGE_KEY, JSON.stringify(stars)); } catch { /* private mode or a full store */ }
  return stars;
}

export function clearStars(storage) {
  if (storage && typeof storage.removeItem === 'function') {
    try { storage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
  return [];
}
