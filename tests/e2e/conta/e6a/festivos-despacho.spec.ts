// tests/e2e/conta/e6a/festivos-despacho.spec.ts
//
// T2 · J4 (Julio, 19/12) · Administración › Configuración › Despacho › Datos e imagen › «Festivos del despacho», contra
// staging, con el administrador de la cuenta D. Necesita la 0015 (20261219T0015_crmt2_comunidad_despacho) en staging.
// Elegir la comunidad confirma con contenido (regla 8): una sin festivos cargados lo dice; la Comunidad de Madrid,
// «Festivos de Comunidad de Madrid.» con los años cargados. Deja la cuenta en Madrid, como estaba por defecto.
// Lo que hace la base (quién puede, la otra cuenta, el cálculo) lo prueba
// supabase/staging/sql/20261219_crmt2_comunidad_despacho_prueba.sql. Datos inventados (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_D, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

test('T2 · J4 · la comunidad del despacho: se elige, se guarda y lo dice', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_D.email)
  await page.goto('/conta/administracion/configuracion', { waitUntil: 'load' })
  await expect(page.getByRole('navigation', { name: 'Apartados de la configuración' })).toBeVisible({ timeout: 40_000 })

  const tarjeta = page.getByRole('region', { name: 'Festivos del despacho' })
  const selector = tarjeta.getByRole('combobox', { name: 'Comunidad autónoma del despacho' })
  await expect(selector).toBeEnabled({ timeout: 40_000 })
  await expect(selector.locator('option')).toHaveCount(19)
  await expect(tarjeta).toContainText('Cuentan los festivos nacionales y los de la comunidad del despacho')
  const guardar = tarjeta.getByRole('button', { name: 'Guardar la comunidad' })

  // Galicia (en staging sin festivos cargados): se guarda y avisa de lo que pasará.
  await selector.selectOption('ES-GA')
  await guardar.click()
  await expect(tarjeta.getByRole('status')).toContainText('Festivos de Galicia.')
  await expect(tarjeta.getByRole('status')).toContainText('Aún no hay festivos de Galicia cargados')

  // Madrid: «Festivos de Comunidad de Madrid.», con los años que hay.
  await selector.selectOption('ES-MD')
  await guardar.click()
  await expect(tarjeta.getByRole('status')).toContainText('Festivos de Comunidad de Madrid. Cargados:')
  await expect(guardar).toBeDisabled()
  await tarjeta.scrollIntoViewIfNeeded()
  await tarjeta.screenshot({ path: `docs/conta/capturas/crm/plantillas-t2-festivos-${info.project.name}.png` })

  // Al volver, sigue elegida.
  await page.reload({ waitUntil: 'load' })
  await expect(page.getByRole('region', { name: 'Festivos del despacho' }).getByRole('combobox', { name: 'Comunidad autónoma del despacho' }))
    .toHaveValue('ES-MD', { timeout: 40_000 })
  expect(errores, errores.join('\n')).toEqual([])
})
