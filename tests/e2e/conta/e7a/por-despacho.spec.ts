// tests/e2e/conta/e7a/por-despacho.spec.ts
//
// E7a2 (08/12) · «Selección de empresa» por despacho y con 1.000 empresas (Julio: «si hay 1000 clientes no sé cómo se va a
// poder ver»). Con la persona inventada de dos cuentas (DOS_EMPRESAS: A y B, semilla seed_dm1_dos_empresas_staging.sql) y,
// por la red, dos despachos inventados de los que también es:
//   1. Persona con varias cuentas y un despacho con un cliente con cuenta propia: la cuenta B está entera en la lista del
//      despacho uno, así que NO tiene pestaña (se abre desde la lista); salen A, el despacho uno y el despacho dos.
//   2. La pestaña de un despacho que no es la cuenta abierta pide SU lista completa (conta_seleccion_empresas_de con su id)
//      y la enseña con sus códigos, igual que la abierta.
//   3. La lista grande: 1.000 empresas; se pintan solo las que se ven, el contador dice 1.000, buscar por código, nombre o
//      NIF es instantáneo y la que se busca se abre (abre su cuenta: se intercepta, la base no cambia).
//   4. Con más de cinco pestañas, el desplegable «Cuenta» con buscador.
// Las capturas: docs/conta/capturas/e7a2/e7a2_*.png (para la sección Diseño del PR).

import { test, expect, type Page, type Route } from '@playwright/test'
import fs from 'node:fs'
import { DOS_EMPRESAS, entrarComo } from '../sesion'
import { ventanaSeleccion } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/e7a2'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

type Sociedad = { id: string; nombre: string; razon_social: string | null; color: string | null; logo: string | null }
type Cuenta = { account_id: string; nombre: string; slug: string | null; logo: string | null; rol: string; solo_sumied: boolean; activa: boolean; sociedades: Sociedad[] }

const UNO = '00000000-0000-4000-8000-0000000e7a21'
const DOS = '00000000-0000-4000-8000-0000000e7a22'
const despachoInventado = (id: string, nombre: string, n: number): Cuenta => ({
  account_id: id, nombre, slug: null, logo: null, rol: 'admin', solo_sumied: true, activa: false,
  sociedades: [{ id: `${id.slice(0, -2)}99`, nombre, razon_social: `${nombre} SL`, color: null, logo: null }].slice(0, n),
})
const PALABRAS = ['PANADERÍA', 'ASADOR', 'EVENTOS', 'ACADEMIA', 'TALLERES', 'REFORMAS', 'CLÍNICA', 'ÓPTICA', 'TRANSPORTES', 'FRUTAS']
const PUEBLOS = [['MADRID', 'MADRID'], ['GETAFE', 'MADRID'], ['TOLEDO', 'TOLEDO'], ['ÁVILA', 'ÁVILA']]

function fila(k: number, o: Record<string, unknown> = {}) {
  return {
    registro: `00000000-0000-4000-8000-1e7a2${String(k).padStart(7, '0')}`, codigo: String(1001 + k), origen: 'erp10', empresa: null,
    cuenta: null, cuenta_nombre: null, nombre: `${PALABRAS[k % PALABRAS.length]} DE PRUEBA ${k} SL`, comercial: null,
    nif: `B${String(k).padStart(8, '0')}`, poblacion: PUEBLOS[k % PUEBLOS.length][0], provincia: PUEBLOS[k % PUEBLOS.length][1],
    activa: true, puede_abrir: false, contabilidad_desde: null, ejercicio_abierto: null, responsable: null, responsable_nombre: null,
    fijada: false, abierta_en: null, ultima_en: null, ultima_quien: null, ...o,
  }
}

/** mis_empresas de verdad (A y B) más los dos despachos; conta_seleccion_empresas_de, inventada por despacho. */
async function preparar(page: Page, extra: Cuenta[] = []) {
  const estado = { cuentas: [] as Cuenta[], pedidas: [] as (string | null)[], abrir: [] as string[] }
  await page.route('**/rest/v1/rpc/mis_empresas', async (r) => {
    // Si la otra cuenta no tiene empresas en Sumied, se le pone una inventada (es el cliente con cuenta propia).
    const real = (await (await r.fetch()).json() as Cuenta[]).map((c) => (!c.activa && c.sociedades.length === 0
      ? { ...c, sociedades: [{ id: '00000000-0000-4000-8000-0000000e7a29', nombre: 'Cliente de Prueba Con Cuenta', razon_social: 'Cliente de Prueba Con Cuenta SL', color: null, logo: null }] }
      : c))
    estado.cuentas = [...real, despachoInventado(UNO, 'Despacho de Prueba Uno', 1), despachoInventado(DOS, 'Despacho de Prueba Dos', 1), ...extra]
    return json(r, estado.cuentas)
  })
  await page.route('**/rest/v1/rpc/conta_seleccion_empresas_de', async (r) => {
    const p = (JSON.parse(r.request().postData() ?? '{}') as { p_despacho: string | null }).p_despacho ?? null
    estado.pedidas.push(p)
    await expect.poll(() => estado.cuentas.length, { timeout: 30_000 }).toBeGreaterThan(1)
    const b = estado.cuentas.find((c) => !c.activa && c.sociedades.length > 0 && ![UNO, DOS].includes(c.account_id))!
    const s = b.sociedades[0]
    const despachos = [{ id: UNO, nombre: 'Despacho de Prueba Uno', activas: 1000 }, { id: DOS, nombre: 'Despacho de Prueba Dos', activas: 3 }]
    // B, el cliente con su propia cuenta: todas sus empresas en la lista del despacho uno.
    const comun = { despachos, cuentas_en_despacho: [{ cuenta: b.account_id, despacho: UNO }] }
    if (p === DOS) {
      return json(r, { ...comun, despacho: { id: DOS, nombre: 'Despacho de Prueba Dos', logo: null, empresas_de: 'erp10', administrador: false },
        empresas: [0, 1, 2].map((k) => fila(k, { codigo: String(7001 + k), nombre: `CLIENTE DOS DE PRUEBA ${k} SL` })) })
    }
    // Sin despacho pedido, la de la base: el despacho uno con sus 1.000 (una, la empresa de B: se abre).
    const empresas = Array.from({ length: 1000 }, (_, k) => (k === 499
      ? fila(k, { empresa: s.id, cuenta: b.account_id, cuenta_nombre: b.nombre, nombre: (s.razon_social || s.nombre).toUpperCase(), puede_abrir: true, origen: 'sumied' })
      : fila(k)))
    return json(r, { ...comun, despacho: { id: UNO, nombre: 'Despacho de Prueba Uno', logo: null, empresas_de: 'erp10', administrador: true }, empresas })
  })
  await page.route('**/rest/v1/rpc/conta_despacho_responsables', (r) => json(r, []))
  await page.route('**/rest/v1/rpc/conta_empresa_abierta', (r) => json(r, null))
  await page.route('**/rest/v1/rpc/cambiar_empresa', async (r) => {
    estado.abrir.push((JSON.parse(r.request().postData() ?? '{}') as { p_account_id: string }).p_account_id)
    return json(r, null)
  })
  return estado
}

test('E7a2 · cada despacho con su lista completa; el cliente con cuenta propia, dentro; 1.000 empresas que se buscan al momento', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La ventana de ordenador; el móvil, en la de varias cuentas')
  test.setTimeout(180_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  const estado = await preparar(page)
  await entrarComo(page, DOS_EMPRESAS.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect.poll(() => estado.cuentas.length, { timeout: 30_000 }).toBe(4)
  const abierta = estado.cuentas.find((c) => c.activa)!
  const cliente = estado.cuentas.find((c) => !c.activa && ![UNO, DOS].includes(c.account_id))!

  await page.keyboard.press('Control+e')
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible({ timeout: 30_000 })
  // 1 · Pestañas: la abierta y los dos despachos; el cliente con cuenta propia, no (cuelga del despacho uno).
  const pestanas = v.locator('[data-prueba="cuenta-seleccion"]')
  await expect(pestanas).toHaveCount(3, { timeout: 30_000 })
  await expect(pestanas.filter({ hasText: cliente.nombre })).toHaveCount(0)
  await expect(pestanas.filter({ hasText: abierta.nombre })).toHaveAttribute('aria-pressed', 'true')
  await expect(pestanas.filter({ hasText: 'Despacho de Prueba Uno' })).toContainText('1000')
  await expect(pestanas.filter({ hasText: 'Despacho de Prueba Uno' }).getByLabel('despacho')).toBeVisible()

  // 3 · La lista grande: el despacho uno (la de la base), con sus 1.000; solo se pintan las que se ven.
  await pestanas.filter({ hasText: 'Despacho de Prueba Uno' }).click()
  const filas = v.locator('[data-prueba="fila-empresa"]')
  await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText('1000 empresas activas', { timeout: 30_000 })
  await expect(v.locator('table.e7-se')).toHaveAttribute('data-virtual', 'si')
  expect(await filas.count()).toBeLessThan(100)
  await expect(v.locator('.e7-wt')).toContainText('Despacho de Prueba Uno')
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/e7a2_1_despacho_1000_${info.project.name}.png` })
  // Rueda hasta abajo: la última existe y se pinta.
  await v.locator('.e7-selw').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(filas.filter({ hasText: 'DE PRUEBA 999 SL' })).toBeVisible()
  await page.screenshot({ path: `${DIR}/e7a2_2_rodando_al_final_${info.project.name}.png` })

  // Buscar, letra a letra: por código, por NIF y por nombre sin acentos. Cada tecla, al momento.
  const busca = v.getByRole('searchbox', { name: /Buscar empresa/ })
  const t0 = Date.now()
  await busca.pressSequentially('1500', { delay: 0 })
  await expect(filas).toHaveCount(1)
  const msCodigo = Date.now() - t0
  await expect(filas.first()).toContainText('1500')
  await busca.fill('')
  await busca.pressSequentially('B00000123', { delay: 0 })
  await expect(filas).toHaveCount(1)
  await busca.fill('')
  const t1 = Date.now()
  await busca.pressSequentially('clinica de prueba 6', { delay: 0 })
  await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(/^\d+ de 1000 empresas$/)
  const msNombre = Date.now() - t1
  console.info(`[E7a2] 1.000 empresas: «1500» en ${msCodigo} ms y «clinica de prueba 6» (19 teclas) en ${msNombre} ms, con la red y la pantalla`)
  expect(msNombre).toBeLessThan(5_000)
  await page.screenshot({ path: `${DIR}/e7a2_3_buscando_${info.project.name}.png` })

  // La empresa del cliente con cuenta propia, desde la lista del despacho: abrirla abre su cuenta.
  const s = cliente.sociedades[0]
  await busca.fill((s.razon_social || s.nombre).slice(0, 12))
  const suya = filas.filter({ hasText: (s.razon_social || s.nombre).toUpperCase() }).first()
  await expect(suya).toBeVisible()
  await suya.dblclick()
  await expect.poll(() => estado.abrir, { timeout: 30_000 }).toEqual([cliente.account_id])
  await page.waitForLoadState('load')
  await page.evaluate(([k, x]) => window.localStorage.setItem(k, x), ['andy-app-active-account', abierta.account_id] as const)
  expect(errores).toEqual([])
})

test('E7a2 · la pestaña de otro despacho pide su lista; con más de cinco, el desplegable «Cuenta»', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La ventana de ordenador')
  test.setTimeout(150_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1366, height: 768 })
  const extra = [1, 2, 3].map((k) => ({ ...despachoInventado(`00000000-0000-4000-8000-0000000e7a3${k}`, `Restaurante de Prueba ${k}`, 1), solo_sumied: false }))
  const estado = await preparar(page, extra)
  await entrarComo(page, DOS_EMPRESAS.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect.poll(() => estado.cuentas.length, { timeout: 30_000 }).toBe(7)
  await page.keyboard.press('Control+e')
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible({ timeout: 30_000 })
  // 6 pestañas (7 cuentas, una cuelga): el desplegable «Cuenta», con buscador.
  const boton = v.locator('[data-prueba="desplegable-cuenta"]')
  await expect(boton).toBeVisible({ timeout: 30_000 })
  await expect(boton).toContainText('6 cuentas')
  await boton.click()
  await expect(v.getByRole('listbox', { name: 'Tus cuentas' }).getByRole('option')).toHaveCount(6)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/e7a2_4_desplegable_cuenta_${info.project.name}.png` })
  await v.getByRole('searchbox', { name: 'Buscar cuenta' }).fill('prueba dos')
  await expect(v.getByRole('listbox', { name: 'Tus cuentas' }).getByRole('option')).toHaveCount(1)
  // 2 · Intro elige el despacho dos (no es la base): pide SU lista y la enseña con sus códigos.
  await page.keyboard.press('Enter')
  await expect(boton).toContainText('Despacho de Prueba Dos')
  await expect.poll(() => estado.pedidas, { timeout: 30_000 }).toContain(DOS)
  await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText('3 empresas activas', { timeout: 30_000 })
  await expect(v.locator('[data-prueba="fila-empresa"]').filter({ hasText: '7002' })).toContainText('CLIENTE DOS DE PRUEBA 1 SL')
  await expect(v.locator('.e7-wt')).toContainText('Despacho de Prueba Dos')
  // Esc en el desplegable no cierra la ventana.
  await boton.click()
  await page.keyboard.press('Escape')
  await expect(v).toBeVisible()
  await expect(v.getByRole('listbox', { name: 'Tus cuentas' })).toHaveCount(0)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/e7a2_5_otro_despacho_${info.project.name}.png` })
  await page.keyboard.press('Escape')
  await expect(v).toHaveCount(0)
  expect(errores).toEqual([])
})
