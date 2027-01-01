// tests/e2e/conta/menu/menuOrdenado.spec.ts
//
// «Ordenar Sumied», paso 1 (Julio, 01/01/2027) · Se pasa al menú nuevo y se vuelve al de antes con un botón, sin perder la
// pantalla; en el nuevo, un nombre entra y su flecha enseña todo lo suyo.

import { test, expect } from '@playwright/test'
import { CUENTA_D, entrarComo } from '../sesion'

test('probar el menú nuevo y volver al de antes', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  const de = (x: string) => page.locator(`[data-prueba="${x}"]`)
  const marco = de('marco-menu')
  const cambiar = async (texto: string) => {
    await de('menu-persona').click()
    await page.getByRole('menuitem', { name: texto }).click()
  }
  await entrarComo(page, CUENTA_D.email)
  await page.goto('/conta/ajustes/empresa')
  await expect(marco).toBeVisible({ timeout: 40_000 })
  await cambiar('Probar el menú nuevo')
  try {
    await expect(marco).toHaveAttribute('data-ordenado', 'true')
    await expect(page).toHaveURL(/ajustes\/empresa/)
    if (movil) await de('menu-cajon').click()
    await de('menu-abrir-contabilidad').click({ timeout: 40_000 })
    await expect(de('menu-panel-contabilidad')).toBeVisible()
    await expect(de('menu-panel-contabilidad').locator('[data-prueba^="menu-ir-"]').first()).toBeVisible()
    await page.keyboard.press('Escape')
    if (movil) await de('menu-cajon').click()
    await de('menu-facturas').click()
    await expect(page).toHaveURL(/ventas\/facturas/)
    await expect(de('menu-apartados')).toContainText('Compras')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  } finally {
    await cambiar('Volver al menú de antes')
  }
  await expect(marco).not.toHaveAttribute('data-ordenado', 'true')
  await expect(de('cambiar-empresa')).toBeVisible()
})
