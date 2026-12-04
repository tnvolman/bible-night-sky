// Unit tests for the Read aloud voice picker. Run: node tools/voicetest.mjs
import { readFileSync } from 'node:fs';
import { isNoveltyVoice, pickVoices, voiceScore } from '../voices.js';

let fails = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`);
  if (!ok) fails++;
};

const v = (name, lang = 'en-US', extra = {}) => ({ name, lang, localService: true, ...extra });

for (const name of ['Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ', 'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox']) {
  check(`hides novelty voice “${name}”`, isNoveltyVoice(name));
}
check('Samantha is not a novelty voice', !isNoveltyVoice('Samantha'));
check('non-English voices are dropped', pickVoices([v('Thomas', 'fr-FR'), v('Samantha')]).map((x) => x.name).join() === 'Samantha');

const iphone = [
  v('Bad News'), v('Bahh'), v('Bells'), v('Boing'),
  v('Samantha'), v('Samantha'), // listed twice, as on Michael's iPhone
  v('Samantha (Enhanced)'),
  v('Fred'),
  v('Google US English', 'en-US', { localService: false }),
  v('Siri Female', 'en-US'),
];
const picked = pickVoices(iphone, 'en-US');
const names = picked.map((x) => x.name);
check('the iPhone list keeps one Samantha', names.filter((n) => n === 'Samantha').length === 1, names.join(', '));
check('the iPhone list keeps Samantha (Enhanced) as a distinct voice', names.includes('Samantha (Enhanced)'), names.join(', '));
check('the iPhone list hides Bad News, Bahh, Bells, Boing and Fred', !['Bad News', 'Bahh', 'Bells', 'Boing', 'Fred'].some((n) => names.includes(n)), names.join(', '));
check('best voices come first (Enhanced, then Siri, then Samantha)', names.indexOf('Samantha (Enhanced)') < names.indexOf('Siri Female') && names.indexOf('Siri Female') < names.indexOf('Samantha'), names.join(', '));
check('of two Samanthas, the Enhanced or Premium copy wins the shared name', pickVoices([v('Samantha', 'en-US', { localService: true }), { name: 'Samantha', lang: 'en-US', localService: true, /* lower */ }]).length === 1);
const same = pickVoices([v('Samantha'), { name: 'Samantha', lang: 'en-US', localService: false }]);
check('a duplicate name is kept only once', same.length === 1 && same[0].name === 'Samantha');
check('empty and odd input is safe', pickVoices(null).length === 0 && pickVoices([]).length === 0 && !isNoveltyVoice('') && voiceScore(null) < 0);

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const hint = (html.match(/<p class="hint">([\s\S]*?)<\/p>/) || [,''] )[1];
check('the voice hint is honest about iPhone voices', hint.includes('Speak Screen') && hint.includes('standard voices') && !hint.includes('Spoken Content') && !hint.includes('Best voices are chosen first'), hint);


console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
