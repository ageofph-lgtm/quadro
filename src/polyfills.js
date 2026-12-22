// Polyfills que o build legacy do pdf.js não cobre (navegadores de celular de antes de 2024).
// Carregado antes do pdf.js, na página e no worker.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function () {
    let resolve, reject;
    const promise = new this((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
}
if (typeof Promise.try !== 'function') {
  Promise.try = function (fn, ...args) { return new this((res) => res(fn(...args))); };
}
if (typeof Array.prototype.at !== 'function') {
  Object.defineProperty(Array.prototype, 'at', { configurable: true, writable: true, value(i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return this[i]; } });
}
if (typeof structuredClone !== 'function') {
  globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v));
}
// usados pelo foliate-js (ebooks): Safari < 17.4 e Chrome < 117 não têm
if (typeof Object.groupBy !== 'function') {
  Object.groupBy = function (items, fn) {
    const out = Object.create(null); let i = 0;
    for (const x of items) { const k = fn(x, i++); (out[k] ||= []).push(x); }
    return out;
  };
}
if (typeof Map.groupBy !== 'function') {
  Map.groupBy = function (items, fn) {
    const out = new Map(); let i = 0;
    for (const x of items) { const k = fn(x, i++); if (!out.has(k)) out.set(k, []); out.get(k).push(x); }
    return out;
  };
}
