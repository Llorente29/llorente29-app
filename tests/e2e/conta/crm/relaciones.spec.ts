// tests/e2e/conta/crm/relaciones.spec.ts
//
// CRM25 · Relaciones de cada cliente y bandeja de duplicados (módulo 3, PR 4) contra staging, como la cuenta A, en
// ordenador y en móvil. Staging no copia ningún Bitrix24, así que la bandeja puede estar vacía: se prueba que abre con
// sus cuatro pestañas y su número, y que lo dice cuando no hay nada. Y en un cliente fijo de la semilla C03 (Catering
// Eventos Norte) se apunta a mano una relación con una persona sin ficha, sale con su papel y su confirmación, y se quita.
// Deja las capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

test('la bandeja de duplicados abre con sus pestañas y no inventa', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // Desde la lista de clientes, su botón.
  await page.goto('/conta/crm/clientes')
  await page.getByRole('button', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Duplicados y relaciones' }).click()
  await expect(page.getByRole('heading', { name: 'Duplicados y relaciones', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/propuestas por decidir/)).toBeVisible({ timeout: 30_000 })
  for (const p of ['Mismo cliente', 'Por revisar', 'Relaciones', 'Hechas']) {
    const tab = page.getByRole('tab', { name: new RegExp(`^${p} \\d`) })
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  }
  await page.getByRole('tab', { name: /^Mismo cliente \d/ }).click()
  await page.screenshot({ path: `docs/conta/capturas/crm/bandeja-duplicados-${info.project.name}.png`, fullPage: true })
  expect(errores).toEqual([])
})

test('relaciones en la ficha: apuntar una a mano y quitarla', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  await page.goto(`/conta/crm/clientes/${enCarril('c0300000-0000-4000-8000-000000000011')}?s=personas`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 30_000 })
  const panel = page.getByRole('region', { name: 'Relaciones', exact: true })
  await panel.getByRole('button', { name: 'Relacionar con otra persona o empresa' }).click()

  const persona = `Conyuge Inventada ${info.project.name} ${Date.now()}`
  await panel.getByLabel('Quién').fill(persona)
  await expect(panel.getByText('se apuntará')).toBeVisible()
  await panel.getByLabel('Qué es').selectOption('conyuge')
  await expect(panel.getByLabel('Porcentaje')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Guardada: «${persona}» como cónyuge.` })).toBeVisible()
  const fila = panel.locator('li.pe-fila', { hasText: persona })
  await expect(fila).toContainText('Cónyuge')
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-personas-claro-${info.project.name}.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-personas-oscuro-${info.project.name}.png`, fullPage: true })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))

  await fila.getByRole('button', { name: `Quitar la relación con ${persona}` }).click()
  await expect(page.getByRole('status').filter({ hasText: `Quitada la relación con ${persona}.` })).toBeVisible()
  await expect(panel.locator('li.pe-fila', { hasText: persona })).toHaveCount(0)
  expect(errores).toEqual([])
})
