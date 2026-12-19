const { chromium } = require('playwright');
const path = require('path');
const [,, html, out, solo] = process.argv;
const url = 'file://' + path.resolve(html);
const vistas = [
  ['organigrama-arbol','p=arbol'],['organigrama-lista','p=lista'],['persona','p=persona'],['reparto','p=reparto'],
  ['baja','p=baja'],['baja-hecho','p=baja&hecho=1'],['vacaciones','p=vacaciones'],['vacaciones-hecho','p=vacaciones&hecho=1'],
  ['miarea','p=miarea'],['mover','p=mover'],['mover-hecho','p=mover&hecho=1'],['estados','p=estados'],['arranque-1','p=arranque&paso=1'],['arranque-2','p=arranque&paso=2'],['arranque-3','p=arranque&paso=3'],
];
const tamanos = [['1440-claro',1440,900,'claro'],['1440-oscuro',1440,900,'oscuro'],['movil-claro',390,844,'claro'],['movil-oscuro',390,844,'oscuro']];
(async () => {
  const b = await chromium.launch();
  const lista = [];
  for (const [n,qs] of vistas) for (const [t,w,h,tema] of tamanos) {
    if (solo && !`${n}-${t}`.includes(solo)) continue;
    const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.goto(`${url}?${qs}&tema=${tema}`); await p.waitForTimeout(250);
    const ancho = await p.evaluate(() => document.documentElement.scrollWidth);
    if (ancho > w) console.log('DESBORDA', n, t, ancho);
    const modal = /baja|vacaciones|mover/.test(qs);
    const f = `${out}/${n}-${t}.png`;
    if (modal) { await p.setViewportSize({width:w,height: w<500?1500:1100}); }
    await p.screenshot({ path:f, fullPage: !modal });
    lista.push(path.basename(f)); await ctx.close();
  }
  await b.close(); console.log(lista.length, 'capturas');
})();
