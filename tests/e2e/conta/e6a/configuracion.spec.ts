/// <reference lib="dom" />
// tests/e2e/conta/e6a/configuracion.spec.ts
//
// E6 · Administración › Configuración con el menú a la izquierda (maqueta E6, estado 1), contra staging, con el
// administrador de la cuenta D (la asesoría de prueba):
//   1. Con lo de staging: el menú (Despacho, Mi usuario, Puesta en marcha), «Datos e imagen» abierto con los datos de la
//      cuenta, los apartados que aún no están apagados con «Aún no está en Sumied», y «Modelos y depósito» con el
//      presentador. No se guarda nada.
//   2. Simulado (la función de la base, respondida aquí): cambiar el pie enciende «Guardar»; F2 manda los datos y la
//      imagen y sale la frase de la base; Esc deshace.
//   3. Simulado: quien no es su administrador lo ve todo sin poder cambiarlo.
// Lo que hace la base (cada dato que no vale, la empresa de otra cuenta, el logotipo de otra carpeta, quién puede) lo
// prueba supabase/staging/sql/20261215_a_configuracion_despacho_prueba.sql.

import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_D, entrarComo } from '../sesion'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const RUTA = '/conta/administracion/configuracion'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const ESCRIBEN = ['conta_despacho_datos_poner', 'conta_despacho_logo_poner', 'conta_despacho_direccion_poner']

async function abrir(page: Page) {
  await page.goto(RUTA, { waitUntil: 'load' })
  const menu = page.getByRole('navigation', { name: 'Apartados de la configuración' })
  await expect(menu).toBeVisible({ timeout: 40_000 })
  // Leída la cuenta: el nombre comercial ya tiene lo de la base.
  await expect(page.getByRole('textbox', { name: 'Nombre comercial' })).not.toHaveValue('', { timeout: 40_000 })
  return menu
}

test('E6 · con lo de staging: el menú, «Datos e imagen» con los datos de la cuenta y «Modelos y depósito» (no se guarda nada)', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_D.email)
  let escrituras = 0
  for (const f of ESCRIBEN) await page.route(`**/rest/v1/rpc/${f}`, (r) => { escrituras++; return r.abort() })
  const menu = await abrir(page)

  for (const g of ['Despacho', 'Mi usuario', 'Puesta en marcha']) await expect(menu.getByRole('group', { name: g })).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Datos e imagen' })).toHaveAttribute('aria-current', 'page')
  for (const n of ['Certificados digitales', 'Lo que se contabiliza solo', 'Valores para las empresas', 'Agenda', 'Correo y firma', 'Avisos', 'Pantalla y favoritos', 'Asistente']) {
    const b = menu.getByRole('button', { name: n })
    await expect(b).toBeDisabled()
    await expect(b).toHaveAttribute('title', 'Aún no está en Sumied')
  }

  await expect(page.getByRole('heading', { name: /Datos e imagen del despacho/ })).toBeVisible()
  for (const n of ['Razón social', 'NIF', 'Dirección de Sumied', 'Correo de contacto', 'Teléfono', 'Texto al pie']) await expect(page.getByRole('textbox', { name: n })).toBeVisible()
  await expect(page.getByLabel('Empresa del despacho', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Cómo sale un listado' })).toContainText('Balance de sumas y saldos')
  await expect(page.getByRole('checkbox', { name: 'Fecha en los listados' })).toBeVisible()
  // «Guardar» empieza apagado salvo que se propongan el correo o el teléfono de cobro (contacto vacío, Julio 08/12).
  const propuestos = await page.locator('.acg [data-viene="propuesto"]').count()
  if (propuestos === 0) await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  else await expect(page.getByRole('button', { name: 'Guardar' })).toBeEnabled()

  await menu.getByRole('button', { name: 'Modelos y depósito' }).click()
  await expect(page.getByRole('region', { name: 'Presentador del depósito de cuentas' })).toBeVisible()
  await expect(page.getByLabel('NIF del presentador')).toBeVisible()
  expect(escrituras).toBe(0)
})

test('E6 · simulado: cambiar el pie enciende «Guardar»; F2 manda los datos y la imagen; Esc deshace', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_D.email)
  await page.route('**/rest/v1/rpc/current_user_es_admin_de', (r) => json(r, true))
  let pedido: { p_account?: string; p_datos?: Record<string, unknown> } | null = null
  await page.route('**/rest/v1/rpc/conta_despacho_datos_poner', (r) => { pedido = r.request().postDataJSON(); return json(r, { texto: 'Guardados los datos y la imagen del despacho.' }) })
  await page.route('**/rest/v1/rpc/conta_despacho_direccion_poner', (r) => r.abort())
  await abrir(page)

  const pie = page.getByRole('textbox', { name: 'Texto al pie' })
  const antes = await pie.inputValue()
  const guardar = page.getByRole('button', { name: 'Guardar' })
  await pie.fill('Pie de prueba E6')
  await expect(guardar).toBeEnabled()
  await expect(page.getByRole('img', { name: 'Cómo sale un listado' })).toContainText('Pie: Pie de prueba E6')

  await page.getByRole('button', { name: 'Deshacer los cambios' }).click()
  await expect(pie).toHaveValue(antes)
  await expect(page.getByRole('button', { name: 'Deshacer los cambios' })).toBeDisabled()

  await pie.fill('Pie de prueba E6')
  await page.getByRole('checkbox', { name: 'Usuario' }).check()
  await pie.press('F2')
  await expect(page.getByRole('toolbar', { name: 'Configuración' }).getByRole('status')).toHaveText(/Guardados los datos y la imagen del despacho\./, { timeout: 30_000 })
  expect(pedido).not.toBeNull()
  expect(pedido!.p_account).toBe(CUENTA_D.id)
  expect(pedido!.p_datos).toMatchObject({ pie: 'Pie de prueba E6', listado_usuario: true })
})

test('E6 · simulado: quien no es su administrador lo ve todo sin poder cambiarlo', async ({ page }) => {
  test.setTimeout(120_000)
  await entrarComo(page, CUENTA_D.email)
  await page.route('**/rest/v1/rpc/current_user_es_admin_de', (r) => json(r, false))
  let escrituras = 0
  for (const f of ESCRIBEN) await page.route(`**/rest/v1/rpc/${f}`, (r) => { escrituras++; return r.abort() })
  await abrir(page)
  await expect(page.getByText('Los datos del despacho los cambia su administrador.')).toBeVisible()
  for (const n of ['Nombre comercial', 'Razón social', 'Dirección de Sumied', 'Texto al pie']) await expect(page.getByRole('textbox', { name: n })).not.toBeEditable()
  await expect(page.getByRole('button', { name: 'Sacar del logotipo' })).toBeDisabled()
  await expect(page.getByRole('checkbox', { name: 'Hora' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  expect(escrituras).toBe(0)
})
