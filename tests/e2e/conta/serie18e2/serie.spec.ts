// tests/e2e/conta/serie18e2/serie.spec.ts
//
// E2 · Serie, documento, flechas, «Localización de registros» y «Borrado» en la recibida 17d (maqueta 18e2, aprobada
// por Julio el 05/12). Con las recibidas de las semillas de la K13 (la del Restaurante de Ejemplo Núcleo, sin duda):
//   1. «Documento» sin número mientras no está contabilizada, y su ayuda lo dice.
//   2. La lupa del Documento abre «Localización de registros» (como ERP10: una lupa arriba y la lista) y Esc la cierra.
//   3. ← y → van por la serie (su ayuda lo dice), no por la cola de por revisar.
//   4. «Más › Borrar su asiento», si tiene asiento: el Borrado pide motivo y «borrar» antes de dejar borrar. No se borra nada.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo, enCarril } from '../sesion'
import { abierta, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RESTAURANTE = 'Restaurante de Ejemplo Núcleo, S.L.'
const FACTURA = enCarril('c0f14000-0000-4000-8000-0000000000f3')
const ficha = (page: Page) => page.locator('.k-zona[data-activa="si"] [data-prueba="ficha-recibida-nucleo"]')

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${RESTAURANTE}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(RESTAURANTE), { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

test('E2 · documento, localización, flechas por la serie y el borrado con sus precauciones', async ({ page }) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrar(page)
  await page.goto(`/conta/documentos/recibidas/${FACTURA}?ver=por-revisar`, { timeout: 30_000 })
  await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
  await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })

  // 1 · Sin contabilizar, sin número.
  const doc = ficha(page).locator('[data-prueba="documento-serie"]')
  await expect(doc).toHaveValue('')
  await expect(doc).toHaveAttribute('title', /Sin número/)

  // 2 · Localización de registros.
  await ficha(page).getByRole('button', { name: 'Localización de registros' }).click()
  const loc = page.getByRole('dialog', { name: 'Localización de registros' })
  await expect(loc).toBeVisible()
  // Se queda con el foco (como ERP10): su Esc es suyo, no deja la ficha de debajo.
  await expect(loc).toBeFocused()
  await expect(loc.getByRole('table', { name: 'Documentos de la serie 2' })).toBeVisible()
  // Antes de aplicar la tanda de la E2 en la base (staging, hasta fusionar), lo dice en palabras; con ella, filtra.
  const sinTanda = loc.getByText('La serie y el Borrado llegan con la tanda de la E2.')
  await expect(loc.locator('tbody td:not([aria-busy])').first().or(sinTanda)).toBeVisible({ timeout: 30_000 })
  if (!(await sinTanda.count())) {
    // Como ERP10: la lupa de arriba busca en la lista.
    await loc.getByRole('button', { name: 'Buscar' }).click()
    await loc.getByRole('textbox', { name: 'Buscar' }).fill('no-existe-e2')
    await expect(loc.getByText('No hay documentos con ese filtro.')).toBeVisible({ timeout: 30_000 })
  }
  await page.keyboard.press('Escape')
  await expect(loc).toHaveCount(0)
  await expect(ficha(page), 'Esc en la Localización no deja la ficha').toBeVisible()

  // 3 · Las flechas dicen que van por la serie.
  await expect(ficha(page).locator('.kp-barra [data-boton="siguiente"]')).toHaveAttribute('title', /(de|en) la serie 2\b/)
  const titulos = await ficha(page).locator('.kp-barra button[title]').evaluateAll((bs) => bs.map((b) => b.getAttribute('title') ?? ''))
  expect(titulos.some((t) => /serie 2|en la serie/.test(t)), `las flechas, por la serie: ${titulos.join(' | ')}`).toBe(true)

  // 4 · El Borrado, si la factura tiene asiento (propuesta): pide motivo y «borrar»; no se borra nada.
  await ficha(page).getByRole('button', { name: 'Más', exact: true }).click()
  const borrar = ficha(page).locator('[data-mas="borrar"]')
  if (await borrar.count()) {
    await borrar.first().click()
    const dlg = page.getByRole('dialog', { name: 'Borrado de documentos contables' })
    await expect(dlg).toBeVisible()
    await expect(dlg).toBeFocused()
    const boton = dlg.getByRole('button', { name: 'Borrar' })
    if (await boton.count()) {
      await expect(boton).toBeDisabled()
      await dlg.getByLabel('Motivo del borrado').fill('Prueba E2')
      await expect(boton).toBeDisabled()
      await dlg.getByLabel('Confirmación').fill('borrar')
      await expect(boton).toBeEnabled()
    } else {
      await expect(dlg.locator('[data-prueba="no-se-borra"]')).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    await expect(ficha(page), 'Esc en el Borrado no deja la ficha').toBeVisible()
  } else {
    await ficha(page).getByRole('button', { name: 'Más', exact: true }).click()
  }
  expect(errores, 'errores de la página').toEqual([])
})
