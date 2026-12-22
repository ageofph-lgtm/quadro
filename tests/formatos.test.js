// Teste de ponta a ponta dos formatos: PDF, CBZ, CBR, EPUB e FB2 (e arquivos reais extras, se existirem em /tmp/real).
// Antes: npm run build && npm run sample && python tools/mkfixtures.py && npm run serve (em outro terminal).
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1368, height: 912 }, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  await p.goto('http://localhost:8765/');
  const toastText = () => p.textContent('#toast');
  const card = (name) => `#all .comic:has(.t:text-is("${name}"))`;

  async function addAndWaitCover(file, name) {
    await p.setInputFiles('#fileIn', file);
    await p.waitForSelector(`${card(name)} img.on`, { timeout: 30000 });
    return p.textContent(`${card(name)} .fmt`).catch(() => '');
  }
  async function close() { await p.evaluate(() => document.querySelector('#btnBack').click()); await p.waitForTimeout(500); }

  // ---------- HQs ----------
  for (const [file, name] of [['tests/amostra.cbz', 'amostra'], ['tests/amostra.cbr', 'amostra']]) {
    await p.evaluate(async () => { for (const c of await __quadro.store.all()) await __quadro.store.del(c.id); });
    await p.reload(); await p.waitForTimeout(400);
    const fmt = await addAndWaitCover(file, name);
    await p.click(card(name));
    await p.waitForSelector('#book .page img.on', { timeout: 30000 }); await p.waitForTimeout(500);
    const info = await p.evaluate(async () => {
      const d = __quadro.R.doc; const sizes = [];
      for (let i = 1; i <= d.numPages; i++) { const s = await d.pageSize(i); sizes.push(s.w > s.h ? 'L' : 'p'); }
      return { kind: d.kind, n: d.numPages, sizes: sizes.join(''), mode: __quadro.R.mode, entries: __quadro.R.entries.length };
    });
    console.log(`${file}: selo=${fmt} tipo=${info.kind} páginas=${info.n} formatos=${info.sizes} (página larga na 6ª = ordem natural certa) entradas=${info.entries} modo=${info.mode}`);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1300);
    console.log('  virou:', await p.textContent('#pnum'));
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1300);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1300);
    console.log('  página dupla da HQ:', await p.textContent('#pnum'));
    if (file.endsWith('.cbr')) await p.screenshot({ path: 'tests/shots/50-cbr-spread.png' });
    const det = await p.waitForFunction(() => __quadro.B.pages.size >= 2, null, { timeout: 90000 }).then(() => true).catch(() => false);
    console.log('  IA leu balões no arquivo de imagens:', det);
    await close();
  }

  // ---------- RAR5 comprimido de verdade (sem imagens): prova que a descompressão roda ----------
  if (fs.existsSync('/tmp/real/test_read_format_rar5_compressed.rar')) {
    fs.copyFileSync('/tmp/real/test_read_format_rar5_compressed.rar', '/tmp/rar5-texto.cbr');
    await p.setInputFiles('#fileIn', '/tmp/rar5-texto.cbr');
    await p.waitForTimeout(2500);
    await p.click(card('rar5-texto')); await p.waitForTimeout(2500);
    console.log('RAR5 comprimido real (só texto) →', await toastText());
    await p.waitForTimeout(500);
  }

  // ---------- Ebooks ----------
  for (const [file, name] of [['tests/amostra.epub', 'Livro de Teste'], ['tests/amostra.fb2', 'Contos da Oficina']]) {
    await p.evaluate(async () => { for (const c of await __quadro.store.all()) await __quadro.store.del(c.id); });
    await p.reload(); await p.waitForTimeout(400);
    const fmt = await addAndWaitCover(file, name);
    const sub = await p.textContent(`${card(name)} .s`);
    if (file.endsWith('.fb2')) await p.screenshot({ path: 'tests/shots/51-fb2-capa.png' });
    await p.click(card(name));
    await p.waitForFunction(() => /%/.test(document.querySelector('#pnum').textContent), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const pn0 = await p.textContent('#pnum');
    console.log(`${file}: selo=${fmt} legenda="${sub}" modo=${await p.evaluate(() => __quadro.R.mode)} posição="${pn0}"`);
    await p.screenshot({ path: `tests/shots/52-livro-${file.split('.').pop()}.png` });
    for (let i = 0; i < 4; i++) { await p.touchscreen.tap(1300, 450); await p.waitForTimeout(700); }
    console.log('  depois de 4 toques na borda direita:', await p.textContent('#pnum'));
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(700);
    console.log('  seta esquerda:', await p.textContent('#pnum'));
    if (file.endsWith('.epub')) {
      await p.touchscreen.tap(684, 450); await p.waitForTimeout(500);
      await p.click('#btnText'); await p.waitForTimeout(300);
      await p.click('#textPanel [data-theme="sepia"]'); await p.fill('#tSize', '150'); await p.dispatchEvent('#tSize', 'input'); await p.waitForTimeout(900);
      console.log('  tema sépia + letra 150%: fundo', await p.evaluate(() => getComputedStyle(document.querySelector('#bookStage')).backgroundColor));
      await p.screenshot({ path: 'tests/shots/53-epub-sepia.png' });
      await p.touchscreen.tap(684, 700); await p.waitForTimeout(400);
      console.log('  toque fora fechou o painel:', await p.evaluate(() => document.querySelector('#textPanel').classList.contains('hidden')));
      await p.click('#all .comic', { timeout: 1 }).catch(() => {});
      await p.evaluate(() => { document.querySelector('#scrub').value = 900; document.querySelector('#scrub').dispatchEvent(new Event('change')); });
      await p.waitForTimeout(1200);
      console.log('  barra de progresso para 90%:', await p.textContent('#pnum'));
      await p.evaluate(() => { __quadro.TextPrefs.theme = 'escuro'; __quadro.TextPrefs.fontSize = 110; localStorage.setItem('quadro.text', JSON.stringify(__quadro.TextPrefs)); });
    }
    await close();
    console.log('  biblioteca depois:', await p.textContent(`${card(name)} .s`));
  }

  // ---------- arquivos reais (opcional) ----------
  for (const [file, name] of [['/tmp/real/codedread.cbz', 'codedread'], ['/tmp/real/alice-in-wonderland.epub', "Alice's Adventures in Wonderland"]]) {
    if (!fs.existsSync(file)) continue;
    await addAndWaitCover(file, name);
    await p.click(card(name));
    const ok = await p.waitForFunction(() => __quadro.R.mode === 'book' ? /%/.test(document.querySelector('#pnum').textContent) : !!document.querySelector('#book .page img.on'), null, { timeout: 40000 }).then(() => true).catch(() => false);
    await p.waitForTimeout(1200);
    console.log(`real ${file.split('/').pop()}: abriu=${ok} modo=${await p.evaluate(() => __quadro.R.mode)} pos="${await p.textContent('#pnum')}"`);
    await p.screenshot({ path: `tests/shots/54-real-${name.slice(0, 8).replace(/\W/g, '')}.png` });
    await close();
  }
  await p.screenshot({ path: 'tests/shots/55-biblioteca.png' });
  console.log('continuar lendo:', await p.evaluate(() => [...document.querySelectorAll('#cont .comic .t')].map((x) => x.textContent).join(' | ')));

  // ---------- celular com navegador "antigo" (sem APIs novas) ----------
  const KILL = [[Object, 'groupBy'], [Map, 'groupBy'], [Promise, 'withResolvers'], [Promise, 'try'], [Map.prototype, 'getOrInsertComputed']];
  const m = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.addInitScript((kill) => { for (const [o, k] of kill.map(([a, k]) => [a === 'Object' ? Object : a === 'Map' ? Map : a === 'Promise' ? Promise : Map.prototype, k])) { try { delete o[k]; } catch {} } }, KILL.map(([o, k]) => [o === Object ? 'Object' : o === Map ? 'Map' : o === Promise ? 'Promise' : 'MapProto', k]));
  const mp = await m.newPage();
  const merrs = [];
  mp.on('pageerror', (e) => merrs.push('PAGEERR: ' + e.message));
  await mp.goto('http://localhost:8765/');
  console.log('celular: Object.groupBy removido →', await mp.evaluate(() => typeof Object.groupBy), '(polyfill)');
  for (const [file, name] of [['tests/amostra.epub', 'Livro de Teste'], ['tests/amostra.cbr', 'amostra']]) {
    await mp.setInputFiles('#fileIn', file);
    await mp.waitForSelector(`#all .comic:has(.t:text-is("${name}")) img.on`, { timeout: 40000 });
    await mp.click(`#all .comic:has(.t:text-is("${name}"))`);
    const ok = await mp.waitForFunction(() => __quadro.R.mode === 'book' ? /%/.test(document.querySelector('#pnum').textContent) : !!document.querySelector('#book .page img.on'), null, { timeout: 40000 }).then(() => true).catch(() => false);
    await mp.waitForTimeout(800);
    await mp.touchscreen.tap(375, 420); await mp.waitForTimeout(1300);
    console.log(`celular ${file}: abriu=${ok} após toque="${await mp.textContent('#pnum')}"`);
    await mp.screenshot({ path: `tests/shots/56-celular-${file.split('.').pop()}.png` });
    await mp.evaluate(() => document.querySelector('#btnBack').click()); await mp.waitForTimeout(500);
  }
  console.log(merrs.join('\n') || 'celular sem erros');
  console.log(errs.filter((e) => !/nenhuma imagem/.test(e)).join('\n') || 'sem erros');
  await b.close();
})();
