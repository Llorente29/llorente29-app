// tests/e2e/conta/crm/clientes.spec.ts
//
// CRM22 · «Clientes» (/conta/crm/clientes) contra staging, como la cuenta A, en ordenador y en móvil: la pantalla abre,
// dice cuántos clientes hay, los filtros cuentan, buscar algo que no existe lo dice, y la página no da errores. Staging
// no copia ningún Bitrix24: puede no haber estados calculados; entonces sale el vacío con su explicación, no una pantalla
// en blanco. Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('la lista de clientes: abre, cuenta, busca y no esconde', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('heading', { name: 'Clientes', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tablist', { name: 'Qué clientes ver' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })

  const hay = await page.locator('.cl-fila:not(.cl-cabeza)').count()
  if (hay === 0) {
    // Sin estados calculados (o el grupo «Activos» vacío): nunca en blanco, siempre con su explicación.
    await expect(page.locator('.crm-vacio')).toBeVisible()
  } else {
    await expect(page.getByText(/Mostrando \d/)).toBeVisible()
  }
  await page.screenshot({ path: `docs/conta/capturas/crm/clientes-${info.project.name}.png`, fullPage: true })

  const buscar = page.getByRole('textbox', { name: 'Buscar clientes' })
  await buscar.fill('zzzz-nadie-se-llama-asi')
  await expect(page.locator('.crm-vacio')).toContainText(/Nadie encaja con «zzzz-nadie-se-llama-asi»|Aún no hay clientes/)
  await buscar.fill('')

  expect(errores).toEqual([])
})
