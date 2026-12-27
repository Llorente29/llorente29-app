// tests/e2e/conta/e8/condiciones-del-cliente.spec.ts
//
// La factura nueva trae lo que dice la ficha del cliente (27/12): su retención, su vencimiento, su forma de pago y su recargo
// de equivalencia. La ficha de antes lo hacía y la nueva no: a un minorista en recargo le salía la factura sin él. Por los dos
// caminos: «Hacer la factura» desde el cliente (con él puesto) y buscándolo en la ficha en blanco. Escribe: solo en un carril.

import { expect, test, type Locator } from '@playwright/test'
import { CARRIL, CUENTA_D, entrarComo } from '../sesion'
import { cifInventado, rest } from '../api'

test('elegir el cliente trae su retención, su vencimiento, su forma de pago y su recargo; y se emite con todo', async ({ page }) => {
  test.skip(CARRIL === null, 'Escribe facturas y clientes: solo en un carril, que se borra entero al acabar.')
  test.skip((page.viewportSize()?.width ?? 1440) < 768, 'La ficha nueva es la del ordenador.')
  test.setTimeout(180_000)
  const s = await entrarComo(page, CUENTA_D.email)
  // D trae solo su ejercicio de 2025: se abre el de este año, como en la V03.
  await page.goto('/conta/ajustes/ejercicio')
  const ano = new Date().getFullYear()
  const abrir = page.getByRole('button', { name: `Abrir el ejercicio ${ano}` })
  await abrir.waitFor({ timeout: 20_000 }).catch(() => undefined)
  if (await abrir.count()) {
    await abrir.click()
    await expect(page.getByText(`Abierto el ejercicio ${ano}.`)).toBeVisible({ timeout: 30_000 })
  }
  const ret = await rest<{ id: string }[]>(s, 'GET', 'withholding_rate?select=id&code=eq.alquiler&company_id=is.null')
  const nombre = `Minorista Inventado ${Date.now().toString(36)}`
  const alta = await rest<{ party_id: string }>(s, 'POST', 'rpc/party_save_customer', {
    p_account: CUENTA_D.id, p_party: null, p_nombre: nombre, p_nif: cifInventado(),
    p_datos: { countryCode: 'ES', equivalenceSurcharge: true, withholdingRateId: ret.datos[0].id, paymentMethod: 'transfer', paymentTermsDays: 30 }, p_quien_nombre: 'Prueba E8',
  })
  expect(alta.status, JSON.stringify(alta.datos)).toBe(200)

  const conLoSuyo = async (ficha: Locator) => {
    await expect(ficha.locator('[data-prueba="e8-nombre"]')).toHaveValue(nombre, { timeout: 30_000 })
    await expect(ficha.locator('#e8-ret')).toHaveValue(ret.datos[0].id, { timeout: 20_000 })
    const [fecha, vence] = [await ficha.getByLabel('F. factura').inputValue(), await ficha.getByLabel('Vencimiento').inputValue()]
    expect((Date.parse(vence) - Date.parse(fecha)) / 86_400_000).toBe(30)
    await expect(ficha.getByLabel('Forma de pago').locator('option:checked')).toHaveText(/transferencia/i)
    await expect(ficha.getByRole('checkbox', { name: 'Con recargo de equivalencia' })).toBeChecked()
  }

  // Desde el cliente: con él puesto.
  await page.goto(`/conta/ventas/facturas/nueva?cliente=${alta.datos.party_id}`)
  await conLoSuyo(page.locator('[data-prueba="e8-nueva"]').last())

  // En blanco, buscándolo.
  await page.goto('/conta/ventas/facturas/nueva')
  const ficha = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(ficha.locator('[data-prueba="e8-nombre"]')).toHaveValue('', { timeout: 30_000 })
  await ficha.locator('[data-prueba="e8-cliente"]').fill(nombre)
  await ficha.getByRole('option').filter({ hasText: nombre }).click({ timeout: 20_000 })
  await conLoSuyo(ficha)

  // 100 € al 21 %: 21 de IVA, 5,20 de recargo y 19 de retención.
  await ficha.getByRole('textbox', { name: 'Concepto 1' }).fill('Género')
  const base = ficha.getByRole('textbox', { name: 'Base 1' })
  await base.fill('100')
  await base.press('Tab')
  await expect(ficha.getByLabel('Cuota del recargo de equivalencia')).toHaveValue('5,20')
  await expect(ficha.locator('[data-prueba="e8-total-cifra"]')).toHaveText('107,20')
  await expect(ficha.locator('[data-prueba="e8-asiento"]')).toContainText('Descuadre 0,00')
  await page.screenshot({ path: 'docs/conta/capturas/e8/nueva-con-recargo.png' })
  await ficha.locator('[data-boton="emitir"]').click()
  await expect(page).toHaveURL(/\/conta\/ventas\/facturas\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  const id = page.url().split('/').pop()!
  const f = await rest<{ total: number; tax: number; surcharge_amount: number; withholding_amount: number }[]>(s, 'GET', `customer_invoice?select=total,tax,surcharge_amount,withholding_amount&id=eq.${id}`)
  expect(f.datos[0]).toMatchObject({ total: 107.2, tax: 21, surcharge_amount: 5.2, withholding_amount: 19 })
  const emitida = page.locator('[data-prueba="ficha-emitida-nucleo"]').last()
  await expect(emitida.locator('[data-prueba="e8-total-cifra"]')).toHaveText('107,20')
})
