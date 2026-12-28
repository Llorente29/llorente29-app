/// <reference lib="dom" />
// tests/e2e/conta/lab3a/todas.spec.ts
//
// LAB3a · Los trabajadores de todos los clientes: se llega desde el menú (Laboral), la cifra cuadra con su desglose, y una
// empresa sin fichas no sale vacía. La sesión, el marco y la cuenta son staging y el código de verdad. Que la cuenta es un
// despacho, Laboral encendido, la lista de las cuotas y las fichas (ninguna) se contestan con datos inventados (T11): la
// función de la base tiene su prueba en supabase/staging/sql. Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/lab3a'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const fila = (n: number, cliente: string, empresa: string | null, persona: string) => ({
  party_id: `p${n}`, codigo: `90${n}`, cliente, company_id: empresa, responsable: n === 1 ? 'Gestora Inventada' : null, persona, desde: '2026-01-01', hasta: null, futura: false,
})

async function preparar(page: Page) {
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: true, clientes: 2, puede_gestionar: true, puede_marcar: false }))
  // La lista tarda a propósito: mientras llega, la pantalla dice «Cargando…» y no afirma nada.
  await page.route(/\/rest\/v1\/rpc\/lab_despacho_personas/, async (r) => {
    await new Promise((ok) => setTimeout(ok, 1_500))
    return json(r, [
      fila(1, 'Cliente Inventado Uno', null, 'Ana Inventada'), fila(1, 'Cliente Inventado Uno', null, 'Berta Inventada'), fila(2, 'Cliente Inventado Dos', null, 'Carla Inventada'),
    ])
  })
  await page.route(/\/rest\/v1\/employees\?/, (r) => (r.request().method() === 'GET' ? json(r, []) : r.fallback()))
}

async function abrirDesdeElMenu(page: Page, pantalla: string, movil: boolean) {
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator(`[data-prueba="menu-ir-${pantalla}"]`).click()
}

test('LAB3a · Laboral › Trabajadores de todos los clientes, y una empresa sin fichas', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await preparar(page)
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })

  await abrirDesdeElMenu(page, 'laboralTodas', movil)
  await expect(page).toHaveURL(/\/conta\/laboral\/empresas/, { timeout: 30_000 })
  await expect(page.getByRole('status').filter({ hasText: 'Cargando…' }).first()).toBeVisible()
  await expect(page.getByText('Esta lista es de los despachos')).toHaveCount(0)
  const todas = page.locator('[data-prueba="laboral-todas"]')
  await expect(todas.getByRole('heading', { name: '3 trabajadores' })).toBeVisible({ timeout: 30_000 })
  await expect(todas.locator('[data-prueba="todas-desglose"]')).toContainText('0 en empresas que ya están en Sumied · 3 en empresas que aún no están')
  await todas.getByRole('button', { name: 'Cliente Inventado Uno' }).click()
  await expect(todas.locator('[data-prueba="todas-nombres"]')).toContainText('Berta Inventada')
  await page.screenshot({ path: `${DIR}/todas-${info.project.name}.png`, fullPage: true })

  await abrirDesdeElMenu(page, 'laboralEquipo', movil)
  const vacia = page.locator('[data-prueba="equipo-sin-nadie"]')
  await expect(vacia).toBeVisible({ timeout: 40_000 })
  await expect(vacia).toContainText('Cómo tener sus fichas')
  await page.screenshot({ path: `${DIR}/equipo-sin-nadie-${info.project.name}.png`, fullPage: true })
  expect(errores, 'errores de la página').toEqual([])
})
