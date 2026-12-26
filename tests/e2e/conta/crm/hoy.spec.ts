// tests/e2e/conta/crm/hoy.spec.ts
//
// HOY2 · «Hoy» (/conta/crm/hoy) contra staging, en ordenador y en móvil, como la cuenta A: se abre en lo mío, con lo de hoy en su lista y lo atrasado
// aparte; se entra a repasar y se vuelve sin cerrar nada; nada se sale de la pantalla y la página no da errores. Solo mira: no cierra ni contesta nada.
// Lo que lleva cada persona (20261226T1430) puede no estar aún en staging: entonces Hoy lo dice y lo demás sigue.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('Hoy: lo de hoy, lo atrasado aparte, y nada se sale de la pantalla', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/hoy')
  await expect(page.getByRole('heading', { name: /^Buen(o|a)s (días|tardes|noches)/, level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('region', { name: 'Para hoy' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/para hoy, lo más urgente arriba\.|No te queda nada para hoy\.|Nada nuevo para hoy\./)).toBeVisible({ timeout: 30_000 })
  const seSale = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(await seSale()).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `docs/conta/capturas/crm/hoy-${info.project.name}.png`, fullPage: true })

  await page.goto('/conta/crm/hoy?ver=repasar')
  await expect(page.getByRole('heading', { name: /^Repasar \d|^No queda nada atrasado$/, level: 1 })).toBeVisible({ timeout: 30_000 })
  expect(await seSale()).toBeLessThanOrEqual(1)
  await page.screenshot({ path: `docs/conta/capturas/crm/hoy-repasar-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Volver a Hoy' }).click()
  await expect(page.getByRole('region', { name: 'Para hoy' })).toBeVisible()
  expect(errores).toEqual([])
})
