// Uso: node scripts/crm/capturas-emb1/presupuesto.mjs <carpeta de salida>
// EMB5 · El presupuesto con su enlace de pago: usa la pantalla real con datos inventados (prepararlo, ver el mensaje, mandarlo, saber si
// lo ha abierto, apuntar el pago, dejarlo sin valor) y la fotografía. Aquí no sale ningún mensaje.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb5'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5196 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', espera = '.cln-tj', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5196/conta/crm/embudos${q}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb5-${n}.png`) })
  const mal = await p.evaluate(() => {
    const r = []
    if (document.documentElement.scrollWidth > window.innerWidth + 1) r.push('desborda')
    const c = document.querySelector('.crm-principal'); if (c && c.scrollWidth > c.clientWidth + 1) r.push('la pantalla se sale de lado')
    if ([...document.querySelectorAll('.cln-tj, .cln-tarjeta, .ede-auto, .tn')].some((t) => t.scrollWidth > t.clientWidth + 1)) r.push('una tarjeta se sale')
    return r
  })
  for (const m of mal) errores.push(`${n}: ${m}`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const callar = (p) => p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => undefined)
const oscuro = (p) => p.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro'))
const ficha = (id, x = '') => `?embudo=clientes&de=ven&ficha=${id}${x}`
const DE = (n) => ({ name: `Presupuesto para ${n}` }), LLEGA = (n) => ({ name: `Esto le llega a ${n}` })
const boton = (p) => p.locator('.cln-cab').getByRole('button', { name: 'Presupuesto' })
try {
  // Prepararlo: sale con el servicio y el importe de la ficha; sin importe no sigue.
  const p = await abrir(1440, 1000, ficha('v1'), '.cln-ficha')
  await boton(p).click()
  const d = p.getByRole('dialog', DE('Panadería Inventada SL')), l = p.getByRole('dialog', LLEGA('Panadería Inventada SL'))
  assert.equal(await d.getByRole('textbox', { name: 'Qué se presupuesta' }).inputValue(), 'Creación de sociedad')
  const importe = d.getByRole('textbox', { name: 'Importe en euros, IVA incluido' })
  assert.equal(await importe.inputValue(), '1.000')
  await importe.fill('mil'); await d.getByRole('button', { name: 'Ver el mensaje' }).click()
  await d.getByRole('alert').getByText('Escribe el importe').waitFor()
  await importe.fill('1.210'); await foto(p, 'preparar')
  await d.getByRole('button', { name: 'Ver el mensaje' }).click()
  // El mensaje entero, con su enlace; por correo y, dentro de las 24 horas, por WhatsApp.
  await l.getByRole('checkbox', { name: /WhatsApp/ }).check()
  const texto = l.getByRole('textbox', { name: 'Mensaje' }), dicho = await texto.inputValue()
  assert.match(dicho, /Creación de sociedad: 1\.210 €, IVA incluido/); assert.match(dicho, /pagar\.html\?t=a{64}/)
  await foto(p, 'mensaje')
  await texto.fill('Sin enlace'); await l.getByRole('button', { name: 'Mandar presupuesto de 1.210 €' }).click()
  await l.getByRole('alert').getByText('Al mensaje le falta el enlace del presupuesto.').waitFor()
  await callar(p); await texto.fill(dicho)
  await l.getByRole('button', { name: 'Mandar presupuesto de 1.210 €' }).click()
  await dice(p, 'Presupuesto de 1.210 € en camino a Panadería Inventada SL, por correo y WhatsApp. Está ahora en «Propuesta enviada».')
  await p.getByRole('region', { name: 'Presupuestos' }).getByText('Aún no ha abierto el enlace').waitFor()

  // Uno mandado: abierto dos veces; otro nuevo avisa de que lo sustituye; se apunta el pago y pasa a «Pagado».
  const a = await abrir(1440, 1000, ficha('v4'), '.pre-lista')
  await a.getByText('Ha abierto el enlace 2 veces').waitFor(); await foto(a, 'enviado')
  await boton(a).click(); await a.getByText('el anterior deja de valer').waitFor(); await a.getByRole('button', { name: 'Cerrar sin mandar nada' }).click()
  await a.getByRole('button', { name: 'Dejarlo sin valor' }).click(); await a.getByText('El enlace dejará de funcionar.').waitFor(); await a.getByRole('button', { name: 'Volver', exact: true }).click()
  await a.getByRole('button', { name: 'Marcar como pagado' }).click(); await a.getByRole('button', { name: 'Transferencia' }).click()
  await dice(a, 'Apuntado: Estudio Hipotético SL ha pagado 726 €. Queda la tarea de hacer su factura.')
  await a.getByText('Hacer la factura de Estudio Hipotético SL').first().waitFor(); await a.getByText('Ha pagado', { exact: true }).waitFor(); await callar(a); await foto(a, 'pagado')
  const b = await abrir(1440, 900, `${ficha('v8')}`, '.pre-lista'); await b.getByText('Pagado con Bizum').waitFor(); await b.getByText('Sin valor').waitFor()

  // EMB6 · Lo que ha contestado el cliente.
  const ac = await abrir(1440, 1000, ficha('v6'), '.pre-lista'); await ac.getByText('Aceptado, sin pagar').waitFor(); await ac.getByText('Falta su transferencia, con el concepto P-NPQ234').waitFor(); await ac.getByText('Acepta el presupuesto', { exact: true }).waitFor(); await foto(ac, 'aceptado')
  const re = await abrir(1440, 1000, ficha('v7'), '.pre-lista'); await re.getByText('dijo que no le interesa: «Me lo hace un conocido»').waitFor(); await foto(re, 'no-le-interesa')

  // Sin tarjeta por enlace: transferencia. Lo de Bitrix24 no tiene botón.
  const s = await abrir(1440, 1000, ficha('v5', '&sintpv=1'), '.cln-ficha'); await boton(s).click()
  await s.getByText('El cobro con tarjeta por enlace está apagado.').waitFor(); await foto(s, 'sin-tarjeta')
  await s.getByRole('button', { name: 'Ver el mensaje' }).click()
  assert.match(await s.getByRole('textbox', { name: 'Mensaje' }).inputValue(), /IBAN: ES00 0000[\s\S]*Concepto: P-KLM345/)
  assert.ok(await s.getByRole('checkbox', { name: /WhatsApp/ }).isDisabled()); await s.getByText('Han pasado más de 24 horas').first().waitFor(); await foto(s, 'transferencia')
  const x = await abrir(1440, 900, '?embudo=clientes&de=bxe&ficha=b1', '.cln-ficha'); assert.equal(await boton(x).count(), 0)

  // Oscuro y móvil.
  const o = await abrir(1440, 1000, ficha('v1'), '.cln-ficha'); await oscuro(o); await boton(o).click(); await foto(o, 'preparar-oscuro'); await o.getByRole('button', { name: 'Ver el mensaje' }).click(); await o.getByRole('textbox', { name: 'Mensaje' }).waitFor(); await foto(o, 'mensaje-oscuro')
  const m = await abrir(390, 844, ficha('v1'), '.cln-ficha', { hasTouch: true, isMobile: true }); await boton(m).click(); await foto(m, 'preparar-movil'); await m.getByRole('button', { name: 'Ver el mensaje' }).click(); await m.getByRole('textbox', { name: 'Mensaje' }).waitFor(); await foto(m, 'mensaje-movil')
  const m2 = await abrir(390, 844, ficha('v4'), '.pre-lista', { hasTouch: true, isMobile: true }); await m2.locator('.pre-lista').scrollIntoViewIfNeeded(); await foto(m2, 'enviado-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} catch (e) { console.log('errores hasta aquí:', errores); let i = 0; for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, `fallo${i++}.png`) }); throw e } finally { await navegador.close(); await servidor.close() }
