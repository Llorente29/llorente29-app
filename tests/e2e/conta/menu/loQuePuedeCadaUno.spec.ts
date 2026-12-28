// tests/e2e/conta/menu/loQuePuedeCadaUno.spec.ts
//
// 28/12 · Dos cosas que solo miraba el menú de antes y al retirarlo se perdían:
//   · el menú enseña a cada persona lo que sus Permisos (Administración › Permisos) le dejan ver;
//   · una empresa inactiva (la traída de ERP10) se mira y no se toca hasta activarla.
// Lo que contesta la base se pone aquí: no se cambia el acceso de nadie ni se desactiva ninguna empresa.

import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { abrirArea } from '../menuNuevo'

test('a quien solo factura, el menú le enseña las facturas y no la contabilidad, los bancos ni lo laboral', async ({ page }) => {
  await page.route(/\/rest\/v1\/rpc\/conta_acceso_mio/, (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ libre: false, perfil: 'personalizado', modulos: { facturacion: 2 }, apartados: { 'facturacion.compras': 0 }, todas: true, empresas: [] }),
  }))
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/ventas/facturas')
  const panel = await abrirArea(page, 'facturas')
  await expect(panel.locator('[data-prueba="menu-ir-emitidas"]')).toBeVisible()
  await expect(panel.locator('[data-prueba="menu-ir-recibidas"]')).toHaveCount(0)
  for (const area of ['contabilidad', 'bancos', 'personal', 'impuestos']) await expect(page.locator(`[data-prueba="menu-${area}"]`)).toHaveCount(0)
})

test('una empresa inactiva se mira: arriba lo dice, con «Activar», y lo de dentro no se puede tocar', async ({ page }) => {
  await entrarComo(page, CUENTA_A.email)
  // La empresa de la cuenta, elegida, como quien la abre para mirarla; y desde aquí, como si estuviera inactiva.
  const lista = page.waitForResponse((r) => /\/rest\/v1\/company\?.*is_active=eq\.true/.test(r.url()) && r.request().method() === 'GET', { timeout: 40_000 })
  await page.goto('/conta/libros/mayor/sumas-saldos')
  const [suya] = await (await lista).json() as { id: string }[]
  await page.evaluate(([cuenta, empresa]) => window.localStorage.setItem(`folvy.conta.empresa.${cuenta}`, empresa), [CUENTA_A.id, suya.id])
  await page.route(/\/rest\/v1\/company\?.*is_active=eq\.(true|false)/, async (r) => {
    const url = r.request().url()
    if (url.includes('is_active=eq.true')) { await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); return }
    await r.continue({ url: url.replace('is_active=eq.false', 'is_active=eq.true') })
  })
  await page.goto('/conta/libros/mayor/sumas-saldos')
  const franja = page.locator('[data-prueba="franja-inactiva"]')
  await expect(franja).toContainText('inactiva', { timeout: 40_000 })
  await expect(page.locator('fieldset.cx-solo-leer')).toHaveJSProperty('disabled', true)
  // «Activar» pregunta antes, y se puede dejar.
  await franja.getByRole('button', { name: 'Activar' }).click()
  await expect(page.locator('[data-prueba="activar-confirmar"]')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.locator('[data-prueba="activar-confirmar"]')).toHaveCount(0)
  // Lo que no es de la empresa (aquí, el despacho) se sigue usando como siempre.
  await page.goto('/conta/ajustes/color')
  await expect(page.locator('[data-prueba="menu-persona"]')).toBeVisible({ timeout: 40_000 })
  await expect(franja).toHaveCount(0)
})
