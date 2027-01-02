/// <reference lib="dom" />
// tests/e2e/conta/may1/mayorNuevo.spec.ts
//
// MAY1 · El mayor nuevo contra staging, con la cuenta A del carril (todo inventado): se entra, se escribe una cuenta en
// corto, Intro, se pulsa un movimiento, y Debe, Haber y saldo se comparan con los del mayor de siempre.

import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const numero = (t: string | null): number => {
  const limpio = (t ?? '').replace(/\u2212/g, '-').replace(/[^\d,-]/g, '').replace(',', '.')
  return limpio ? Number(limpio) : 0
}
const nuevo = (page: Page) => page.locator('[data-prueba="mayor-nuevo"]').last()

test('el mayor nuevo: una cuenta en corto, un movimiento y las cifras del mayor de siempre', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'El mayor de siempre con el que se compara es el de ordenador')
  test.setTimeout(180_000)
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/libros/mayor/mayor-nuevo?ejercicio=2026', { timeout: 30_000 })
  const lista = nuevo(page).locator('[data-prueba="mayor-nuevo-lista"]')
  await expect(lista).toBeVisible({ timeout: 60_000 })
  const codigo = ((await lista.locator('li button', { hasText: /^43\d{6}/ }).first().locator('span').first().textContent()) ?? '').trim()
  expect(codigo, 'una subcuenta de cliente en la cuenta A').toMatch(/^43\d{6}$/)

  const caja = nuevo(page).getByRole('combobox', { name: 'Desde la cuenta' })
  await expect(caja).toBeFocused()
  await caja.pressSequentially(`${codigo.slice(0, 3)}.${Number(codigo.slice(3))}`)
  await caja.press('Enter')
  await expect(page).toHaveURL(new RegExp(`cuenta=${codigo}`))
  await expect(nuevo(page).getByRole('combobox', { name: 'Hasta la cuenta' })).toHaveValue(new RegExp(`^${codigo}`))
  await expect(nuevo(page).locator('[data-prueba="mayor-nuevo-titulo"]')).toContainText(codigo, { timeout: 60_000 })

  const debe = numero(await nuevo(page).locator('[data-prueba="suma-Debe"]').textContent())
  const haber = numero(await nuevo(page).locator('[data-prueba="suma-Haber"]').textContent())
  const saldo = numero(await nuevo(page).locator('[data-prueba="suma-Saldo deudor"]').textContent())
    - numero(await nuevo(page).locator('[data-prueba="suma-Saldo acreedor"]').textContent())

  const movimiento = nuevo(page).locator('tbody tr[data-clase="movimiento"]').first()
  await movimiento.click()
  await expect(movimiento).toHaveAttribute('aria-selected', 'true')
  await expect(nuevo(page).getByRole('button', { name: 'Abrir el asiento' })).toBeEnabled({ timeout: 30_000 })

  await nuevo(page).getByRole('button', { name: 'Pantalla', exact: true }).click()
  await expect(nuevo(page).locator('.kl-hoja').first()).toContainText(codigo)
  await nuevo(page).getByRole('button', { name: 'Vertical' }).click()
  await expect(nuevo(page).locator('.kl-hoja').first()).not.toHaveAttribute('data-apaisada', 'true')
  await nuevo(page).getByRole('button', { name: 'Volver al mayor' }).click()
  await expect(nuevo(page).locator('.kl-hoja')).toHaveCount(0)

  await nuevo(page).getByRole('link', { name: 'Ver en el mayor de siempre' }).click()
  const viejo = page.locator('[data-prueba="listado-nucleo"][data-listado="mayor"]')
  await expect(viejo).toBeVisible({ timeout: 30_000 })
  await expect(viejo).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 })
  const cifras = await viejo.locator(`tbody tr[data-clase="cuenta"][data-cuenta="${codigo}"] td.kl-der`).allTextContents()
  expect(numero(cifras[0]), 'Debe').toBe(debe)
  expect(numero(cifras[1]), 'Haber').toBe(haber)
  expect(Math.round((numero(cifras[2]) - numero(cifras[3])) * 100) / 100, 'saldo').toBe(Math.round(saldo * 100) / 100)
  await expect(viejo.getByRole('link', { name: 'Abrir en el mayor nuevo' })).toHaveAttribute('href', new RegExp(`mayor-nuevo\\?cuenta=${codigo}`))
})

test('SAL4 · el año se elige al lado de las fechas, y escribir una de 2026 lleva a 2026; Intro pasa a la fecha siguiente', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Con teclado, en el ordenador')
  test.setTimeout(120_000)
  // 2027 no es siempre «hoy» para quien pase esta prueba: el navegador va al 2 de enero.
  await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+01:00'))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/libros/mayor/mayor-nuevo?cuenta=430', { timeout: 30_000 })
  const anio = nuevo(page).getByRole('combobox', { name: 'Ejercicio' })
  await expect(anio).toHaveValue('2027', { timeout: 60_000 })

  await anio.selectOption('2026')
  await expect(page).toHaveURL(/ejercicio=2026/)
  await expect(nuevo(page).getByRole('button', { name: 'Todo el año' })).toHaveAttribute('aria-pressed', 'true')
  await expect(nuevo(page).locator('tbody tr[data-clase="cuenta"], tbody tr[data-clase="movimiento"]').first()).toBeVisible({ timeout: 60_000 })

  await anio.selectOption('2027')
  await nuevo(page).getByRole('button', { name: 'Otras fechas' }).click()
  const desde = nuevo(page).getByRole('textbox', { name: 'Desde', exact: true })
  const hasta = nuevo(page).getByRole('textbox', { name: 'Hasta', exact: true })
  await desde.click()
  await desde.fill('01/10/2026')
  await desde.press('Enter')
  await expect(hasta).toBeFocused()
  await expect(anio).toHaveValue('2026')
  await hasta.fill('31/10/2026')
  await hasta.press('Enter')
  await expect(hasta).not.toBeFocused()
  await expect(page).toHaveURL(/desde=2026-10-01/)
  await expect(page).toHaveURL(/hasta=2026-10-31/)

  // SAL5 · El año sigue al pasar de pestaña; al volver a entrar, el año en curso.
  await page.getByRole('link', { name: 'Sumas y saldos', exact: true }).first().click()
  const sumas = page.locator('[data-prueba="listado-nucleo"][data-listado="sumas"]').last()
  await expect(sumas.getByRole('combobox', { name: 'Ejercicio' })).toHaveValue('2026', { timeout: 60_000 })
  await expect(page).not.toHaveURL(/ejercicio=/)
  await page.getByRole('link', { name: 'Balance', exact: true }).first().click()
  await expect(page.locator('.c360-periodo').getByRole('combobox', { name: 'Ejercicio' })).toHaveValue('2026', { timeout: 60_000 })

  // Y en el mayor de siempre, Sumas y saldos y Acumulados, el mismo desplegable.
  for (const libro of ['libro-mayor', 'sumas-saldos', 'acumulados']) {
    await page.goto(`/conta/libros/mayor/${libro}`, { timeout: 30_000 })
    const suyo = page.locator('[data-prueba="listado-nucleo"]').last().getByRole('combobox', { name: 'Ejercicio' })
    await expect(suyo, libro).toHaveValue('2027', { timeout: 60_000 })
    await suyo.selectOption('2026')
    await expect(page).toHaveURL(/ejercicio=2026/)
    await expect(suyo).toHaveValue('2026')
  }
})
