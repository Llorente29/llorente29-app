/// <reference lib="dom" />
// tests/e2e/conta/b31/fallo.spec.ts
//
// B31 · La conciliación no se corta al subir un extracto. El 10/12 QBO subió un extracto y la lectura de lo pendiente de
// las facturas (conta_factura_cobro) pasó de los 8 s de la API: 500, 57014. La conciliación cayó, el cruce de los cobros
// de clientes (K14) no corrió porque iba detrás, y la pantalla lo dijo en ámbar con el texto de la base.
//
// Aquí, en staging-conta, cuenta A, banco «B01 · Norte», a 1440 y en el móvil:
//   1. Se sube un Norma 43 inventado (dos movimientos de hoy, con una palabra de esta pasada). La misma lectura del 10/12
//      contesta lo mismo que contestó PostgREST aquel día (se intercepta: 500 con 57014).
//   2. K14 corre igual: la petición de los cobros de clientes (rpc/conta_banco_cobros_datos) sale y contesta.
//   3. La pasada caída se apunta (rpc/bank_agente_fallo) y NO cuenta como la del día (rpc/bank_agente_registrar no sale).
//   4. La pantalla lo dice en rojo, en una frase para un administrativo, con «Conciliar ahora».
//   5. Se suelta la lectura y «Conciliar ahora» concilia: el rojo se va y sale «Ahora sí los he mirado…».
// Al acabar, deshace lo casado y el extracto (lo de una pasada anterior, también antes de empezar).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { escribirNorma43 } from '@/modules/conta/lib/norma43'
import { BANCOS_B01 } from '../b01/datos'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/b31'
const NORTE = BANCOS_B01[0]
const lado = (page: Page) => ((page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador')
const hoyMadrid = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date())
/** Lo que contestó PostgREST el 10/12 a las 07:59 y a las 08:01 (QBO), tal cual. */
const EL_500 = { code: '57014', details: null, hint: null, message: 'canceling statement due to statement timeout' }
const LA_LECTURA = /\/rest\/v1\/conta_factura_cobro\?select=invoice_id(%2C|,)pendiente/

/** Lo de una pasada anterior de este lado, fuera: su casado deshecho y el extracto deshecho. */
async function limpiar(s: Sesion, quien: string) {
  const ext = await rest<{ id: string }[]>(s, 'GET', `bank_statement?select=id&treasury_account_id=eq.${NORTE}&file_name=like.b31-${quien}-*`)
  for (const e of ext.datos ?? []) {
    const movs = await rest<{ id: string; bank_match: { id: string; status: string }[] }[]>(s, 'GET', `bank_movement?select=id,bank_match(id,status)&statement_id=eq.${e.id}`)
    for (const m of movs.datos ?? []) for (const b of m.bank_match.filter((x) => x.status === 'vivo')) {
      const r = await rest(s, 'POST', 'rpc/bank_deshacer', { p_match: b.id, p_motivo: 'Limpieza de la e2e del B31' })
      expect(r.status, `deshacer lo casado: ${JSON.stringify(r.datos).slice(0, 300)}`).toBe(200)
    }
    const r = await rest(s, 'POST', 'rpc/bank_extracto_deshacer', { p_statement: e.id, p_motivo: 'Limpieza de la e2e del B31' })
    expect(r.status, `deshacer el extracto: ${JSON.stringify(r.datos).slice(0, 300)}`).toBe(200)
  }
}

/** Un Norma 43 de Norte: dos movimientos de hoy, con una palabra de esta pasada (no casan con nada). */
async function extracto(s: Sesion, quien: string) {
  const b = await rest<{ iban: string | null }[]>(s, 'GET', `treasury_account?select=iban&id=eq.${NORTE}`)
  const iban = (b.datos?.[0]?.iban ?? 'ES0001829101000000000011').replace(/\s/g, '')
  const hoy = hoyMadrid()
  const palabra = Array.from({ length: 8 }, (_, i) => 'BCDFGHJKLMNPRSTVZ'[Math.floor(Date.now() / 17 ** i) % 17]).join('')
  const base = 1000 + (Date.now() % 40000)
  const texto = escribirNorma43([{
    entidad: iban.slice(4, 8), oficina: iban.slice(8, 12), cuenta: iban.slice(14, 24), nombre: 'TABERNA DE PRUEBA NORTE', desde: hoy, hasta: hoy, saldoInicialCent: 10_000_000,
    movimientos: [
      { fecha: hoy, importeCent: -(base + 3), comun: '17', concepto: `PRUEBA B31 ${palabra} UNO` },
      { fecha: hoy, importeCent: -(base + 11), comun: '17', concepto: `PRUEBA B31 ${palabra} DOS` },
    ],
  }])
  return { nombre: `b31-${quien}-${Date.now()}.n43`, texto }
}

test('B31 · si la conciliación cae al subir un extracto, los cobros de clientes se cruzan igual, se dice en rojo y «Conciliar ahora» reintenta', async ({ page }) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  const s = await entrarComo(page, CUENTA_A.email)
  const quien = lado(page)
  await limpiar(s, quien)
  try {
    const f = await extracto(s, quien)

    // 1 · La lectura de lo pendiente de las facturas contesta lo que contestó el 10/12.
    let cortadas = 0
    await page.route(LA_LECTURA, (r) => { cortadas++; return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(EL_500) }) })
    const pedidas: string[] = []
    const contestadas: Record<string, number> = {}
    page.on('request', (r) => { const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_0-9]+)/); if (m) pedidas.push(m[1]) })
    page.on('response', (r) => { const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_0-9]+)/); if (m) contestadas[m[1]] = r.status() })

    await page.goto(`/conta/bancos/subir?banco=${NORTE}`, { timeout: 30_000 })
    await expect(page.getByRole('heading', { name: 'Subir extracto', level: 1 })).toBeVisible({ timeout: 30_000 })
    await page.locator('section.cxb-seccion input[type="file"]').setInputFiles({ name: f.nombre, mimeType: 'text/plain', buffer: Buffer.from(f.texto) })
    await expect(page.getByText(`«${f.nombre}» · 1 cuenta`)).toBeVisible({ timeout: 30_000 })
    await page.locator('.cxb-cuenta-fichero select').selectOption(NORTE)
    await page.getByRole('button', { name: 'Subir la cuenta' }).click()
    await expect(page.locator('.cx-guardado').first()).toContainText(`Subido «${f.nombre}».`, { timeout: 60_000 })

    // 4 · En rojo, en palabras de la oficina, con el botón.
    const fallo = page.locator('[data-prueba="fallo-pasada"]')
    await expect(fallo).toBeVisible({ timeout: 60_000 })
    await expect(fallo).toHaveAttribute('role', 'alert')
    await expect(fallo).toContainText('Los movimientos se han leído, pero Sumied no ha podido conciliarlos: la base de datos ha tardado demasiado en responder.')
    await expect(fallo).toContainText('Pulsa «Conciliar ahora» para reintentar.')
    await expect(fallo).not.toContainText('canceling statement')
    await expect(page.locator('[data-prueba="pasada-conciliada"]')).toHaveCount(0)
    const color = await fallo.evaluate((el) => getComputedStyle(el).backgroundColor)
    console.log(`[b31] fondo del aviso: ${color}`)
    expect(cortadas, 'la lectura del 10/12 se ha cortado').toBeGreaterThan(0)

    // 2 y 3 · K14 corre igual; la pasada caída queda apuntada y no cuenta como la del día.
    await expect.poll(() => pedidas.includes('conta_banco_cobros_datos'), { timeout: 30_000 }).toBe(true)
    await expect.poll(() => contestadas.conta_banco_cobros_datos ?? 0, { timeout: 30_000 }).toBeGreaterThan(0)
    console.log(`[b31] K14 (conta_banco_cobros_datos) contestó ${contestadas.conta_banco_cobros_datos}`)
    await expect.poll(() => pedidas.includes('bank_agente_fallo'), { timeout: 30_000 }).toBe(true)
    expect(pedidas.includes('bank_agente_registrar'), 'una pasada caída no se registra como la del día').toBe(false)
    console.log(`[b31] bank_agente_fallo contestó ${contestadas.bank_agente_fallo ?? '(nada)'} (404 hasta que la tanda esté en staging)`)

    await page.evaluate(() => document.fonts.ready)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/subir-fallo-${quien}.png`, fullPage: true })
    await fallo.screenshot({ path: `${DIR}/aviso-fallo-${quien}.png` })

    // 5 · Se suelta la lectura y «Conciliar ahora» concilia.
    await page.unroute(LA_LECTURA)
    await fallo.getByRole('button', { name: 'Conciliar ahora' }).click()
    await expect(fallo).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator('[data-prueba="pasada-conciliada"]')).toContainText(/^Ahora sí los he mirado: he casado yo \d+, te propongo \d+ y quedan \d+ por aclarar/)
    await expect.poll(() => contestadas.bank_agente_registrar ?? 0, { timeout: 30_000 }).toBe(200)
    await page.screenshot({ path: `${DIR}/subir-reintentado-${quien}.png`, fullPage: true })

    expect(errores, 'errores de la página').toEqual([])
  } finally {
    await limpiar(s, quien)
  }
})
