/// <reference lib="dom" />
// tests/e2e/conta/mfc/marcas.spec.ts
//
// MFC · Definiciones › Analítica › «Marcas y sus subcuentas de ventas»: una marca con varias subcuentas (la de cada día
// y las de sus nombres comerciales). En la cuenta A de staging, con las RPC de la MFC contestadas aquí (datos
// inventados, T11; la base no se toca: su prueba es la de staging, 20261216_mfc_marca_varias_subcuentas_prueba.sql):
//   · se ven las marcas a la izquierda y la elegida a la derecha, con su subcuenta de cada día;
//   · añadir: «Añadir» apagado hasta elegir subcuenta y nombre; al añadir, manda marca, subcuenta y nombre comercial y dice
//     lo que ha quedado (regla 8); la nueva sale en la tabla;
//   · quitar la adicional la quita y lo dice; la de cada día no tiene «Quitar».
// La página no tiene errores.

import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const sub = (cuenta: string, nombre: string, papel: 'ventas' | 'devoluciones', principal: boolean, nc: string | null, importe: number) =>
  ({ cuenta_id: `c-${cuenta}`, cuenta, nombre, papel, principal, nombre_comercial: nc, apuntes: 3, importe })

test('MFC · una marca con varias subcuentas: se ve, se añade la de un nombre comercial y se quita', async ({ page }) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  let extra = false
  const mandado: Record<string, unknown>[] = []
  const datos = () => ({
    desde: '2026-01-01', puede: true,
    marcas: [
      { id: 'm-a', nombre: 'Marca A de prueba', activa: true, subcuentas: [sub('70000001', 'Ventas marca A', 'ventas', true, null, 1000), sub('70800001', 'Devoluciones marca A', 'devoluciones', true, null, -10)] },
      { id: 'm-b', nombre: 'Marca B de prueba', activa: true, subcuentas: [
        sub('70000002', 'Ventas marca B', 'ventas', true, null, 2000),
        ...(extra ? [sub('70000009', 'Ventas otro nombre', 'ventas', false, 'Otro nombre de prueba', 500)] : [])] },
    ],
    libres: extra ? [] : [{ cuenta_id: 'c-70000009', cuenta: '70000009', nombre: 'Ventas otro nombre', papel: 'ventas' }],
  })
  const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
  await page.route('**/rest/v1/rpc/conta_marcas_subcuentas*', (r) => json(r, datos()))
  await page.route('**/rest/v1/rpc/conta_marca_subcuenta_poner*', (r) => {
    mandado.push(r.request().postDataJSON() as Record<string, unknown>); extra = true
    return json(r, { papel: 'ventas', texto: 'Guardado: la 70000009 · Ventas otro nombre (Otro nombre de prueba) cuenta ahora como ventas de Marca B de prueba.' })
  })
  await page.route('**/rest/v1/rpc/conta_marca_subcuenta_quitar*', (r) => {
    mandado.push(r.request().postDataJSON() as Record<string, unknown>); extra = false
    return json(r, { texto: 'Quitada: la 70000009 (Otro nombre de prueba) ya no es de Marca B de prueba.' })
  })

  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/ajustes/analitica')
  const s = page.getByRole('region', { name: 'Marcas y sus subcuentas de ventas' })
  await expect(s).toBeVisible({ timeout: 30_000 })
  await expect(s.getByRole('table', { name: 'Marcas' }).getByRole('row')).toHaveCount(3)

  await s.getByRole('button', { name: 'Marca B de prueba' }).click()
  const tabla = s.getByRole('table', { name: 'Subcuentas de Marca B de prueba' })
  await expect(tabla.getByRole('row')).toHaveCount(2)
  await expect(tabla).toContainText('La de cada día')
  await expect(tabla.getByRole('button', { name: /^Quitar la / })).toHaveCount(0)

  const anadir = s.getByRole('group', { name: 'Añadir una subcuenta a Marca B de prueba' })
  await expect(anadir.getByRole('button', { name: 'Añadir' })).toBeDisabled()
  await anadir.getByRole('combobox', { name: 'Subcuenta' }).selectOption('c-70000009')
  await expect(anadir.getByRole('button', { name: 'Añadir' })).toBeDisabled()
  await anadir.getByRole('textbox', { name: 'Nombre comercial' }).fill('Otro nombre de prueba')
  await anadir.getByRole('button', { name: 'Añadir' }).click()
  await expect(s.getByRole('status')).toHaveText(/Guardado: la 70000009 .* cuenta ahora como ventas de Marca B de prueba/, { timeout: 15_000 })
  expect(mandado[0]).toMatchObject({ p_brand: 'm-b', p_cuenta: 'c-70000009', p_nombre_comercial: 'Otro nombre de prueba' })
  await expect(tabla.getByRole('row')).toHaveCount(3)
  await expect(tabla).toContainText('Otro nombre de prueba')
  await expect(s.getByText('No queda ninguna subcuenta del grupo 70 sin marca')).toBeVisible()

  await tabla.getByRole('button', { name: 'Quitar la 70000009 de Marca B de prueba' }).click()
  await expect(s.getByRole('status')).toHaveText(/Quitada: la 70000009/, { timeout: 15_000 })
  expect(mandado[1]).toMatchObject({ p_cuenta: 'c-70000009' })
  await expect(tabla.getByRole('row')).toHaveCount(2)
  expect(errores).toEqual([])
})
