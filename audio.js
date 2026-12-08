// Bible Night Sky — recorded chapter audio from the public R2 bucket. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/audiotest.mjs.

export const AUDIO_BASE = 'https://pub-2d86c4864dfd41f5b479c7cbc1df5cd4.r2.dev';

/** "1 Samuel" -> "1-samuel", "Song of Solomon" -> "song-of-solomon": the folder names in the bucket. */
export function bookSlug(name) {
  return String(name).toLowerCase().trim().replace(/\s+/g, '-');
}

/** "psalms/23": the manifest key for one chapter. */
export function chapterKey(bookName, chapter) {
  return `${bookSlug(bookName)}/${chapter}`;
}

/** The public URL of one chapter's m4a. */
export function chapterUrl(key, base = AUDIO_BASE) {
  return `${base}/books/${key}.m4a`;
}

/** True only when the manifest lists this chapter, so the control stays hidden for a missing recording. */
export function hasChapter(manifest, key) {
  return !!(manifest && manifest.chapters && Object.prototype.hasOwnProperty.call(manifest.chapters, key));
}

/** 0..1 progress through the recording. */
export function progressOf(current, duration) {
  if (!Number.isFinite(current) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.max(0, Math.min(1, current / duration));
}

/** 75 -> "1:15" */
export function clockText(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
