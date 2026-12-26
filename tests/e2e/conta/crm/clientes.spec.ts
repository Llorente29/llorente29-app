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
  await expect(page.getByRole('heading', { name: 'Directorio', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tablist', { name: 'Qué clientes ver' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })

  // Se cuenta cuando la lista ya está pintada (filas o su vacío): contarla antes daba 0 con clientes en «Activos».
  await expect(page.locator('.cl-fila:not(.cl-cabeza), .crm-vacio').first()).toBeVisible({ timeout: 30_000 })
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

  // SUS1 · El filtro «Suspendidos» cuenta (en staging, normalmente 0) y, vacío, lo explica; nunca en blanco.
  const susp = page.getByRole('tab', { name: /^Suspendidos \d/ })
  await expect(susp).toBeVisible()
  await susp.click()
  await expect(susp).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.cl-fila:not(.cl-cabeza), .crm-vacio').first()).toBeVisible({ timeout: 30_000 })
  if (await page.locator('.cl-fila.cl-suspendido').count() === 0) await expect(page.locator('.crm-vacio')).toBeVisible()
  else await expect(page.getByRole('region', { name: /suspendido por impago/ }).first()).toBeVisible()

  expect(errores).toEqual([])
})
