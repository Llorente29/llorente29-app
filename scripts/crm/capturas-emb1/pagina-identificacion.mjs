// Uso: node scripts/crm/capturas-emb1/pagina-identificacion.mjs <carpeta de salida>
// ALTA · La página en la que un cliente nuevo se identifica (identificarme.html) y el paso que la anuncia al pagar su presupuesto (pagar.html), en el
// móvil y con datos inventados: persona y empresa, lo que falta, un documento que no vale, enviar, completar lo que se le pide y los enlaces que ya
// no valen. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-alta'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5194 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], T = 'a'.repeat(32), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const MARCA = { despacho: 'Asesoría Inventada', color: '#2f5fe8' }
const DENTRO = { estado: 'dentro', pide_cuenta: true, acreedor: { nombre: 'Asesoría Inventada, S.L.', identificador: 'ES00000B00000000' }, caduca_at: '2027-02-24T10:00:00Z', papeles: [], ya_envio: false, se_le_pide: null }
const abrir = async ({ visto = DENTRO, hash = `#${T}`, url, pago, x = {} } = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), p = await ctx.newPage()
  const s = { pedidas: [], urls: [] }
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errores.push(e.message)); p.on('request', (r) => s.urls.push(r.url()))
  await p.route('http://base.invalid/**', async (r) => {
    const q = r.request(), dar = (json, status = 200) => r.fulfill({ status, json, headers: CORS })
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (q.method() === 'PUT') return r.fulfill({ status: 200, body: '{}', headers: CORS })
    const b = q.postDataJSON(), f = q.url().split('/').pop(); s.pedidas.push(b)
    if (f === 'conta_enlace_pago_ver') return dar(pago)
    if (f === 'conta_alta_enlace_de') return dar(T)
    if (f === 'conta_crm_presupuesto_detalle') return dar([])
    if (b.accion === 'entrar') return dar({ ok: true, ...MARCA, ...visto })
    if (b.accion === 'pedir') { s.nombre = b.nombre; return dar({ ok: true, estado: 'dentro', papel: `00000000-0000-4000-8000-${String(s.pedidas.length).padStart(12, '0')}`, subir: 'http://base.invalid/subir', tipo: b.tipo }) }
    if (b.accion === 'hecho' && s.nombre === 'roto.pdf') return dar({ ok: false, frase: 'Ese fichero no es un PDF ni una foto que se pueda abrir. Prueba con otro.' }, 400)
    if (b.accion === 'enviar') return dar({ ok: true, estado: 'enviado', enviado_at: '2026-12-26T18:00:00Z' })
    return dar({ ok: true, estado: 'dentro' })
  })
  await p.goto(`http://localhost:5194/${url ?? `identificarme.html${hash}`}`, { timeout: 60_000 }); await p.locator('main p, main h1').first().waitFor()
  return { p, s }
}
const foto = async (p, n) => {
  await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `alta-cliente-${n}.png`), fullPage: true })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} no cabe de ancho`)
}
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 inventado') })
const falta = (p, t) => p.getByRole('alert').getByText(t).waitFor(), enviar = (p) => p.getByRole('button', { name: 'Enviar', exact: true }).click()
try {
  {
    const { p, s } = await abrir()
    await p.getByRole('heading', { name: 'Dinos quién eres' }).waitFor(); await foto(p, '1-vacia')
    assert.ok(!s.urls.some((u) => u.includes(T)), 'la llave no viaja en ninguna dirección')
    await enviar(p); await falta(p, 'Escribe tu nombre y tus apellidos.')
    assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('autocomplete')), 'name', 'el foco va a lo que falta')
    await p.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await p.getByLabel('DNI o NIE').fill('00000000A'); await p.getByLabel('Cuándo caduca').fill('2035-01-01')
    await p.getByLabel('Fecha de nacimiento').fill('1980-01-01'); await p.getByLabel('Dónde naciste').fill('Villa Inventada, España'); await p.getByLabel('Domicilio').fill('Calle Inventada, 1')
    await enviar(p); await falta(p, 'Falta la foto de tu documento de identidad.')
    const delante = p.getByLabel('Subir: Tu documento, por delante')
    await delante.setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); await falta(p, 'Solo se pueden subir PDF y fotos.')
    await delante.setInputFiles(pdf('roto.pdf')); await falta(p, 'Ese fichero no es un PDF'); await delante.setInputFiles(pdf('dni.pdf')); await p.getByRole('button', { name: 'Quitar dni.pdf' }).waitFor()
    await p.getByLabel('Cuéntalo en una o dos frases').fill('Un bar con dos empleados.')
    await enviar(p); await falta(p, 'Di si contratas para ti'); await p.getByRole('radio', { name: 'Sí', exact: true }).first().check()
    await enviar(p); await falta(p, 'cargo público'); await p.getByRole('radio', { name: 'No', exact: true }).check()
    await enviar(p); await falta(p, 'Ese DNI o NIE no es correcto'); await p.getByLabel('DNI o NIE').fill('00000000t')
    await p.getByLabel('IBAN').fill('ES91 2100 0418 4502 0005 1332'); await p.getByLabel('IBAN').blur(); await p.getByText('Correcto: ES91').waitFor()
    await enviar(p); await falta(p, 'marca que autorizas los recibos'); await foto(p, '2-casi'); await p.getByRole('checkbox', { name: /Autorizo a Asesoría Inventada/ }).check()
    await enviar(p); await p.getByText('Recibido el 26 de diciembre. Ya lo tenemos.').waitFor(); await foto(p, '3-enviado')
    const m = s.pedidas.at(-1); assert.equal(m.datos.nif, '00000000T'); assert.equal(m.acepta, true); assert.equal(m.datos.cargo_publico, false)
  }
  {
    const { p, s } = await abrir()
    await p.getByRole('radio', { name: 'Una empresa' }).check(); await p.getByLabel('Nombre de la empresa').fill('Empresa Inventada, S.L.'); await p.getByLabel('NIF de la empresa').fill('B00000000'); await p.getByLabel('Domicilio de la empresa').fill('Calle Inventada, 1')
    await p.getByLabel('Subir: Escrituras').setInputFiles(pdf('escrituras.pdf')); await p.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await p.getByLabel('DNI o NIE').fill('00000000T'); await p.getByLabel('Cuándo caduca').fill('2035-01-01')
    await p.getByLabel('Fecha de nacimiento').fill('1980-01-01'); await p.getByLabel('Dónde naciste').fill('Villa Inventada'); await p.getByLabel('Tu cargo en la empresa').fill('Administradora única'); await p.getByLabel('Subir: Tu documento, por delante').setInputFiles(pdf('dni.pdf'))
    await p.getByRole('button', { name: 'Quitar dni.pdf' }).waitFor(); await p.getByLabel('Cuéntalo en una o dos frases').fill('Una tienda.')
    await enviar(p); await falta(p, 'Di quién tiene más del 25 %'); await p.getByRole('button', { name: 'Añadir un dueño' }).click()
    const d = p.getByRole('group', { name: 'Dueño 1' }); await d.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await d.getByLabel('DNI, NIE o pasaporte').fill('00000000T'); await d.getByLabel('Qué parte tiene').fill('62,5'); await d.getByLabel('Fecha de nacimiento').fill('1980-01-01')
    await p.getByRole('radio', { name: 'Sí', exact: true }).first().check(); await p.getByRole('radio', { name: 'Sí', exact: true }).nth(1).check(); await p.getByLabel('Quién y qué cargo').fill('Un familiar, en un ministerio inventado')
    await foto(p, '4-empresa'); await enviar(p); await p.getByText('Ya lo tenemos').waitFor()
    const m = s.pedidas.at(-1); assert.equal(m.datos.titulares[0].porcentaje, 62.5); assert.ok(!('iban' in m), 'sin IBAN no se manda ninguno')
  }
  {
    const { p, s } = await abrir({ visto: { ...DENTRO, ya_envio: true, pide_cuenta: false, se_le_pide: 'La foto del DNI por detrás, que no se lee.' } })
    await p.getByText('que no se lee').waitFor(); await enviar(p); await falta(p, 'Escribe una respuesta'); await p.getByLabel('Subir: Documentos').setInputFiles(pdf('detras.pdf')); await p.getByRole('button', { name: 'Quitar detras.pdf' }).waitFor()
    await p.getByLabel('Tu respuesta').fill('Ya está.'); await foto(p, '5-completar'); await enviar(p); await p.getByText('Ya lo tenemos').waitFor(); assert.deepEqual(Object.keys(s.pedidas.at(-1)).sort(), ['accion', 'respuesta', 't'])
  }
  for (const [visto, dice] of [[{ estado: 'caducado' }, 'ya no vale'], [{ estado: 'no_existe' }, 'no existe'], [{ estado: 'hecho' }, 'Todo está en orden'], [{ estado: 'enviado', enviado_at: '2026-12-26T18:00:00Z' }, 'Ya lo tenemos']]) { const { p } = await abrir({ visto }); await p.getByText(dice).waitFor(); await p.context().close() }
  { const { p, s } = await abrir({ hash: '' }); await p.getByText('no está completo').waitFor(); assert.equal(s.pedidas.length, 0) }
  {
    const pago = { estado: 'pagado', tipo: 'presupuesto', empresa: 'Asesoría Inventada', color: '#2f5fe8', factura: 'P-ABCDEF', concepto: 'Asesoría de autónomo', total: 60.5, pendiente: 60.5, pagado: { el: '2026-12-26T18:00:00Z', con: 'tarjeta', importe: 60.5 } }
    const { p } = await abrir({ url: `pagar.html?t=${'b'.repeat(64)}`, pago }); await p.getByRole('heading', { name: 'Falta un paso: decirnos quién eres' }).waitFor(); assert.equal(await p.getByRole('link', { name: 'Seguir ahora' }).getAttribute('href'), `/identificarme.html#${T}`); await foto(p, '6-pagado')
    const q = (await abrir({ url: `pagar.html?t=${'b'.repeat(64)}`, pago: { ...pago, estado: 'abierto', forma: 'transferencia', transferencia: { titular: 'Asesoría Inventada, S.L.', iban: 'ES0000000000000000000000' }, aceptado: '2026-12-26T18:00:00Z', pagado: null } })).p
    await q.getByRole('link', { name: 'Seguir ahora' }).waitFor(); await foto(q, '7-aceptado')
    const f = (await abrir({ url: `pagar.html?t=${'b'.repeat(64)}`, pago: { ...pago, tipo: 'factura' } })).p; await f.getByText('Pagado: 60,50').waitFor(); assert.equal(await f.getByRole('link', { name: 'Seguir ahora' }).count(), 0, 'una factura no pide identificarse')
  }
  const { p } = await abrir({ x: { viewport: { width: 1280, height: 900 } } }); await p.getByRole('heading', { name: 'Dinos quién eres' }).waitFor(); await foto(p, '8-ordenador')
  assert.deepEqual(errores, []); console.log('Bien. Capturas en', salida)
} finally { await navegador.close(); await servidor.close() }
