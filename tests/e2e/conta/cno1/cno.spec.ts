/// <reference lib="dom" />
// tests/e2e/conta/cno1/cno.spec.ts
//
// CNO1 · Laboral › «CNO de la plantilla». La sesión, el marco y la pantalla son staging y el código de verdad. Lo que
// devuelven lab_cno_lista y lab_cno_confirmar (con su prueba en supabase/staging/sql) se contesta con datos inventados
// (T11): nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/cno1'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const id = (n: number) => `9c9c9c9c-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
const fila = (n: number, persona: string, puesto: string | null, extra: Record<string, unknown> = {}) => ({
  employee_id: id(n), persona, documento: 'X0000000T', naf: null, company_id: id(90), empresa: 'Bar Inventado, S.L.', cuenta_cotizacion: '00000000000',
  centro: 'Sede inventada', puesto, categoria: null, alta: '2026-03-01', cno: null, cno_nombre: null, cno_valido: false, confirmado: null, ...extra,
})
const LISTA = {
  hoy: '2027-01-02', puede_cambiar: true, autonomos: 0,
  filas: [
    fila(1, 'Paula Inventada', 'Cocinera'),
    fila(2, 'Leo Inventado', 'Conductor'),
    fila(3, 'Noa Inventada', 'Camarera', { cno: '5120', cno_nombre: 'Camareros asalariados', cno_valido: true }),
  ],
  ocupaciones: [['5110', 'Cocineros asalariados'], ['5120', 'Camareros asalariados'], ['8412', 'Conductores asalariados de automóviles, taxis y furgonetas'], ['9310', 'Ayudantes de cocina']],
}

test('CNO1 · quién falta, la propuesta y la confirmación', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const guardados: Record<string, unknown>[] = []
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/lab_cno_lista/, (r) => json(r, LISTA))
  await page.route(/\/rest\/v1\/rpc\/lab_cno_confirmar/, (r) => { guardados.push(r.request().postDataJSON()); return json(r, { ok: true }) })
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (info.project.name === 'movil') await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-ir-laboralCno"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/cno/, { timeout: 30_000 })

  await expect(page.locator('.s-frase-pagina')).toContainText('3 trabajadores en alta: 2 sin código CNO y 1 con código', { timeout: 30_000 })
  const filas = page.locator('[data-prueba="cno-fila"]')
  await expect(filas).toHaveCount(2)
  await page.screenshot({ path: `${DIR}/lista-${info.project.name}.png`, fullPage: true })
  // Nada se guarda al abrir: la propuesta clara viene marcada y hay que confirmarla.
  await filas.first().click()
  await expect(page.locator('[data-prueba="cno-opciones"] input[value="5110"]')).toBeChecked()
  expect(guardados).toEqual([])
  await page.screenshot({ path: `${DIR}/propuesta-${info.project.name}.png` })
  await page.locator('[data-prueba="cno-confirmar"]').click()
  await expect.poll(() => guardados, { timeout: 15_000 }).toEqual([{ p_employee_id: id(1), p_cno: '5110', p_antes: null }])
  // Sigue con el siguiente sin código; sin propuesta clara, no hay nada marcado.
  await expect(page.getByRole('dialog')).toContainText('Leo Inventado', { timeout: 15_000 })
  await expect(page.locator('[data-prueba="cno-confirmar"]')).toBeDisabled()
  expect(errores, 'errores de la página').toEqual([])
})
