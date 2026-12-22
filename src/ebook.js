// Leitura de ebooks (EPUB, MOBI/AZW3, FB2) com o foliate-js — texto que se reorganiza na tela,
// paginado como livro (duas colunas em paisagem), com animação de virada.
const FOLIATE_URL = new URL('lib/foliate/view.js?v=__BUILD__', document.baseURI).href;
let foliateMod = null;
async function foliate() {
  if (!foliateMod) foliateMod = await import(/* @vite-ignore */ FOLIATE_URL);
  return foliateMod;
}

const asFile = (blob, name) => (blob instanceof File && blob.name ? blob : new File([blob], name || 'livro.epub', { type: blob.type || '' }));

function pickText(x) {
  if (!x) return '';
  if (typeof x === 'string') return x;
  if (Array.isArray(x)) return x.map(pickText).filter(Boolean).join(', ');
  if (x.name) return pickText(x.name);
  const v = Object.values(x)[0];
  return typeof v === 'string' ? v : '';
}

export const THEMES = {
  escuro: { bg: '#15141a', fg: '#e8e3d8', link: '#ffcc33' },
  sepia: { bg: '#f3e9d2', fg: '#3b2f22', link: '#9a4a12' },
  claro: { bg: '#fbfaf6', fg: '#1d1c20', link: '#1f5fbf' },
};

function css({ fontSize = 110, theme = 'escuro', lineHeight = 1.55 }) {
  const t = THEMES[theme] || THEMES.escuro;
  return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html { color-scheme: ${theme === 'escuro' ? 'dark' : 'light'}; font-size: ${fontSize}% !important; }
    html, body { background: transparent !important; color: ${t.fg} !important; }
    body * { color: inherit !important; background-color: transparent !important; }
    p, li, blockquote, dd { line-height: ${lineHeight} !important; text-align: justify; hyphens: auto; -webkit-hyphens: auto; }
    a, a * { color: ${t.link} !important; }
    img, svg, video { max-width: 100% !important; height: auto; }
    pre { white-space: pre-wrap !important; }
  `;
}

// capa em miniatura (JPEG ~420px)
async function thumb(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 420 / bmp.width);
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
}

// capa tipográfica para livros sem capa
async function textCover(title, author) {
  const W = 420, H = 630;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  let hash = 0; for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, `hsl(${hue} 45% 30%)`); grad.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 16%)`);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 3; g.strokeRect(22, 22, W - 44, H - 44);
  g.fillStyle = '#fff'; g.textAlign = 'center';
  const words = title.split(/\s+/); const lines = []; let line = '';
  g.font = '700 40px "Segoe UI", system-ui, sans-serif';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > W - 90 && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  const shown = lines.slice(0, 6);
  shown.forEach((l, i) => g.fillText(l, W / 2, 200 + i * 50));
  if (author) { g.font = '500 24px "Segoe UI", system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(author.slice(0, 40), W / 2, H - 80); }
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
}

export const Ebook = {
  THEMES,

  async cover(blob, name, fallbackTitle = '') {
    const { makeBook } = await foliate();
    const book = await makeBook(asFile(blob, name));
    const title = pickText(book.metadata?.title) || fallbackTitle;
    const author = pickText(book.metadata?.author);
    let cover = null;
    try { const b = await book.getCover?.(); if (b) cover = await thumb(b); } catch {}
    if (!cover) cover = await textCover(title || 'Livro', author);
    try { book.destroy?.(); } catch {}
    return { cover, title, author };
  },

  // opts: { lastLocation, style, twoColumns, onRelocate, onTap(x,y), onKey(e), onWheel(dy) }
  async open(container, blob, name, opts = {}) {
    await foliate();
    const view = document.createElement('foliate-view');
    view.style.cssText = 'display:block;width:100%;height:100%';
    container.replaceChildren(view);
    view.addEventListener('relocate', (e) => opts.onRelocate?.(e.detail));
    view.addEventListener('load', (e) => hookDoc(e.detail.doc, opts));
    await view.open(asFile(blob, name));
    const r = view.renderer;
    const ctl = {
      view,
      isFixed: view.isFixedLayout,
      toc: view.book?.toc || [],
      title: pickText(view.book?.metadata?.title),
      next: () => view.goRight(),
      prev: () => view.goLeft(),
      goToFraction: (f) => view.goToFraction(f),
      setStyle(style) {
        if (view.isFixedLayout) return;
        r.setStyles?.(css(style));
        r.setAttribute('max-column-count', style.twoColumns === false ? '1' : '2');
      },
      close() { try { view.close(); } catch {} view.remove(); },
    };
    if (!view.isFixedLayout) {
      r.setAttribute('flow', 'paginated');
      r.setAttribute('animated', '');
      r.setAttribute('margin', '44px');
      r.setAttribute('gap', '7%');
      r.setAttribute('max-inline-size', '720px');
    }
    ctl.setStyle(opts.style || {});
    try { await view.init({ lastLocation: opts.lastLocation, showTextStart: !opts.lastLocation }); }
    catch { try { await view.next(); } catch {} }
    return ctl;
  },
};

// Toques, teclado e roda do mouse acontecem dentro do iframe do livro: repassa para o app
function hookDoc(doc, opts) {
  const frame = doc.defaultView?.frameElement;
  const toTop = (e) => {
    const r = frame?.getBoundingClientRect();
    return r ? { x: r.left + e.clientX, y: r.top + e.clientY } : { x: e.clientX, y: e.clientY };
  };
  let down = null;
  doc.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  doc.addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 450) return;
    if (e.target.closest?.('a[href]')) return; // link: o foliate navega sozinho
    if (doc.getSelection()?.toString()) return; // seleção de texto
    const p = toTop(e);
    // espera o "encaixe" do foliate no fim do toque (touchend); senão ele desfaz a virada
    setTimeout(() => opts.onTap?.(p.x, p.y), 80);
  });
  doc.addEventListener('keydown', (e) => opts.onKey?.(e));
  let lock = 0;
  doc.addEventListener('wheel', (e) => {
    const now = performance.now();
    if (now < lock || Math.abs(e.deltaY) < 8) return;
    lock = now + 450;
    opts.onWheel?.(e.deltaY);
  }, { passive: true });
}
