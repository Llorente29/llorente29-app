// tests/e2e/conta/renta/ejemplos.spec.ts
//
// Renta P1 · «Ejemplos inventados» (/conta/renta/ejemplos) contra staging, en ordenador y en móvil, como la cuenta A: la ruta abre
// sin el interruptor; con `?renta=encendido` «Renta» sale en el menú y con `?renta=apagado` se va; la banda ámbar de
// «inventados, no se guardan» está siempre; la lista trae sus cuatro tarjetas de cifra y las pestañas de estado (R3); salen los seis ejemplos calculados; la ficha de un matrimonio enseña la
// propuesta del motor; la ficha (R4) trae el resultado y «Cómo se llega», con su escala en cada paso; Esc vuelve a la lista; y la página no da errores. No escribe nada: no hay nada que limpiar.
// Deja las capturas en el artefacto del run (docs/conta/capturas/renta, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('los seis ejemplos calculados, la ficha y el interruptor del menú', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // La ruta abre aunque el interruptor esté apagado (lo protege la RLS; el interruptor solo decide el menú).
  await page.goto('/conta/renta/ejemplos?renta=apagado')
  await expect(page.getByRole('heading', { name: 'Declaraciones del ejercicio 2025', level: 1 })).toBeVisible({ timeout: 30_000 })
  const banda = page.getByRole('note').filter({ hasText: 'Inventados, no se guardan' })
  await expect(banda).toBeVisible()
  const filas = page.locator('tr.renta-fila')
  await expect(filas).toHaveCount(6)
  await expect(page.getByText('A devolver').first()).toBeVisible()
  await expect(page.getByText('A ingresar').first()).toBeVisible()
  // R3: cuatro tarjetas de cifra y seis pestañas de estado con contador; los ejemplos no tienen estado ni fechas (no se inventan).
  await expect(page.locator('.renta-kpi')).toHaveCount(4)
  await expect(page.getByRole('tab', { name: /^Todas\s*6$/ })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(7)
  await expect(page.getByRole('heading', { name: 'Ritmo de la campaña' })).toHaveCount(0)
  await page.screenshot({ path: `docs/conta/capturas/renta/ejemplos-${info.project.name}.png`, fullPage: true })

  // El interruptor: encendido sale «Renta» en el menú; apagado, no.
  const enMenu = page.getByRole('link', { name: /^Renta$/ }).or(page.getByRole('button', { name: /^Renta$/ }))
  await page.goto('/conta/renta/ejemplos?renta=encendido')
  await expect(page.getByRole('heading', { name: 'Declaraciones del ejercicio 2025', level: 1 })).toBeVisible({ timeout: 30_000 })
  await expect(enMenu.first()).toBeVisible({ timeout: 15_000 })
  // Apagado, en otra pantalla: el marco deja siempre el apartado en el que estás (Marco.conElActivo), así que en /renta se vería igual.
  await page.goto('/conta/inicio?renta=apagado')
  await expect(page).toHaveURL(/\/conta\/inicio/)
  await page.waitForLoadState('networkidle')
  await expect(enMenu).toHaveCount(0, { timeout: 15_000 })
  await page.goto('/conta/renta/ejemplos')
  await expect(page.getByRole('heading', { name: 'Declaraciones del ejercicio 2025', level: 1 })).toBeVisible({ timeout: 30_000 })

  // La ficha del matrimonio: la propuesta del motor; Esc vuelve a la lista.
  await filas.nth(2).click()
  await expect(page.getByRole('heading', { name: /Carla Prueba y Dani Prueba/, level: 1 })).toBeVisible()
  await expect(page.getByText('Propuesta del motor')).toBeVisible()
  await expect(page.getByText('Conjunta', { exact: true }).first()).toBeVisible()
  await expect(banda).toBeVisible()
  await expect(page.locator('.renta-sin-desc').first()).toBeVisible() // casilla sin descripción citable, en ámbar
  // R4 · El resultado y «Cómo se llega»: la cifra héroe es la de la conjunta y la balanza cuadra con ella.
  await expect(page.getByRole('heading', { name: 'Cómo se llega a este resultado' })).toBeVisible()
  await expect(page.locator('.renta-res .renta-imp-heroe')).toHaveAttribute('aria-label', '1.351,62 €')
  await expect(page.locator('.renta-balanza-total')).toContainText('1.351,62 €')
  await page.screenshot({ path: `docs/conta/capturas/renta/ficha-${info.project.name}.png`, fullPage: true })
  await page.keyboard.press('Escape')
  await expect(filas).toHaveCount(6)

  // R4 · La ficha individual (E1): verbo, héroe en verde, tres pasos con su escala y «Para revisar».
  await filas.filter({ hasText: 'Ana Prueba Uno' }).click()
  await expect(page.getByRole('heading', { name: /Ana Prueba Uno/, level: 1 })).toBeVisible()
  await expect(page.locator('.renta-res-verbo')).toHaveText('A devolver')
  await expect(page.locator('.renta-res .renta-imp-heroe')).toHaveAttribute('aria-label', '416,28 €')
  await expect(page.locator('.renta-escala')).toHaveText(['Escala: de 0 a 28.000 €', 'Misma escala que el paso 1', 'Escala ampliada: de 0 a 4.500 €'])
  await expect(page.getByRole('heading', { name: 'Para revisar' })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/renta/ficha-e1-${info.project.name}.png`, fullPage: true })
  await page.keyboard.press('Escape')
  await expect(filas).toHaveCount(6)

  // Sin scroll horizontal (móvil incluido).
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(ancho).toBeLessThanOrEqual(1)
  expect(errores).toEqual([])
})
