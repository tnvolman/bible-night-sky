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

// ---------- verse timings ----------
// Per-book timing files shipped with the site: timings/<slug>.json = {"<slug>/<chapter>": [[start_s, end_s], ...]},
// one [start, end] pair per verse, verse 1 first. Each end is where that verse's speech ends plus about 40 ms
// (the start of the pause before the next verse), so it can be earlier than the next verse's start. They were made
// automatically from the recording and may be slightly off on a few name lists.

/** 0.05 s of lead before the verse start, so the first sound is not clipped. */
export const VERSE_LEAD = 0.05;

/** "timings/psalms.json": the static timing file for one book. */
export function timingsUrl(bookName) {
  return `timings/${bookSlug(bookName)}.json`;
}

/** [start, end] in seconds for one verse (0-based index within its chapter), or null if missing or malformed. */
export function verseTiming(bookTimings, key, verseIndex) {
  const list = bookTimings && Object.prototype.hasOwnProperty.call(bookTimings, key) ? bookTimings[key] : null;
  if (!Array.isArray(list) || !Number.isInteger(verseIndex) || verseIndex < 0 || verseIndex >= list.length) return null;
  const pair = list[verseIndex];
  if (!Array.isArray(pair) || pair.length < 2) return null;
  const [start, end] = pair;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return null;
  return [start, end];
}

/** Where verse playback begins: the verse start minus the lead, never before 0. */
export function versePlayStart(start, lead = VERSE_LEAD) {
  return Math.max(0, start - lead);
}

/** The stretch of the chapter a control covers: the whole chapter, or one verse (with the lead). */
export function spanFor(mode, verse, duration) {
  if (mode === 'verse' && verse) return { start: versePlayStart(verse[0]), end: verse[1] };
  return { start: 0, end: Number.isFinite(duration) && duration > 0 ? duration : 0 };
}

/** Seconds into the span, clamped to it. */
export function offsetInSpan(t, span) {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(span.end - span.start, t - span.start));
}

/** Where to start when play is pressed: the span start if playback is at (or past) its end, else where it is. */
export function playFrom(t, span, ended = false) {
  if (ended || !Number.isFinite(t) || t >= span.end - 0.05 || t < span.start - 0.01) return span.start;
  return t;
}

/** 0..1000 slider value for a time within the span. */
export function sliderValue(t, span) {
  const len = span.end - span.start;
  if (!(len > 0)) return 0;
  return Math.round(progressOf(t - span.start, len) * 1000);
}

/** Time for a slider value (0..1000) within the span. */
export function sliderTime(value, span) {
  const v = Math.max(0, Math.min(1000, Number(value) || 0));
  return span.start + (v / 1000) * Math.max(0, span.end - span.start);
}

// ---------- stopping a verse ----------
// The verse end in the timing files is where the speech ends plus about 40 ms (the start of the pause before the
// next verse). The player fades the sound out over the last FADE_SECONDS before a stop point, and the stop point
// sits STOP_MARGIN before the verse end. On iPhone and iPad the element's volume cannot be changed, so unless the
// sound can be faded through the Web Audio API, the stop point moves IOS_STOP_MARGIN early instead.
export const FADE_SECONDS = 0.10;
export const STOP_MARGIN = 0.04;
export const IOS_STOP_MARGIN = 0.12;

/** True for iPhone, iPad and iPod browsers (all WebKit), where audio.volume is read-only. */
export function isIOS(ua = '', platform = '', maxTouchPoints = 0) {
  return /iP(hone|ad|od)/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

/** How far before the verse end playback is paused. */
export function stopMargin(ios, canFade) {
  return ios && !canFade ? IOS_STOP_MARGIN : STOP_MARGIN;
}

/** The stop point for a verse: its end minus the margin. */
export function verseStopPoint(end, margin) {
  return Math.max(0, end - margin);
}

/** Milliseconds of wall-clock time until the media clock reaches target, at the given playback rate. */
export function msUntil(target, current, rate = 1) {
  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  return Math.max(0, ((target - current) / r) * 1000);
}

/** Keyboard arrow step in seconds: 5 s, or 1 s when the verse or chapter the slider covers is under 10 s. */
export function keyStepSeconds(spanLength) {
  return Number.isFinite(spanLength) && spanLength < 10 ? 1 : 5;
}
