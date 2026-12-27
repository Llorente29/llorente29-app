/// <reference lib="dom" />
// tests/e2e/conta/fix2/tu-empresa-baja.spec.ts
//
// FIX2 · «Tu empresa» (Ajustes) de una autónoma en estimación, en la ventana de Sumied:
//   · en el MARCO DE SUMIED con la CINTA DE ESTIMACIÓN (si no, «marco equivocado»);
//   · la ventana BAJA CON LA RUEDA DEL RATÓN hasta el botón «Subir el logo» / «Cambiar el logo» de «El logo de la empresa» (entero dentro de la ventana y pulsable), que está debajo de «Modelo 130 · <año>», a 1366 y a
//     1920, con la ventana normal y maximizada. Solo con la rueda (page.mouse.wheel): nada de scrollIntoView, que mueve la caja
//     aunque la ventana no tenga rueda (así pasaba en verde la AUT1 con el fallo dentro). Antes del FIX2 la zona de la ventana
//     se quedaba con overflow: hidden porque lleva dentro la tarjeta del régimen (clase .au) y la regla de las pantallas de
//     autónomos miraba :has(.au) en vez de :has(> .au);
//   · el epígrafe de las actividades, tal como viene de ERP10: «849.5», no «8495».
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. El régimen (directa simplificada), las
// actividades y el 130 se SIMULAN en lo que lee el navegador, como en las demás e2e de autónomos (M130, BIE1): staging no recibe
// nada. Todo inventado (T11). Las capturas van a docs/conta/capturas/fix2, a 1366 y 1920.

import { mkdirSync } from 'node:fs'
import { test, expect, type Locator, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

const DIR = 'docs/conta/capturas/fix2'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const uno = (r: Route, filas: unknown[]) => (r.request().headers().accept?.includes('vnd.pgrst.object') ? json(r, filas[0] ?? null) : json(r, filas))
const ANIO = new Date().getFullYear()
const ACT3 = 'f1a20000-0000-4000-8000-0000000e2e03'
const ACT4 = 'f1a20000-0000-4000-8000-0000000e2e04'

async function simular(page: Page, Q: string) {
  await page.route(/\/rest\/v1\/company_tax_profile\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const resp = await r.fetch().catch(() => null)
    const d = resp ? await resp.json().catch(() => null) : null
    const poner = (x: Record<string, unknown> | null) => ({ ...(x ?? { company_id: Q, account_id: CUENTA_A.id, chart_kind: 'pymes', account_digits: 8, tax_forms: [] }), tax_regime: 'directa_simplificada', proponer_bloqueo: null })
    return json(r, Array.isArray(d) ? (d.length ? d.map(poner) : [poner(null)]) : poner(d))
  })
  await page.route(/\/rest\/v1\/conta_grupo_estimacion\?/, (r) => json(r, (r.request().url().includes('tipo=eq.gastos')
    ? [['18', 'OTROS SERVICIOS EXTERIORES', '02']] : [['01', 'INGRESOS DE EXPLOTACIÓN', '01']]).map(([codigo, descripcion, casilla]) => ({ codigo, descripcion, tipo_oficial: descripcion, casilla_130: casilla, no_computa: false }))))
  // Dos actividades traídas de ERP10: la 3, con el epígrafe con punto («849.5»; la clave del catálogo, 1_8495), de baja; la 4, un grupo.
  await page.route(/\/rest\/v1\/company_activity\?/, (r) => (r.request().method() !== 'GET' ? r.fallback() : json(r, [
    { id: ACT4, account_id: CUENTA_A.id, company_id: Q, kind: 'business', iae_code: '1_722', erp10_epigrafe: '722', description: 'Transporte de ejemplo', started_on: '2024-04-24', ended_on: null, is_main: true,
      erp10_number: 4, vat_regime: 'general', income_group: '01', expense_group: '18', cnae_code: null, cnae_version: null },
    { id: ACT3, account_id: CUENTA_A.id, company_id: Q, kind: 'business', iae_code: '1_8495', erp10_epigrafe: '849.5', description: 'Mensajería de ejemplo', started_on: '2018-01-02', ended_on: '2021-07-30', is_main: false,
      erp10_number: 3, vat_regime: 'general', income_group: '01', expense_group: '18', cnae_code: null, cnae_version: null },
  ])))
  // Lo del 130 en la ficha (Modelo 130 · año).
  await page.route(/\/rest\/v1\/conta_estimacion_ejercicio\?/, (r) => uno(r, [{ rendimiento_anterior: 18412.6 }]))
  await page.route(/\/rest\/v1\/conta_despacho_modelos\?/, (r) => uno(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_amortizacion\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/conta_estimacion_bien\?/, (r) => json(r, []))
}

test('FIX2 · «Tu empresa» baja con la rueda hasta el logo (1366 y 1920, normal y maximizada) y el epígrafe sale como en ERP10', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Contabilidad de estimación, en el ordenador')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email, { aspecto: 'nuevo' })
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  await encender(page, ['conta_nucleo'])
  await simular(page, Q)
  mkdirSync(DIR, { recursive: true })

  const cinta = elMarco(page)
  const ventana = page.locator('.k-ventana[data-activa="si"]')
  const zona = ventana.locator('.k-zona[data-activa="si"]')
  const regimen = page.locator('[data-prueba="ficha-regimen"]')
  const logo = zona.getByText('El logo de la empresa', { exact: true })
  // Lo que Julio necesita es PULSAR el botón del logo (sin logo, «Subir el logo»; con logo, «Cambiar el logo»), no ver el título.
  const botonLogo = zona.getByRole('button', { name: /^(Subir|Cambiar) el logo$/ })

  const abrir = async (ancho: number, alto: number) => {
    await page.setViewportSize({ width: ancho, height: alto })
    await page.goto(`/conta/ajustes/empresa?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    const esta = await cinta.waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false)
    expect(esta, `marco equivocado a ${ancho}: no es el marco de Sumied (sin la cinta de arriba).`).toBe(true)
    await expect(cinta.getByRole('tab', { name: 'Ficheros', exact: true }), `marco equivocado a ${ancho}: la cinta no es la de estimación`).toBeVisible({ timeout: 40_000 })
    await expect(regimen, `marco equivocado a ${ancho}: «Tu empresa» no está dentro de la ventana de Sumied`).toBeVisible({ timeout: 40_000 })
    await expect(zona.getByRole('heading', { name: `Modelo 130 · ${ANIO}` })).toBeAttached({ timeout: 40_000 })
    await expect(logo).toBeAttached({ timeout: 40_000 })
    await expect(botonLogo).toBeAttached({ timeout: 40_000 })
  }

  /** ¿Se ve entero dentro de la zona de la ventana (no solo dentro de la página)? */
  const dentroDeLaZona = (x: Locator) => x.evaluate((el) => {
    const z = el.closest('.k-zona')!.getBoundingClientRect(), e = el.getBoundingClientRect()
    return e.top >= z.top - 1 && e.bottom <= z.bottom + 1
  })
  /** Entero dentro de la zona y con un respiro de 8 px por debajo (no pegado al borde de la ventana). */
  const conRespiro = (x: Locator) => x.evaluate((el) => {
    const z = el.closest('.k-zona')!.getBoundingClientRect(), e = el.getBoundingClientRect()
    return e.top >= z.top && e.bottom <= z.bottom - 8
  })

  /** Arriba del todo y bajar SOLO con la rueda, sobre la ventana, hasta que el BOTÓN del logo se vea entero dentro de la zona y se pueda pulsar. */
  const bajarConLaRueda = async (donde: string) => {
    await zona.evaluate((el) => { el.scrollTop = 0 })
    if (await conRespiro(botonLogo)) {
      // Cabe todo sin bajar (una pantalla muy alta): no hay nada que medir con la rueda; se dice en el informe.
      test.info().annotations.push({ type: 'sin rueda que medir', description: `${donde}: el botón del logo se ve sin bajar` })
    } else {
      const caja = (await zona.boundingBox())!
      await page.mouse.move(caja.x + caja.width - 40, caja.y + caja.height / 2)
      for (let i = 0; i < 40 && !(await conRespiro(botonLogo)); i++) {
        await page.mouse.wheel(0, 300)
        await page.waitForTimeout(80)
      }
    }
    const estilo = await zona.evaluate((el) => ({ overflowY: getComputedStyle(el).overflowY, scrollTop: el.scrollTop, alto: el.scrollHeight, caja: el.clientHeight }))
    expect(await dentroDeLaZona(logo), `${donde}: con la rueda no se llega al título del logo (la zona: ${JSON.stringify(estilo)})`).toBe(true)
    expect(await conRespiro(botonLogo), `${donde}: el botón del logo no queda entero dentro de la ventana (la zona: ${JSON.stringify(estilo)})`).toBe(true)
    await expect(botonLogo).toBeInViewport({ ratio: 1 })
    await expect(botonLogo).toBeEnabled()
    // Se puede pulsar de verdad: nada lo tapa y no se mueve (prueba de pulsación sin pulsar: no abre el selector de ficheros).
    await botonLogo.click({ trial: true, timeout: 5_000 })
  }

  // 1 · A 1366: el epígrafe como en ERP10, y bajar hasta el logo (normal y maximizada).
  await abrir(1366, 768)
  const fila3 = regimen.getByRole('row', { name: /Mensajería de ejemplo/ })
  await expect(fila3.getByRole('cell').nth(1)).toHaveText('849.5', { timeout: 20_000 })
  await expect(regimen.getByRole('row', { name: /Transporte de ejemplo/ }).getByRole('cell').nth(1)).toHaveText('722')
  await expect(regimen).not.toContainText('8495')
  await bajarConLaRueda('1366, ventana normal')
  await page.screenshot({ path: `${DIR}/01_tu_empresa_bajada_hasta_el_logo_1366.png` })
  await ventana.getByRole('button', { name: /^Maximizar / }).click()
  await expect(ventana).toHaveAttribute('data-maximizada', 'si')
  await bajarConLaRueda('1366, ventana maximizada')
  await page.screenshot({ path: `${DIR}/02_tu_empresa_maximizada_hasta_el_logo_1366.png` })
  await ventana.getByRole('button', { name: /^Restaurar / }).click()

  // 2 · A 1920: lo mismo.
  await abrir(1920, 1080)
  await bajarConLaRueda('1920, ventana normal')
  await page.screenshot({ path: `${DIR}/03_tu_empresa_bajada_hasta_el_logo_1920.png` })
  await ventana.getByRole('button', { name: /^Maximizar / }).click()
  await expect(ventana).toHaveAttribute('data-maximizada', 'si')
  await bajarConLaRueda('1920, ventana maximizada')
  await page.screenshot({ path: `${DIR}/04_tu_empresa_maximizada_hasta_el_logo_1920.png` })
  await ventana.getByRole('button', { name: /^Restaurar / }).click()

  // 3 · Una pantalla de autónomos de verdad (el 130) sigue con su caja como antes: la zona no rueda, rueda la pantalla.
  await page.goto(`/conta/estimacion/modelo-130?empresa=${Q}&anio=${ANIO}&t=1&aspecto=nuevo`, { timeout: 30_000 })
  // La pantalla (o su aviso, si sin simular sus datos no carga) es un .au hijo de la zona: la regla sigue aplicando.
  await expect(zona.locator(':scope > .au')).toBeAttached({ timeout: 40_000 })
  expect(await zona.evaluate((el) => getComputedStyle(el).overflowY), 'el 130: la zona sigue sin rueda (la pantalla lleva la suya)').toBe('hidden')

  expect(errores, 'errores de la página').toEqual([])
})
