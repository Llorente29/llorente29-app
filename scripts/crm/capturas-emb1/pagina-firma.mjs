// Uso: node scripts/crm/capturas-emb1/pagina-firma.mjs <carpeta de salida>
// EMB7 · La página pública para firmar (firmar.html) con respuestas inventadas: abrir el documento, lo que falta, firmar, un documento
// cambiado y los enlaces que ya no valen. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import { createHash } from 'crypto'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-emb7'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5193 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const PDF = Buffer.from('%PDF-1.4 inventado'), HUELLA = createHash('sha256').update(PDF).digest('hex')
const DOC = { estado: 'por_firmar', empresa: 'Asesoría Inventada', color: '#2f5fe8', titulo: 'Hoja de encargo 2026', archivo: 'Hoja_de_encargo_2026.pdf', huella: HUELLA, caduca: '2027-02-21T10:00:00Z', ruta: 'c/registro/r/1-Hoja.pdf', descarga: 'a.b.c' }
const FIRMADO = { ...DOC, estado: 'firmado', firmado: { at: '2026-12-23T18:05:09Z', nombre: 'Persona Inventada', documento: '00000000T', cargo: 'Administradora' } }
const abrir = async (datos, x = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), p = await ctx.newPage(), dichos = []
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.route('http://base.invalid/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const u = r.request().url()
    if (u.includes('/storage/')) { assert.ok(u.endsWith('/object/sign/conta-crm/c/registro/r/1-Hoja.pdf?token=a.b.c')); return r.fulfill({ body: datos.otro ? Buffer.from('otra cosa') : PDF, contentType: 'application/pdf', headers: CORS }) }
    if (u.endsWith('conta_crm_firma_ver')) return r.fulfill({ json: datos, headers: CORS })
    dichos.push(r.request().postDataJSON())
    if (datos.falla) return r.fulfill({ status: 400, json: { message: 'Este documento ya no se puede firmar.' }, headers: CORS })
    return r.fulfill({ json: FIRMADO, headers: CORS })
  })
  await p.goto(`http://localhost:5193/firmar.html?t=${'a'.repeat(64)}`, { timeout: 60_000 }); await p.locator('h1').waitFor()
  return { p, dichos, b: (name) => p.getByRole('button', { name, exact: true }) }
}
const foto = async (p, n) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `emb7-pagina-${n}.png`), fullPage: true }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errores.push(`${n}: desborda`) }
const leer = async (p) => { const [v] = await Promise.all([p.context().waitForEvent('page'), p.getByRole('link', { name: 'Abrir el documento' }).click()]); await v.close() }
try {
  const a = await abrir(DOC), dice = (t) => a.p.getByRole('alert').getByText(t).waitFor(); await a.p.getByRole('link', { name: 'Abrir el documento' }).waitFor(); await foto(a.p, 'nuevo')
  await a.b('Firmar').click(); await dice('Abre el documento antes de firmarlo.'); await leer(a.p); assert.equal(await a.p.getByRole('alert').isVisible(), false)
  await a.b('Firmar').click(); await dice('Escribe tu nombre'); await a.p.getByLabel('Nombre y apellidos').fill('Persona Inventada')
  await a.p.getByLabel('DNI, NIE o pasaporte').fill('nada'); await a.b('Firmar').click(); await dice('Escribe tu DNI'); await foto(a.p, 'falta'); await a.p.getByLabel('DNI, NIE o pasaporte').fill('00.000.000-T')
  await a.p.getByLabel('Tu cargo').fill('Administradora'); await a.b('Firmar').click(); await dice('marca que has leído'); assert.equal(a.dichos.length, 0)
  await a.p.getByRole('checkbox').check(); await a.b('Firmar').click(); await a.p.getByRole('status').getByText('Firmado. Asesoría Inventada ya lo sabe.').waitFor()
  assert.deepEqual(a.dichos, [{ p_token: 'a'.repeat(64), p_nombre: 'Persona Inventada', p_documento: '00.000.000-T', p_cargo: 'Administradora', p_huella: HUELLA, p_acepto: true }])
  await a.p.getByText('a las 19:05:09, hora de Madrid').or(a.p.getByText('19:05:09, hora de Madrid')).first().waitFor(); await a.p.getByRole('link', { name: 'Abrir el documento' }).waitFor(); await foto(a.p, 'firmado')
  const o = await abrir({ ...DOC, otro: true }); await o.p.getByRole('alert').getByText('no es el que te mandaron').waitFor(); assert.equal(await o.p.getByRole('link').count(), 0); await o.b('Firmar').click(); await o.p.getByText('Abre el documento antes').waitFor(); await foto(o.p, 'cambiado')
  const f = await abrir({ ...DOC, falla: true }); await leer(f.p); await f.p.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await f.p.getByLabel('DNI, NIE o pasaporte').fill('00000000T'); await f.p.getByRole('checkbox').check(); await f.b('Firmar').click(); await f.p.getByText('ya no se puede firmar').waitFor(); assert.ok(await f.b('Firmar').isEnabled())
  const s = await abrir({ ...FIRMADO, ruta: null, descarga: null }); await s.p.getByText('pídeselo a Asesoría Inventada').waitFor()
  for (const [estado, texto] of [['caducado', 'ha caducado. Pide otro a Asesoría Inventada'], ['anulado', 'ya no vale'], ['no_existe', 'no existe']]) await (await abrir({ estado, empresa: DOC.empresa })).p.getByText(texto).waitFor()
  await foto((await abrir(DOC, { viewport: { width: 1280, height: 900 } })).p, 'ordenador')
  console.log('errores:', errores); process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
