// A tiny DOM stand-in so Turns RENDER functions can be run under Node and their generated markup asserted.
// It records `innerHTML` / `textContent` / classes written to elements looked up by id, and ignores
// everything layout-related. Not a browser: it proves WHAT markup is produced (structure, text, attributes),
// never how it looks or how a drag/touch behaves — those need the preview / a real iPad.
//
//   const dom = installFakeDom(['turns-tech-grid', 'turns-waiting-list']);
//   renderTurnsTechGrid();  dom.el('turns-tech-grid').innerHTML  →  the generated rows
//   dom.restore();
import './setup-globals.js';

class FakeEl {
  constructor(id) {
    this.id = id; this._html = ''; this._text = ''; this.className = ''; this.children = []; this.attrs = {}; this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    const set = new Set();
    this.classList = { add: (...c) => c.forEach(x => set.add(x)), remove: (...c) => c.forEach(x => set.delete(x)), contains: c => set.has(c),
      toggle: (c, f) => { const on = f === undefined ? !set.has(c) : !!f; on ? set.add(c) : set.delete(c); return on; } };
    this.scrollWidth = 0; this.clientWidth = 0; this.scrollLeft = 0; this.title = '';
  }
  get innerHTML() { return this._html; } set innerHTML(v) { this._html = String(v); }
  get textContent() { return this._text; } set textContent(v) { this._text = String(v); }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener() {} removeEventListener() {}
  querySelector() { return null; } querySelectorAll() { return []; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  getBoundingClientRect() { return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }; }
}

export function installFakeDom(ids = []) {
  const saved = { get: document.getElementById, create: document.createElement, raf: globalThis.requestAnimationFrame };
  const els = new Map(ids.map(id => [id, new FakeEl(id)]));
  document.getElementById = id => els.get(id) || null;
  document.createElement = () => new FakeEl('');
  globalThis.requestAnimationFrame = () => 0;      // layout callbacks never run: there is no layout
  return {
    el: id => els.get(id),
    add: id => { const e = new FakeEl(id); els.set(id, e); return e; },
    restore() { document.getElementById = saved.get; document.createElement = saved.create; globalThis.requestAnimationFrame = saved.raf; },
  };
}
