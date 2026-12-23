/// <reference lib="dom" />
// tests/e2e/conta/a02/eliminar-empresa.spec.ts
//
// A02 · Administración › «Eliminar empresa», contra staging, con la sesión del administrador de la cuenta A.
//   1. Con lo de staging: la ventana, la lista de empresas y, para la primera, lo que tiene y por qué se puede o no
//      eliminar (la lectura de verdad, conta_empresa_eliminar_ver). No se elimina nada.
//   2. Simulado (las dos funciones de la base, respondidas aquí): «Eliminar» apagado hasta escribir el nombre tal cual,
//      la frase de la base al eliminar y, con una empresa tocada, sus motivos y sin casilla para el nombre.
//   3. Simulado: un enlace a una empresa de otra cuenta lo dice, en vez de enseñar otra.
// La eliminación de verdad la prueba supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql.

import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/administracion/eliminar-empresa'
const NOMBRE = 'EMPRESA A ELIMINAR A02, S.L.'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })

async function abrir(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  await expect(page.getByRole('dialog', { name: 'Eliminar empresa' })).toBeVisible({ timeout: 40_000 })
  const lista = page.getByLabel('Empresa', { exact: true })
  await expect(lista).toBeEnabled({ timeout: 40_000 })
  return lista
}

test('A02 · con lo de staging: lo que tiene la primera empresa y por qué se puede o no eliminar (no se elimina nada)', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  let eliminar = 0
  await page.route('**/rest/v1/rpc/conta_empresa_eliminar', (r) => { eliminar++; return r.abort() })
  const lista = await abrir(page)
  const opciones = await lista.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
  test.skip(opciones.length === 0, 'La cuenta A no tiene empresas en staging.')
  const respuesta = page.waitForResponse((r) => r.url().includes('/rest/v1/rpc/conta_empresa_eliminar_ver'), { timeout: 40_000 })
  await lista.selectOption(opciones[0])
  if ((await respuesta).status() === 404) {
    // La tanda aún no está en staging (el «aplicar» de la rama va después): se dice y no se da por buena.
    test.info().annotations.push({ type: 'aviso', description: 'conta_empresa_eliminar_ver aún no está en staging: la lectura de verdad no se ha probado.' })
    test.skip(true, 'conta_empresa_eliminar_ver aún no está en staging.')
  }
  const vista = page.locator('[data-prueba="a02-vista"]')
  await expect(vista).toBeVisible({ timeout: 40_000 })
  await expect(vista.getByRole('table', { name: 'Lo que tiene la empresa' })).toContainText('La empresa')
  await expect(page.locator('[data-prueba="a02-por-que"]')).toHaveText(/^(Se puede eliminar|No se puede eliminar)/)
  if ((await vista.getAttribute('data-puede')) === 'no') await expect(page.getByLabel(/escribe su nombre tal cual/)).toHaveCount(0)
  expect(eliminar).toBe(0)
})

test('A02 · simulado: el nombre tal cual enciende «Eliminar»; una empresa tocada dice por qué no', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  let puede = true
  let falla = false
  let pedido: unknown = null
  await page.route('**/rest/v1/rpc/conta_empresa_eliminar_ver', (r) => json(r, {
    id: (r.request().postDataJSON() as { p_company: string }).p_company, nombre: NOMBRE, nif: 'B99101017', activa: false, puede,
    motivos: puede ? [] : ['Tiene 1 asiento hecho en Sumied.'],
    filas: { company: 1, journal_entry: 2, journal_line: 4, company_account: 2 }, total: 9,
  }))
  await page.route('**/rest/v1/rpc/conta_empresa_eliminar', (r) => { if (falla) return json(r, { code: '57014', message: 'canceling statement due to statement timeout' }, 500); pedido = r.request().postDataJSON(); return json(r, { id: 'y', nombre: NOMBRE, filas: {}, total: 9, texto: `${NOMBRE} eliminada: 9 filas de 4 tablas.` }) })
  const lista = await abrir(page)
  const primera = await lista.locator('option').nth(1).getAttribute('value')
  test.skip(!primera, 'La cuenta A no tiene empresas en staging.')
  await lista.selectOption(primera!)
  await expect(page.locator('[data-prueba="a02-por-que"]')).toContainText('Se puede eliminar')
  await expect(page.getByRole('table', { name: 'Lo que tiene la empresa' })).toContainText('Apuntes')
  const boton = page.getByRole('button', { name: 'Eliminar' })
  const casilla = page.getByLabel(/escribe su nombre tal cual/)
  await expect(boton).toBeDisabled()
  const estado = page.locator('[data-prueba="a02-estado"]')
  await expect(estado).toHaveText('Sin eliminar: la empresa sigue en Sumied.')
  await casilla.fill(NOMBRE.toLowerCase())
  await expect(page.locator('[data-prueba="a02-ayuda"]')).toContainText('El nombre no es igual')
  await expect(boton).toBeDisabled()
  await casilla.fill(NOMBRE)
  await expect(boton).toBeEnabled()
  // Primero falla: dice que no se ha eliminado y por qué, y se puede volver a intentar.
  falla = true
  await boton.click()
  await expect(estado).toContainText('No se ha eliminado: la empresa sigue entera.')
  falla = false
  await boton.click()
  await expect(page.locator('[data-prueba="a02-frase"]')).toHaveText(`${NOMBRE} eliminada: 9 filas de 4 tablas.`, { timeout: 30_000 })
  expect(pedido).toEqual({ p_company: primera, p_confirmacion_nombre: NOMBRE })

  puede = false
  await lista.selectOption(primera!)
  await expect(page.locator('[data-prueba="a02-por-que"]')).toContainText('Tiene 1 asiento hecho en Sumied.')
  await expect(page.getByLabel(/escribe su nombre tal cual/)).toHaveCount(0)
})

test('A02 · simulado: un enlace a una empresa de otra cuenta lo dice, sin elegir otra ni enseñar lo que tiene', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_A.email)
  const AJENA = '99999999-0000-4000-8000-0000000000a2'
  await page.route('**/rest/v1/rpc/conta_empresa_eliminar_ver', (r) => json(r, {
    id: AJENA, nombre: NOMBRE, nif: 'B99101017', activa: false, puede: true, motivos: [], filas: { company: 1 }, total: 1,
  }))
  await page.goto(`${RUTA}?empresa=${AJENA}`, { waitUntil: 'load' })
  const aviso = page.locator('[data-prueba="a02-otra-cuenta"]')
  await expect(aviso).toContainText(`«${NOMBRE}» es de otra cuenta, no de la que tienes abierta`, { timeout: 40_000 })
  await expect(page.getByLabel('Empresa', { exact: true })).toHaveValue('')
  await expect(page.locator('[data-prueba="a02-vista"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Eliminar' })).toHaveCount(0)
})
