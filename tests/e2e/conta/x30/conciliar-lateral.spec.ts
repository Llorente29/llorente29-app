/// <reference lib="dom" />
// tests/e2e/conta/x30/conciliar-lateral.spec.ts — Conciliadores, tanda 3 (Julio, 21/12), contra staging, en la gestoría
// de ejemplo del núcleo y su «Banco principal». Solo mira (no contabiliza nada):
//   · K5 · en una ventana baja (1366 × 700, la de Julio), «Datos del movimiento» va al panel de la derecha, en su
//     pestaña, y la subcuenta se ve sin bajar; la otra pestaña es «Casar con facturas»; con 768 de alto, debajo, como antes;
//   · K9 · «Validar» dice en su title que es «revisado por una persona», no contabilizar.

import { test, expect, type Page } from '@playwright/test'
import { enCarril, entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const BANCO = () => enCarril('c0e20000-0000-4000-8000-0000000000b0')
const zona = (page: Page) => page.locator('.k-zona[data-activa="si"]')
const pantalla = (page: Page) => zona(page).locator('[data-prueba="conciliar-nucleo"]')

async function abrir(page: Page) {
  await page.goto(`/conta/bancos/conciliar?banco=${BANCO()}`, { timeout: 30_000 })
  await expect(pantalla(page)).toBeVisible({ timeout: 30_000 })
  await expect(pantalla(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })
  // El panel, desplegado (cada persona lo recuerda; otra prueba puede haberlo dejado plegado).
  const plegado = pantalla(page).locator('[data-prueba="casar-plegado"]')
  if (await plegado.isVisible()) await plegado.click()
  await expect(pantalla(page).locator('[data-prueba="casar-desplegado"]')).toBeVisible({ timeout: 10_000 })
}

test('Tanda 3 · K5 el movimiento al lado en una ventana baja; K9 qué es Validar', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
  await page.setViewportSize({ width: 1366, height: 700 })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
  await abrir(page)

  // K5 · Al lado: las dos pestañas, «Datos del movimiento» elegida, y nada de él debajo de la lista.
  const p = pantalla(page)
  await expect(p.locator('.cn-cuerpo')).toHaveAttribute('data-lateral', 'si')
  await expect(p.locator('[data-prueba="pestana-datos"]')).toHaveAttribute('aria-selected', 'true')
  await expect(p.locator('.cn-centro [data-prueba="datos-movimiento"]'), 'debajo de la lista, ya no').toHaveCount(0)
  await expect(p.locator('.cn-panel [data-prueba="datos-movimiento"]')).toBeVisible()
  const sub = await p.locator('#cn-ed-subcuenta').boundingBox()
  expect(sub, 'la subcuenta se ve').not.toBeNull()
  expect(sub!.y + sub!.height, 'la subcuenta, sin bajar').toBeLessThanOrEqual(700)
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight), 'la página no rueda').toBeLessThanOrEqual(1)

  // La otra pestaña: «Casar con facturas», con su botón; y vuelta.
  await p.locator('[data-prueba="pestana-casar"]').click()
  await expect(p.locator('.cn-panel [data-prueba="datos-movimiento"]')).toHaveCount(0)
  await expect(p.locator('[data-prueba="conciliar-factura"], .cn-panel-nota').first()).toBeVisible()
  await p.locator('[data-prueba="pestana-datos"]').click()
  await expect(p.locator('.cn-panel [data-prueba="datos-movimiento"]')).toBeVisible()

  // K9 · Validar no es contabilizar.
  await expect(p.locator('[data-boton="validar"]')).toHaveAttribute('title', /revisado por una persona.*No contabiliza/)

  // Con 768 de alto, cabe debajo: como antes.
  await page.setViewportSize({ width: 1366, height: 768 })
  await expect(p.locator('.cn-cuerpo')).not.toHaveAttribute('data-lateral', 'si')
  await expect(p.locator('.cn-centro [data-prueba="datos-movimiento"]')).toBeVisible()
  await expect(p.locator('[data-prueba="pestana-datos"]')).toHaveCount(0)
  expect(errores, 'sin errores en la página').toEqual([])
})
