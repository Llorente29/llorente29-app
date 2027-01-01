// tests/e2e/conta/crm/hoy.spec.ts
//
// HOY4 · «Hoy» (/conta/crm/hoy) contra staging, en ordenador y en móvil, como la cuenta A: se abre con su tabla (o «Nada para hoy.») y sus paneles;
// los tramos suman «Para hoy»; nada se sale de la pantalla y la página no da errores. Solo mira: no cierra, ni asigna, ni contesta nada.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('Hoy: lo de hoy, sus tramos suman y nada se sale de la pantalla', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/hoy')
  await expect(page.getByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Nada para hoy.').or(page.locator('.ht-fila').first())).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/^No se han podido leer/)).toHaveCount(0)
  const tramos = page.getByRole('group', { name: 'Qué' }).getByRole('button')
  const n = (await tramos.allTextContents()).map((t) => Number(t.replace(/\D/g, '')))
  expect(n).toHaveLength(4)
  expect(n[0]).toBe(n[1] + n[2] + n[3])
  await expect(page.getByRole('region', { name: 'Agentes' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `docs/conta/capturas/crm/hoy-${info.project.name}.png`, fullPage: true })
  expect(errores).toEqual([])
})
