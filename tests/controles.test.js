// Teste de ponta a ponta dos controles de leitura: sair da tela cheia, fechar a HQ e brilho/tom.
// Antes: npm run build && npm run sample && npm run serve (em outro terminal).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1368, height: 912 }, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const vis = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && el.getClientRects().length > 0; }, sel);
  await p.goto('http://localhost:8765/');
  await p.setInputFiles('#fileIn', 'tests/amostra.pdf');
  await p.waitForSelector('.comic img.on');
  await p.click('#all .comic');
  await p.waitForSelector('#book .page img.on'); await p.waitForTimeout(2600); // menu se esconde sozinho
  console.log('menu escondido, dock visível:', await vis('#dock'), '| botão fechar no dock:', await vis('#dockClose'), '| sair tela cheia (fora da tela cheia):', await vis('#dockExitFs'));
  await p.screenshot({ path: 'tests/shots/40-dock.png' });

  // tela cheia
  await p.touchscreen.tap(684, 450); await p.waitForTimeout(500);
  await p.click('#btnFull'); await p.waitForTimeout(600);
  console.log('tela cheia:', await p.evaluate(() => !!document.fullscreenElement), '| ícone de sair no menu:', await vis('#btnFull .ico-exit'));
  await p.touchscreen.tap(684, 450); await p.waitForTimeout(700); // esconde o menu
  console.log('menu escondido:', await p.evaluate(() => document.querySelector('#reader').classList.contains('chrome-off')), '| dock com "sair da tela cheia":', await vis('#dockExitFs'));
  await p.screenshot({ path: 'tests/shots/41-fs-dock.png' });
  await p.click('#dockExitFs'); await p.waitForTimeout(600);
  console.log('saiu da tela cheia pelo dock:', await p.evaluate(() => !document.fullscreenElement));

  // brilho
  await p.touchscreen.tap(684, 450); await p.waitForTimeout(500);
  await p.click('#btnLight'); await p.waitForTimeout(300);
  console.log('painel de brilho aberto:', await vis('#lightPanel'));
  await p.click('.presets button[data-p="noite"]'); await p.waitForTimeout(300);
  console.log('preset noite → dimmer/warmer:', await p.evaluate(() => [getComputedStyle(document.querySelector('#dimmer')).opacity, getComputedStyle(document.querySelector('#warmer')).opacity].join(' / ')));
  await p.fill('#lBright', '45'); await p.dispatchEvent('#lBright', 'input'); await p.waitForTimeout(250);
  console.log('brilho 45% → dimmer:', await p.evaluate(() => getComputedStyle(document.querySelector('#dimmer')).opacity), '| menu continua visível:', await p.evaluate(() => !document.querySelector('#reader').classList.contains('chrome-off')));
  await p.screenshot({ path: 'tests/shots/42-brilho.png' });
  const curBefore = await p.evaluate(() => __quadro.R.cur);
  await p.touchscreen.tap(1300, 450); await p.waitForTimeout(900);
  console.log('toque fora fecha painel sem virar página:', !(await vis('#lightPanel')), (await p.evaluate(() => __quadro.R.cur)) === curBefore);

  // persiste
  await p.reload(); await p.waitForTimeout(800);
  console.log('brilho lembrado após recarregar:', await p.evaluate(() => [document.querySelector('#lBright').value, getComputedStyle(document.querySelector('#dimmer')).opacity].join(' / ')));
  await p.screenshot({ path: 'tests/shots/43-lib-brilho.png' });

  // fechar só a HQ pelo dock, ficando em tela cheia
  await p.click('#all .comic');
  await p.waitForSelector('#book .page img.on'); await p.waitForTimeout(300);
  await p.click('#btnFull'); await p.waitForTimeout(400); // ao abrir, o menu aparece por 2 s
  await p.touchscreen.tap(684, 450); await p.waitForTimeout(700); // esconde o menu
  await p.click('#dockClose'); await p.waitForTimeout(600);
  console.log('HQ fechada, de volta à biblioteca:', await vis('#library'), '| leitor oculto:', !(await vis('#reader')), '| continua em tela cheia:', await p.evaluate(() => !!document.fullscreenElement), '| botão sair da tela cheia na biblioteca:', await vis('#btnLibExitFs'));
  await p.screenshot({ path: 'tests/shots/44-lib-fs.png' });
  await p.click('#btnLibExitFs'); await p.waitForTimeout(500);
  console.log('saiu da tela cheia pela biblioteca:', await p.evaluate(() => !document.fullscreenElement));
  console.log(errs.join('\n') || 'sem erros');
  await b.close();
})();
