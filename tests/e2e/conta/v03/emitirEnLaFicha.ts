// tests/e2e/conta/v03/emitirEnLaFicha.ts
//
// Con el menú nuevo, «Hacer la factura» desde un cliente abre la ficha nueva (E8) con él puesto. Aquí, hasta dejarla con
// una línea sin IVA y su porqué por decir: lo usan las dos pruebas de la V03, que en el móvil siguen por la ficha de antes.

import { expect, type Locator, type Page } from '@playwright/test'

/** La ficha nueva del cliente suizo, con «Asesoría de cocina» por 2.150 € sin IVA y sin decir por qué. */
export async function nuevaSinIva(page: Page, cliente: string): Promise<Locator> {
  await page.goto(`/conta/ventas/facturas/nueva?cliente=${cliente}`)
  const ficha = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(ficha.locator('[data-prueba="e8-nombre"]')).toHaveValue(/Alpen Gastro/, { timeout: 30_000 })
  await ficha.getByRole('textbox', { name: 'Concepto 1' }).fill('Asesoría de cocina')
  await ficha.getByRole('combobox', { name: '% IVA 1' }).selectOption({ label: 'Exento' })
  const base = ficha.getByRole('textbox', { name: 'Base 1' })
  await base.fill('2150')
  await base.press('Tab')
  await expect(ficha.locator('[data-prueba="e8-total-cifra"]')).toHaveText('2.150,00')
  return ficha
}

/** Dice que es un servicio a una empresa y la emite; acaba en la ficha de la emitida. */
export async function emitirServicio(page: Page, ficha: Locator): Promise<void> {
  await ficha.getByRole('combobox', { name: 'Por qué va sin IVA' }).selectOption('N2')
  await ficha.locator('[data-boton="emitir"]').click()
  await expect(page).toHaveURL(/\/conta\/ventas\/facturas\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  await expect(page.locator('[data-prueba="aviso-ficha"]').first()).toContainText(/Emitida con el nº .+ PDF hecho\./, { timeout: 60_000 })
}
