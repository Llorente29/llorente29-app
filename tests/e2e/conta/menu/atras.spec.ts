// tests/e2e/conta/menu/atras.spec.ts
//
// Sumied (28/12) · «Atrás» del navegador con algo escrito sin guardar: se pregunta, y la ficha sigue en su sitio hasta que se
// contesta. Sin nada escrito, vuelve sin preguntar. Y los listados dicen cómo se llaman, con sus cifras enteras.

import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.skip(({ viewport }) => (viewport?.width ?? 1366) < 768, 'la ficha y los listados son del ordenador')

test('«Atrás» con cambios sin guardar pregunta antes de salir', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/ventas/facturas')
  await expect(page.locator('.m-vecinas [aria-current="page"]')).toHaveText('Facturas emitidas', { timeout: 40_000 })
  await page.locator('.m-vecinas').getByRole('link', { name: 'Apuntar una emitida' }).click()
  const numero = page.locator('#kf-numero')
  await expect(numero).toBeEditable({ timeout: 30_000 })

  // Sin nada escrito, vuelve sin preguntar.
  await page.goBack()
  await expect(page).toHaveURL(/\/conta\/ventas\/facturas$/)
  await page.goForward()
  await expect(numero).toBeEditable({ timeout: 30_000 })

  await numero.fill('PRUEBA-ATRAS')
  await numero.press('Tab')
  await page.evaluate(() => window.history.back())
  const pregunta = page.getByRole('dialog')
  await expect(pregunta.getByRole('button', { name: 'Salir sin guardar' })).toBeVisible()
  await expect(page).toHaveURL(/a-mano/)
  await pregunta.getByRole('button', { name: /Seguir/ }).click()
  await expect(numero).toHaveValue('PRUEBA-ATRAS')

  await page.evaluate(() => window.history.back())
  await pregunta.getByRole('button', { name: 'Salir sin guardar' }).click()
  await expect(page).toHaveURL(/\/conta\/ventas\/facturas$/)
})

for (const ancho of [1366, 768]) {
  test(`los listados dicen cómo se llaman y no cortan ninguna cifra, a ${ancho}`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 768 })
    await entrarComo(page, CUENTA_A.email)
    for (const [ruta, nombre] of [['libros/diario/diario-detallado', 'Diario detallado'], ['libros/balances/sumas-saldos', 'Sumas y saldos'], ['libros/diario/resumido', 'Diario resumido']] as const) {
      await page.goto(`/conta/${ruta}`)
      const listado = page.locator('[data-prueba="listado-nucleo"]')
      await expect(listado.getByRole('heading', { level: 1 })).toHaveText(nombre, { timeout: 40_000 })
      await expect(listado.locator('tbody tr[data-fila]').first()).toBeVisible({ timeout: 30_000 })
      const cortadas = await listado.locator('td.kl-der').evaluateAll((xs) => xs.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent))
      expect(cortadas, `cifras cortadas en ${nombre}`).toEqual([])
    }
  })
}
