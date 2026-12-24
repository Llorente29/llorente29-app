// Uso: node scripts/crm/capturas-emb1/pagina-formulario.mjs <carpeta de salida>
// EMB8 · La página pública de un formulario (formulario.html) con respuestas inventadas: lo que falta, enviarlo, el de una ficha y los enlaces
// que ya no valen. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-emb8'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5192 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, T = 'a'.repeat(32), F = 'd'.repeat(32)
const c = (campo, etiqueta, tipo, obligatorio = false, opciones = null) => ({ campo, etiqueta, tipo, obligatorio, opciones: opciones?.map(([clave, nombre]) => ({ clave, nombre })) ?? null })
const DOC = { estado: 'abierto', empresa: 'Asesoría Inventada', color: '#2f5fe8', titulo: 'Tus datos para el alta', texto: 'Con esto preparamos tu alta. Son dos minutos.', campos: [
  c('titulo', 'Nombre y apellidos', 'texto', true), c('telefono', 'Teléfono', 'telefono'), c('correo', 'Correo electrónico', 'correo'), c('datos.servicio', '¿Qué necesitas?', 'lista', true, [['alta', 'Alta de autónomo'], ['renta', 'Renta']]),
  c('datos.ingresos', 'Ingresos previstos al mes', 'importe'), c('datos.inicio', '¿Cuándo empiezas?', 'fecha'), c('datos.local', '¿Tienes local?', 'si_no', true), c('datos.ayudas', 'Te interesa', 'lista_multiple', false, [['tarifa', 'Tarifa plana'], ['digital', 'Certificado digital']]), c('mensaje', '¿Algo más?', 'texto_largo')] }
const abrir = async (datos, q = `?t=${T}`, x = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), p = await ctx.newPage(), dichos = [], leidos = []
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.route('http://base.invalid/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const cuerpo = r.request().postDataJSON()
    if (r.request().url().endsWith('conta_crm_formulario_ver')) { leidos.push(cuerpo); return r.fulfill({ json: datos, headers: CORS }) }
    dichos.push(cuerpo)
    if (datos.falla) return r.fulfill({ status: 400, json: { message: 'Ahora mismo no podemos recibir más. Prueba dentro de una hora.' }, headers: CORS })
    return r.fulfill({ json: { gracias: datos.gracias ?? null }, headers: CORS })
  })
  await p.goto(`http://localhost:5192/formulario.html${q}`, { timeout: 60_000 }); await p.locator('h1').waitFor()
  return { p, dichos, leidos, enviar: () => p.getByRole('button', { name: 'Enviar', exact: true }).click(), dice: (t) => p.getByRole('alert').getByText(t).waitFor() }
}
const foto = async (p, n) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `emb8-pagina-${n}.png`), fullPage: true }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errores.push(`${n}: desborda`) }
try {
  const a = await abrir(DOC); await foto(a.p, 'nuevo'); assert.deepEqual(a.leidos, [{ p_token: T, p_ficha: null }])
  await a.enviar(); await a.dice('Falta contestar: Nombre y apellidos.'); await a.p.getByLabel('Nombre y apellidos').fill('Persona Inventada')
  await a.p.getByLabel('¿Qué necesitas?').selectOption('alta'); await a.p.getByLabel('Ingresos previstos').fill('mucho'); await a.enviar(); await a.dice('Tiene que ser un número'); await foto(a.p, 'falta'); await a.p.getByLabel('Ingresos previstos').fill('1.200,50')
  await a.p.getByLabel('¿Cuándo empiezas?').fill('2027-01-15'); await a.enviar(); await a.dice('Falta contestar: ¿Tienes local?'); await a.p.getByRole('radio', { name: 'No' }).check(); await a.p.getByRole('checkbox', { name: 'Tarifa plana' }).check()
  await a.enviar(); await a.dice('Escribe tu correo o tu teléfono'); await a.p.getByLabel('Teléfono').fill('600 000 001'); await a.enviar(); await a.dice('Marca que aceptas'); assert.equal(a.dichos.length, 0)
  await a.p.getByRole('checkbox', { name: /^Acepto que Asesoría Inventada/ }).check(); await a.enviar(); await a.p.getByRole('status').getByText('Enviado. Ya lo tenemos.').waitFor(); await a.p.getByText('Asesoría Inventada se pondrá en contacto contigo.').waitFor(); await foto(a.p, 'enviado')
  assert.deepEqual(a.dichos, [{ p_token: T, p_acepto: true, p_ficha: null, p_trampa: null, p_datos: { titulo: 'Persona Inventada', telefono: '600 000 001', 'datos.servicio': 'alta', 'datos.ingresos': '1200.50', 'datos.inicio': '2027-01-15', 'datos.local': 'false', 'datos.ayudas': ['tarifa'] } }])
  // Desde su ficha ya se sabe quién es: el contacto no hace falta. Y si la base dice que no, se lee y lo escrito se queda.
  const f = await abrir({ ...DOC, campos: DOC.campos.slice(0, 1), falla: true }, `?t=${T}&f=${F}`); await f.p.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await f.p.getByRole('checkbox').check(); await f.enviar(); await f.dice('Prueba dentro de una hora.')
  assert.equal(f.dichos[0].p_ficha, F); assert.equal(await f.p.getByLabel('Nombre y apellidos').inputValue(), 'Persona Inventada')
  for (const [estado, texto] of [['cerrado', 'ya no está abierto. Habla con Asesoría Inventada'], ['no_existe', 'no existe']]) await (await abrir({ estado, empresa: DOC.empresa })).p.getByText(texto).waitFor()
  await (await abrir(DOC, '?t=corto')).p.getByText('no está completo').waitFor()
  await foto((await abrir(DOC, undefined, { viewport: { width: 1280, height: 900 } })).p, 'ordenador')
  console.log('errores:', errores); process.exitCode = errores.length ? 1 : 0
} finally { await navegador.close(); await servidor.close() }
