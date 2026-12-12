// tests/e2e/conta/crm/equipo.spec.ts
//
// CRM08 · «Equipo» (/conta/crm/equipo) contra staging, en ordenador y en móvil, como la cuenta A: sale la frase con
// los números, al menos una tarjeta con su cara (foto o iniciales), la búsqueda filtra y dice cuando nadie encaja, y la
// página no da errores. Staging no copia ningún Bitrix24: las personas son las de Sumied, con sus iniciales.
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el equipo con cara, buscar y nadie escondido', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/equipo')
  await expect(page.getByRole('heading', { name: 'Equipo', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/\d+ personas? en \d+ departamentos?; \d+ con acceso a Sumied y \d+ con foto\./)).toBeVisible({ timeout: 30_000 })

  const tarjetas = page.locator('.eq-tarjeta')
  await expect(tarjetas.first()).toBeVisible()
  await expect(tarjetas.first().locator('.eq-cara')).toBeVisible()
  await expect(page.getByText('Entra en Sumied').first()).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/equipo-${info.project.name}.png`, fullPage: true })

  const buscar = page.getByRole('textbox', { name: 'Buscar en el equipo' })
  await buscar.fill('zzzz-nadie-se-llama-asi')
  await expect(page.getByText('Nadie encaja con «zzzz-nadie-se-llama-asi»')).toBeVisible()
  await buscar.fill('')
  await expect(tarjetas.first()).toBeVisible()

  expect(errores).toEqual([])
})
