// Fontes de páginas: o leitor trata PDF e HQs compactadas (CBZ/CBR/CB7/CBT) do mesmo jeito.
// Interface comum:
//   numPages
//   pageSize(p)                     → { w, h } em "unidades da página" (pt no PDF, px nas imagens)
//   render(p, canvas, { scale, transform }) → desenha a página no canvas (já dimensionado)
//   destroy()
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Archive } from 'libarchive.js/dist/libarchive.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.entry.js?v=__BUILD__', document.baseURI).href;
const PDF_OPTS = {
  wasmUrl: new URL('lib/wasm/', document.baseURI).href,
  standardFontDataUrl: new URL('lib/standard_fonts/', document.baseURI).href,
  isEvalSupported: false,
};
Archive.init({ workerUrl: new URL('lib/archive/worker-bundle.js?v=__BUILD__', document.baseURI).href });

/* ---------- Tipos de arquivo ---------- */
export const COMIC_EXT = /\.(pdf|cbz|cbr|cb7|cbt|zip|rar)$/i;
export const EBOOK_EXT = /\.(epub|mobi|azw3?|fb2|fbz|kf8)$/i;
export const SUPPORTED_EXT = /\.(pdf|cbz|cbr|cb7|cbt|epub|mobi|azw3?|fb2|fbz|kf8)$/i;
export const stripExt = (n) => n.replace(/\.(pdf|cbz|cbr|cb7|cbt|zip|rar|epub|mobi|azw3?|fb2|fbz|kf8)$/i, '');

// Descobre o formato pelo conteúdo (muitos .cbr são ZIP e vice-versa); a extensão só desempata.
export async function sniffFormat(blob, name = '') {
  const head = new Uint8Array(await blob.slice(0, 100).arrayBuffer());
  const str = (a, b) => String.fromCharCode(...head.slice(a, b));
  if (str(0, 5) === '%PDF-') return 'pdf';
  if (str(60, 68) === 'BOOKMOBI' || str(60, 68) === 'TEXtREAd') return 'ebook';
  if (head[0] === 0x50 && head[1] === 0x4b) {
    // ZIP: EPUB tem "mimetypeapplication/epub+zip" logo no início
    if (str(30, 58) === 'mimetypeapplication/epub+zip' || /\.(epub|fbz)$/i.test(name)) return 'ebook';
    return 'archive';
  }
  if (str(0, 4) === 'Rar!' || (head[0] === 0x37 && head[1] === 0x7a && head[2] === 0xbc)) return 'archive';
  if (/FictionBook/.test(str(0, 100)) || /\.fb2$/i.test(name)) return 'ebook';
  if (/\.pdf$/i.test(name)) return 'pdf';
  if (EBOOK_EXT.test(name)) return 'ebook';
  if (COMIC_EXT.test(name)) return 'archive'; // .cbt (tar) e afins
  return 'unknown';
}

export async function openSource(blob, name) {
  const fmt = await sniffFormat(blob, name);
  if (fmt === 'pdf') return openPdf(blob);
  if (fmt === 'archive') return openArchive(blob, name);
  throw new Error(fmt === 'ebook' ? 'é um ebook' : 'formato não reconhecido');
}

/* ---------- PDF ---------- */
async function openPdf(blob) {
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), ...PDF_OPTS });
  const doc = await task.promise;
  return {
    kind: 'pdf',
    numPages: doc.numPages,
    async pageSize(p) {
      const vp = (await doc.getPage(p)).getViewport({ scale: 1 });
      return { w: vp.width, h: vp.height };
    },
    async render(p, canvas, { scale, transform = null }) {
      const page = await doc.getPage(p);
      await page.render({ canvas, viewport: page.getViewport({ scale }), transform }).promise;
    },
    destroy: () => task.destroy(),
  };
}

/* ---------- HQ compactada (imagens) ---------- */
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|jxl|svg)$/i;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', jxl: 'image/jxl', svg: 'image/svg+xml' };
const collator = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });

async function openArchive(blob, name = 'hq') {
  const file = blob instanceof File ? blob : new File([blob], name);
  const arc = await Archive.open(file);
  if (await arc.hasEncryptedData()) { await arc.close(); throw new Error('arquivo protegido por senha'); }
  const tree = await arc.extractFiles(); // extrai tudo de uma vez (RAR "sólido" é lento página a página)
  await arc.close();
  const pages = [];
  (function walk(node, path) {
    for (const [k, v] of Object.entries(node)) {
      if (v instanceof File) {
        const full = path + k;
        if (!IMG_EXT.test(k) || /(^|\/)(__MACOSX|\.)/.test(full)) continue;
        const ext = k.split('.').pop().toLowerCase();
        pages.push({ path: full, blob: new Blob([v], { type: MIME[ext] || 'image/jpeg' }) });
      } else if (v && typeof v === 'object') walk(v, path + k + '/');
    }
  })(tree, '');
  if (!pages.length) throw new Error('nenhuma imagem dentro do arquivo');
  pages.sort((a, b) => collator.compare(a.path, b.path));

  const sizes = new Map();
  const bitmaps = new Map(); // LRU pequeno de imagens decodificadas
  async function bitmap(p) {
    if (bitmaps.has(p)) { const b = bitmaps.get(p); bitmaps.delete(p); bitmaps.set(p, b); return b; }
    const bmp = await decode(pages[p - 1].blob);
    bitmaps.set(p, bmp);
    if (!sizes.has(p)) sizes.set(p, { w: bmp.naturalWidth || bmp.width || 1000, h: bmp.naturalHeight || bmp.height || 1500 });
    while (bitmaps.size > 4) { const [k, old] = bitmaps.entries().next().value; bitmaps.delete(k); old.close?.(); }
    return bmp;
  }
  return {
    kind: 'archive',
    numPages: pages.length,
    async pageSize(p) {
      if (!sizes.has(p)) sizes.set(p, (await imageSize(pages[p - 1].blob)) || (await bitmap(p), sizes.get(p)));
      return sizes.get(p);
    },
    async render(p, canvas, { scale, transform = null }) {
      const bmp = await bitmap(p);
      const { w, h } = await this.pageSize(p); // usa o tamanho do cabeçalho: nunca corta mesmo se EXIF girar
      const ctx = canvas.getContext('2d');
      ctx.save();
      if (transform) ctx.transform(...transform);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w * scale, h * scale);
      ctx.restore();
    },
    destroy() { for (const b of bitmaps.values()) b.close?.(); bitmaps.clear(); pages.length = 0; },
  };
}

async function decode(blob) {
  if (typeof createImageBitmap === 'function' && blob.type !== 'image/svg+xml') {
    try { return await createImageBitmap(blob); } catch {}
  }
  // fallback (Safari antigo / formatos exóticos)
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

// Lê só o cabeçalho da imagem para saber o tamanho (sem decodificar a página inteira).
async function imageSize(blob) {
  if (blob.type === 'image/svg+xml') {
    const t = await blob.slice(0, 8192).text();
    const tag = (t.match(/<svg[^>]*>/i) || [''])[0];
    const num = (a) => { const m = tag.match(new RegExp(`\\b${a}\\s*=\\s*["']\\s*([\\d.]+)\\s*(px)?\\s*["']`, 'i')); return m ? +m[1] : 0; };
    let w = num('width'), h = num('height');
    if (!w || !h) { const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i); if (vb) { w = +vb[1]; h = +vb[2]; } }
    return w && h ? { w, h } : null;
  }
  const b = new Uint8Array(await blob.slice(0, 512 * 1024).arrayBuffer());
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const le16 = (i) => b[i] | (b[i + 1] << 8);
  const le24 = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  // PNG
  if (b[0] === 0x89 && b[1] === 0x50) return { w: u32(16), h: u32(20) };
  // GIF
  if (b[0] === 0x47 && b[1] === 0x49) return { w: le16(6), h: le16(8) };
  // BMP
  if (b[0] === 0x42 && b[1] === 0x4d) return { w: Math.abs(b[18] | (b[19] << 8) | (b[20] << 16) | (b[21] << 24)), h: Math.abs(b[22] | (b[23] << 8) | (b[24] << 16) | (b[25] << 24)) };
  // WebP
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const c = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (c === 'VP8 ') return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
    if (c === 'VP8L') { const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    if (c === 'VP8X') return { w: le24(24) + 1, h: le24(27) + 1 };
  }
  // JPEG: procura o marcador SOFn
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        // atenção à orientação EXIF? o navegador respeita ao decodificar; páginas de HQ quase nunca rodam
        return { w: u16(i + 7), h: u16(i + 5) };
      }
      i += 2 + u16(i + 2);
    }
  }
  return null;
}
