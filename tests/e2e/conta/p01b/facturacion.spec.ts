/// <reference lib="dom" />
// tests/e2e/conta/p01b/facturacion.spec.ts
//
// P01f · El permiso «Facturación y cobros» (Julio, 01/12): lo que se VE, a 1366 y a 1920.
//   1. Al invitar, la tercera opción, «Facturación y cobros», con su frase.
//   2. Quien tiene el permiso entra por la raíz a «El mes de un vistazo», y en el menú solo está «Clientes y cuotas»
//      con sus páginas: ni Contabilidad, ni Bancos, ni Impuestos, ni Laboral, ni Ajustes.
//   3. Por un enlace prohibido (Bancos, Impuestos, Ajustes, una de Folvy), la página limpia «No tienes acceso…»,
//      con el menú de siempre (solo lo suyo) y su camino de vuelta.
// El permiso se simula en el navegador (su fila de user_profiles, la de la cuenta de prueba A): lo que cierra el
// SERVIDOR lo prueba la de staging en SQL (supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql),
// con una persona de verdad con ese permiso. Lo que se lee se simula como en la X35. Todo inventado (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { simularCuenta } from '../x35/siembra'

const DIR = 'docs/conta/capturas/p01f'
const FRASE = 'Ve y gestiona la facturación del mes, los clientes y sus cuotas, las facturas y los impagos. No ve contabilidad, impuestos, nóminas ni bancos.'
const FUERA = ['Contabilidad', 'Ventas', 'Compras y gastos', 'Bancos', 'Laboral', 'Impuestos', 'Contactos', 'Ajustes']

async function empresas(s: Sesion): Promise<[string, string]> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const ids = (r.datos ?? []).map((x) => x.id)
  if (ids.length < 2) throw new Error(`La cuenta de prueba A tiene ${ids.length} empresas y esta prueba necesita dos (HTTP ${r.status}).`)
  return [ids[0], ids[1]]
}

/** Su fila de user_profiles, con «Facturación y cobros» en la cuenta A (solo en el navegador). */
async function conElPermiso(page: Page, s: Sesion) {
  await page.route(/\/rest\/v1\/user_profiles\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const res = await r.fetch()
    const filas = (await res.json()) as unknown
    const cambia = (f: Record<string, unknown>) => (f.user_id === s.user.id && f.account_id === CUENTA_A.id ? { ...f, role: 'facturacion' } : f)
    const cuerpo = Array.isArray(filas) ? filas.map((f) => cambia(f as Record<string, unknown>)) : filas && typeof filas === 'object' ? cambia(filas as Record<string, unknown>) : filas
    await r.fulfill({ response: res, json: cuerpo })
  })
}

async function menu(page: Page) {
  const barra = page.locator('.s-barra').first()
  await expect(barra).toContainText('Clientes y cuotas', { timeout: 30_000 })
  for (const x of FUERA) await expect(barra.getByText(x, { exact: true }), `«${x}» no sale en el menú`).toHaveCount(0)
  return barra
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`P01f a ${ancho}: invitar con «Facturación y cobros» y su frase`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'En el ordenador')
    test.setTimeout(90_000)
    await page.setViewportSize({ width: ancho, height: alto })
    await entrarComo(page, CUENTA_A.email)
    await page.goto('/conta/ajustes/personas?marca=sumied', { timeout: 30_000 })
    const invitar = page.locator('[data-prueba="invitar-persona"]')
    await expect(invitar.locator('[data-prueba="invitar-empresa"]').first()).toBeChecked({ timeout: 30_000 })
    const permiso = invitar.locator('[data-prueba="invitar-permiso"]').first()
    await expect(permiso.locator('option')).toHaveText(['Todo (administrador)', 'Encargado', 'Facturación y cobros'])
    await permiso.selectOption('facturacion')
    await expect(invitar.locator('[data-prueba="invitar-frase"]').first()).toHaveText(FRASE)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/invitar-${ancho}.png` })
  })

  test(`P01f a ${ancho}: con el permiso, solo «Clientes y cuotas»; un enlace prohibido, «No tienes acceso»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'En el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const [Q, A] = await empresas(s)
    await simularCuenta(page, Q, A)
    await conElPermiso(page, s)

    // 2. Por la raíz, a «El mes de un vistazo»; el menú, solo lo suyo.
    await page.goto('/?marca=sumied', { timeout: 30_000 })
    await expect(page).toHaveURL(/\/conta\/ventas\/clientes-y-cuotas\/inicio/, { timeout: 30_000 })
    const barra = await menu(page)
    for (const x of ['Facturar el mes', 'Facturas del mes', 'Tarifa y paquetes']) await expect(barra.getByText(x, { exact: true })).toBeVisible()
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/menu-${ancho}.png` })

    // 3. Enlaces prohibidos, tecleados: la página limpia, con el menú de siempre.
    for (const ruta of ['/conta/bancos', '/conta/impuestos', '/conta/ajustes/personas', '/conta/libros/diario']) {
      await page.goto(`${ruta}?marca=sumied`, { timeout: 30_000 })
      const sin = page.locator('[data-prueba="sin-acceso"]')
      await expect(sin, ruta).toContainText('No tienes acceso a esta parte de Sumied', { timeout: 30_000 })
      await expect(sin).toContainText('Pídeselo a quien te invitó.')
      await menu(page)
    }
    await page.screenshot({ path: `${DIR}/sin-acceso-${ancho}.png` })
    // Su camino de vuelta.
    await page.locator('[data-prueba="sin-acceso"]').getByRole('link', { name: 'Ir a Clientes y cuotas' }).click()
    await expect(page).toHaveURL(/\/conta\/ventas\/clientes-y-cuotas\/inicio/)

    // Una dirección de Folvy: la misma frase, sola.
    await page.goto('/kitchen/recetas?marca=sumied', { timeout: 30_000 })
    await expect(page.locator('[data-prueba="sin-acceso"]')).toContainText('No tienes acceso', { timeout: 30_000 })
    expect(errores, 'errores de la página').toEqual([])
  })
}
