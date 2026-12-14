// tests/e2e/conta/crm/ficha.spec.ts
//
// CRM23 · La ficha 360 del cliente (/conta/crm/clientes/:cliente) contra staging, como la cuenta A, en ordenador y en
// móvil. Staging no copia ningún Bitrix24 y puede no tener estados calculados, así que se prueban los dos caminos:
//   · un cliente que no es de la cuenta dice que no está (nunca una pantalla en blanco);
//   · si la lista tiene alguno, su nombre abre la ficha con sus cifras, su línea de tiempo, «Lo que paga» y lo que está
//     por llegar marcado como «Próximamente».
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('la ficha 360 del cliente: abre desde la lista y no inventa', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // Un cliente que no existe en la cuenta: lo dice.
  await page.goto('/conta/crm/clientes/00000000-0000-0000-0000-00000000abcd')
  await expect(page.getByText('Este cliente no está en esta cuenta')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('link', { name: 'Clientes' }).first()).toBeVisible()

  // Desde la lista: el primer cliente, si hay.
  await page.goto('/conta/crm/clientes')
  await expect(page.getByRole('tab', { name: /^Todos \d/ })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('tab', { name: /^Todos \d/ }).click()
  const nombres = page.locator('a.cl-a-ficha')
  if (await nombres.count() === 0) {
    test.info().annotations.push({ type: 'aviso', description: 'Staging sin clientes calculados: solo se ha probado el cliente que no existe.' })
  } else {
    const nombre = (await nombres.first().textContent())?.trim() ?? ''
    await nombres.first().click()
    await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByLabel('Cifras del cliente')).toBeVisible()
    await expect(page.getByRole('tablist', { name: 'Qué ver en la línea de tiempo' })).toBeVisible()
    await expect(page.getByLabel('Lo que paga')).toBeVisible()
    await expect(page.getByLabel('Próximamente')).toContainText('Escribir desde la ficha')
    await page.screenshot({ path: `docs/conta/capturas/crm/ficha-${info.project.name}.png`, fullPage: true })
  }
  expect(errores).toEqual([])
})
