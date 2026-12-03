// Bible Night Sky — the door back to the Living Library. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/doortest.mjs.

export const LIBRARY_ORIGIN = 'https://tnvolman-logos.vercel.app';
// Off until the Living Library is more polished. Set true to show the header door, the verse-card
// hall link, and the footer Living Library link again. The door helpers and leaving-veil code stay.
export const LIBRARY_LINKS = false;
export const MAX_REF_LENGTH = 40;

// A citation as the sky writes it: "John 3:16", "1 Corinthians 13:4", "Song of Solomon 2:4".
const REF_SHAPE = /^[1-3]? ?[A-Za-z]+(?: [A-Za-z]+)* \d{1,3}:\d{1,3}$/;

/** True for a well-formed citation; anything else is dropped rather than passed on. */
export function isCleanRef(ref) {
  return typeof ref === 'string' && ref.length <= MAX_REF_LENGTH && REF_SHAPE.test(ref);
}

/** "John 3:16" -> "John+3:16" (the form both sites use in URLs). */
export function verseToken(ref) {
  return encodeURIComponent(ref).replace(/%20/g, '+').replace(/%3A/gi, ':');
}

/** The Library door: opens the hall facing the moon, carrying the verse when there is one. */
export function libraryHref(ref) {
  const base = `${LIBRARY_ORIGIN}/?from=sky`;
  return isCleanRef(ref) ? `${base}&verse=${verseToken(ref)}` : base;
}

/** The query in the hash (#John+3:16 or #John%203%3A16) as plain text for parseRef, or ''. */
export function hashQuery(hash) {
  if (typeof hash !== 'string' || hash.length < 2) return '';
  const raw = hash.slice(1);
  if (raw.length > MAX_REF_LENGTH * 3) return '';
  let text;
  try { text = decodeURIComponent(raw.replace(/\+/g, ' ')); } catch { return ''; }
  text = text.replace(/\+/g, ' ').trim();
  return text.length <= MAX_REF_LENGTH ? text : '';
}

/** Did the visitor come from the hall (?from=library)? */
export function fromLibrary(search) {
  try { return new URLSearchParams(typeof search === 'string' ? search : '').get('from') === 'library'; } catch { return false; }
}
