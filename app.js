// Bible Night Sky — © 2026 Michael McClanahan (@tnvolman)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fromLibrary, hashQuery } from './door.js';
import { chapterBounds, chapterTitle, nextChapter, prevChapter } from './chapter.js';
import { MIN_WORD, findWord, fold, hitIndex, isLightable, markRanges, nextHit, normalizeWord, perBook, prevHit, wordAt, wordParam, wordQuery } from './words.js';
import { citeRef, localDateKey, tonightIndexes, verseOfTheNight } from './night.js';
import { addStar, clearStars, constellationEdges, loadStars, saveStars } from './constellation.js';
import { AUDIO_BASE, keyStepSeconds, bookSlug, chapterKey, chapterUrl, hasChapter, progressOf, clockText, timingsUrl, verseTiming, spanFor, offsetInSpan, playFrom, sliderValue, sliderTime, FADE_SECONDS, isIOS, stopMargin, verseStopPoint, msUntil } from './audio.js';

const $ = (s) => document.querySelector(s);
const sky = (window.__sky = { ready: false, errors: [], afterFrame: [] });
const isPhone = matchMedia('(max-width: 640px)').matches || /iPhone|Android/i.test(navigator.userAgent);

// ---------- data ----------
// The sky needs only the book list and the links, so it draws first. The verse text (data/bible.json,
// the big file) starts loading right after and fills in when it arrives; until then a verse says "Loading verse…".
const [{ books }, linkBuf, tonightData] = await Promise.all([
  fetch('data/books.json').then((r) => r.json()),
  fetch('data/links.bin').then((r) => r.arrayBuffer()),
  fetch('data/tonight.json').then((r) => r.json()),
]);
let text = null, textFailed = false;
const textReady = fetch('data/bible.json')
  .then((r) => { if (!r.ok) throw new Error(`data/bible.json: HTTP ${r.status}`); return r.json(); })
  .then((b) => { text = b.text; return text; });
const N = books.reduce((s, b) => s + b.chapters.reduce((a, n) => a + n, 0), 0);
const NT = 39; // Matthew
const vBook = new Uint8Array(N), vCh = new Uint16Array(N), vVs = new Uint16Array(N);
const bookStart = [], chStart = [];
{
  let i = 0;
  books.forEach((b, bi) => {
    bookStart.push(i);
    const cs = [];
    b.chapters.forEach((n, ci) => { cs.push(i); for (let v = 1; v <= n; v++) { vBook[i] = bi; vCh[i] = ci + 1; vVs[i] = v; i++; } });
    chStart.push(cs);
  });
}
const refName = (b) => (b === 18 ? 'Psalm' : books[b].name); // "Psalm 23:1", but the region label stays "Psalms"
const refOf = (k) => `${refName(vBook[k])} ${vCh[k]}:${vVs[k]}`;

const L = new Uint16Array(linkBuf);
const M = L.length / 3;
const deg = new Uint16Array(N);
for (let j = 0; j < M; j++) { deg[L[3 * j]]++; deg[L[3 * j + 1]]++; }
const adjStart = new Uint32Array(N + 1);
for (let k = 0; k < N; k++) adjStart[k + 1] = adjStart[k] + deg[k];
const adj = new Uint16Array(2 * M), fill = adjStart.slice(0, N);
for (let j = 0; j < M; j++) { const a = L[3 * j], b = L[3 * j + 1]; adj[fill[a]++] = b; adj[fill[b]++] = a; } // votes-desc order kept
const neighbors = (k) => adj.subarray(adjStart[k], adjStart[k + 1]);

// ---------- layout: one spiral arm, Genesis at the core, Revelation at the rim ----------
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
function gauss(k, s) { const u = Math.max(1e-7, hash(k * 4 + s * 131071 + 1)), v = hash(k * 4 + s * 131071 + 2); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v); }
const pos = new Float32Array(N * 3);
{
  const cum = new Float32Array(N); let u = 0;
  for (let k = 0; k < N; k++) {
    if (k > 0) { u += 1; if (vVs[k] === 1) u += 4; if (bookStart[vBook[k]] === k) u += 90; }
    cum[k] = u;
  }
  const total = u, R0 = 34, R1 = 320, TH = Math.PI * 2 * 1.7, c = (R1 - R0) / TH, STEPS = 6000;
  const sTab = new Float32Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i++) { const t = (i - 0.5) / STEPS * TH, r = R0 + c * t; sTab[i] = sTab[i - 1] + Math.hypot(r, c) * TH / STEPS; }
  const S = sTab[STEPS];
  for (let k = 0; k < N; k++) {
    const f = cum[k] / total, target = f * S;
    let lo = 0, hi = STEPS; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sTab[m] < target) lo = m; else hi = m; }
    const th = (lo + (target - sTab[lo]) / Math.max(1e-6, sTab[hi] - sTab[lo])) / STEPS * TH;
    const r = R0 + c * th, w = 3.2 + 13 * f;
    const rr = r + gauss(k, 1) * w, along = gauss(k, 2) * w * 0.35 / r;
    const a = th + along;
    pos[3 * k] = rr * Math.cos(a);
    pos[3 * k + 1] = gauss(k, 3) * w * 0.22 * (1 - 0.4 * f);
    pos[3 * k + 2] = rr * Math.sin(a);
  }
}
const P = (k, v = new THREE.Vector3()) => v.set(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]);

// ---------- colors ----------
const col = new Float32Array(N * 3), size = new Float32Array(N);
{
  const cc = new THREE.Color();
  for (let k = 0; k < N; k++) {
    const b = vBook[k], nt = b >= NT;
    const h = nt ? 0.585 + 0.035 * Math.sin(b * 1.9) : 0.095 + 0.035 * Math.sin(b * 1.7);
    const s = nt ? 0.55 : 0.75, l = 0.55 + 0.25 * hash(k * 7 + 3);
    cc.setHSL(h, s, l);
    col.set([cc.r, cc.g, cc.b], 3 * k);
    size[k] = 0.55 + 0.42 * Math.log2(1 + deg[k]);
  }
}

// ---------- three ----------
const canvas = $('#sky');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? 2 : 1.75));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02030a);
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 6000);
const HOME_C = new THREE.Vector3(0, 470, 330), HOME_T = new THREE.Vector3(0, 0, 0);
camera.position.copy(HOME_C);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.07;
controls.minDistance = 3; controls.maxDistance = 1600; controls.rotateSpeed = 0.6;
controls.zoomSpeed = 1.1;

const uniforms = { uScale: { value: 1 }, uTime: { value: 0 } };
const starVS = `
attribute float aSize; attribute vec3 aColor; uniform float uScale; uniform float uTime; uniform float uBoost; uniform float uGain;
varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  float tw = 0.85 + 0.15*sin(uTime*1.3 + position.x*12.9898 + position.z*78.233);
  gl_PointSize = clamp(aSize*uScale/-mv.z, 2.0, 70.0) * (1.0 + uBoost*0.25*sin(uTime*3.0));
  vColor = aColor*tw*uGain;
  gl_Position = projectionMatrix*mv;
}`;
const starFS = `
varying vec3 vColor;
void main(){
  vec2 c = gl_PointCoord-0.5; float d = length(c)*2.0; if(d>1.0) discard;
  float glow = exp(-d*d*5.0); float core = smoothstep(0.32,0.0,d);
  gl_FragColor = vec4(vColor*(glow*0.75 + core*0.9), 1.0);
}`;
function starMaterial(boost = 0) {
  return new THREE.ShaderMaterial({ uniforms: { ...uniforms, uBoost: { value: boost }, uGain: { value: 1 } }, vertexShader: starVS, fragmentShader: starFS, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
}
function pointsGeom(p, c, s) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
  return g;
}
const stars = new THREE.Points(pointsGeom(pos, col, size), starMaterial());
stars.frustumCulled = false;
scene.add(stars);
const starGain = stars.material.uniforms.uGain; // the rest of the sky dims while a word is lit

// faint background dust (not verses) and the galactic core glow
{
  const n = 4000, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = 1400 + 900 * hash(i * 9 + 1), t = 6.283 * hash(i * 9 + 2), z = 2 * hash(i * 9 + 3) - 1, q = Math.sqrt(1 - z * z);
    p.set([r * q * Math.cos(t), r * z, r * q * Math.sin(t)], 3 * i);
    const l = 0.25 + 0.35 * hash(i * 9 + 4); c.set([l * 0.9, l * 0.92, l], 3 * i); s[i] = 3 + 4 * hash(i * 9 + 5);
  }
  const dust = new THREE.Points(pointsGeom(p, c, s), starMaterial()); dust.frustumCulled = false; scene.add(dust);
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,236,200,0.55)'); g.addColorStop(0.25, 'rgba(255,200,140,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  core.scale.set(150, 150, 1); scene.add(core);
}

const lineGain = { value: 1 };
// cross-reference arcs: every shipped link drawn as a faint bridge of light
const SEG = isPhone ? 4 : 6;
let lineVerts = 0;
{
  const lp = new Float32Array(M * SEG * 2 * 3), lc = new Float32Array(M * SEG * 2 * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Vector3(), prev = new THREE.Vector3();
  let o = 0;
  for (let j = 0; j < M; j++) {
    const ia = L[3 * j], ib = L[3 * j + 1], votes = L[3 * j + 2];
    P(ia, a); P(ib, b);
    const d = a.distanceTo(b);
    m.addVectors(a, b).multiplyScalar(0.5); m.y += d * 0.14;
    const br = Math.min(0.04, 0.006 + 0.0003 * votes);
    prev.copy(a);
    for (let s = 1; s <= SEG; s++) {
      const t = s / SEG, u = 1 - t;
      q.set(u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y, u * u * a.z + 2 * u * t * m.z + t * t * b.z);
      const t0 = (s - 1) / SEG;
      for (const [pt, tt] of [[prev, t0], [q, t]]) {
        lp[o] = pt.x; lp[o + 1] = pt.y; lp[o + 2] = pt.z;
        for (let ch = 0; ch < 3; ch++) lc[o + ch] = (col[3 * ia + ch] * (1 - tt) + col[3 * ib + ch] * tt) * br;
        o += 3;
      }
      prev.copy(q);
    }
  }
  lineVerts = o / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  g.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  // fade lines that pass close to the camera so zoomed-in views stay clean
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    uniforms: { uGain: lineGain },
    vertexShader: `varying vec3 vC; varying float vD; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uGain; varying vec3 vC; varying float vD; void main(){ float f=clamp((vD-8.0)/160.0,0.0,1.0); gl_FragColor=vec4(vC*uGain*f,1.0); }`,
    vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  lines.frustumCulled = false;
  scene.add(lines);
}

// highlight layers (selected verse paths, search constellation)
const pathMat = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `attribute vec3 aColor; attribute float aT; varying vec3 vC; varying float vT;
    void main(){ vC=aColor; vT=aT; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: `uniform float uTime; varying vec3 vC; varying float vT;
    void main(){ float p = fract(vT*1.5 - uTime*0.45); float pulse = smoothstep(0.82,1.0,p)*1.6; gl_FragColor=vec4(vC*(0.55+pulse),1.0);} `,
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
});
const pathLines = new THREE.LineSegments(new THREE.BufferGeometry(), pathMat); pathLines.frustumCulled = false; scene.add(pathLines);
const litStars = new THREE.Points(new THREE.BufferGeometry(), starMaterial(1)); litStars.frustumCulled = false; scene.add(litStars);
const searchStars = new THREE.Points(new THREE.BufferGeometry(), starMaterial(0.6)); searchStars.frustumCulled = false; scene.add(searchStars);
const tonightStars = new THREE.Points(new THREE.BufferGeometry(), starMaterial(1.4)); tonightStars.frustumCulled = false; scene.add(tonightStars);
const tonightHalo = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,236,200,0.95)'); g.addColorStop(0.28, 'rgba(243,217,160,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.set(16, 16, 1); scene.add(s); return s;
})();
const csStars = new THREE.Points(new THREE.BufferGeometry(), starMaterial(0.35)); csStars.frustumCulled = false; scene.add(csStars);
const csMat = new THREE.ShaderMaterial({
  uniforms: { ...uniforms, uGain: { value: 1 } },
  vertexShader: `attribute vec3 aColor; varying vec3 vC; void main(){ vC=aColor; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
  fragmentShader: `uniform float uTime; uniform float uGain; varying vec3 vC; void main(){ float tw = 0.8 + 0.2*sin(uTime*0.6); gl_FragColor=vec4(vC*uGain*tw,1.0);} `,
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
});
const csLines = new THREE.LineSegments(new THREE.BufferGeometry(), csMat); csLines.frustumCulled = false; scene.add(csLines);
let tonightK = -1; // set once parseRef can resolve data/tonight.json
let savedStars = loadStars(localStorage, N);


// book labels
const labelsEl = $('#labels');
const labels = books.map((b, bi) => {
  const s = bookStart[bi], e = bi + 1 < books.length ? bookStart[bi + 1] : N;
  const c = new THREE.Vector3(); for (let k = s; k < e; k++) c.add(P(k, new THREE.Vector3()));
  c.multiplyScalar(1 / (e - s)); c.y += 6;
  const el = document.createElement('div'); el.className = 'lbl' + (bi >= NT ? ' nt' : ''); el.textContent = b.name;
  labelsEl.appendChild(el);
  return { el, c, n: e - s };
});

// Book labels step out from under on-screen words: the opening title with its star line, the help line and the credits.
const helpEl = $('#help'), panelEl = $('#panel'), creditEl = $('#credit');
let titleZone = null, helpZone = null, creditZone = null, labelsSized = false, lastFrame = 0;
const padRect = (r, p) => ({ left: r.left - p, top: r.top - p, right: r.right + p, bottom: r.bottom + p });
const wordsBox = (el, p) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return b.width > 0 ? padRect(b, p) : null; };
function measureWords() { helpZone = wordsBox(helpEl, 6); creditZone = wordsBox(creditEl, 4); }
function labelZones() {
  const z = [];
  if (titleZone) z.push(titleZone);
  if (helpZone && helpEl.style.opacity !== '0' && panelEl.hidden) z.push(helpZone);
  if (creditZone) z.push(creditZone);
  return z;
}
function underZone(l, x, y, zones) {
  const hw = l.w / 2, hh = l.h / 2;
  for (const z of zones) if (x + hw > z.left && x - hw < z.right && y + hh > z.top && y - hh < z.bottom) return true;
  return false;
}
measureWords();

// ---------- interaction ----------
// The sky redraws every frame only while something moves; wake() asks for full-rate frames for a moment
// after a change that is not itself motion (a verse lit up, a search, the panel offset, a resize).
let wakeUntil = 0;
function wake(ms = 150) { wakeUntil = Math.max(wakeUntil, performance.now() + ms); }
controls.addEventListener('change', () => wake(100)); // a wheel or pinch zoom moves the camera inside its own event
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  uniforms.uScale.value = renderer.getPixelRatio() * h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
let offsetOn = false;
function setOffset(on) {
  offsetOn = on;
  if (on && innerWidth <= 640) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.2, innerWidth, innerHeight);
  else camera.clearViewOffset();
  wake();
}
addEventListener('resize', () => { resize(); setOffset(offsetOn); measureWords(); wake(); }); resize();

// With reduced motion on, the camera jumps and the sky fades in over 0.18 s instead of swinging there.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function jumpTo(toT, toC) {
  fly = null; controls.enabled = true;
  controls.target.copy(toT); camera.position.copy(toC); controls.update();
  for (const el of [canvas, labelsEl]) el.animate?.([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  wake(300);
}
let fly = null;
function flyTo(target, dist = 34) {
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-6) dir.set(0, 0.6, 1);
  dir.normalize();
  if (dir.y < 0.25) { dir.y = 0.35; dir.normalize(); }
  const toC = target.clone().add(dir.multiplyScalar(dist));
  if (reducedMotion.matches) { jumpTo(target, toC); return; }
  fly = { t0: performance.now(), fromT: controls.target.clone(), toT: target.clone(), fromC: camera.position.clone(), toC };
  fly.lift = Math.min(260, fly.fromT.distanceTo(fly.toT) * 0.35);
  fly.dur = 900 + Math.min(1500, fly.fromT.distanceTo(fly.toT) * 3);
  controls.enabled = false;
}
function flyHome() {
  if (reducedMotion.matches) { jumpTo(HOME_T, HOME_C); return; }
  fly = { t0: performance.now(), fromT: controls.target.clone(), toT: HOME_T.clone(), fromC: camera.position.clone(), toC: HOME_C.clone(), lift: 0, dur: 1600 }; controls.enabled = false;
}

let selected = -1;
function select(k, travel = true) {
  selected = k;
  const nb = neighbors(k);
  // glowing paths
  const SEGH = 28, n = nb.length;
  const lp = new Float32Array(n * SEGH * 6), lc = new Float32Array(n * SEGH * 6), lt = new Float32Array(n * SEGH * 2);
  const a = P(k), b = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Vector3(), prev = new THREE.Vector3();
  let o = 0, ot = 0;
  for (let i = 0; i < n; i++) {
    P(nb[i], b); const d = a.distanceTo(b);
    m.addVectors(a, b).multiplyScalar(0.5); m.y += d * 0.2;
    prev.copy(a);
    for (let s = 1; s <= SEGH; s++) {
      const t = s / SEGH, u = 1 - t;
      q.set(u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y, u * u * a.z + 2 * u * t * m.z + t * t * b.z);
      for (const [pt, tt] of [[prev, (s - 1) / SEGH], [q, t]]) {
        lp.set([pt.x, pt.y, pt.z], o);
        for (let ch = 0; ch < 3; ch++) lc[o + ch] = 0.35 * (1 - tt) + col[3 * nb[i] + ch] * tt * 1.0 + 0.25;
        lt[ot++] = tt; o += 3;
      }
      prev.copy(q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(lc, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(lt, 1));
  pathLines.geometry.dispose(); pathLines.geometry = g;
  // lit stars
  const sp = new Float32Array((n + 1) * 3), sc = new Float32Array((n + 1) * 3), ss = new Float32Array(n + 1);
  sp.set(a.toArray(), 0); sc.set([1.3, 1.25, 1.1], 0); ss[0] = 4.5;
  for (let i = 0; i < n; i++) { sp.set(P(nb[i]).toArray(), 3 * i + 3); sc.set([col[3 * nb[i]] * 1.4 + 0.2, col[3 * nb[i] + 1] * 1.4 + 0.2, col[3 * nb[i] + 2] * 1.4 + 0.2], 3 * i + 3); ss[i + 1] = 2.6; }
  litStars.geometry.dispose(); litStars.geometry = pointsGeom(sp, sc, ss);
  setGains();
  showPanel(k); setOffset(true);
  if (travel) flyTo(a);
  syncUrl();
  updateWalk(); renderWordBar();
  dispatchEvent(new Event('sky:verse'));
  rememberStar(k);
  wake();
}
// The address bar always holds what is on screen, so it can be shared: ?word=lamp#Psalm+119:105
const refToken = (k) => encodeURIComponent(refOf(k)).replace(/%20/g, '+');
function syncUrl() {
  history.replaceState(null, '', location.pathname + (lit ? wordQuery(lit.word) : '') + (selected >= 0 ? '#' + refToken(selected) : ''));
}
// Dimmer lines while a verse is open; the rest of the sky dims while a word is lit.
function setGains() {
  starGain.value = lit ? 0.5 : 1;
  lineGain.value = selected >= 0 ? 0.45 : lit ? 0.6 : 1;
  csMat.uniforms.uGain.value = lit ? 0.7 : 1;
}
// Focus: opening a verse moves focus to the panel and announces it; closing hands focus back to what opened it.
const announcer = $('#announce');
let opener = null;
const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
function announce(msg) { announcer.textContent = ''; setTimeout(() => { announcer.textContent = msg; }, 60); }
function clearSelection() {
  const hadFocus = panelEl.contains(document.activeElement) || (chapterOpen() && chapterEl.contains(document.activeElement));
  closeChapter({ restore: false });
  selected = -1; panelEl.hidden = true; setOffset(false); stopChapterAudio(true); setGains();
  pathLines.geometry.dispose(); pathLines.geometry = new THREE.BufferGeometry();
  litStars.geometry.dispose(); litStars.geometry = new THREE.BufferGeometry();
  syncUrl();
  updateWalk(); renderWordBar();
  dispatchEvent(new Event('sky:verse'));
  wake();
  if (hadFocus || document.activeElement === document.body) {
    // a verse picked from the list: the list is gone, so the List button (or the search box) takes the focus instead
    const back = shown(opener) ? opener : opener && $('#results').contains(opener) ? (shown($('#wb-list')) ? $('#wb-list') : $('#q')) : null;
    if (back) back.focus({ preventScroll: true });
  }
  opener = null;
}

function snippet(s, n = 90) { return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; }
const NO_TEXT = 'The verse text did not load. Check the connection and reload the page.';
const verseLine = (k) => (text ? text[k] : textFailed ? NO_TEXT : 'Loading verse…');
// The verse, with the lit word marked wherever it appears in it.
function renderVerseText(k) {
  const vt = $('#vtext'), line = verseLine(k);
  const marks = lit && text ? markRanges(line, lit.word) : [];
  if (!marks.length) vt.textContent = line;
  else {
    vt.replaceChildren();
    let at = 0;
    for (const [a, b] of marks) {
      if (a > at) vt.append(line.slice(at, a));
      const m = document.createElement('mark'); m.textContent = line.slice(a, b); vt.append(m);
      at = b;
    }
    if (at < line.length) vt.append(line.slice(at));
  }
  vt.classList.toggle('loading', !text);
  $('#taphint').hidden = !text || tapHintUsed();
}
function fillPanel(k) {
  renderVerseText(k);
  syncChapterAudio(k);
  $('#vref').textContent = '— ' + refOf(k);
  const nb = neighbors(k);
  $('#linkhead').textContent = nb.length ? `Connected verses · ${nb.length}` : 'No strongly-voted cross-references';
  const ul = $('#links'); ul.replaceChildren();
  for (const j of nb) {
    const li = document.createElement('li'), btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'link';
    const b = document.createElement('b'); b.textContent = refOf(j); btn.append(b);
    if (text) { const sp = document.createElement('span'); sp.textContent = snippet(text[j]); btn.append(sp); }
    btn.onclick = () => select(j);
    li.append(btn); ul.appendChild(li);
  }
}
function showPanel(k) {
  if (panelEl.hidden) { const a = document.activeElement; opener = a && a !== document.body && !panelEl.contains(a) ? a : null; }
  panelEl.hidden = false;
  fillPanel(k);
  panelEl.scrollTop = 0;
  // keep the focus on a panel control that is still there (‹ ›); otherwise move it to the verse
  if (!panelEl.contains(document.activeElement)) panelEl.focus({ preventScroll: true });
  announce(`${refOf(k)}. ${verseLine(k)}`);
}
// The verse text arrived: fill in an open verse without moving the reader's place.
textReady.then(() => {
  if (selected < 0) return;
  const links = () => [...$('#links').querySelectorAll('.link')];
  const i = links().indexOf(document.activeElement);
  fillPanel(selected);
  if (i >= 0) links()[i]?.focus({ preventScroll: true });
  announce(`${refOf(selected)}. ${text[selected]}`);
  if (chapterOpen()) fillChapter(selected, { keepScroll: true });
}, (e) => {
  textFailed = true; sky.errors.push(String(e));
  if (selected >= 0) fillPanel(selected);
  if (chapterOpen()) fillChapter(selected, { keepScroll: true });
});
$('#close').onclick = clearSelection;
// ‹ › step through the verses in Bible order, or, while a word is lit, through the lit verses only.
function walkTo(dir) {
  if (selected < 0) return;
  if (lit) {
    const k = dir > 0 ? nextHit(lit.hits, selected) : prevHit(lit.hits, selected);
    if (k >= 0) select(k);
    else announce(`That was the ${dir > 0 ? 'last' : 'first'} verse with “${lit.word}”.`);
    return;
  }
  const k = selected + dir;
  if (k >= 0 && k < N) select(k);
}
function updateWalk() {
  const p = $('#prev'), n = $('#next');
  p.setAttribute('aria-label', lit ? `Previous verse with “${lit.word}”` : 'Previous verse');
  n.setAttribute('aria-label', lit ? `Next verse with “${lit.word}”` : 'Next verse');
  const first = selected < 0 || (lit ? prevHit(lit.hits, selected) < 0 : selected === 0);
  const last = selected < 0 || (lit ? nextHit(lit.hits, selected) < 0 : selected === N - 1);
  p.setAttribute('aria-disabled', String(first)); n.setAttribute('aria-disabled', String(last));
  p.classList.toggle('lit', !!lit); n.classList.toggle('lit', !!lit);
}
$('#prev').onclick = () => walkTo(-1);
$('#next').onclick = () => walkTo(1);

// ---------- full chapter ----------
const chapterEl = $('#chapter'), chapterBody = $('#cv-body'), chapterBtn = $('#chapterbtn');
const chapterData = () => ({ N, books, bookStart, vBook, vCh });
const chapterOpen = () => !!chapterEl && !chapterEl.hidden;
let chapterOpener = null, chapterAt = -1;

function markCurrent(k) {
  if (!chapterBody) return;
  for (const el of chapterBody.querySelectorAll('.cv-verse')) {
    const on = +el.dataset.k === k;
    el.classList.toggle('is-current', on);
    if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
  }
}
function scrollToVerse(k, smooth) {
  const el = chapterBody?.querySelector(`.cv-verse[data-k="${k}"]`);
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: smooth && !reduce ? 'smooth' : 'auto' });
}
function fillChapter(k, { keepScroll = false } = {}) {
  const b = chapterBounds(k, chapterData());
  if (!b) return;
  const title = chapterTitle(b, refName);
  $('#cv-title').textContent = title;
  syncChapterAudio(k);
  chapterEl.setAttribute('aria-label', title);
  const prev = prevChapter(k, chapterData()), next = nextChapter(k, chapterData());
  const prevBtn = $('#cv-prev'), nextBtn = $('#cv-next');
  prevBtn.setAttribute('aria-disabled', String(prev < 0));
  nextBtn.setAttribute('aria-disabled', String(next < 0));
  prevBtn.setAttribute('aria-label', prev < 0 ? 'Previous chapter' : `Previous chapter, ${chapterTitle(chapterBounds(prev, chapterData()), refName)}`);
  nextBtn.setAttribute('aria-label', next < 0 ? 'Next chapter' : `Next chapter, ${chapterTitle(chapterBounds(next, chapterData()), refName)}`);
  const same = chapterAt === b.start;
  chapterAt = b.start;
  const rebuilt = !same || chapterBody.childElementCount !== b.count;
  if (rebuilt) {
    const frag = document.createDocumentFragment();
    for (let i = b.start; i <= b.end; i++) {
      const row = document.createElement('p');
      row.className = 'cv-verse';
      row.dataset.k = String(i);
      const num = document.createElement('button');
      num.type = 'button'; num.className = 'cv-num';
      num.textContent = String(vVs[i]);
      num.setAttribute('aria-label', refOf(i));
      const tx = document.createElement('span');
      tx.className = 'cv-text';
      tx.textContent = verseLine(i);
      const go = () => { if (selected !== i) select(i, !chapterOpen()); markCurrent(i); };
      num.onclick = go;
      tx.onclick = go;
      row.append(num, tx);
      frag.append(row);
    }
    chapterBody.replaceChildren(frag);
  } else if (text) {
    for (const el of chapterBody.querySelectorAll('.cv-verse')) {
      const i = +el.dataset.k;
      const tx = el.querySelector('.cv-text');
      if (tx) tx.textContent = verseLine(i);
    }
  }
  markCurrent(k);
  // After a new chapter is drawn, wait a frame so the highlight can be scrolled into view.
  if (rebuilt || !keepScroll) requestAnimationFrame(() => scrollToVerse(k, keepScroll && !rebuilt));
}

function openChapter() {
  if (selected < 0) return;
  if (chapterEl.hidden) {
    const a = document.activeElement;
    chapterOpener = a && a !== document.body && !chapterEl.contains(a) ? a : chapterBtn;
  }
  chapterEl.hidden = false;
  if (audioPlaying() && stopAt !== null) { clearVerseStop(); stopAt = null; } // a verse was playing: let it run on to the end of the chapter
  fillChapter(selected);
  const b = chapterBounds(selected, chapterData());
  announce(`${chapterTitle(b, refName)}. ${b.count} verses.`);
  chapterEl.focus({ preventScroll: true });
  requestAnimationFrame(() => scrollToVerse(selected, false));
}
function closeChapter({ restore = true } = {}) {
  if (!chapterEl || chapterEl.hidden) return;
  const had = chapterEl.contains(document.activeElement);
  chapterEl.hidden = true;
  chapterAt = -1;
  if (chapterBody) chapterBody.replaceChildren();
  const back = restore && had ? (shown(chapterOpener) ? chapterOpener : shown(chapterBtn) ? chapterBtn : null) : null;
  if (back) back.focus({ preventScroll: true });
  chapterOpener = null;
}
function goChapter(dir) {
  if (selected < 0) return;
  const k = dir < 0 ? prevChapter(selected, chapterData()) : nextChapter(selected, chapterData());
  if (k < 0) return;
  select(k, false);
  fillChapter(k);
  announce(`${chapterTitle(chapterBounds(k, chapterData()), refName)}. ${verseLine(k)}`);
}

chapterBtn.onclick = openChapter;
$('#cv-close').onclick = () => closeChapter();
$('#cv-prev').onclick = () => goChapter(-1);
$('#cv-next').onclick = () => goChapter(1);
addEventListener('sky:verse', () => {
  if (!chapterOpen()) return;
  if (selected < 0) { closeChapter({ restore: false }); return; }
  fillChapter(selected, { keepScroll: true });
  scrollToVerse(selected, true);
});
chapterEl.addEventListener('keydown', (e) => {
  if (!chapterOpen()) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); goChapter(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); goChapter(1); }
  if (e.key !== 'Tab') return;
  const list = [...chapterEl.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hidden && el.getAttribute('aria-disabled') !== 'true');
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// Sky keeps a lit word lit, so the whole pattern shows; × in the word bar clears it.
$('#home').onclick = () => { clearSelection(); closeList(); flyHome(); };
// The title flies the camera back to the home sky and clears any open verse, chapter or lit word,
// without replaying the opening. The Sky button still keeps a lit word lit.
function backToFullSky() {
  closeList();
  clearSelection();
  clearWord();
  $('#q').value = '';
  flyHome();
}
$('#brandbtn').onclick = backToFullSky;

// Tonight's verse: one star, seeded by the local date, glows a little brighter. The centered line opens it.
// My constellation: every verse you open is saved on this device and joined by faint lines, in that order.
function drawTonight() {
  if (tonightK < 0) return;
  const sp = new Float32Array(3), sc = new Float32Array(3), ss = new Float32Array(1);
  const at = P(tonightK);
  sp.set(at.toArray(), 0);
  sc.set([1.35, 1.2, 0.75], 0);
  ss[0] = 6.5;
  tonightStars.geometry.dispose(); tonightStars.geometry = pointsGeom(sp, sc, ss);
  tonightStars.material.uniforms.uBoost.value = reducedMotion.matches ? 0 : 1.4;
  tonightHalo.position.copy(at);
  tonightHalo.scale.set(reducedMotion.matches ? 12 : 16, reducedMotion.matches ? 12 : 16, 1);
}
function drawConstellation() {
  const list = savedStars;
  if (!list.length) {
    csStars.geometry.dispose(); csStars.geometry = new THREE.BufferGeometry();
    csLines.geometry.dispose(); csLines.geometry = new THREE.BufferGeometry();
    wake();
    return;
  }
  const n = list.length;
  const sp = new Float32Array(n * 3), sc = new Float32Array(n * 3), ss = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = list[i];
    sp.set(P(k).toArray(), 3 * i);
    sc.set([col[3 * k] * 0.9 + 0.25, col[3 * k + 1] * 0.9 + 0.2, col[3 * k + 2] * 0.9 + 0.15], 3 * i);
    ss[i] = 3.4;
  }
  csStars.geometry.dispose(); csStars.geometry = pointsGeom(sp, sc, ss);
  const edges = constellationEdges(list);
  const SEGH = isPhone ? 8 : 12;
  const lp = new Float32Array(Math.max(0, edges.length) * SEGH * 6);
  const lc = new Float32Array(Math.max(0, edges.length) * SEGH * 6);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Vector3(), prev = new THREE.Vector3();
  let o = 0;
  for (let i = 0; i < edges.length; i++) {
    const ia = edges[i][0], ib = edges[i][1];
    P(ia, a); P(ib, b);
    const d = a.distanceTo(b);
    m.addVectors(a, b).multiplyScalar(0.5); m.y += d * 0.16;
    prev.copy(a);
    for (let s = 1; s <= SEGH; s++) {
      const t = s / SEGH, u = 1 - t;
      q.set(u * u * a.x + 2 * u * t * m.x + t * t * b.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y, u * u * a.z + 2 * u * t * m.z + t * t * b.z);
      for (const [pt, tt] of [[prev, (s - 1) / SEGH], [q, t]]) {
        lp.set([pt.x, pt.y, pt.z], o);
        for (let ch = 0; ch < 3; ch++) lc[o + ch] = (col[3 * ia + ch] * (1 - tt) + col[3 * ib + ch] * tt) * 0.85 + 0.18;
        o += 3;
      }
      prev.copy(q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(lc, 3));
  csLines.geometry.dispose(); csLines.geometry = g;
  wake();
}
function renderNightBar() {
  const tn = $('#tonight'), refEl = $('#tn-ref'), countEl = $('#cs-count'), mine = $('#mystars');
  if (!tn || tonightK < 0) return;
  const ref = refOf(tonightK);
  if (refEl) refEl.textContent = citeRef(ref);
  tn.setAttribute('aria-label', `Tonight's verse, ${ref}`);
  const n = savedStars.length;
  if (countEl) countEl.textContent = n ? String(n) : '';
  if (mine) mine.setAttribute('aria-label', n ? `My constellation, ${n} ${n === 1 ? 'star' : 'stars'}` : 'My constellation');
  measureWordBar();
}
function rememberStar(k) {
  const next = addStar(savedStars, k, N);
  if (next.length === savedStars.length) return;
  savedStars = saveStars(localStorage, next, N);
  drawConstellation();
  renderNightBar();
  if (!$('#starlist')?.hidden) renderStarList();
}
function renderStarList() {
  const box = $('#sl-body'); if (!box) return;
  box.replaceChildren();
  if (!savedStars.length) {
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = 'Open a star to begin your constellation.';
    box.append(meta);
    return;
  }
  for (const i of savedStars) {
    const d = document.createElement('button'); d.type = 'button'; d.className = 'item';
    const b = document.createElement('b'); b.textContent = citeRef(refOf(i));
    const sp = document.createElement('span'); if (text) sp.textContent = snippet(text[i], 110);
    d.append(b, sp); d.onclick = () => { select(i); closeStarList(); }; box.append(d);
  }
}
function showStarList() {
  closeWordList();
  const sl = $('#starlist'); if (!sl) return;
  renderStarList();
  sl.hidden = false;
  $('#mystars')?.setAttribute('aria-expanded', 'true');
  sl.focus({ preventScroll: true });
  announce(savedStars.length ? `Your constellation, ${savedStars.length} ${savedStars.length === 1 ? 'star' : 'stars'}.` : 'Open a star to begin your constellation.');
}
$('#tonight').onclick = () => { if (tonightK >= 0) { closeList(); select(tonightK); } };
$('#mystars').onclick = (e) => {
  if (!$('#starlist').hidden) { closeStarList(); return; }
  showStarList();
  if (e.detail === 0) ($('#starlist .item') || $('#sl-clear'))?.focus({ preventScroll: true });
};
$('#sl-close').onclick = () => { closeStarList(); };
$('#sl-clear').onclick = () => {
  savedStars = clearStars(localStorage);
  drawConstellation();
  renderNightBar();
  renderStarList();
  announce('Your constellation is cleared.');
};

$('#wander').onclick = () => {
  let k;
  if (lit) k = lit.hits[Math.floor(Math.random() * lit.hits.length)]; // wander among the lit verses
  else do { k = Math.floor(Math.random() * N); } while (deg[k] < 6);
  closeList(); select(k);
};

// picking: nearest projected star to the tap
const vp = new THREE.Matrix4();
function pick(cx, cy) {
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const e = vp.elements, w = innerWidth, h = innerHeight;
  let best = -1, bestD = (isPhone ? 26 : 18) ** 2;
  const test = (k, bonus) => {
    const x = pos[3 * k], y = pos[3 * k + 1], z = pos[3 * k + 2];
    const cw = e[3] * x + e[7] * y + e[11] * z + e[15]; if (cw <= 0.1) return;
    const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw * 0.5 + 0.5) * w;
    const sy = (1 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / cw * 0.5 + 0.5)) * h;
    const d = ((sx - cx) ** 2 + (sy - cy) ** 2) * bonus;
    if (d < bestD) { bestD = d; best = k; }
  };
  if (selected >= 0) for (const j of neighbors(selected)) test(j, 0.35); // connected stars are easier to hit
  for (let k = 0; k < N; k++) test(k, 1);
  return best;
}
let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; $('#help').style.opacity = 0; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return; const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved > 8 || dt > 600) return;
  closeList();
  const k = pick(ev.clientX, ev.clientY);
  if (k >= 0) { dismissVisitHint(); select(k); }
});

// ---------- search ----------
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = { psalm: 18, ps: 18, pss: 18, songofsongs: 21, song: 21, canticles: 21, revelations: 65, rev: 65, jn: 42, mt: 39, mk: 40, lk: 41, jhn: 42, phil: 49, phlm: 56, philemon: 56, judg: 6, jas: 58 };
const bookKeys = books.map((b) => norm(b.name));
function findBook(s) {
  s = norm(s.replace(/^(i{1,3})\s+(?=[a-z])/i, (m, r) => r.length + ' ')); if (!s) return -1;
  if (s in ALIAS) return ALIAS[s];
  let i = bookKeys.indexOf(s); if (i >= 0) return i;
  i = bookKeys.findIndex((k) => k.startsWith(s)); return i;
}
function parseRef(q) {
  const m = q.trim().match(/^((?:[1-3]|i{1,3})?\s*[a-z][a-z .]*?)\s*(\d+)(?:\s*[:.]\s*(\d+))?$/i);
  if (!m) return -1;
  const b = findBook(m[1]); if (b < 0) return -1;
  const c = +m[2], v = m[3] ? +m[3] : 1;
  if (c < 1 || c > books[b].chapters.length || v < 1 || v > books[b].chapters[c - 1]) return -1;
  return chStart[b][c - 1] + v - 1;
}
sky.parseRef = parseRef;
tonightK = verseOfTheNight(localDateKey(), tonightIndexes(tonightData.verses, parseRef));
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

// ---------- light up a word ----------
// A word lights every verse that contains it, part of a word included (Michael, Dec 3, 2026: "Part of the word as well.").
// It stays lit until × in the word bar clears it or another word replaces it.
let lit = null, waitingWord = '', foldedText = null;
const litIndex = () => foldedText || (foldedText = text.map(fold));
function lightWord(w, { overview = false } = {}) {
  const hits = findWord(litIndex(), w);
  if (!hits.length) return 0;
  lit = { word: w, hits, counts: perBook(hits, vBook, books.length) };
  waitingWord = '';
  const n = hits.length, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3), ss = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const i = hits[j];
    sp[3 * j] = pos[3 * i]; sp[3 * j + 1] = pos[3 * i + 1]; sp[3 * j + 2] = pos[3 * i + 2];
    sc[3 * j] = 1.0; sc[3 * j + 1] = 0.84; sc[3 * j + 2] = 0.5; ss[j] = 3.2;
  }
  searchStars.geometry.dispose(); searchStars.geometry = pointsGeom(sp, sc, ss);
  searchStars.material.uniforms.uBoost.value = reducedMotion.matches ? 0 : 0.6;
  if (overview) { if (selected >= 0) clearSelection(); flyHome(); } // a typed word: show the whole sky lit
  setGains(); renderWordBar(); updateWalk(); syncUrl();
  if (selected >= 0) renderVerseText(selected);
  wake(300);
  return n;
}
function clearWord(say = false) {
  if (!lit && !waitingWord) return;
  lit = null; waitingWord = '';
  searchStars.geometry.dispose(); searchStars.geometry = new THREE.BufferGeometry();
  closeList(); setGains(); renderWordBar(); updateWalk(); syncUrl();
  if (selected >= 0) renderVerseText(selected);
  wake();
  if (say) announce('The lit word is cleared.');
}
function announceLit() {
  if (!lit) return;
  const { word, hits } = lit, a = refOf(hits[0]), b = refOf(hits[hits.length - 1]);
  announce(`“${word}” shines in ${plural(hits.length, 'verse')}${hits.length > 1 ? `, from ${a} to ${b}` : `, ${a}`}.`);
}

// The word bar: the word and its count, where it appears from Genesis to Revelation, its first and last verse.
const wordBar = $('#wordbar'), strip = $('#wb-strip');
const bars = books.map((b, bi) => { const s = document.createElement('span'); s.className = 'wb-bar' + (bi >= NT ? ' nt' : ''); strip.append(s); return s; });
function renderWordBar() {
  document.body.classList.toggle('word-lit', !!lit);
  document.body.classList.toggle('reading', selected >= 0);
  if (!lit && !waitingWord) { wordBar.hidden = true; measureWordBar(); return; }
  wordBar.hidden = false;
  $('#wb-word').textContent = `“${lit ? lit.word : waitingWord}”`;
  if (!lit) {
    $('#wb-count').textContent = textFailed ? 'the verses did not load' : 'lighting… the verses are still loading';
    wordBar.classList.add('waiting'); measureWordBar(); return;
  }
  wordBar.classList.remove('waiting');
  const { hits, counts } = lit, at = selected >= 0 ? hitIndex(hits, selected) : -1;
  $('#wb-count').textContent = at >= 0 ? `${(at + 1).toLocaleString()} of ${hits.length.toLocaleString()}` : plural(hits.length, 'verse');
  const max = Math.max(...counts);
  counts.forEach((n, bi) => {
    bars[bi].style.setProperty('--h', n ? (0.2 + 0.8 * Math.sqrt(n / max)).toFixed(3) : '0');
    bars[bi].classList.toggle('none', !n);
    bars[bi].title = n ? `${books[bi].name}: ${plural(n, 'verse')}` : '';
  });
  const top = counts.map((n, bi) => [n, bi]).filter(([n]) => n).sort((x, y) => y[0] - x[0]).slice(0, 3).map(([n, bi]) => `${books[bi].name} ${n}`);
  strip.setAttribute('aria-label', `Where “${lit.word}” appears: ${plural(counts.filter(Boolean).length, 'book')}, most in ${top.join(', ')}`);
  $('#wb-first .wb-ref').textContent = refOf(hits[0]);
  $('#wb-last .wb-ref').textContent = refOf(hits[hits.length - 1]);
  $('#wb-last').hidden = hits.length < 2;
  measureWordBar();
}
// On wider screens the verse panel sits below the word bar.
function measureWordBar() {
  const head = Math.ceil($('#top').getBoundingClientRect().bottom) + 8;
  document.documentElement.style.setProperty('--head', `${head}px`);
  document.documentElement.style.setProperty('--wb', wordBar.hidden ? '0px' : `${wordBar.offsetHeight + 6}px`);
}
addEventListener('resize', measureWordBar);
drawTonight();
drawConstellation();
renderNightBar();
strip.addEventListener('click', (e) => {
  if (!lit) return;
  const r = strip.getBoundingClientRect();
  const b = Math.min(books.length - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * books.length)));
  for (let d = 0; d < books.length; d++) { // the nearest book that holds the word
    for (const bb of [b - d, b + d]) {
      if (bb >= 0 && bb < books.length && lit.counts[bb]) { closeList(); select(nextHit(lit.hits, bookStart[bb] - 1)); return; }
    }
  }
});
$('#wb-first').onclick = () => { if (lit) { closeList(); select(lit.hits[0]); } };
$('#wb-last').onclick = () => { if (lit) { closeList(); select(lit.hits[lit.hits.length - 1]); } };
// From the keyboard, × hands the focus to the search box; a tap leaves it alone, so a phone's keyboard stays closed.
$('#wb-clear').onclick = (e) => { clearWord(true); $('#q').value = ''; if (e.detail === 0) $('#q').focus({ preventScroll: true }); };
// From the keyboard (Enter or Space: a click with no pointer), List moves the focus to the first verse in it.
$('#wb-list').onclick = (e) => {
  if (!$('#results').hidden) { closeList(); return; }
  showList();
  if (e.detail === 0) $('#results .item')?.focus({ preventScroll: true });
};
// Share: the phone's share sheet where there is one, otherwise the link is copied.
$('#wb-share').onclick = async () => {
  if (!lit) return;
  const url = location.origin + location.pathname + wordQuery(lit.word) + (selected >= 0 ? '#' + refToken(selected) : '');
  sky.lastShare = url;
  if (navigator.share) {
    try { await navigator.share({ title: 'Bible Night Sky', text: `“${lit.word}” in the Bible Night Sky`, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  let copied = false;
  try { await navigator.clipboard.writeText(url); copied = true; } catch { /* no clipboard: the address bar holds the link */ }
  const note = copied ? 'Link copied' : 'Copy the link from the address bar';
  $('#wb-note').textContent = note; announce(note + '.');
  clearTimeout(shareNote); shareNote = setTimeout(() => { $('#wb-note').textContent = ''; }, 2400);
};
let shareNote = 0;

// Tap a word in the verse to light it.
const tapHintUsed = () => { try { return localStorage.getItem('sky.tapword') === 'used'; } catch { return false; } };
$('#taphint').textContent = `${isPhone ? 'Tap' : 'Click'} a word to light it across the Bible.`;
function caretOffset(el, x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
  else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
  if (!node || node.nodeType !== 3 || !el.contains(node)) return -1;
  let total = 0;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) { if (t === node) return total + off; total += t.nodeValue.length; }
  return -1;
}
$('#vtext').addEventListener('click', (e) => {
  if (selected < 0 || !text) return;
  const s = getSelection();
  if (s && !s.isCollapsed && $('#vtext').contains(s.anchorNode)) return; // selecting text to copy, not tapping
  const off = caretOffset($('#vtext'), e.clientX, e.clientY);
  const w = off < 0 ? '' : wordAt(text[selected], off);
  if (!isLightable(w)) return;
  $('#q').value = w; closeList();
  if (lightWord(w)) {
    announceLit();
    try { localStorage.setItem('sky.tapword', 'used'); } catch { /* no storage */ }
    $('#taphint').hidden = true;
  }
});

// The list of lit verses opens from the word bar, so the sky stays in view.
function closeWordList() { $('#results').hidden = true; $('#wb-list').setAttribute('aria-expanded', 'false'); }
function closeStarList() {
  const sl = $('#starlist');
  if (!sl || sl.hidden) return;
  sl.hidden = true;
  $('#mystars')?.setAttribute('aria-expanded', 'false');
}
function closeList() { closeWordList(); closeStarList(); }
function showMessage(msg) {
  closeStarList();
  const box = $('#results'), meta = document.createElement('div');
  meta.className = 'meta'; meta.textContent = msg;
  box.replaceChildren(meta); box.hidden = false;
  $('#wb-list').setAttribute('aria-expanded', 'false');
  announce(msg);
}
function showList() {
  if (!lit) return;
  closeStarList();
  const box = $('#results'), { word, hits } = lit, meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = `“${word}” shines in ${plural(hits.length, 'verse')}${hits.length > 80 ? ' · showing the first 80' : ''}`;
  box.replaceChildren(meta);
  for (const i of hits.subarray(0, 80)) {
    const d = document.createElement('button'); d.type = 'button'; d.className = 'item';
    const b = document.createElement('b'); b.textContent = refOf(i);
    const sp = document.createElement('span'); sp.textContent = snippet(text[i], 110);
    d.append(b, sp); d.onclick = () => { select(i); closeList(); }; box.appendChild(d); // select first: the verse remembers what opened it
  }
  box.hidden = false;
  $('#wb-list').setAttribute('aria-expanded', 'true');
  announce(meta.textContent);
}
function search(q) {
  q = q.trim();
  if (!q) { closeList(); clearWord(); return { kind: 'none' }; }
  dismissVisitHint();
  const k = parseRef(q);
  if (k >= 0) { closeList(); select(k); $('#q').blur(); return { kind: 'ref', k }; }
  const w = normalizeWord(q);
  if (!isLightable(w)) {
    showMessage(/^[a-z' -]*$/.test(w) && w.replace(/[^a-z]/g, '').length < MIN_WORD ? 'Type two letters or more to light a word.' : `No verse or reference matches “${q}”.`);
    return { kind: 'none' };
  }
  if (!text) {
    // a word needs the verse text; light it the moment the text arrives
    showMessage(textFailed ? NO_TEXT : `Searching for “${q}”… the verses are still loading.`);
    if (!textFailed) textReady.then(() => { if (!$('#results').hidden && $('#q').value.trim() === q) search(q); }, () => showMessage(NO_TEXT));
    return { kind: 'waiting' };
  }
  const n = lightWord(w, { overview: true });
  if (!n) { clearWord(); showMessage(`No verse or reference matches “${q}”.`); return { kind: 'word', hits: 0 }; }
  closeList(); announceLit();
  return { kind: 'word', hits: n };
}
// Escape closes the list when the search box, the word bar or the list has focus, otherwise an open verse.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
  if (chapterOpen()) { e.preventDefault(); closeChapter(); return; }
  const box = $('#results'), a = document.activeElement;
  if (!box.hidden && box.contains(a)) { closeWordList(); $('#wb-list').focus({ preventScroll: true }); return; }
  if (!box.hidden && ($('#toolbar').contains(a) || wordBar.contains(a))) { closeWordList(); return; }
  const sl = $('#starlist');
  if (sl && !sl.hidden) {
    e.preventDefault();
    closeStarList();
    if (sl.contains(a)) $('#mystars')?.focus({ preventScroll: true });
    return;
  }
  if (!panelEl.hidden) { e.preventDefault(); clearSelection(); }
});
$('#searchform').addEventListener('submit', (e) => { e.preventDefault(); search($('#q').value); });
$('#q').addEventListener('input', () => { if (!$('#q').value) { closeList(); clearWord(); } });

// ---------- recorded audio ----------
// One native <audio preload="none"> shared by the verse panel and the chapter sheet. The R2 manifest says
// which chapters are recorded; if a chapter is missing, or the manifest did not load, the control stays hidden.
// The verse panel plays only the open verse, using the per-verse timings shipped in timings/<slug>.json.
// The chapter sheet always plays the whole chapter. If the timings for a book cannot be loaded, the verse
// panel falls back to the whole chapter and its labels say "chapter audio".
const chapterAudioEl = $('#chapteraudio');
const audioControls = [...document.querySelectorAll('[data-caudio]')].map((el) => ({
  el, kind: el.closest('#chapter') ? 'chapter' : 'panel',
  btn: el.querySelector('.caudio-btn'), seek: el.querySelector('.caudio-seek'), time: el.querySelector('.caudio-time'),
}));
let audioManifest = null, audioKey = null, audioVerse = -1, audioSel = -2;
fetch(`${AUDIO_BASE}/manifest.json`)
  .then((r) => (r.ok ? r.json() : null))
  .then((m) => { audioManifest = m; if (selected >= 0) syncChapterAudio(selected); })
  .catch(() => { audioManifest = null; });

// Book timing files, fetched once each and kept. A failed fetch is forgotten so a later verse can retry.
const bookTimings = new Map();
function loadBookTimings(bookName) {
  const slug = bookSlug(bookName);
  if (!bookTimings.has(slug)) {
    const p = fetch(timingsUrl(bookName))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d) => { if (!d) bookTimings.delete(slug); return d; });
    bookTimings.set(slug, p);
  }
  return bookTimings.get(slug);
}
let verseSpanData = null;   // [start, end] of the open verse, or null when unknown or failed
let timingsSettled = true;  // false while the open verse's book timings are still loading
let stopAt = null;          // verse end in seconds while the verse panel's playback is limited to one verse
let pendingSeek = null;     // a position to apply once the audio has metadata
let dragging = null;        // the slider being dragged, so playback does not move its thumb

const audioPlaying = () => !!chapterAudioEl && !chapterAudioEl.paused && !chapterAudioEl.ended;

function syncChapterAudio(k) {
  if (!chapterAudioEl) return;
  const b = k >= 0 ? chapterBounds(k, chapterData()) : null;
  const key = b ? chapterKey(books[b.book].name, b.ch) : null;
  const available = !!key && hasChapter(audioManifest, key);
  const changedVerse = k !== audioSel;
  if (changedVerse && audioSel !== -2) stopChapterAudio(true); // moved to another verse or chapter
  audioSel = k;
  audioKey = available ? key : null;
  audioVerse = b ? k - b.start : -1;
  if (changedVerse) {
    verseSpanData = null;
    timingsSettled = !available;
    if (available) {
      const want = k;
      loadBookTimings(books[b.book].name).then((d) => {
        if (selected !== want) return;
        verseSpanData = verseTiming(d, key, audioVerse);
        timingsSettled = true;
        paintChapterAudio();
      });
    }
  }
  for (const c of audioControls) c.el.hidden = !available;
  paintChapterAudio();
}

/** The stretch of the chapter one control's slider and clock cover. */
function controlSpan(c) {
  const dur = chapterAudioEl ? chapterAudioEl.duration : NaN;
  if (c.kind === 'panel') return spanFor(verseSpanData ? 'verse' : 'chapter', verseSpanData, dur);
  return spanFor('chapter', null, dur);
}
const panelVerseMode = () => !!verseSpanData;

function controlWords(c) {
  // what the control plays, for labels: the verse panel says "verse" only when it really plays one verse
  return c.kind === 'panel' && panelVerseMode() ? 'verse' : 'chapter';
}
function controlTitle(c) {
  const b = selected >= 0 ? chapterBounds(selected, chapterData()) : null;
  if (!b) return '';
  return c.kind === 'panel' && panelVerseMode() ? refOf(selected) : chapterTitle(b, refName);
}

function paintChapterAudio() {
  if (!chapterAudioEl) return;
  const cur = chapterAudioEl.currentTime;
  const playing = audioPlaying();
  for (const c of audioControls) {
    const span = controlSpan(c);
    const len = Math.max(0, span.end - span.start);
    const off = offsetInSpan(cur, span);
    const words = controlWords(c), title = controlTitle(c);
    c.el.classList.toggle('is-playing', playing);
    c.btn.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${words} audio${title ? ', ' + title : ''}`);
    if (dragging !== c.seek) {
      const v = sliderValue(cur, span);
      c.seek.value = String(v);
      c.seek.style.setProperty('--caudio-pct', (v / 10).toFixed(2) + '%');
    }
    const label = len > 0 ? `${clockText(off)} / ${clockText(len)}` : clockText(off);
    c.time.textContent = label;
    c.seek.setAttribute('aria-label', `${words === 'verse' ? 'Verse' : 'Chapter'} audio position`);
    c.seek.setAttribute('aria-valuetext', len > 0 ? `${clockText(off)} of ${clockText(len)}` : clockText(off));
  }
}
function stopChapterAudio(reset = false) {
  if (!chapterAudioEl) return;
  chapterAudioEl.pause();
  clearVerseStop();
  stopAt = null;
  if (reset) { pendingSeek = null; try { chapterAudioEl.currentTime = 0; } catch { /* not loaded yet */ } }
}
function seekAudio(t) {
  if (chapterAudioEl.readyState >= 1) { try { chapterAudioEl.currentTime = t; pendingSeek = null; } catch { pendingSeek = t; } }
  else pendingSeek = t;
}
async function toggleAudio(c) {
  if (!chapterAudioEl || !audioKey || selected < 0) return;
  if (audioPlaying()) {
    if (c.kind === 'chapter' && stopAt !== null) { clearVerseStop(); stopAt = null; paintChapterAudio(); return; } // verse playing: one press continues as the chapter
    chapterAudioEl.pause();
    if (stopAt !== null) { clearTimeout(stopTimer); stopTimer = null; clearTimeout(fadeTimer); fadeTimer = null; restoreLevel(); }
    return;
  }
  if (c.kind === 'panel' && !timingsSettled) {
    const want = selected;
    const d = await loadBookTimings(books[chapterBounds(selected, chapterData()).book].name);
    if (selected !== want) return;
    verseSpanData = verseTiming(d, audioKey, audioVerse);
    timingsSettled = true;
  }
  const verseMode = c.kind === 'panel' && panelVerseMode();
  setupFade();
  resumeAudioCtx();
  const resumeVerse = stopAt !== null; // paused by hand in the middle of a verse
  if (!resumeVerse) clearVerseStop();
  stopAt = null;
  const span = controlSpan(c);
  const url = chapterUrl(audioKey);
  if (chapterAudioEl.getAttribute('src') !== url) { chapterAudioEl.src = url; pendingSeek = null; }
  const from = playFrom(pendingSeek ?? chapterAudioEl.currentTime, span, chapterAudioEl.ended || verseEnded);
  verseEnded = false;
  if (Math.abs((pendingSeek ?? chapterAudioEl.currentTime) - from) > 0.01 || pendingSeek !== null) seekAudio(from);
  try { await chapterAudioEl.play(); } catch (e) { sky.errors.push(String(e)); }
  if (verseMode) {
    if (resumeVerse && verseEnd !== null) { stopAt = verseEnd; armVerseStop(); requestAnimationFrame(watchVerseEnd); }
    else beginVerseStop(verseSpanData[1]);
  }
}
for (const c of audioControls) c.btn.addEventListener('click', () => toggleAudio(c));

// ---------- stopping at the end of a verse ----------
// The verse end can fall between timeupdate events (about 250 ms apart), so the stop is scheduled with a timer
// computed from the time remaining, and an animation-frame check backs the timer up. Playback pauses at
// stopPoint = verse end - margin, after a short fade (FADE_SECONDS) that ends at the stop point, so a late
// pause on a phone lands in the pause before the next verse rather than in its first word.
let verseEnd = null;        // the verse end from the timing file while verse-limited playback runs
let stopPoint = null;       // where playback pauses: verseEnd - margin
let stopTimer = null, fadeTimer = null;
let verseEnded = false;     // true after a verse stopped by itself, so the next press starts it over
let fadeKind = null;        // 'webaudio' | 'element' | 'none'
let audioCtx = null, gainNode = null;

const IOS = isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints || 0);

// Can the sound be faded? Try the Web Audio API first (works on iPhone and iPad, where audio.volume is
// read-only). The R2 bucket allows cross-origin GET and HEAD, and the <audio> has crossorigin="anonymous".
function setupFade() {
  if (fadeKind !== null || !chapterAudioEl) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    try {
      audioCtx = new AC();
      const src = audioCtx.createMediaElementSource(chapterAudioEl);
      gainNode = audioCtx.createGain();
      src.connect(gainNode).connect(audioCtx.destination);
      fadeKind = 'webaudio';
    } catch { audioCtx = null; gainNode = null; }
  }
  if (fadeKind === null) {
    // element volume: works unless the browser ignores it (iPhone, iPad)
    let ok = false;
    try { const v = chapterAudioEl.volume; chapterAudioEl.volume = 0.5; ok = Math.abs(chapterAudioEl.volume - 0.5) < 0.01; chapterAudioEl.volume = v; } catch { ok = false; }
    fadeKind = ok && !IOS ? 'element' : 'none';
  }
  sky.audioFade = fadeKind;
}
function resumeAudioCtx() {
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
}
function getLevel() {
  if (fadeKind === 'webaudio') return gainNode.gain.value;
  return chapterAudioEl ? chapterAudioEl.volume : 1;
}
function setLevel(v) {
  v = Math.max(0, Math.min(1, v));
  if (fadeKind === 'webaudio') {
    const g = gainNode.gain, now = audioCtx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(v, now);
  } else if (fadeKind === 'element') {
    try { chapterAudioEl.volume = v; } catch { /* read-only */ }
  }
}
function fadeLevelTo(v, seconds) {
  if (fadeKind === 'webaudio') {
    const g = gainNode.gain, now = audioCtx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(v, now + Math.max(0.005, seconds));
  } else if (fadeKind === 'element') {
    // step the element volume down in small slices
    const from = chapterAudioEl.volume, steps = Math.max(1, Math.round(seconds / 0.01));
    let i = 0;
    const tick = () => {
      i++;
      try { chapterAudioEl.volume = from + (v - from) * (i / steps); } catch { /* read-only */ }
      if (i < steps && audioPlaying() && stopAt !== null) fadeTimer = setTimeout(tick, (seconds * 1000) / steps);
    };
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(tick, (seconds * 1000) / steps);
  }
}
function restoreLevel() {
  clearTimeout(fadeTimer); fadeTimer = null;
  if (fadeKind === 'webaudio' || fadeKind === 'element') setLevel(1);
}

function clearVerseStop() {
  clearTimeout(stopTimer); stopTimer = null;
  verseEnd = null; stopPoint = null;
  restoreLevel();
}

/** Arm the timer and fade for the current verse stop point, from where playback is now. */
function armVerseStop() {
  clearTimeout(stopTimer); stopTimer = null;
  clearTimeout(fadeTimer); fadeTimer = null;
  if (!chapterAudioEl || stopAt === null || stopPoint === null || !audioPlaying()) return;
  const rate = chapterAudioEl.playbackRate || 1;
  const cur = chapterAudioEl.currentTime;
  if (cur >= stopPoint) { finishVerse(); return; }
  const fadeStart = stopPoint - FADE_SECONDS;
  if (fadeKind === 'webaudio') {
    // schedule the fade on the audio clock now, so a late timer or frame cannot delay it
    const g = gainNode.gain, now = audioCtx.currentTime;
    const tFade = now + msUntil(fadeStart, cur, rate) / 1000;
    const tStop = now + Math.max(0.005, msUntil(stopPoint, cur, rate) / 1000);
    g.cancelScheduledValues(now);
    if (tFade > now) { g.setValueAtTime(1, now); g.setValueAtTime(1, tFade); }
    else g.setValueAtTime(Math.max(0, Math.min(1, (stopPoint - cur) / FADE_SECONDS)), now);
    g.linearRampToValueAtTime(0, tStop);
  } else if (fadeKind === 'element') {
    if (cur >= fadeStart) fadeLevelTo(0, (stopPoint - cur) / rate);
    else {
      restoreLevel();
      fadeTimer = setTimeout(() => { if (stopAt !== null && audioPlaying()) fadeLevelTo(0, FADE_SECONDS / rate); }, msUntil(fadeStart, cur, rate));
    }
  }
  stopTimer = setTimeout(() => { stopTimer = null; checkVerseEnd(); }, msUntil(stopPoint, cur, rate));
}

function checkVerseEnd() {
  if (!chapterAudioEl || stopAt === null || stopPoint === null || !audioPlaying()) return;
  if (chapterAudioEl.currentTime >= stopPoint) { finishVerse(); return; }
  // the timer fired early (clock drift or a stall): wait for the rest
  const rate = chapterAudioEl.playbackRate || 1;
  clearTimeout(stopTimer);
  stopTimer = setTimeout(() => { stopTimer = null; checkVerseEnd(); }, Math.max(5, msUntil(stopPoint, chapterAudioEl.currentTime, rate)));
}

function finishVerse() {
  if (!chapterAudioEl || verseEnd === null) return;
  sky.verseStop = { pausedAt: chapterAudioEl.currentTime, verseEnd, stopPoint, fade: fadeKind, level: getLevel() }; // for the tests
  chapterAudioEl.pause();
  const end = verseEnd;
  clearTimeout(stopTimer); stopTimer = null;
  clearTimeout(fadeTimer); fadeTimer = null;
  stopAt = null; verseEnd = null; stopPoint = null;
  verseEnded = true;
  // show the verse as finished (slider at the end) and leave the position at the verse end
  try { if (Math.abs(chapterAudioEl.currentTime - end) > 0.005) chapterAudioEl.currentTime = end; } catch { /* ignore */ }
  restoreLevel();
  paintChapterAudio();
}

/** Start limiting playback to one verse ending at end. */
function beginVerseStop(end) {
  setupFade();
  verseEnded = false;
  verseEnd = end;
  stopAt = end;
  stopPoint = verseStopPoint(end, stopMargin(IOS, fadeKind !== 'none'));
  armVerseStop();
  requestAnimationFrame(watchVerseEnd);
}

// Backup for the timer: check the clock every animation frame while a verse plays.
function watchVerseEnd() {
  if (!chapterAudioEl || stopAt === null || stopPoint === null || !audioPlaying()) return;
  if (chapterAudioEl.currentTime >= stopPoint) { finishVerse(); return; }
  requestAnimationFrame(watchVerseEnd);
}

// Slider: drag or tap with mouse or touch (native range), and arrow keys / Home / End (native range).
for (const c of audioControls) {
  const seek = c.seek;
  const apply = () => {
    if (!chapterAudioEl || !audioKey) return;
    const span = controlSpan(c);
    const t = sliderTime(seek.value, span);
    if (audioPlaying()) { // a seek hands playback to this control's scope
      const verse = c.kind === 'panel' && panelVerseMode();
      if (verse) {
        if (stopAt === null) beginVerseStop(verseSpanData[1]);
        else armVerseStop(); // re-time the stop and fade from the new position
      } else if (stopAt !== null) { clearVerseStop(); stopAt = null; }
    } else if (verseEnded && Math.abs(t - controlSpan(c).end) > 0.01) {
      verseEnded = false; // moved away from the end while paused
    }
    seek.style.setProperty('--caudio-pct', (Number(seek.value) / 10).toFixed(2) + '%');
    const url = chapterUrl(audioKey);
    if (chapterAudioEl.getAttribute('src') !== url) chapterAudioEl.src = url;
    seekAudio(t);
    const len = Math.max(0, span.end - span.start), off = offsetInSpan(t, span);
    c.time.textContent = len > 0 ? `${clockText(off)} / ${clockText(len)}` : clockText(off);
  };
  // Arrow keys step 5 s (1 s when the span is under 10 s); Page Up / Page Down step 15 s.
  seek.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 1, PageDown: -1 }[e.key];
    if (!dir || !chapterAudioEl || !audioKey) return;
    e.preventDefault();
    const span = controlSpan(c);
    const step = e.key === 'PageUp' || e.key === 'PageDown' ? 15 : keyStepSeconds(span.end - span.start);
    const cur = chapterAudioEl.readyState >= 1 ? chapterAudioEl.currentTime : (pendingSeek ?? span.start);
    const base = Math.max(span.start, Math.min(span.end, cur));
    seek.value = String(sliderValue(Math.max(span.start, Math.min(span.end, base + dir * step)), span));
    apply();
  });
  seek.addEventListener('pointerdown', () => { dragging = seek; seek.classList.add('pointer-focus'); });
  seek.addEventListener('blur', () => seek.classList.remove('pointer-focus'));
  const release = () => { if (dragging === seek) { dragging = null; paintChapterAudio(); } };
  seek.addEventListener('pointerup', release);
  seek.addEventListener('pointercancel', release);
  seek.addEventListener('input', apply);
  seek.addEventListener('change', () => { apply(); release(); });
}

if (chapterAudioEl) {
  chapterAudioEl.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null) { const t = pendingSeek; pendingSeek = null; try { chapterAudioEl.currentTime = t; } catch { /* ignore */ } }
    paintChapterAudio();
  });
  for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'seeked']) {
    chapterAudioEl.addEventListener(ev, () => {
      if ((ev === 'play' || ev === 'seeked') && stopAt !== null) { armVerseStop(); requestAnimationFrame(watchVerseEnd); }
      if (ev === 'ended') { clearVerseStop(); stopAt = null; }
      paintChapterAudio();
    });
  }
}

// ---------- loop ----------
// Every frame is drawn while something moves (a drag or zoom easing out, a camera flight, the opening and
// its shooting stars, labels fading, a moment after wake()). When nothing moves, only the twinkle runs,
// drawn 25 times a second.
const IDLE_FRAME = 40; // ms between idle frames: 25 fps
let nextIdleFrame = 0, labelsEasing = false;
sky.frames = 0; // frames drawn, for the tests
const tmp = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  let moving = !!fly;
  if (fly) {
    const t = Math.min(1, (now - fly.t0) / fly.dur), e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    controls.target.lerpVectors(fly.fromT, fly.toT, e);
    camera.position.lerpVectors(fly.fromC, fly.toC, e); camera.position.y += Math.sin(Math.PI * e) * fly.lift;
    camera.lookAt(controls.target);
    if (t >= 1) { fly = null; controls.enabled = true; }
  } else if (controls.update()) moving = true;
  if (sky.afterFrame.length || labelsEasing || now < wakeUntil) moving = true;
  if (!moving) {
    if (now < nextIdleFrame) return;
    nextIdleFrame = now - nextIdleFrame > IDLE_FRAME ? now + IDLE_FRAME : nextIdleFrame + IDLE_FRAME;
  } else nextIdleFrame = now + IDLE_FRAME;
  sky.frames++;
  uniforms.uTime.value = now / 1000;
  // labels
  const camDist = camera.position.distanceTo(controls.target), w = innerWidth, h = innerHeight;
  const zones = labelZones();
  if (zones.length && !labelsSized) { for (const l of labels) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; } labelsSized = true; }
  const ease = lastFrame ? 1 - Math.exp(-(now - lastFrame) / 120) : 1; lastFrame = now;
  let easing = false;
  for (const l of labels) {
    tmp.copy(l.c).project(camera);
    const d = camera.position.distanceTo(l.c);
    const big = Math.sqrt(l.n) * 9; // bigger books stay labelled from farther away
    let op = tmp.z < 1 ? Math.max(0, Math.min(1, (big * 1.5 + 220 - d) / 140)) : 0;
    if (camDist < 25) op *= 0.35;
    const x = (tmp.x * 0.5 + 0.5) * w, y = (1 - (tmp.y * 0.5 + 0.5)) * h;
    const want = zones.length && op >= 0.02 && underZone(l, x, y, zones) ? 0 : 1;
    l.k = l.k === undefined ? want : l.k + (want - l.k) * ease;
    if (Math.abs(want - l.k) > 0.01) easing = true;
    op *= l.k;
    if (op < 0.02) { l.el.style.opacity = 0; continue; }
    l.el.style.opacity = op.toFixed(2);
    l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%)`;
  }
  labelsEasing = easing;
  renderer.render(scene, camera);
  for (let i = 0; i < sky.afterFrame.length; i++) sky.afterFrame[i](now);
}
requestAnimationFrame(frame);

// deep link: #John+3:16
const deepK = (() => { const q = hashQuery(location.hash); return q ? parseRef(q) : -1; })();
if (deepK >= 0) setTimeout(() => select(deepK), 600);
// shared word link: ?word=light (with #Psalm+119:105 when a verse was open)
const startWord = wordParam(location.search);
if (startWord) {
  $('#q').value = startWord;
  const go = () => { waitingWord = ''; if (lightWord(startWord)) announceLit(); else renderWordBar(); };
  if (text) go();
  else { waitingWord = startWord; renderWordBar(); textReady.then(go, () => renderWordBar()); }
}

Object.assign(sky, { ready: true, stats: { stars: stars.geometry.attributes.position.count, links: M, lineVertices: lineVerts, books: books.length }, select, search, refOf, neighbors: (k) => Array.from(neighbors(k)), project: (k) => { const v = P(k).project(camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (1 - (v.y * 0.5 + 0.5)) * innerHeight }; } });
Object.defineProperties(sky, {
  selected: { get: () => selected }, flying: { get: () => !!fly }, textLoaded: { get: () => !!text },
  cam: { get: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, tx: controls.target.x, ty: controls.target.y, tz: controls.target.z }) },
  lit: { get: () => (lit ? { word: lit.word, count: lit.hits.length, hits: Array.from(lit.hits), counts: lit.counts.slice() } : null) },
  litStars: { get: () => searchStars.geometry.attributes.position?.count || 0 },
  tonight: { get: () => tonightK },
  constellation: { get: () => savedStars.slice() },
  chapter: { get: () => {
    if (!chapterOpen() || selected < 0) return null;
    const b = chapterBounds(selected, chapterData());
    if (!b) return null;
    return { title: chapterTitle(b, refName), start: b.start, end: b.end, count: b.count, current: selected };
  } },
});
// First-visit hint over the sky. It stays until the first star tap or the first search, then never returns.
const VISIT_HINT_KEY = 'sky.visithint';
const visitHintUsed = () => { try { return localStorage.getItem(VISIT_HINT_KEY) === 'used'; } catch { return false; } };
function dismissVisitHint() {
  const el = $('#visithint');
  if (el) el.hidden = true;
  try { localStorage.setItem(VISIT_HINT_KEY, 'used'); } catch { /* no storage */ }
}
function showVisitHint() {
  if (visitHintUsed()) return;
  if (deepK >= 0 || fromLibrary(location.search) || !!startWord) return;
  const el = $('#visithint');
  if (el) el.hidden = false;
}

function settleBrand(brand) {
  (brand || $('#brand'))?.classList.add('settled');
  const btn = $('#brandbtn');
  if (btn) btn.tabIndex = 0;
}
function settleTitle() {
  const ld = $('#loading');
  const intro = ld && ld.querySelector('.title');
  const brand = $('#brand');
  const starline = ld && ld.querySelector('.starline');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Opened on a verse (the Library's moon and Night sky links, or any #Book+1:1 link) or on a shared lit word
  // (?word=light; Michael, Dec 3, 2026: "Yes"): no opening, so nothing covers the verse or the lit sky.
  const opensVerse = deepK >= 0 || fromLibrary(location.search) || !!startWord;
  // The full opening plays once per tab session; later visits in the same session skip it.
  const OPENING_KEY = 'sky.opening', QUICK_FADE = 400; // ms, under the 0.5 s limit
  let played = false;
  try { played = sessionStorage.getItem(OPENING_KEY) === 'played'; } catch { /* no storage: play it */ }
  let holdTimer = 0, flightTimer = 0, skipped = false, finishFlight = null;

  // The words of the title and its star line, so book labels can step out from under them.
  const textBox = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  const measureTitle = () => {
    if (!intro) return;
    const a = textBox(intro), b = starline ? textBox(starline) : a;
    titleZone = padRect({ left: Math.min(a.left, b.left), top: a.top, right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }, 8);
  };
  window.addEventListener('resize', () => { if (titleZone) measureTitle(); });

  const fadeInBrand = (removeDelay) => {
    settleBrand(brand);
    document.body.dataset.titleFlight = 'done';
    const reveal = () => { titleZone = null; showVisitHint(); };
    if (!ld) { reveal(); return; }
    const ms = Math.max(120, removeDelay);
    if (!titleZone) measureTitle();
    ld.style.transition = `opacity ${ms}ms ease`;
    ld.style.opacity = 0;
    ld.style.pointerEvents = 'none';
    setTimeout(() => { ld.remove(); reveal(); }, ms);
  };

  const detachSkip = () => {
    window.removeEventListener('pointerdown', onSkip, true);
    window.removeEventListener('click', onSkip, true);
    window.removeEventListener('keydown', onSkip, true);
  };

  const skipToSettled = () => {
    if (skipped) return;
    skipped = true;
    clearTimeout(holdTimer);
    clearTimeout(flightTimer);
    detachSkip();
    if (finishFlight) finishFlight();
    else fadeInBrand(280);
  };

  const onSkip = (e) => {
    if (e.type === 'keydown') {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target;
      const tag = (el && el.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable)) return;
      if (e.key !== 'Escape' && e.key !== 'Enter' && e.key !== ' ') return;
      if (e.key !== 'Escape' && (tag === 'BUTTON' || tag === 'A')) return;
      e.preventDefault();
    } else if (e.type !== 'pointerdown' && e.type !== 'click') return; // any tap or click skips the opening
    skipToSettled();
  };

  if (!ld) { settleBrand(brand); return; }
  if (reduced || !intro || !brand) {
    fadeInBrand(reduced ? 280 : 1300);
    return;
  }
  if (opensVerse || played) { fadeInBrand(QUICK_FADE); return; }
  try { sessionStorage.setItem(OPENING_KEY, 'played'); } catch { /* no storage */ }

  // Hold the title over the revealed sky, then condense and travel into the header.
  // The slow pace is on purpose (Michael, Dec 2, 2026): "Do NOT shorten the 3.4 s pause."
  const HOLD = 3400, CONDENSE = 800, LAUNCH_AT = 600, STAGGER = 140, FLIGHT = 3000, SETTLE = 560;
  const textNode = intro.firstChild;
  if (!textNode || textNode.nodeType !== 3) { fadeInBrand(1300); return; }

  const boxOf = (start, end) => {
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    const r = range.getBoundingClientRect();
    range.detach();
    return r;
  };
  const brandBox = () => {
    const range = document.createRange();
    range.selectNodeContents($('#brandtext') || brand);
    const r = range.getBoundingClientRect();
    range.detach();
    return r;
  };

  const startFlight = () => {
    if (skipped) return;
    const words = [];
    const re = /\S+/g;
    const text = textNode.nodeValue;
    let m;
    while ((m = re.exec(text))) {
      const r = boxOf(m.index, m.index + m[0].length);
      if (r.width > 1) words.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, text: m[0] });
    }
    const dest0 = brandBox();
    if (!words.length || dest0.width < 1) { fadeInBrand(1300); return; }

    const canvas = document.createElement('canvas');
    canvas.id = 'title-flight';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) { fadeInBrand(1300); return; }
    document.body.appendChild(canvas);
    document.body.dataset.titleFlight = 'condense';

    const sizeCanvas = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      canvas.style.width = innerWidth + 'px';
      canvas.style.height = innerHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    sizeCanvas();

    intro.style.visibility = 'hidden';
    ld.setAttribute('aria-hidden', 'true');
    ld.style.opacity = 0;
    // The star line fades with the title as it condenses; the labels come back after.
    if (starline) { starline.style.transition = `opacity ${CONDENSE}ms ease`; starline.style.opacity = 0; }
    setTimeout(() => { titleZone = null; }, CONDENSE);

    const destOf = () => {
      const r = brandBox();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };

    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
    const quad = (a, b, c, t) => {
      const u = 1 - t;
      return u * u * a + 2 * u * t * b + t * t * c;
    };

    const n = words.length;
    const meteors = words.map((w, i) => {
      const side = i - (n - 1) / 2;
      return {
        sx: w.x, sy: w.y, text: w.text,
        offset: side * (isPhone ? 48 : 72),
        delay: LAUNCH_AT + i * STAGGER,
        hist: [],
        launched: false,
        landed: false,
      };
    });
    const sparkles = [];
    const maxSparks = isPhone ? 64 : 120;
    let flash = 0, revealed = false, t0 = 0;

    const spawnSpark = (x, y, vx, vy) => {
      if (sparkles.length >= maxSparks) sparkles.shift();
      const blue = Math.random() > 0.8;
      sparkles.push({
        x, y,
        vx: vx * (0.15 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.9,
        vy: vy * (0.15 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.9,
        life: 1,
        decay: 0.01 + Math.random() * 0.016,
        r: 0.7 + Math.random() * 2.0,
        rgb: blue ? '200,222,255' : (Math.random() > 0.5 ? '255,236,190' : '243,217,160'),
      });
    };

    const drawGlow = (x, y, r, a) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,252,240,${a})`);
      g.addColorStop(0.2, `rgba(255,232,170,${a * 0.85})`);
      g.addColorStop(0.5, `rgba(243,217,160,${a * 0.35})`);
      g.addColorStop(1, 'rgba(243,217,160,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawTail = (hist) => {
      if (hist.length < 2) return;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < hist.length; i++) {
        const t = i / (hist.length - 1);
        ctx.strokeStyle = `rgba(255,230,170,${t * 0.35})`;
        ctx.lineWidth = 2 + t * 12;
        ctx.beginPath();
        ctx.moveTo(hist[i - 1].x, hist[i - 1].y);
        ctx.lineTo(hist[i].x, hist[i].y);
        ctx.stroke();
      }
      for (let i = 1; i < hist.length; i++) {
        const t = i / (hist.length - 1);
        ctx.strokeStyle = `rgba(255,248,230,${t * 0.85})`;
        ctx.lineWidth = 0.8 + t * 3;
        ctx.beginPath();
        ctx.moveTo(hist[i - 1].x, hist[i - 1].y);
        ctx.lineTo(hist[i].x, hist[i].y);
        ctx.stroke();
      }
    };

    const finish = () => {
      if (finish.done) return;
      finish.done = true;
      const idx = sky.afterFrame.indexOf(tick);
      if (idx >= 0) sky.afterFrame.splice(idx, 1);
      window.removeEventListener('resize', onResize);
      detachSkip();
      settleBrand(brand);
      document.body.dataset.titleFlight = 'done';
      canvas.remove();
      ld.remove();
      titleZone = null;
      showVisitHint();
    };
    finishFlight = finish;

    const onResize = () => sizeCanvas();
    window.addEventListener('resize', onResize);

    const tick = (now) => {
      if (!t0) t0 = now;
      const t = now - t0;
      const dest = destOf();
      ctx.clearRect(0, 0, innerWidth, innerHeight);

      const condense = Math.min(1, t / CONDENSE);
      const ce = easeInOut(condense);

      if (condense < 1) {
        ctx.save();
        ctx.font = '400 34px Georgia, serif';
        if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0.08em';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f3d9a0';
        const s = 1 - 0.88 * ce;
        ctx.globalAlpha = 1 - ce;
        for (const m of meteors) {
          ctx.save();
          ctx.translate(m.sx, m.sy);
          ctx.scale(s, s);
          ctx.fillText(m.text, 0, 0);
          ctx.restore();
        }
        ctx.restore();
      }

      let allLanded = true;
      for (const m of meteors) {
        const local = t - m.delay;
        let x = m.sx, y = m.sy, flying = false, u = 0;
        const mx = (m.sx + dest.x) / 2 + m.offset;
        const my = (m.sy + dest.y) / 2;
        if (local < 0) {
          allLanded = false;
          const grow = Math.min(1, t / LAUNCH_AT);
          drawGlow(m.sx, m.sy, 8 + 14 * grow, 0.25 + 0.7 * grow);
        } else if (local >= FLIGHT) {
          x = dest.x; y = dest.y;
          m.landed = true;
        } else {
          allLanded = false;
          flying = true;
          m.launched = true;
          u = easeInOut(Math.min(1, local / FLIGHT));
          x = quad(m.sx, mx, dest.x, u);
          y = quad(m.sy, my, dest.y, u);
        }

        if (flying) {
          const tailMs = isPhone ? 500 : 620;
          const pts = [];
          for (let i = 12; i >= 0; i--) {
            const lt = Math.max(0, local - tailMs * (i / 12));
            const uu = easeInOut(Math.min(1, lt / FLIGHT));
            pts.push({ x: quad(m.sx, mx, dest.x, uu), y: quad(m.sy, my, dest.y, uu) });
          }
          drawTail(pts);
          const prev = pts.length > 1 ? pts[pts.length - 2] : { x: m.sx, y: m.sy };
          const dx = x - prev.x, dy = y - prev.y;
          const spawn = isPhone ? 2 : 3;
          for (let k = 0; k < spawn; k++) spawnSpark(x, y, -dx, -dy);
          if (Math.random() > 0.4) spawnSpark(x + (Math.random() - 0.5) * 5, y + (Math.random() - 0.5) * 5, -dx, -dy);
          if (document.body.dataset.titleFlight !== 'reveal') document.body.dataset.titleFlight = 'streak';
        }

        if (local < FLIGHT) {
          const grow = local < 0 ? Math.min(1, t / LAUNCH_AT) : 1;
          drawGlow(x, y, 6 + 12 * grow, 0.5 + 0.5 * grow);
          ctx.fillStyle = `rgba(255,252,240,${0.7 + 0.3 * grow})`;
          ctx.beginPath();
          ctx.arc(x, y, 1.3 + 1.0 * grow, 0, Math.PI * 2);
          ctx.fill();
        }

        if (m.landed && !revealed) {
          revealed = true;
          flash = 1;
          settleBrand(brand);
          document.body.dataset.titleFlight = 'reveal';
        }
      }

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const s = sparkles[i];
        s.x += s.vx; s.y += s.vy;
        s.vx *= 0.98; s.vy *= 0.98;
        s.life -= s.decay;
        if (s.life <= 0) { sparkles.splice(i, 1); continue; }
        ctx.fillStyle = `rgba(${s.rgb},${s.life * 0.9})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fill();
      }

      if (flash > 0) {
        const a = flash;
        drawGlow(dest.x, dest.y, 18 + (1 - a) * 70, a * 0.9);
        drawGlow(dest.x, dest.y, 8 + (1 - a) * 28, a);
        flash = Math.max(0, flash - 0.02);
      }

      const lastLand = LAUNCH_AT + (n - 1) * STAGGER + FLIGHT;
      if (t > lastLand + SETTLE) finish();
    };

    sky.afterFrame.push(tick);
    flightTimer = setTimeout(finish, lastTimeout());
    function lastTimeout() { return LAUNCH_AT + (n - 1) * STAGGER + FLIGHT + SETTLE + 80; }
  };

  ld.classList.add('sky-ready');
  measureTitle();
  window.addEventListener('pointerdown', onSkip, true);
  window.addEventListener('click', onSkip, true);
  window.addEventListener('keydown', onSkip, true);
  holdTimer = setTimeout(startFlight, HOLD);
}
settleTitle();
