// Uso: node scripts/crm/capturas-emb1/pagina-papeles-pedidos.mjs <carpeta de salida>
// RECL1 · La página en la que un cliente sube lo que se le ha pedido (mis-documentos.html), en el móvil y con datos inventados: subir (bien, mal y quitar),
// enviar una parte, enviar el resto y los enlaces que ya no valen. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-recl1'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5190 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], T = 'a'.repeat(32), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const MARCA = { despacho: 'Asesoría Inventada', color: '#2f5fe8' }
const abrir = async ({ estado = 'dentro', hash = `#${T}`, x = {} } = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), p = await ctx.newPage()
  const s = { pedidas: [], urls: [], faltan: [{ clave: 'a', nombre: 'Contrato de alquiler del local' }, { clave: 'b', nombre: 'Extracto del banco de noviembre' }] }
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errores.push(e.message)); p.on('request', (r) => s.urls.push(r.url()))
  await p.route('http://base.invalid/**', (r) => {
    const q = r.request(), dar = (json, status = 200) => r.fulfill({ status, json, headers: CORS })
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (q.method() === 'PUT') { s.subido = q.headers()['content-type']; return r.fulfill({ status: 200, body: '{}', headers: CORS }) }
    const b = q.postDataJSON(); s.pedidas.push(b)
    if (b.accion === 'pedir' && b.nombre === 'roto.pdf') return dar({ ok: false, frase: 'No se ha podido preparar la subida. Inténtalo de nuevo.' }, 400)
    if (b.accion === 'pedir') return dar({ ok: true, estado: 'dentro', ruta: `x/${b.nombre}`, subir: 'http://base.invalid/subir', tipo: b.tipo })
    if (b.accion === 'enviar') s.faltan = s.faltan.filter((f) => !b.envios.some((e) => e.clave === f.clave))
    const como = estado === 'dentro' && !s.faltan.length ? 'completo' : estado
    return dar({ ok: true, ...MARCA, estado: como, ...(como === 'dentro' ? { faltan: s.faltan } : {}) })
  })
  await p.goto(`http://localhost:5190/mis-documentos.html${hash}`, { timeout: 60_000 }); await p.locator('main .aviso, main h1').first().waitFor()
  return { p, s }
}
const foto = async (p, n) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `recl1-cliente-${n}.png`), fullPage: true }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errores.push(`${n}: desborda`) }
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 inventado') })
try {
  const { p, s } = await abrir(), enviar = () => p.getByRole('button', { name: 'Enviar', exact: true }).click()
  await p.getByRole('heading', { name: 'Nos faltan 2 documentos' }).waitFor(); await foto(p, '1-pide')
  await enviar(); await p.getByRole('alert').getByText('Sube al menos un documento.').waitFor()
  await p.getByLabel('Subir: Contrato de alquiler del local').setInputFiles([pdf('contrato.pdf'), pdf('sobra.pdf'), pdf('roto.pdf'), { name: 'nota.html', mimeType: 'text/html', buffer: Buffer.from('<b>') }])
  await p.getByText('Solo se pueden subir PDF y fotos.').waitFor(); await p.getByText('No se ha podido preparar la subida').waitFor(); assert.equal(s.subido, 'application/pdf')
  await p.getByRole('button', { name: 'Quitar sobra.pdf' }).click(); await foto(p, '2-subido')
  await enviar(); await p.getByText('Enviado. Gracias. Aún falta 1 documento.').waitFor(); await foto(p, '3-una-parte')
  assert.deepEqual(s.pedidas.at(-1).envios, [{ clave: 'a', ficheros: [{ ruta: 'x/contrato.pdf', nombre: 'contrato.pdf' }] }])
  await p.getByLabel('Subir: Extracto del banco de noviembre').setInputFiles(pdf('extracto.pdf')); await p.getByText('Listo para enviar').waitFor()
  await enviar(); await p.getByText('Ya lo tenemos todo, gracias.').waitFor(); await foto(p, '4-todo')
  assert.ok(!s.urls.some((u) => u.replace(/#.*/, '').includes(T)), 'la llave no va en ninguna dirección')
  const g = await abrir({ x: { viewport: { width: 1280, height: 900 } } }); await foto(g.p, '5-ordenador')
  for (const [e, dice] of [['caducado', 'ha caducado'], ['cerrado', 'ya no vale'], ['no_existe', 'no existe']]) await (await abrir({ estado: e })).p.getByRole('alert').getByText(dice).waitFor()
  await (await abrir({ hash: '' })).p.getByRole('alert').getByText('no está completo').waitFor()
  assert.deepEqual(errores, []); console.log('RECL1 · la página del cliente: todo bien.')
} catch (e) { console.log('errores hasta aquí:', errores); throw e } finally { await navegador.close(); await servidor.close() }
