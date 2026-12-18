// tests/e2e/conta/crm/repartoInvitar.spec.ts
//
// CRMREP B · «Responsables de Bitrix24» (/conta/crm/responsables-bitrix) contra staging, en ordenador y en móvil, como la
// administradora de la cuenta A: salen las dos secciones nuevas (los usuarios activos de Bitrix24 sin usuario, con su
// «Crear e invitar», y los posibles duplicados). Staging no copia ningún Bitrix24: la lista sale vacía y no se invita a
// nadie (ningún correo sale de esta prueba, T11). Lo que hacen los botones lo prueba la SQL de staging
// (supabase/staging/sql/20261217_crmrepb_invitar_unir_prueba.sql) y las unitarias (repartoInvitar.test.ts).
// Deja la captura en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('responsables de Bitrix24: crear e invitar y posibles duplicados', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  await page.goto('/conta/crm/responsables-bitrix')
  await expect(page.getByRole('heading', { name: 'Responsables de Bitrix24', level: 1 })).toBeVisible({ timeout: 30_000 })
  const invitar = page.locator('[data-prueba="reparto-invitar"]')
  await expect(invitar.getByRole('heading', { name: /^Usuarios activos de Bitrix24 sin usuario en Sumied \(\d+\)$/ })).toBeVisible({ timeout: 30_000 })
  await expect(invitar).toContainText('No sale ningún correo si no marcas «Mandarles ya el correo de bienvenida».')
  const sin = page.locator('[data-prueba="reparto-sin-invitar"]')
  await expect(sin.getByRole('heading', { name: /^Usuarios creados sin invitar \(\d+\)$/ })).toBeVisible({ timeout: 30_000 })
  // Con usuarios pendientes: botón por fila y «Enviar a todos (N)» (sin pulsarlos: ningún correo sale de esta prueba, T11).
  if (await sin.locator('[data-prueba="reparto-sin-invitar-fila"]').count() > 0) {
    await expect(sin.getByRole('button', { name: 'Enviar invitación' }).first()).toBeVisible()
    await expect(sin.getByRole('button', { name: /^Enviar a todos \(\d+\)$/ })).toBeVisible()
  }
  const filas = await invitar.locator('[data-prueba="reparto-invitar-fila"]').count()
  if (filas === 0) {
    await expect(invitar).toContainText('Ninguno: todos los activos tienen usuario.')
  } else {
    // Con filas: el botón no se puede pulsar hasta marcar alguna, y los accesos de partida son Despacho en «Modificar».
    await expect(page.locator('[data-prueba="reparto-invitar-boton"]')).toBeDisabled()
    await expect(page.locator('[data-prueba="reparto-invitar-boton"]')).toHaveText(/^Crear usuarios \(\d+\)$/)
    await expect(page.locator('[data-prueba="reparto-invitar-mandar-ya"]')).not.toBeChecked()
    await expect(page.locator('[data-prueba="reparto-invitar-ayuda"]')).toContainText('cada persona pone la suya')
    await expect(page.locator('[data-prueba="reparto-invitar-accesos"]')).toContainText('Despacho abre el CRM, Clientes del despacho y Portal de los clientes.')
  }
  const dup = page.locator('[data-prueba="reparto-duplicados"]')
  await expect(dup.getByRole('heading', { name: /^Posibles duplicados \(\d+\)$/ })).toBeVisible()
  await expect(dup).toContainText('El usuario no se borra: el CRM deja de ofrecerlo.')
  await page.screenshot({ path: `docs/conta/capturas/crm/reparto-invitar-${info.project.name}.png`, fullPage: true })

  expect(errores).toEqual([])
})
