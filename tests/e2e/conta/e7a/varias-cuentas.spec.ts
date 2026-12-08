// tests/e2e/conta/e7a/varias-cuentas.spec.ts
//
// Arreglo E7a (08/12) · «Selección de empresa» para quien está en varias cuentas. Desde la E7a la ventana enseñaba solo
// la lista de un despacho y no dejaba abrir las empresas de sus otras cuentas (el desplegable de antes sí). Ahora, arriba,
// una pestaña por cuenta («Tus cuentas»), de fábrica la abierta; elegir otra enseña sus empresas y abrir una abre esa
// cuenta entera, como antes. Con la persona inventada de dos cuentas (DOS_EMPRESAS: A y B, semilla
// seed_dm1_dos_empresas_staging.sql). El cambio de cuenta se intercepta (se mira qué cuenta pide abrir y la base no
// cambia): así no pisa a dos-empresas.spec.ts, que cambia de verdad con la misma persona.
// Con una sola cuenta no sale nada nuevo: lo mira dm1/usuarios.spec.ts.

import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, CUENTA_B, DOS_EMPRESAS, entrarComo } from '../sesion'
import { ventanaSeleccion } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

type Cuenta = { account_id: string; nombre: string; activa: boolean; sociedades: { id: string; nombre: string; razon_social: string | null; color: string | null; logo: string | null }[] }
const INVENTADA = { id: '00000000-0000-4000-8000-0000000e7a01', nombre: 'Sociedad de Prueba de la Otra Cuenta', razon_social: 'Sociedad de Prueba de la Otra Cuenta SL', color: null, logo: null }

test('varias cuentas: una pestaña por cuenta, de fábrica la abierta; abrir una empresa de la otra abre esa cuenta', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  // mis_empresas de verdad; si la otra cuenta no tiene empresas en Sumied, se le pone una inventada para poder abrirla.
  let cuentas: Cuenta[] = []
  await page.route('**/rest/v1/rpc/mis_empresas', async (r) => {
    const real = await (await r.fetch()).json() as Cuenta[]
    cuentas = real.map((c) => (!c.activa && c.sociedades.length === 0 ? { ...c, sociedades: [INVENTADA] } : c))
    return json(r, cuentas)
  })
  const pedidas: string[] = []
  await page.route('**/rest/v1/rpc/cambiar_empresa', async (r) => {
    pedidas.push((JSON.parse(r.request().postData() ?? '{}') as { p_account_id: string }).p_account_id)
    return json(r, null)
  })
  await page.route('**/rest/v1/rpc/conta_empresa_abierta', (r) => json(r, null))

  await entrarComo(page, DOS_EMPRESAS.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect.poll(() => cuentas.length, { timeout: 30_000 }).toBe(2)
  const abierta = cuentas.find((c) => c.activa)!
  const otra = cuentas.find((c) => !c.activa)!
  expect([CUENTA_A.id, CUENTA_B.id]).toContain(otra.account_id)

  await page.keyboard.press('Control+e')
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible({ timeout: 30_000 })
  const pestanas = v.locator('[data-prueba="cuenta-seleccion"]')
  await expect(pestanas).toHaveCount(2, { timeout: 30_000 })
  // De fábrica, la cuenta abierta (con su punto) y sus empresas.
  const deLaAbierta = pestanas.filter({ hasText: abierta.nombre })
  await expect(deLaAbierta).toHaveAttribute('aria-pressed', 'true')
  await expect(deLaAbierta.getByLabel('abierta')).toBeVisible()
  for (const s of abierta.sociedades) await expect(v.locator('[data-prueba="fila-empresa"]').filter({ hasText: s.razon_social || s.nombre }).first()).toBeVisible()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `docs/conta/capturas/e7a/varias_cuentas_${info.project.name}.png` })

  // La otra cuenta: sus empresas; abrir una pide abrir esa cuenta y apunta la empresa elegida para ella.
  await pestanas.filter({ hasText: otra.nombre }).click()
  await expect(pestanas.filter({ hasText: otra.nombre })).toHaveAttribute('aria-pressed', 'true')
  const s = otra.sociedades[0]
  const fila = v.locator('[data-prueba="fila-empresa"]').filter({ hasText: s.razon_social || s.nombre }).first()
  await expect(fila).toBeVisible()
  await expect(v.locator('[data-prueba="fila-empresa"]').filter({ hasText: (abierta.sociedades[0]?.razon_social || abierta.sociedades[0]?.nombre) ?? '§' })).toHaveCount(0)
  if (info.project.name === 'movil') await fila.click()
  else await fila.dblclick()
  await expect.poll(() => pedidas, { timeout: 30_000 }).toEqual([otra.account_id])
  await page.waitForLoadState('load')
  expect(await page.evaluate((k) => window.localStorage.getItem(k), `folvy.conta.empresa.${otra.account_id}`)).toBe(s.id)
  // Se deja como estaba: el navegador vuelve a recordar la abierta.
  await page.evaluate(([k, v2]) => window.localStorage.setItem(k, v2), ['andy-app-active-account', abierta.account_id] as const)
  expect(errores).toEqual([])
})
