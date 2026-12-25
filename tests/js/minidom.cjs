// DOM mínimo para ejecutar react-dom en node, sin navegador: lo justo para montar una pantalla real y tocar sus botones.
'use strict'
class Evt { constructor(type, init = {}) { this.type = type; Object.assign(this, init); this.defaultPrevented = false } preventDefault() { this.defaultPrevented = true } stopPropagation() { this._stop = true } }
class Target {
  constructor() { this._l = {} }
  addEventListener(t, f, o) { const c = typeof o === 'object' ? !!(o && o.capture) : !!o; (this._l[t] ||= []).push({ f, c }) }
  removeEventListener(t, f, o) { const c = typeof o === 'object' ? !!(o && o.capture) : !!o; this._l[t] = (this._l[t] || []).filter((x) => !(x.f === f && x.c === c)) }
  _run(ev, c) { for (const x of [...(this._l[ev.type] || [])]) if (c === undefined || x.c === c) { ev.currentTarget = this; typeof x.f === 'function' ? x.f.call(this, ev) : x.f.handleEvent(ev) } }
}
class Node extends Target {
  constructor(doc) { super(); this.ownerDocument = doc; this.childNodes = []; this.parentNode = null }
  get firstChild() { return this.childNodes[0] || null }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null }
  get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null }
  get previousSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) - 1] || null }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); this.childNodes.push(n); n.parentNode = this; return n }
  insertBefore(n, ref) { if (!ref) return this.appendChild(n); if (n.parentNode) n.parentNode.removeChild(n); this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); n.parentNode = this; return n }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode } return false }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join('') }
  set textContent(v) { if (this.nodeType === 3) { this.data = String(v); return } this.childNodes.forEach((c) => (c.parentNode = null)); this.childNodes = []; if (v !== '' && v != null) this.appendChild(this.ownerDocument.createTextNode(String(v))) }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument }
  getRootNode() { return this.ownerDocument }
  dispatchEvent(ev) {
    ev.target = this; const camino = []; let n = this
    while (n) { camino.push(n); n = n.parentNode }
    const w = this.ownerDocument.defaultView; if (w && w._run) camino.push(w)
    for (const x of [...camino].reverse()) { x._run(ev, true); if (ev._stop) return !ev.defaultPrevented }
    for (const x of camino) { x._run(ev, false); if (ev._stop) break }
    return !ev.defaultPrevented
  }
}
class Text extends Node { constructor(d, t) { super(d); this.nodeType = 3; this.nodeName = '#text'; this.data = t } get nodeValue() { return this.data } set nodeValue(v) { this.data = String(v) } }
class Comment extends Node { constructor(d, t) { super(d); this.nodeType = 8; this.nodeName = '#comment'; this.data = t } }
class Element extends Node {
  constructor(d, tag, ns) {
    super(d); this.nodeType = 1; this.tagName = ns && ns.includes('svg') ? tag : tag.toUpperCase(); this.nodeName = this.tagName; this.namespaceURI = ns || 'http://www.w3.org/1999/xhtml'
    this.attributes = {}; const props = {}
    this.style = new Proxy(props, { get: (o, k) => (k === 'setProperty' ? (a, b) => (o[a] = b) : k === 'removeProperty' ? (a) => delete o[a] : o[k] ?? ''), set: (o, k, v) => ((o[k] = v), true) })
    this.scrollTop = 0; this.clientHeight = 600; this.clientWidth = 390; this.scrollHeight = 600; this.offsetHeight = 600; this.offsetWidth = 390
    const self = this
    this.classList = { add: (...c) => { const s = new Set((self.attributes.class || '').split(' ').filter(Boolean)); c.forEach((x) => s.add(x)); self.attributes.class = [...s].join(' ') }, remove: (...c) => { self.attributes.class = (self.attributes.class || '').split(' ').filter((x) => !c.includes(x)).join(' ') }, contains: (c) => (self.attributes.class || '').split(' ').includes(c), toggle: () => {} }
  }
  get className() { return this.attributes.class || '' } set className(v) { this.attributes.class = v }
  get id() { return this.attributes.id || '' } set id(v) { this.attributes.id = v }
  setAttribute(k, v) { this.attributes[k] = String(v) } setAttributeNS(_n, k, v) { this.attributes[k] = String(v) }
  getAttribute(k) { return this.attributes[k] ?? null } hasAttribute(k) { return k in this.attributes } removeAttribute(k) { delete this.attributes[k] }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1) }
  getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 300, width: 300, height: 300, x: 0, y: 0 } }
  scrollIntoView() {} scrollTo() {} focus() { this.ownerDocument.activeElement = this } blur() {} click() { this.dispatchEvent(new Evt('click', { bubbles: true, button: 0 })) }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false } animate() { return { cancel() {}, finished: Promise.resolve(), addEventListener() {} } } getAnimations() { return [] }
  closest(sel) { let n = this; while (n && n.nodeType === 1) { if (casa(n, sel)) return n; n = n.parentNode } return null }
  matches(sel) { return casa(this, sel) }
  querySelectorAll(sel) { return buscar(this, sel) } querySelector(sel) { return buscar(this, sel)[0] || null }
  getContext() { return new Proxy({}, { get: (_o, k) => (k === 'canvas' ? {} : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => undefined), set: () => true }) }
}
function casa(n, sel) {
  return sel.split(',').some((s) => {
    s = s.trim(); let m
    const partes = []; const re = /^([a-zA-Z][\w-]*)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g
    while ((m = re.exec(s))) partes.push(m)
    if (!partes.length) return false
    return partes.every((p) => (p[1] ? n.tagName.toLowerCase() === p[1].toLowerCase() : p[2] ? (n.attributes.class || '').split(' ').includes(p[2]) : p[3] ? n.attributes.id === p[3] : p[5] === undefined ? p[4] in n.attributes : n.attributes[p[4]] === p[5]))
  })
}
function buscar(raiz, sel) { const r = []; const baja = (n) => { for (const c of n.childNodes) if (c.nodeType === 1) { if (casa(c, sel)) r.push(c); baja(c) } }; baja(raiz); return r }
class Document extends Node {
  constructor() { super(null); this.nodeType = 9; this.nodeName = '#document'; this.visibilityState = 'visible'; this.hidden = false
    this.ownerDocument = null; const h = this.createElement('html'); this.documentElement = h; h.parentNode = this; this.childNodes = [h]; this.head = h.appendChild(this.createElement('head')); this.body = h.appendChild(this.createElement('body')); this.activeElement = this.body }
  createElement(t) { return new Element(this, t) } createElementNS(ns, t) { return new Element(this, t, ns) }
  createTextNode(t) { return new Text(this, String(t)) } createComment(t) { return new Comment(this, t) }
  querySelectorAll(s) { return buscar(this.documentElement, s) } querySelector(s) { return this.querySelectorAll(s)[0] || null }
  getElementById(id) { return buscar(this.documentElement, '#' + id)[0] || null } hasFocus() { return true }
}
/** Viste el entorno de `entorno_navegador.cjs` para montar pantallas de React con react-dom de verdad. */
function vestirNavegador(e) {
  e.conReact = true
  const w = e.sandbox
  const doc = new Document()
  const diana = new Target()
  doc.defaultView = w
  const mudo = class { observe() {} unobserve() {} disconnect() {} }
  Object.assign(w, {
    document: doc, HTMLElement: Element, Element, Node, HTMLIFrameElement: class {}, SVGElement: class {}, Event: Evt, performance,
    addEventListener: (...a) => diana.addEventListener(...a), removeEventListener: (...a) => diana.removeEventListener(...a), _run: (ev, c) => diana._run(ev, c),
    dispatchEvent: (ev) => { for (const q of [...(diana._l[ev.type] || [])]) typeof q.f === 'function' ? q.f(ev) : q.f.handleEvent(ev); return true },
    innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, scrollTo() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: (cb) => setTimeout(() => cb(performance.now()), 5), cancelAnimationFrame: (id) => clearTimeout(id),
    ResizeObserver: mudo, MutationObserver: mudo, IntersectionObserver: mudo,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    history: { pushState() {}, go() {}, back() {} }, CSS: { supports: () => false }, Image: class {}, Audio: class { play() { return Promise.resolve() } },
    Math, Date, setTimeout, clearTimeout, setInterval, clearInterval, screen: { orientation: { lock: async () => {} } },
  })
  w.navigator.vibrate = () => true
  w.navigator.wakeLock = { async request() { return { async release() {}, addEventListener() {} } } }
  globalThis.window = w
  globalThis.document = doc
  const pedir = (s) => require(require.resolve(s, { paths: [require('path').join(__dirname, '../../frontend')] }))
  const React = pedir('react')
  const { createRoot } = pedir('react-dom/client')
  return { doc, React, createRoot }
}
module.exports = { Document, Element, Node, Text, Evt, Target, vestirNavegador }
