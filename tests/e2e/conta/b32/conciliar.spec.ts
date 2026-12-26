/// <reference lib="dom" />
// tests/e2e/conta/b32/conciliar.spec.ts
//
// B32 · El aspecto nuevo concilia como el de antes. En el núcleo (Tesorería y Conciliar), contra staging, a 1366 × 768,
// en la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), con su «Banco principal» (57200001):
//   1. Tesorería, al abrir: si hoy no ha corrido la pasada del día (se fuerza: bank_agente_toca_hoy contesta «sí»), la
//      hace; mientras corre lo dice («Sumied está conciliando lo pendiente…», con «Conciliando…» en la barra) y al acabar
//      dice con cifras qué ha hecho («Pasada del día: Sumied ha casado …»), con la pasada registrada.
//   2. Tesorería, «Conciliar ahora» de la barra: la pasada a mano, dicha con cifras.
//   3. Conciliar, «Traer el extracto» con la conciliación caída (la lectura de lo pendiente de las facturas contesta lo
//      que contestó PostgREST el 10/12 a QBO: 500, 57014): la frase de la barra dice solo lo leído (no un fallo en tono
//      de éxito) y arriba sale la franja roja con su frase y «Conciliar ahora».
//   4. Se suelta la lectura y «Conciliar ahora» de la franja concilia: la franja se va y sale «Ahora sí. …» con cifras.
// Y en las dos pantallas, una sola verdad (10/12, run 48638864730: la frase decía «te propone 2 (en ámbar)» y el pie «0
// propuestos», sin ninguna fila en ámbar): lo que dice la frase cuadra con el pie y con las filas en ámbar, y la frase
// cabe entera a 1366 (sin «…»).
// Al acabar, deshace lo casado y el extracto (lo de una pasada anterior, también antes de empezar).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { enCarril, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { escribirNorma43 } from '@/modules/conta/lib/norma43'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/b32'
const BANCO = () => enCarril('c0e20000-0000-4000-8000-0000000000b0')
const zona = (page: Page) => page.locator('.k-zona[data-activa="si"]')
const hoyMadrid = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date())
/** Lo que contestó PostgREST el 10/12 a las 07:59 y a las 08:01 (QBO), tal cual. */
const EL_500 = { code: '57014', details: null, hint: null, message: 'canceling statement due to statement timeout' }
const LA_LECTURA = /\/rest\/v1\/conta_factura_cobro\?select=invoice_id(%2C|,)pendiente/
const TOCA_HOY = /\/rest\/v1\/rpc\/bank_agente_toca_hoy/
const CIFRAS = /Sumied (ha casado \d+ movimientos?|no ha casado ninguno solo|no tenía nada pendiente que conciliar)/

/** «te propone N (en ámbar)» y «quedan N / queda 1 / no queda nada por aclarar», de la frase de la pasada. */
function cifrasDeLaFrase(t: string) {
  const propone = Number(/te propone (\d+) \(en ámbar\)/.exec(t)?.[1] ?? 0)
  const q = /quedan (\d+) por aclarar/.exec(t)?.[1] ?? (/queda 1 por aclarar/.test(t) ? '1' : '0')
  return { propone, quedan: Number(q) }
}

/** La frase entera a la vista: ni cortada con «…» ni escondida (cabe en su banda, en una o dos líneas). */
async function cabeEntera(frase: ReturnType<Page['locator']>) {
  const m = await frase.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, alto: el.scrollHeight, visto: el.clientHeight, corte: getComputedStyle(el).textOverflow }))
  console.log(`[b32] la frase mide ${m.scroll}/${m.client} de ancho y ${m.alto}/${m.visto} de alto (text-overflow: ${m.corte})`)
  expect(m.scroll, 'la frase no se sale a lo ancho').toBeLessThanOrEqual(m.client + 1)
  expect(m.alto, 'ni a lo alto').toBeLessThanOrEqual(m.visto + 1)
  expect(m.corte, 'sin «…»').not.toBe('ellipsis')
}

/** Lo que hay en la base para el banco (lo pendiente, por estado, y cuántas propuestas traen a qué van): para el parte. */
async function medirBase(s: Sesion, que: string) {
  const r = await rest<{ status: string; confidence: string | null; proposal: { destino?: unknown } | null; before_cutover: boolean | null }[]>(s, 'GET',
    `bank_movement?select=status,confidence,proposal,before_cutover&treasury_account_id=eq.${BANCO()}&status=not.in.(casado,ignorado)`)
  const xs = r.datos ?? []
  const por: Record<string, number> = {}
  for (const x of xs) { const k = `${x.status}${x.before_cutover ? ' (antes del corte)' : ''}${x.proposal?.destino ? ' · con destino' : ' · sin destino'}`; por[k] = (por[k] ?? 0) + 1 }
  console.log(`[b32] base · ${que}: ${xs.length} sin contabilizar en el banco · ${JSON.stringify(por)}`)
}

async function contarPantalla(page: Page, que: string) {
  const texto = await zona(page).innerText().catch(() => '(sin zona)')
  console.log(`[pantalla · ${que}] ${texto.replace(/\s+/g, ' ').slice(0, 1500)}`)
}

/** Lo de una pasada anterior, fuera: su casado deshecho y el extracto deshecho. */
async function limpiar(s: Sesion) {
  const ext = await rest<{ id: string }[]>(s, 'GET', `bank_statement?select=id&treasury_account_id=eq.${BANCO()}&file_name=like.b32-*`)
  for (const e of ext.datos ?? []) {
    const movs = await rest<{ id: string; bank_match: { id: string; status: string }[] }[]>(s, 'GET', `bank_movement?select=id,bank_match(id,status)&statement_id=eq.${e.id}`)
    for (const m of movs.datos ?? []) for (const b of m.bank_match.filter((x) => x.status === 'vivo')) {
      const r = await rest(s, 'POST', 'rpc/bank_deshacer', { p_match: b.id, p_motivo: 'Limpieza de la e2e del B32' })
      expect(r.status, `deshacer lo casado: ${JSON.stringify(r.datos).slice(0, 300)}`).toBe(200)
    }
    const r = await rest(s, 'POST', 'rpc/bank_extracto_deshacer', { p_statement: e.id, p_motivo: 'Limpieza de la e2e del B32' })
    expect(r.status, `deshacer el extracto: ${JSON.stringify(r.datos).slice(0, 300)}`).toBe(200)
  }
}

/** Un Norma 43 del banco de la semilla: dos pagos de hoy, con una palabra de esta pasada (no casan con nada). */
async function extracto(s: Sesion) {
  const b = await rest<{ iban: string | null }[]>(s, 'GET', `treasury_account?select=iban&id=eq.${BANCO()}`)
  const iban = (b.datos?.[0]?.iban ?? 'ES0099990000000000000000').replace(/\s/g, '')
  const hoy = hoyMadrid()
  const base = 3000 + (Date.now() % 40000)
  const palabra = Array.from({ length: 8 }, (_, i) => 'BCDFGHJKLMNPRSTVZ'[Math.floor(Date.now() / 17 ** i) % 17]).join('')
  const texto = escribirNorma43([{
    entidad: iban.slice(4, 8), oficina: iban.slice(8, 12), cuenta: iban.slice(14, 24), nombre: 'GESTORIA DE EJEMPLO', desde: hoy, hasta: hoy, saldoInicialCent: 10_000_000,
    movimientos: [
      { fecha: hoy, importeCent: -(base + 5), comun: '17', concepto: `PRUEBA B32 ${palabra} UNO` },
      { fecha: hoy, importeCent: -(base + 13), comun: '17', concepto: `PRUEBA B32 ${palabra} DOS` },
    ],
  }])
  return { nombre: `b32-${Date.now()}.n43`, texto }
}

/** Tesorería: la frase cuadra con las filas en ámbar y con el pie («N movimientos · M sin contabilizar · P propuestos»). */
async function cuadraTesoreria(p: ReturnType<Page['locator']>, aviso: ReturnType<Page['locator']>) {
  const frase = cifrasDeLaFrase((await aviso.textContent()) ?? '')
  const ambar = await p.locator('[data-ambar="si"]').count()
  const pie = (await p.getByText(/otro movimiento · /).first().textContent()) ?? ''
  const sinC = Number(/(\d+) sin contabilizar/.exec(pie)?.[1] ?? NaN)
  const propuestos = Number(/(\d+) propuestos?/.exec(pie)?.[1] ?? NaN)
  console.log(`[b32] tesorería · frase: te propone ${frase.propone}, quedan ${frase.quedan} · pie: «${pie}» · filas en ámbar: ${ambar}`)
  expect(frase.propone, 'la frase y el pie, los mismos propuestos').toBe(propuestos)
  expect(ambar, 'tantas filas en ámbar como propuestas dice la frase').toBe(frase.propone)
  expect(frase.quedan, 'lo que queda por aclarar cuadra con el pie').toBe(sinC - propuestos)
}

/** Entrar en el núcleo con la gestoría de ejemplo, y abrir una ruta en su pestaña. */
async function entrar(page: Page, ruta: string, prueba: string) {
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
  await page.goto(ruta, { timeout: 30_000 })
  const p = zona(page).locator(`[data-prueba="${prueba}"]`)
  await expect(p).toBeVisible({ timeout: 30_000 })
  await expect(p).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })
  return p
}

function oirRpc(page: Page) {
  const pedidas: string[] = []
  const contestadas: Record<string, number> = {}
  page.on('request', (r) => { const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_0-9]+)/); if (m) pedidas.push(m[1]) })
  page.on('response', (r) => { const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_0-9]+)/); if (m) contestadas[m[1]] = r.status() })
  return { pedidas, contestadas }
}

test('B32 · Tesorería hace la pasada del día al abrir, dice que corre y lo que ha hecho con cifras; «Conciliar ahora» la lanza a mano', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, NUCLEO.email)
  const { pedidas, contestadas } = oirRpc(page)
  // Hoy ya habrá corrido en staging: se fuerza «toca» para ver la del día. El registro se hace esperar un poco, para ver
  // lo que dice la pantalla mientras corre.
  await page.route(TOCA_HOY, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'true' }))
  let soltar: () => void = () => undefined
  const espera = new Promise<void>((r) => { soltar = r })
  await page.route(/\/rest\/v1\/rpc\/bank_agente_registrar/, async (r) => { await espera; await r.continue() })

  const p = await entrar(page, `/conta/bancos?banco=${BANCO()}`, 'tesoreria-nucleo')
  const aviso = p.locator('[data-prueba="aviso-pasada"]')
  const boton = p.locator('[data-boton="conciliar-ahora"]')
  try {
    await expect(aviso, 'mientras corre, lo dice').toHaveText(/^Sumied está conciliando lo pendiente/, { timeout: 60_000 })
    await expect(boton, 'y el botón, ocupado').toHaveText('Conciliando…')
    await expect(boton).toBeDisabled()
    await page.evaluate(() => document.fonts.ready)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/tesoreria-conciliando.png` })
    soltar()
    await expect(aviso, 'al acabar, lo que ha hecho, con cifras').toContainText(/^Pasada del día: /, { timeout: 60_000 })
    await expect(aviso).toContainText(CIFRAS)
    await expect(aviso).toHaveAttribute('data-tono', 'bien')
    await expect(boton).toHaveText('Conciliar ahora')
    await expect.poll(() => contestadas.bank_agente_registrar ?? 0, { timeout: 30_000, message: 'la pasada del día, registrada' }).toBe(200)
    expect(pedidas.filter((x) => x === 'bank_agente_toca_hoy'), 'se mira una vez').toHaveLength(1)
    await expect(p.locator('[data-prueba="fallo-pasada"]')).toHaveCount(0)
    console.log(`[b32] tesorería, la del día: ${await aviso.textContent()}`)
    await cuadraTesoreria(p, aviso)
    await cabeEntera(aviso)
    await page.screenshot({ path: `${DIR}/tesoreria-pasada-del-dia.png` })

    // «Conciliar ahora», a mano.
    const antes = pedidas.filter((x) => x === 'bank_agente_registrar').length
    await boton.click()
    await expect(aviso, 'a mano, con cifras').toContainText(/^Conciliado lo pendiente: /, { timeout: 60_000 })
    await expect(aviso).toContainText(CIFRAS)
    expect(pedidas.filter((x) => x === 'bank_agente_registrar').length, 'otra pasada registrada').toBe(antes + 1)
    console.log(`[b32] tesorería, a mano: ${await aviso.textContent()}`)
    await cuadraTesoreria(p, aviso)
    await cabeEntera(aviso)
    await page.screenshot({ path: `${DIR}/tesoreria-conciliar-ahora.png` })
  } catch (e) { await contarPantalla(page, 'tesorería'); throw e }
  expect(errores, 'errores de la página').toEqual([])
})

test('B32 · Conciliar: si la conciliación cae al traer un extracto, la frase dice lo leído, arriba sale el rojo con «Conciliar ahora», y reintentar concilia', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  await page.setViewportSize({ width: 1366, height: 768 })
  const s = await entrarComo(page, NUCLEO.email)
  await limpiar(s)
  try {
    const f = await extracto(s)
    const { contestadas } = oirRpc(page)
    // Sin la del día (ya la mira la prueba de Tesorería): aquí, solo la de la lectura y la de «Conciliar ahora».
    await page.route(TOCA_HOY, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'false' }))
    const p = await entrar(page, `/conta/bancos/conciliar?banco=${BANCO()}`, 'conciliar-nucleo')
    await expect(p.locator('[data-boton="conciliar-ahora"]'), 'el botón, en la barra').toHaveText(/Conciliar ahora/)

    let cortadas = 0
    await page.route(LA_LECTURA, (r) => { cortadas++; return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(EL_500) }) })
    await p.locator('[data-prueba="fichero-extracto"]').setInputFiles({ name: f.nombre, mimeType: 'text/plain', buffer: Buffer.from(f.texto, 'latin1') })
    const aviso = p.locator('[data-prueba="aviso-conciliar"]')
    await expect(aviso, 'lo leído, dicho').toHaveText(`Leído «${f.nombre}»: 2 movimientos nuevos.`, { timeout: 60_000 })
    const fallo = p.locator('[data-prueba="fallo-pasada"]')
    await expect(fallo, 'arriba, en rojo').toBeVisible({ timeout: 30_000 })
    await expect(fallo).toHaveAttribute('role', 'alert')
    await expect(fallo).toContainText('Los movimientos se han leído, pero Sumied no ha podido conciliarlos: la base de datos ha tardado demasiado en responder.')
    await expect(fallo).toContainText('Pulsa «Conciliar ahora» para reintentar.')
    await expect(fallo).not.toContainText('canceling statement')
    const color = await fallo.evaluate((el) => getComputedStyle(el).backgroundColor)
    console.log(`[b32] fondo de la franja: ${color}`)
    expect(color, 'fondo rojo claro').toBe('rgb(253, 236, 234)')
    expect(cortadas, 'la lectura del 10/12 se ha cortado').toBeGreaterThan(0)
    await page.evaluate(() => document.fonts.ready)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/conciliar-fallo.png` })

    // Se suelta la lectura y «Conciliar ahora» de la franja concilia.
    await page.unroute(LA_LECTURA)
    await fallo.getByRole('button', { name: 'Conciliar ahora' }).click()
    await expect(fallo, 'el rojo se va').toHaveCount(0, { timeout: 60_000 })
    const pasada = p.locator('[data-prueba="aviso-pasada"]')
    await expect(pasada).toContainText(/^Ahora sí\. Conciliado lo pendiente: /, { timeout: 30_000 })
    await expect(pasada).toContainText(CIFRAS)
    await expect.poll(() => contestadas.bank_agente_registrar ?? 0, { timeout: 30_000 }).toBe(200)
    console.log(`[b32] conciliar, reintentado: ${await pasada.textContent()}`)
    await medirBase(s, 'después de reintentar')
    // Una sola verdad: la frase, el pie y las filas en ámbar dicen lo mismo.
    const frase = cifrasDeLaFrase((await pasada.textContent()) ?? '')
    const pie = (await p.locator('[data-prueba="pie"]').textContent()) ?? ''
    const sinC = Number(/(\d+) sin contabilizar/.exec(pie)?.[1] ?? NaN)
    const propuestos = Number(/(\d+) propuestos?/.exec(pie)?.[1] ?? NaN)
    const ambar = await p.locator('[data-color="ambar"]').count()
    console.log(`[b32] conciliar · frase: te propone ${frase.propone}, quedan ${frase.quedan} · pie: «${pie}» · filas en ámbar: ${ambar}`)
    expect(frase.propone, 'la frase y el pie, los mismos propuestos').toBe(propuestos)
    expect(ambar, 'tantas filas en ámbar como propuestas dice la frase').toBe(frase.propone)
    expect(frase.quedan, 'lo que queda por aclarar cuadra con el pie (sin contabilizar menos propuestos)').toBe(sinC - propuestos)
    // Los dos pagos del extracto: comisiones del banco (común 17), que Sumied propone en ámbar.
    const nuestros = p.locator('[data-movimiento]').filter({ hasText: /PRUEBA B32/ })
    console.log(`[b32] conciliar · los dos del extracto: ${JSON.stringify(await nuestros.evaluateAll((xs) => xs.map((x) => x.getAttribute('data-color'))))}`)
    await cabeEntera(pasada)
    await page.screenshot({ path: `${DIR}/conciliar-reintentado.png` })
  } catch (e) { await contarPantalla(page, 'conciliar'); throw e } finally {
    await limpiar(s)
  }
  expect(errores, 'errores de la página').toEqual([])
})
