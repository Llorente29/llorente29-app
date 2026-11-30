/// <reference lib="dom" />
// tests/e2e/conta/r23/facturar-con-sumied.spec.ts
//
// R23 · PR 1 · «Facturar con Sumied (Cegid ya no factura)» en Ajustes › Ejercicio, a 1366 × 768 y a 1920 × 1080, con la
// sesión del administrador de la cuenta A. La empresa se ve como una gestoría y lo que leen y escriben la base y Cegid se
// simula (page.route): no se enciende nada de verdad ni se lee Cegid. Todo inventado (T11).
//   1. Apagado: lo dice, con la tabla de las series (la última de Cegid y la siguiente de Sumied).
//   2. «Leer Cegid y encender»: lee las facturas de Cegid del año, pregunta (R23g: «Vas a encender…», «Sí, encender») y lo confirma con el contenido (desde cuándo y la siguiente de
//      cada serie, 2026/1/2750 y 2026/2/37).
//   3. Si Cegid va por delante en una serie, lo dice en ámbar: no se emite nada en esa serie.
//   4. «Apagar»: vuelve a facturar Cegid, y lo dice.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/r23'
const EMPRESA = enCarril('3b34403a-a7d6-4a48-a8d7-737e8cababdc')
const TAMANOS = [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }] as const
type Fila = Record<string, unknown>
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

/** La base y Cegid, simulados: el estado del interruptor y de las series vive aquí. */
async function simular(page: Page) {
  const estado = { encendido: false, desde: null as string | null, quien: null as string | null, porDelante: false, leidas: 0 }
  const numeracion = () => ({
    encendido: estado.encendido, desde: estado.desde, quien: estado.quien, cuando: estado.quien ? '2026-11-28T18:00:00Z' : null, ejercicio: 2026,
    cegid_leido_at: estado.leidas ? '2026-11-28T18:00:00Z' : null,
    series: [
      { serie: '1', ultimo_cegid: estado.porDelante ? 2752 : 2749, ultimo_sumied: estado.encendido ? 2749 : null, siguiente: 2750, siguiente_texto: '2026/1/2750',
        con_formato: estado.encendido, cegid_por_delante: estado.porDelante },
      { serie: '2', ultimo_cegid: 36, ultimo_sumied: estado.encendido ? 36 : null, siguiente: 37, siguiente_texto: '2026/2/37', con_formato: estado.encendido, cegid_por_delante: false },
    ],
  })
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    const cuerpo: unknown = await resp.json().catch(() => null)
    // Todas las empresas de la cuenta se ven como gestoría: la activa (la de la cuenta A en este carril) también.
    const gestoria = (x: Fila) => ({ ...x, sector: 'gestoria', is_hospitality: false })
    const nuevo = Array.isArray(cuerpo) ? cuerpo.map((x) => gestoria(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? gestoria(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(nuevo) })
  })
  await page.route(/\/rest\/v1\/rpc\/(conta_numeracion_sumied|conta_facturar_con_sumied)/, (r) => {
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (r.request().url().includes('conta_facturar_con_sumied')) {
      estado.encendido = cuerpo.p_encender === true
      estado.desde = estado.encendido ? String(cuerpo.p_desde) : null
      estado.quien = 'Admin Norte'
    }
    return json(r, numeracion())
  })
  await page.route(/\/functions\/v1\/conta-cegid-leer/, (r) => {
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (cuerpo.accion === 'leer' && cuerpo.que === 'facturas') { estado.leidas = 5; return json(r, { leidas: 5, total: 5, ultima: true }) }
    return r.fallback()
  })
  return estado
}

for (const tam of TAMANOS) {
  test(`R23 · ${tam.width} × ${tam.height}: «Facturar con Sumied» se enciende con la numeración de Cegid, avisa si Cegid va por delante y se apaga`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Ajustes de la gestoría, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize(tam)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await entrarComo(page, CUENTA_A.email)
    const estado = await simular(page)
    mkdirSync(DIR, { recursive: true })

    // 1 · Apagado, con la tabla de las series.
    await page.goto(`/conta/ajustes/ejercicio?empresa=${EMPRESA}`, { waitUntil: 'load' })
    const caja = page.getByRole('region', { name: 'Facturar con Sumied', exact: true })
    await expect(caja).toBeVisible({ timeout: 40_000 })
    await expect(caja.locator('[data-prueba="facturar-sumied-estado"]')).toContainText('Apagado: factura Cegid, como hasta hoy.')
    const tabla = caja.getByRole('table', { name: 'Numeración de las series' })
    await expect(tabla.getByRole('row')).toHaveCount(3)
    await expect(tabla.getByRole('row', { name: /^1 / })).toContainText('2026/1/2750')
    await caja.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${DIR}/apagado-${tam.width}.png` })

    // 2 · Encender: lee Cegid y lo confirma con su contenido.
    await caja.getByLabel('Desde qué día').fill('2026-11-28')
    await caja.getByRole('button', { name: 'Leer Cegid y encender' }).click()
    // R23g · Antes de encender, pregunta con lo que va a hacer: nada cambia hasta «Sí, encender».
    const pregunta = caja.locator('[data-prueba="confirmar-facturar-sumied"]')
    await expect(pregunta).toContainText('Vas a encender «Facturar con Sumied» desde el', { timeout: 30_000 })
    await expect(pregunta).toContainText('serie 1, la 2026/1/2750')
    expect(estado.encendido).toBe(false)
    await pregunta.getByRole('button', { name: 'Sí, encender' }).click()
    await expect(caja).toContainText('Encendido desde el', { timeout: 30_000 })
    await expect(caja).toContainText('Leídas 5 facturas de Cegid de 2026')
    await expect(caja).toContainText('serie 1, la 2026/1/2750; serie 2, la 2026/2/37')
    expect(estado.encendido).toBe(true)
    await expect(tabla.getByRole('row', { name: /^1 / })).toContainText('Lista')
    await caja.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${DIR}/encendido-${tam.width}.png` })

    // 3 · Cegid por delante en la serie 1: en ámbar, y no se emite.
    estado.porDelante = true
    await page.reload({ waitUntil: 'load' })
    await expect(tabla.getByRole('row', { name: /^1 / })).toContainText('Cegid va por delante: no se emite nada en esta serie', { timeout: 40_000 })
    await expect(tabla.getByRole('row', { name: /^2 / })).toContainText('Lista')
    await caja.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${DIR}/cegid-por-delante-${tam.width}.png` })

    // 4 · Apagar.
    await caja.getByRole('button', { name: 'Apagar (vuelve a facturar Cegid)' }).click()
    await expect(caja).toContainText('Apagado: vuelve a facturar Cegid. La numeración de Sumied se queda como estaba.', { timeout: 30_000 })
    expect(estado.encendido).toBe(false)

    expect(errores, 'errores de la página').toEqual([])
  })
}
