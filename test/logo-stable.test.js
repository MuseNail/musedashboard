// v6.39: setLogo() runs on every settings change (main.js onStateChange). It must not touch a logo that
// did not change: with no logo set it used to un-hide the empty <img> (its alt box showed for a frame
// until onerror hid it again), nudging the whole header on every save.
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate } from '../js/app/store.js';
import * as P from '../js/app/features/photos.js';

function fakeImg(id) {
  const el = { id, style: { display: '' }, attrs: {}, srcSets: 0,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    set src(v) { this.srcSets++; this.attrs.src = String(v); }, get src() { return this.attrs.src || ''; } };
  return el;
}
function withDom(fn) {
  const els = { 'logo-desk': fakeImg('logo-desk'), 'logo-welcome': fakeImg('logo-welcome'), 'logo-checkin': fakeImg('logo-checkin'),
    'logo-text-welcome': { style: { display: 'none' } }, 'logo-text-checkin': { style: { display: 'none' } } };
  const prev = globalThis.document;
  globalThis.document = { getElementById: id => els[id] || null };
  try { fn(els); } finally { globalThis.document = prev; }
}
const cfgWith = logo => ({ state: { queue: [], records: [], giftcards: [], customers: [], config: { logo, staff: [], fd_users: [] } } });

test('no logo: the images stay hidden and the shop name shows — and a second call changes nothing', () => {
  hydrate(cfgWith(null));
  withDom(els => {
    P.setLogo();
    assert.equal(els['logo-desk'].style.display, 'none', 'never un-hidden with nothing to show');
    assert.equal(els['logo-desk'].srcSets, 0, 'no empty src assigned (that is what fired the flash)');
    assert.equal(els['logo-text-welcome'].style.display, 'block');
    assert.equal(els['logo-text-checkin'].style.display, 'block');
    P.setLogo();
    assert.equal(els['logo-desk'].style.display, 'none');
    assert.equal(els['logo-desk'].srcSets, 0);
  });
});

test('a logo: set once, then left alone on later settings changes', () => {
  hydrate(cfgWith('https://x.test/photos/logo_business'));
  withDom(els => {
    P.setLogo();
    const d = els['logo-desk'];
    assert.equal(d.getAttribute('src'), 'https://x.test/photos/logo_business');
    assert.equal(d.style.display, '');
    assert.equal(els['logo-text-welcome'].style.display, 'none');
    P.setLogo(); P.setLogo();
    assert.equal(d.srcSets, 1, 'the same logo is not re-assigned');
  });
});

test('a changed logo is applied; removing it hides the images and shows the name again', () => {
  hydrate(cfgWith('https://x.test/a.png'));
  withDom(els => {
    P.setLogo();
    hydrate(cfgWith('https://x.test/b.png'));
    P.setLogo();
    assert.equal(els['logo-desk'].getAttribute('src'), 'https://x.test/b.png');
    assert.equal(els['logo-desk'].srcSets, 2);
    hydrate(cfgWith(null));
    P.setLogo();
    assert.equal(els['logo-desk'].style.display, 'none');
    assert.equal(els['logo-desk'].getAttribute('src'), null, 'the old logo is dropped');
    assert.equal(els['logo-text-welcome'].style.display, 'block');
  });
});

test('a logo that failed to load is retried off-screen and shown only once it loads (no flash)', () => {
  hydrate(cfgWith('https://x.test/photos/logo_business'));
  const probes = [];
  const prevImage = globalThis.Image;
  globalThis.Image = class { constructor() { probes.push(this); } };
  try {
    withDom(els => {
      P.setLogo();
      const d = els['logo-desk'], w = els['logo-welcome'], c = els['logo-checkin'];
      d.style.display = 'none';                 // both onerrors fired (e.g. booted offline); check-in loaded fine
      w.style.display = 'none'; els['logo-text-welcome'].style.display = 'block';
      P.setLogo(); P.setLogo();                 // two settings changes while the retries are in flight
      assert.equal(probes.length, 2, 'one off-screen retry per failed image, not one per settings change');
      probes.forEach(p => assert.equal(p.src, 'https://x.test/photos/logo_business'));
      assert.equal(d.style.display, 'none', 'still hidden until the retry loads');
      assert.equal(d.srcSets + w.srcSets + c.srcSets, 3, 'no visible image is touched during the retry');
      const [wProbe, dProbe] = probes;          // setLogo walks welcome, check-in, desk
      wProbe.onerror();                         // welcome still unreachable: stays hidden, name still shown
      dProbe.onload();                          // the desk logo is back
      assert.equal(d.style.display, '', 'shown once it loaded');
      assert.equal(w.style.display, 'none');
      assert.equal(els['logo-text-welcome'].style.display, 'block');
      P.setLogo();
      assert.equal(probes.length, 3, 'only the still-hidden welcome logo is retried again');
    });
  } finally { prevImage === undefined ? delete globalThis.Image : (globalThis.Image = prevImage); }
});
