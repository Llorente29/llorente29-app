// Uso: node scripts/crm/capturas-emb1/pagina-cita.mjs <carpeta de salida>
// EMB10 y EMB11 · Las páginas del cliente, con respuestas inventadas: reservar una cita, que se la quiten mientras la rellena, cambiarla,
// anularla, y no recibir más envíos. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-emb11'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5188 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, T = 'a'.repeat(32), C = 'd'.repeat(32)
const huecos = ['13', '14', '15', '18', '19', '20', '21'].flatMap((d) => ['08:30', '09:10', '09:50', '10:30', '11:10', '11:50', '12:30'].map((h) => `2027-01-${d}T${h}:00Z`))
const AGENDA = { estado: 'abierta', empresa: 'Asesoría Inventada', color: '#2f5fe8', titulo: 'Reserva tu primera consulta', texto: 'Te llamamos y te decimos qué necesitas. Es gratis.', minutos: 30, sitio: 'llamada', zona: 'Europe/Madrid', huecos }
const CITA = { ...AGENDA, estado: 'puesta', cita: { desde: huecos[8], hasta: '2027-01-14T09:40:00Z', con: 'Eva Inventada', donde: 'Te llamamos al 600 000 001.' } }
const abrir = async (contesta, url, x = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...x }), p = await ctx.newPage(), dichos = []
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  await p.route('http://base.invalid/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    const f = r.request().url().split('/').pop(), a = r.request().postDataJSON(); dichos.push([f, a])
    try { return r.fulfill({ json: contesta(f, a), headers: CORS }) } catch (e) { return r.fulfill({ status: 400, json: { message: e.message }, headers: CORS }) }
  })
  await p.goto(`http://localhost:5188/${url}`, { timeout: 60_000 }); await p.locator('h1').waitFor()
  return { p, dichos }
}
const foto = async (p, n) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `emb11-pagina-${n}.png`), fullPage: true }); if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) errores.push(`${n}: desborda`) }
const boton = (p, name) => p.getByRole('button', { name, exact: true })
try {
  // Reservar, con el hueco ocupado a la primera.
  let veces = 0, estado = CITA
  const { p, dichos } = await abrir((f, a) => {
    if (f === 'conta_crm_cita_ver') return a.p_cita ? estado : AGENDA
    if (f === 'conta_crm_cita_reservar') { if (!veces++) throw new Error('Esa hora se acaba de ocupar. Elige otra.'); return { cita: C, correo: true } }
    estado = a.p_desde ? { ...CITA, cita: { ...CITA.cita, desde: a.p_desde } } : { ...CITA, estado: 'anulada' }; return { estado: 'puesta', correo: true }
  }, `cita.html?t=${T}`)
  await foto(p, 'dia'); await p.getByRole('group', { name: 'Días' }).getByRole('button').nth(1).click(); await boton(p, '10:10').click(); await p.getByText('jueves, 14 de enero a las 10:10').waitFor()
  await boton(p, 'Reservar').click(); await p.getByRole('alert').getByText('Escribe tu nombre.').waitFor(); await p.getByLabel('Nombre y apellidos').fill('Persona Inventada'); await p.getByLabel('Correo electrónico').fill('persona@ejemplo.invalid')
  await boton(p, 'Reservar').click(); await p.getByRole('alert').getByText('Escribe el teléfono').waitFor(); await p.getByLabel('Teléfono').fill('600 000 001'); await boton(p, 'Reservar').click(); await p.getByRole('alert').getByText('Marca que aceptas').waitFor()
  await p.getByRole('checkbox').check(); await foto(p, 'datos'); await boton(p, 'Reservar').click(); await p.getByRole('alert').getByText('se acaba de ocupar').waitFor()
  await p.getByRole('group', { name: 'Días' }).getByRole('button').nth(1).click(); await boton(p, '10:10').click()
  assert.equal(await p.getByLabel('Nombre y apellidos').inputValue(), 'Persona Inventada')
  await p.getByRole('checkbox').check(); await boton(p, 'Reservar').click(); await p.getByRole('status').getByText('Te lo hemos mandado también por correo').waitFor(); await foto(p, 'hecha')
  assert.match(p.url(), new RegExp(`\\?c=${C}$`)); assert.equal(dichos.find((x) => x[0] === 'conta_crm_cita_reservar')[1].p_datos.telefono, '600 000 001')
  await boton(p, 'Cambiar la hora').click(); await p.getByRole('heading', { name: 'Elige otra hora' }).waitFor(); await boton(p, '09:30').click(); await p.getByText('Tu cita ha cambiado').waitFor(); await p.getByText('miércoles, 13 de enero a las 09:30').waitFor()
  await boton(p, 'Anular la cita').click(); await boton(p, 'Sí, anularla').click(); await p.getByRole('heading', { name: 'Tu cita está anulada' }).waitFor(); assert.equal(await boton(p, 'Anular la cita').count(), 0); await foto(p, 'anulada')
  await (await abrir(() => ({ ...AGENDA, estado: 'cerrada' }), `cita.html?t=${T}`)).p.getByText('no se puede reservar desde aquí').waitFor()
  await (await abrir(() => ({ ...AGENDA, huecos: [] }), `cita.html?t=${T}`)).p.getByText('no queda ningún hueco').waitFor()
  await (await abrir(() => AGENDA, 'cita.html?t=corto')).p.getByText('no está completo').waitFor()
  await foto((await abrir(() => AGENDA, `cita.html?t=${T}`, { viewport: { width: 1280, height: 900 } })).p, 'ordenador'); await foto((await abrir(() => AGENDA, `cita.html?t=${T}`, { viewport: { width: 320, height: 700 } })).p, 'estrecho')
  // La baja: abrirla no la da.
  const b = await abrir((_, a) => ({ estado: a.p_que === 'baja' ? 'baja' : 'alta', empresa: 'Asesoría Inventada', color: '#2f5fe8', correo: 'p***@ejemplo.invalid' }), `baja.html?t=${T}`)
  assert.deepEqual(b.dichos.map((x) => x[1].p_que), ['ver']); await foto(b.p, 'baja'); await boton(b.p, 'No quiero recibir más').click(); await b.p.getByText('Ya no recibirás más').waitFor(); await foto(b.p, 'baja-hecha')
  await boton(b.p, 'Volver a recibirlos').click(); await b.p.getByText('Vuelves a recibirlos').waitFor()
  console.log('errores:', errores); process.exitCode = errores.length ? 1 : 0
} catch (e) { console.error(e.message.slice(0, 900)); for (const c of navegador.contexts().slice(-1)) await c.pages()[0].screenshot({ path: path.join(salida, 'emb11-FALLO.png') }); console.log('errores:', errores); process.exitCode = 1 } finally { await navegador.close(); await servidor.close() }
process.exit()
