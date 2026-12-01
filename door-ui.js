// Bible Night Sky — wires every [data-door] link back to the Living Library.
// Loaded on its own (not inside app.js) so the door works while the stars load.
import { hashQuery, isCleanRef, libraryHref } from './door.js';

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

function leave(event) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) { refresh(); return; }
  event.preventDefault();
  refresh();
  const href = event.currentTarget.href;
  if (reduced()) { location.assign(href); return; }
  const r = event.currentTarget.getBoundingClientRect();
  const depart = document.getElementById('depart');
  if (depart) {
    depart.style.setProperty('--dx', `${Math.round(r.left + r.width / 2)}px`);
    depart.style.setProperty('--dy', `${Math.round(r.top + r.height / 2)}px`);
  }
  document.body.classList.add('leaving');
  setTimeout(() => location.assign(href), 1000);
}

for (const a of doors) {
  a.addEventListener('click', leave);
  a.addEventListener('pointerenter', refresh);
  a.addEventListener('focus', refresh);
}
addEventListener('hashchange', refresh);
addEventListener('sky:verse', refresh);
refresh();
