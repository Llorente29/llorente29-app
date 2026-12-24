// Uso: node scripts/crm/capturas-emb1/pagina-presupuesto.mjs <carpeta de salida>
// EMB6 · La página pública del presupuesto (pagar.html) con respuestas inventadas: aceptar, pagar, decir que no, cambiar de idea y
// la transferencia. No llega a ninguna base ni a ningún banco. Comprueba también que la de una factura sigue como estaba.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-emb6'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5194 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const HOY = new Date().toISOString(), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const PRE = { estado: 'abierto', tipo: 'presupuesto', empresa: 'Asesoría Inventada', color: '#2f5fe8', factura: 'P-KLM345', concepto: 'Creación de sociedad', total: 1210, pendiente: 1210, proveedor: 'redsys', metodos: ['tarjeta', 'bizum'], forma: 'enlace', transferencia: null, aceptado: null, rechazado: null, pagado: null }
const TRANSFERENCIA = { ...PRE, proveedor: null, metodos: [], forma: 'transferencia', transferencia: { titular: 'Asesoría Inventada SL', iban: 'ES0000000000000000000000' } }
const abrir = async (datos, x = {}) => {
  const p = await navegador.newPage({ viewport: { width: 430, height: 820 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), dichos = []
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.route('http://base.invalid/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const u = r.request().url(), c = r.request().postDataJSON()
    if (u.endsWith('conta_enlace_pago_ver')) return r.fulfill({ json: datos, headers: CORS })
    if (u.endsWith('conta_crm_presupuesto_detalle')) return r.fulfill({ json: datos.lineas ?? [], headers: CORS })
    dichos.push([u.split('/').pop(), c.p_respuesta, c.p_motivo])
    if (u.endsWith('conta-pago')) return r.fulfill({ json: { ok: false, texto: 'No se ha podido abrir el pago.' }, headers: CORS })
    if (datos.falla) return r.fulfill({ status: 400, json: { message: 'Este presupuesto ya no se puede contestar.' }, headers: CORS })
    return r.fulfill({ json: { aceptado: c.p_respuesta === 'acepta' ? HOY : null, rechazado: c.p_respuesta === 'rechaza' ? HOY : null }, headers: CORS })
  })
  await p.goto(`http://localhost:5194/pagar.html?t=${'a'.repeat(64)}`, { timeout: 60_000 }); await p.locator('.caja').waitFor()
  return { p, dichos, b: (name) => p.getByRole('button', { name, exact: true }) }
}
const foto = async (p, n) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `emb6-pagina-${n}.png`) }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errores.push(`${n}: desborda`) }
try {
  const a = await abrir(PRE); await a.p.getByRole('heading', { name: 'Tu presupuesto' }).waitFor(); await foto(a.p, 'nuevo')
  await a.b('Aceptar y pagar 1.210,00 €').click()
  // Aceptado queda aunque el banco no abra: se dice y se puede volver a intentar.
  await a.p.getByRole('alert').getByText('No se ha podido abrir el pago.').waitFor(); await a.p.getByText('Ya solo queda pagarlo.').waitFor(); await a.b('Pagar 1.210,00 €').waitFor()
  assert.deepEqual(a.dichos.map((x) => x.slice(0, 2)), [['conta_crm_presupuesto_responder', 'acepta'], ['conta-pago', undefined]])
  const n = await abrir(PRE); await n.b('No me interesa').click(); await n.p.getByRole('textbox').fill('Me lo hace un conocido'); await foto(n.p, 'motivo')
  await n.b('Volver').click(); await n.b('No me interesa').click(); await n.p.getByRole('textbox').fill('Me lo hace un conocido'); await n.b('Enviar: no me interesa').click()
  await n.p.getByText('que no te interesa. Si cambias de idea').waitFor(); assert.deepEqual(n.dichos, [['conta_crm_presupuesto_responder', 'rechaza', 'Me lo hace un conocido']]); await foto(n.p, 'rechazado')
  await n.b('Aceptar y pagar más tarde').click(); await n.b('Pagar 1.210,00 €').waitFor(); await foto(n.p, 'aceptado')
  const t = await abrir(TRANSFERENCIA); assert.equal(await t.p.getByText('ES00').count(), 0); await t.b('Aceptar el presupuesto').click(); await t.p.getByText('ES00 0000 0000 0000 0000 0000').waitFor(); await foto(t.p, 'transferencia')
  const f = await abrir({ ...PRE, falla: true }); await f.b('Aceptar y pagar más tarde').click(); await f.p.getByRole('alert').getByText('ya no se puede contestar').waitFor(); await f.b('No me interesa').waitFor()
  const g = await abrir({ ...PRE, estado: 'cobrada' }); await g.p.getByText('Este presupuesto no tiene nada pendiente de pagar.').waitFor()
  const o = await abrir({ ...PRE, tipo: 'factura', factura: 'F-1', fecha: '2026-12-01', vence: '2026-12-31' }); await o.p.getByRole('heading', { name: 'Pagar la factura' }).waitFor(); await o.b('Pagar 1.210,00 €').click(); await o.p.getByRole('alert').getByText('No se ha podido abrir el pago.').waitFor(); assert.deepEqual(o.dichos.map((x) => x[0]), ['conta-pago'])
  // EMB9 · Con sus líneas: 60,50 € al mes y 48,40 € una vez.
  const LINEAS = [{ nombre: 'Asesoría autónomo', detalle: 'IVA, IRPF y dudas por correo', cantidad: 1, precio_cent: 5000, con_iva: false, iva: 21, descuento: 0, periodo: 'mes' }, { nombre: 'Alta de autónomo', detalle: null, cantidad: 1, precio_cent: 5000, con_iva: false, iva: 21, descuento: 20, periodo: 'vez' }]
  const li = await abrir({ ...PRE, concepto: 'Asesoría autónomo y Alta de autónomo', total: 108.9, pendiente: 108.9, lineas: LINEAS }); await li.p.getByText('60,50 € al mes', { exact: true }).waitFor(); await li.p.getByText('Incluye el primer mes. Después, 60,50 € al mes.').waitFor(); await li.p.getByText('20 % de descuento').waitFor(); await foto(li.p, 'lineas')
  const w = await abrir(PRE, { viewport: { width: 1280, height: 820 } }); await foto(w.p, 'ordenador')
  console.log('errores:', errores); process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
