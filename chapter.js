// Bible Night Sky — chapter bounds and neighbours. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/chaptertest.mjs.

/** The chapter that holds verse k: start and end are inclusive indexes into the sky's verse list. */
export function chapterBounds(k, data) {
  const { N, books, bookStart, vBook, vCh } = data;
  if (!Number.isInteger(k) || k < 0 || k >= N) return null;
  const book = vBook[k], ch = vCh[k];
  if (book < 0 || book >= books.length) return null;
  const verses = books[book].chapters;
  if (ch < 1 || ch > verses.length) return null;
  let start = bookStart[book];
  for (let i = 0; i < ch - 1; i++) start += verses[i];
  const count = verses[ch - 1];
  return { book, ch, start, end: start + count - 1, count };
}

/** "John 3", "Psalm 23", "Song of Solomon 2" — the name the caller already uses for a citation. */
export function chapterTitle(bounds, nameOf) {
  if (!bounds) return '';
  return `${nameOf(bounds.book)} ${bounds.ch}`;
}

/** First verse of the previous chapter, or -1 at Genesis 1. Crosses book boundaries. */
export function prevChapter(k, data) {
  const b = chapterBounds(k, data);
  if (!b || b.start <= 0) return -1;
  return chapterBounds(b.start - 1, data).start;
}

/** First verse of the next chapter, or -1 at Revelation 22. Crosses book boundaries. */
export function nextChapter(k, data) {
  const b = chapterBounds(k, data);
  if (!b || b.end + 1 >= data.N) return -1;
  return b.end + 1;
}

/** The next verse in this chapter, or -1 at the last verse. */
export function nextInChapter(k, data) {
  const b = chapterBounds(k, data);
  if (!b || k >= b.end) return -1;
  return k + 1;
}
