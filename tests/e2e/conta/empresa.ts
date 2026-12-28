// tests/e2e/conta/empresa.ts
//
// E7a · Cambiar de empresa en una prueba, como la persona: el botón de la empresa, arriba, abre «Selección de
// empresa»; se busca y se abre con doble clic (en el móvil, tocándola).
// Sustituye al desplegable «Empresa y ejercicio» de antes.

import { expect, type Locator, type Page } from '@playwright/test'

/** La empresa abierta, arriba. */
export const empresaAbierta = (page: Page): Locator => page.locator('[data-prueba="empresa-abierta"]')

/** El marco de Sumied: el menú y lo de arriba. */
export const elMarco = (page: Page): Locator => page.locator('.m-marco').first()

/** La razón social va en el `title` (el menú pinta el nombre comercial). */
export const conNombre = (nombre: string): RegExp => new RegExp(nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

export const ventanaSeleccion = (page: Page): Locator => page.getByRole('dialog', { name: 'Selección de empresa' })

/** Abre la ventana con el botón (no con Ctrl E: así se prueba también el botón). */
export async function abrirSeleccion(page: Page): Promise<Locator> {
  const v = ventanaSeleccion(page)
  if (!(await v.isVisible())) {
    await page.locator('[data-prueba="cambiar-empresa"]').click()
  }
  await expect(v).toBeVisible({ timeout: 30_000 })
  return v
}

/** Elige la empresa que se llama así (un texto o una expresión; el «^» del principio no hace falta: delante va el código). */
export async function elegirEmpresa(page: Page, nombre: string | RegExp): Promise<void> {
  const v = await abrirSeleccion(page)
  const patron = typeof nombre === 'string' ? nombre : new RegExp(nombre.source.replace(/^\^/, ''), nombre.flags)
  await v.getByRole('searchbox', { name: /Buscar empresa/ }).fill(typeof nombre === 'string' ? nombre : '')
  const fila = v.locator('[data-prueba="fila-empresa"]').filter({ hasText: patron }).first()
  await expect(fila).toBeVisible({ timeout: 30_000 })
  if ((page.viewportSize()?.width ?? 1440) < 768) await fila.click()
  else await fila.dblclick()
  await expect(v).toHaveCount(0, { timeout: 30_000 })
}
