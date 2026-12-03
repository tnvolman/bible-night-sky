// Bible Night Sky — wires every [data-door] link back to the Living Library.
// Loaded on its own (not inside app.js) so the door works while the stars load.
import { hashQuery, isCleanRef, libraryHref, LIBRARY_LINKS } from './door.js';

document.documentElement.classList.toggle('library-links', LIBRARY_LINKS);

const doors = Array.from(document.querySelectorAll('a[data-door]'));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function currentRef() {
  const q = hashQuery(location.hash);
  return isCleanRef(q) ? q : null;
}

function refresh() {
  const ref = currentRef();
  const href = libraryHref(ref);
  for (const a of doors) {
    a.href = href;
    if (a.id === 'door') a.setAttribute('aria-label', ref ? `Return to the Library, bringing ${ref}` : 'Return to the Library');
  }
}

// The home screen app (standalone) opens the Library in iOS's in-app browser sheet and keeps this page alive
// underneath. The leaving veil must never stay up once the visitor is back.
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let leaveTimer = 0, fallbackTimer = 0;
const FALLBACK_MS = 4000; // if the page is still here this long after the jump, the jump did not take over

function restore() {
  clearTimeout(leaveTimer); clearTimeout(fallbackTimer);
  document.body.classList.remove('leaving');
}

function leave(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) { refresh(); return; }
  event.preventDefault();
  refresh();
  const href = event.currentTarget.href;
  if (reduced() || standalone()) { location.assign(href); return; } // no veil: a sheet opens over this page
  const r = event.currentTarget.getBoundingClientRect();
  const depart = document.getElementById('depart');
  if (depart) {
    depart.style.setProperty('--dx', `${Math.round(r.left + r.width / 2)}px`);
    depart.style.setProperty('--dy', `${Math.round(r.top + r.height / 2)}px`);
  }
  document.body.classList.add('leaving');
  clearTimeout(leaveTimer); clearTimeout(fallbackTimer);
  leaveTimer = setTimeout(() => location.assign(href), 1000);
  fallbackTimer = setTimeout(restore, 1000 + FALLBACK_MS);
}

for (const a of doors) {
  a.addEventListener('click', leave);
  a.addEventListener('pointerenter', refresh);
  a.addEventListener('focus', refresh);
}
// Back from the Library (a back-forward cache restore, or the sheet closing): the sky comes back as it was.
addEventListener('pageshow', restore);
addEventListener('focus', restore);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') restore(); });
addEventListener('hashchange', refresh);
addEventListener('sky:verse', refresh);
refresh();
