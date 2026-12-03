// Bible Night Sky — picking a Read aloud voice. © 2026 Michael McClanahan (@tnvolman)
// Pure helpers (no DOM) so they can be unit-tested in Node: tools/voicetest.mjs.

// Apple's novelty / character voices, and a few similar ones on macOS and iOS.
// Hidden from the picker; they used to be scored last but still appeared (Samantha
// could also be listed twice).
export const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley)\b/i;

export function isNoveltyVoice(name) {
  return typeof name === 'string' && NOVELTY.test(name.trim());
}

export function voiceScore(v, preferLang = 'en-US') {
  if (!v || typeof v.name !== 'string') return -1000;
  let s = 0; const n = v.name;
  if (/natural|neural/i.test(n)) s += 100;
  if (/premium/i.test(n)) s += 90;
  if (/enhanced/i.test(n)) s += 80;
  if (/siri/i.test(n)) s += 60;
  if (/^google/i.test(n)) s += 45;
  if (/online/i.test(n)) s += 30;
  if (v.localService === false) s += 10;
  if (/compact|espeak|robot/i.test(n)) s -= 80;
  if (isNoveltyVoice(n)) s -= 300;
  const lang = (v.lang || '').toLowerCase(), want = (preferLang || 'en-US').toLowerCase();
  if (lang === want) s += 20; else if (lang.startsWith('en')) s += 10; else s -= 500;
  return s;
}

/** English voices only, novelty hidden, one entry per name, best first. */
export function pickVoices(list, preferLang = 'en-US') {
  if (!Array.isArray(list)) return [];
  const en = list.filter((v) => v && /^en/i.test(v.lang || '') && !isNoveltyVoice(v.name));
  en.sort((a, b) => voiceScore(b, preferLang) - voiceScore(a, preferLang) || String(a.name).localeCompare(String(b.name)));
  const seen = new Set(), out = [];
  for (const v of en) {
    if (seen.has(v.name)) continue;
    seen.add(v.name);
    out.push(v);
  }
  return out;
}
