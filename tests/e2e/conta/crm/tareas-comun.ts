// tests/e2e/conta/crm/tareas-comun.ts
//
// TAR3 · Los dos gestos de «Tareas» que repiten varias pruebas: crear una con el botón «Nueva tarea» y abrir su ficha entera.
import { expect, type Locator, type Page } from '@playwright/test'

/** Crea una tarea para quien ha entrado, sin fecha, y espera a que la pantalla lo diga. */
export async function crearTarea(page: Page, titulo: string): Promise<void> {
  await page.getByRole('button', { name: 'Nueva tarea', exact: true }).click()
  const nueva = page.getByRole('dialog', { name: 'Crear una tarea' }).getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(page.locator('.tar-tostada')).toContainText(`Tarea creada para ti: «${titulo}»`)
}

/** Desde la lista: la tarea se abre al lado y, de ahí, «Abrir entera». Devuelve su ficha. */
export async function abrirEntera(page: Page, titulo: string): Promise<Locator> {
  await verTodas(page)
  await page.locator('.tl-titulo').filter({ hasText: titulo }).first().click()
  await page.getByRole('region', { name: 'Tarea al lado' }).getByRole('button', { name: 'Abrir entera' }).click()
  const ficha = page.getByRole('region', { name: 'Tarea', exact: true })
  await expect(ficha.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(titulo)
  return ficha
}

/** TAR6 · Se entra en «Para hoy» si hay algo: para ver una tarea sin fecha se pide «Todas» (solo la lista y los estados tienen tramos). */
export async function verTodas(page: Page): Promise<void> {
  await page.getByRole('group', { name: 'Cuándo' }).getByRole('button', { name: /^Todas/ }).click()
}
