// tests/e2e/conta/menuNuevo.ts
//
// 26/12 · Ir por el menú nuevo como lo hace la persona: abrir un área (en el móvil, desde su cajón) y pulsar la pantalla.
// Los ids son los de src/modules/conta/menu/datosMenu.ts: cambiar un nombre o un sitio no rompe la prueba.

import { expect, type Locator, type Page } from '@playwright/test'

export async function abrirArea(page: Page, area: string): Promise<Locator> {
  const cajon = page.locator('[data-prueba="menu-cajon"]')
  const boton = page.locator(`[data-prueba="menu-${area}"]`)
  await expect(cajon.or(boton).first()).toBeVisible({ timeout: 40_000 })
  if (await cajon.isVisible()) await cajon.click()
  await boton.click()
  const panel = page.locator(`[data-prueba="menu-panel-${area}"]`)
  await expect(panel).toBeVisible()
  return panel
}

export async function irPorElMenu(page: Page, area: string, pantalla: string): Promise<void> {
  await (await abrirArea(page, area)).locator(`[data-prueba="menu-ir-${pantalla}"]`).click()
}

/** Lo del menú de la persona (sus iniciales, arriba a la derecha): su cuenta, las novedades, el tema, cerrar sesión. */
export async function delMenuDePersona(page: Page, nombre: string | RegExp): Promise<Locator> {
  await page.locator('[data-prueba="menu-persona"]').click({ timeout: 40_000 })
  const opcion = page.getByRole('menuitem', { name: nombre })
  await expect(opcion).toBeVisible()
  return opcion
}

/** El menú de una empresa en estimación (los ingresos y gastos del autónomo) y no el de una sociedad (diario y mayor). */
export async function elMenuDeEstimacion(page: Page): Promise<void> {
  const panel = await abrirArea(page, 'contabilidad')
  await expect(panel.locator('[data-prueba="menu-ir-estIngresos"]')).toBeVisible({ timeout: 40_000 })
  await expect(panel.locator('[data-prueba="menu-ir-diario"]')).toHaveCount(0)
  await cerrarElMenu(page)
}

/** Cierra el desplegable del menú sin ir a ningún sitio, con Escape. */
export async function cerrarElMenu(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-prueba^="menu-panel-"]')).toHaveCount(0)
}

/** Dónde estás, según el menú: el área de la izquierda marcada y, en su desplegable, la pantalla. */
export async function estasEn(page: Page, area: string, pantalla: string): Promise<void> {
  const panel = await abrirArea(page, area)
  await expect(page.locator(`[data-prueba="menu-${area}"]`)).toHaveAttribute('aria-current', 'page')
  await expect(panel.locator(`[data-prueba="menu-ir-${pantalla}"]`)).toHaveAttribute('aria-current', 'page')
  await cerrarElMenu(page)
}

/** Las pantallas de un área, por su nombre y en su orden, tal como salen en el desplegable (sin su número por mirar). */
export async function pantallasDe(page: Page, area: string): Promise<string[]> {
  const nombres = await (await abrirArea(page, area)).locator('[data-prueba^="menu-ir-"]').allInnerTexts()
  await cerrarElMenu(page)
  return nombres.map((x) => x.trim().split('\n')[0])
}

/** En un área, en una pantalla que cuelga de otra (una tabla de las tablas, un apartado): marcada el área, sin mirar cuál. */
export async function enElArea(page: Page, area: string): Promise<void> {
  await expect(page.locator(`[data-prueba="menu-${area}"]`)).toHaveAttribute('aria-current', 'page')
}
