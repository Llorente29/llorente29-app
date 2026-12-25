// Uso: node scripts/crm/capturas-emb1/pagina-papeles.mjs <carpeta de salida>
// REN14 · La página en la que un cliente contesta y sube los papeles de su renta (mi-renta.html), en el móvil y con datos inventados: la clave mala,
// contestar, subir (bien, mal y quitar), lo que falta, enviar, volver otro día y los enlaces que ya no valen. No llega a ninguna base.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
const { chromium } = createRequire(import.meta.url)('playwright')
const salida = process.argv[2] ?? 'capturas-ren14'
fs.mkdirSync(salida, { recursive: true })
process.env.VITE_SUPABASE_URL = 'http://base.invalid'; process.env.VITE_SUPABASE_ANON_KEY = 'inventada'
const servidor = await createServer({ logLevel: 'error', server: { port: 5193 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = [], T = 'a'.repeat(32), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const MARCA = { despacho: 'Asesoría Inventada', color: '#2f5fe8' }
const abrir = async ({ estado = 'pide_clave', guardado = {}, hash = `#${T}`, x = {} } = {}) => {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', ...x }), p = await ctx.newPage()
  const s = { pedidas: [], urls: [], papeles: [], respuestas: {}, enviado_at: null, fallos: 0, ...guardado }
  p.setDefaultTimeout(10_000); p.on('pageerror', (e) => errores.push(e.message)); p.on('request', (r) => s.urls.push(r.url()))
  await p.route('http://base.invalid/**', async (r) => {
    const q = r.request(), dar = (json, status = 200) => r.fulfill({ status, json, headers: CORS })
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (q.method() === 'PUT') { s.subido = q.headers()['content-type']; return r.fulfill({ status: 200, body: '{}', headers: CORS }) }
    const b = q.postDataJSON(); s.pedidas.push(b)
    if (estado !== 'pide_clave') return dar({ ok: true, ...MARCA, estado })
    if (!b.clave) return dar({ ok: true, ...MARCA, estado })
    if (b.clave !== '000T') return dar({ ok: true, ...MARCA, estado: 'clave_mal', quedan: 4 - s.fallos++ })
    if (b.accion === 'entrar') return dar({ ok: true, ...MARCA, estado: 'dentro', nombre: 'Ana Inventada Ruiz', ejercicio: 2026, visto: s.visto ?? null, caduca_at: '2027-02-10T10:00:00Z', respuestas: s.respuestas, enviado_at: s.enviado_at, papeles: s.papeles })
    if (b.accion === 'aprobar' && s.cambiada) return dar({ ok: false, frase: 'Tu asesoría acaba de cambiar algo de tu renta. Vuelve a abrir el enlace para verlo.' }, 400)
    if (b.accion === 'aprobar') return dar({ ok: true, estado: 'dentro', visto: { ...s.visto, aprobado_at: '2027-04-12T10:00:00Z' } })
    if (b.accion === 'duda') return dar({ ok: true, estado: 'dentro', visto: { ...s.visto, duda: b.duda, duda_at: '2027-04-12T10:00:00Z' } })
    if (b.accion === 'pedir') return dar({ ok: true, estado: 'dentro', papel: `00000000-0000-4000-8000-${String(s.pedidas.length).padStart(12, '0')}`, subir: 'http://base.invalid/subir', tipo: b.tipo, ...(s.nombre = b.nombre, {}) })
    if (b.accion === 'hecho' && s.nombre === 'roto.pdf') return dar({ ok: false, frase: 'Ese fichero no es un PDF ni una foto que se pueda abrir. Prueba con otro.' }, 400)
    if (b.accion === 'guardar' || b.accion === 'enviar') s.respuestas = b.respuestas
    return dar({ ok: true, estado: 'dentro', enviado_at: b.accion === 'enviar' ? '2027-01-12T10:00:00Z' : null })
  })
  await p.goto(`http://localhost:5193/mi-renta.html${hash}`, { timeout: 60_000 }); await p.locator('h1').waitFor()
  const entrar = async (clave = '000t') => { await p.getByLabel('Los cuatro últimos').fill(clave); await p.getByRole('button', { name: 'Entrar' }).click() }
  return { p, s, entrar }
}
const foto = async (p, n, entera = true) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(salida, `ren14-cliente-${n}.png`), fullPage: entera }); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errores.push(`${n}: desborda`) }
const pdf = (name, buffer = Buffer.from('%PDF-1.4 inventado')) => ({ name, mimeType: 'application/pdf', buffer })
try {
  const { p, s, entrar } = await abrir()
  assert.ok(!(await p.locator('main').innerText()).includes('Ana'), 'sin clave no dice de quién es')
  await foto(p, '1-entrar')
  await entrar('12'); await p.getByRole('alert').getByText('Escribe los cuatro').waitFor()
  await entrar('999X'); await p.getByRole('alert').getByText('No coincide. Te quedan 4 intentos.').waitFor()
  await entrar(); await p.getByRole('heading', { name: 'Tu renta de 2026' }).waitFor()
  await foto(p, '2-vacia')
  const enviar = () => p.getByRole('button', { name: 'Enviar', exact: true }).click(), falta = (t) => p.getByRole('alert').getByText(t).waitFor()
  await enviar(); await falta('Escribe tu fecha de nacimiento.')
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('type')), 'date', 'el foco va a lo que falta')
  await p.getByLabel('Tu fecha de nacimiento').fill('1980-05-01'); await p.getByLabel('Dónde vivías').selectOption('madrid')
  await p.getByRole('radio', { name: 'Pago un alquiler' }).check(); await p.getByText('Tu alquiler', { exact: true }).waitFor()
  await p.getByRole('radio', { name: 'Casado o casada' }).check(); await enviar(); await falta('Escribe el nombre y la fecha de nacimiento de tu cónyuge.')
  await p.getByLabel('Nombre y apellidos de tu cónyuge').fill('Luis Supuesto Gil'); await p.getByLabel('Fecha de nacimiento de tu cónyuge').fill('1979-01-02')
  await p.getByRole('button', { name: 'Añadir un hijo o una hija' }).click(); const hijo = p.getByRole('group', { name: 'Hijo o hija 1' })
  await enviar(); await falta('Al hijo 1 le falta el nombre'); await hijo.getByLabel('Nombre y apellidos').fill('Leo Supuesto Inventado'); await hijo.getByLabel('Fecha de nacimiento').fill('2015-06-07')
  const elegir = (n, que) => p.locator('section', { has: p.getByRole('heading', { name: n, exact: true }) }).getByRole('radio', { name: que, exact: true }).check()
  await elegir('Sueldo, pensión o paro', 'Sí, los dos'); await elegir('Bancos y seguros', 'No lo sé'); await enviar(); await falta('Falta contestar: Casas y locales.')
  for (const n of ['Casas y locales', 'Ventas', 'Gastos que pueden ahorrarte dinero', 'Ayudas y premios']) await elegir(n, 'No')
  const sube = p.getByLabel('Subir documentos: Qué nos hace falta').first()
  await sube.setInputFiles([pdf('retenciones-empresa.pdf'), pdf('roto.pdf'), { name: 'nota.html', mimeType: 'text/html', buffer: Buffer.from('<b>') }])
  await p.getByText('Subido · 1 KB').waitFor(); await falta('no es un PDF ni una foto'); await falta('Solo se pueden subir PDF y fotos.')
  assert.equal(s.subido, 'application/pdf')
  await foto(p, '3-contestada')
  for (const n of ['roto.pdf', 'nota.html']) await p.getByRole('button', { name: `Cerrar el aviso de ${n}` }).click()
  await p.getByText('Guardado. Puedes seguir otro día').waitFor()
  await enviar(); await p.getByText('Enviado. Ya lo tenemos.').waitFor(); await p.getByText('Hemos recibido tus respuestas y 1 documento.').waitFor(); await foto(p, '4-enviada')
  assert.deepEqual(s.pedidas.at(-1).respuestas.apartados.trabajo, { quien: 'dos', detalle: '' }); assert.equal(s.pedidas.at(-1).accion, 'enviar')
  assert.ok(!s.urls.some((u) => u.replace(/#.*/, '').includes(T)), 'la llave no va en ninguna dirección')
  await p.getByRole('button', { name: 'Añadir o cambiar algo' }).click(); await p.getByRole('button', { name: 'Quitar retenciones-empresa.pdf' }).click(); await p.getByText('Subido · 1 KB').waitFor({ state: 'detached' })
  // Quien deja de estar casado no puede tener nada «de los dos».
  await p.getByRole('radio', { name: 'Con separación o divorcio' }).check(); assert.equal(await p.getByRole('radio', { name: 'Sí, los dos' }).count(), 0)
  await p.getByRole('button', { name: 'Enviar otra vez' }).click(); await p.getByText('sin ningún documento').waitFor(); assert.equal(s.pedidas.at(-1).respuestas.apartados.trabajo.quien, 'yo'); assert.equal(s.pedidas.at(-1).respuestas.conyuge, undefined)

  // Otro día, en el ordenador: lo de antes sigue ahí, y lo que ya ha abierto el despacho no se quita.
  const b = await abrir({ guardado: { respuestas: s.respuestas, enviado_at: '2027-01-12T10:00:00Z', papeles: [{ id: 'x', pregunta: 'trabajo', nombre: 'nominas.pdf', bytes: 2_400_000, visto: true }] }, x: { viewport: { width: 1280, height: 900 } } })
  await b.entrar(); await b.p.getByText('Nos lo mandaste el 12 de enero').waitFor(); assert.equal(await b.p.getByLabel('Tu fecha de nacimiento').inputValue(), '1980-05-01')
  await b.p.getByText('tu asesoría ya lo ha abierto').waitFor(); assert.equal(await b.p.getByRole('button', { name: 'Quitar nominas.pdf' }).count(), 0); await foto(b.p, '5-otro-dia', false)
  // REN16 · Con su renta hecha, lo primero es el resultado y el precio: pregunta, la aprueba y puede seguir subiendo algo.
  const visto = { id: '00000000-0000-4000-8000-00000000000a', resultado_cents: -131240, precio_cents: 9000, modalidad: 'conjunta', nota: 'Te devuelven más que el año pasado por tus dos hijos.', aprobado_at: null, duda: null, duda_at: null }
  const v = await abrir({ guardado: { visto } })
  await v.entrar(); await v.p.getByRole('heading', { name: 'Tu renta de 2026 está lista' }).waitFor(); await v.p.getByText('Hacienda te devuelve').waitFor(); await v.p.getByText('1.312,40 €').waitFor(); await v.p.getByText('90 €', { exact: true }).waitFor()
  await foto(v.p, '6-lista')
  await v.p.getByRole('button', { name: 'Enviar mi duda' }).click(); await v.p.getByRole('alert').getByText('Escribe tu duda.').waitFor()
  await v.p.getByLabel('¿Tienes alguna duda antes?').fill('¿Está puesto mi hijo pequeño?'); await v.p.getByRole('button', { name: 'Enviar mi duda' }).click(); await v.p.getByText('Hemos recibido tu duda').waitFor()
  v.s.cambiada = true; await v.p.getByRole('button', { name: 'Apruebo mi renta' }).click(); await v.p.getByRole('alert').getByText('acaba de cambiar algo').waitFor(); v.s.cambiada = false
  await v.p.getByRole('button', { name: 'Apruebo mi renta' }).click(); await v.p.getByText('Aprobada el 12 de abril').waitFor(); assert.equal(await v.p.getByRole('button', { name: 'Apruebo' }).count(), 0)
  assert.equal(v.s.pedidas.at(-1).visto, visto.id); await foto(v.p, '7-aprobada')
  await v.p.getByRole('button', { name: 'Ver lo que contesté' }).click(); await v.p.getByLabel('Tu fecha de nacimiento').waitFor()
  const w = await abrir({ guardado: { visto: { ...visto, resultado_cents: 15005, nota: null, modalidad: 'individual' } } }); await w.entrar(); await w.p.getByText('Te toca pagar a Hacienda').waitFor(); await w.p.getByText('150,05 €').waitFor()
  for (const [e, dice] of [['caducado', 'ha caducado'], ['bloqueado', 'se ha bloqueado'], ['cerrado', 'ya está cerrada'], ['no_existe', 'no existe']]) await (await abrir({ estado: e })).p.getByRole('alert').getByText(dice).waitFor()
  await (await abrir({ hash: '' })).p.getByRole('alert').getByText('no está completo').waitFor()
  assert.deepEqual(errores, [])
  console.log('REN14 · la página del cliente: todo bien.')
} finally { await navegador.close(); await servidor.close() }
