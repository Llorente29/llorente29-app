/// <reference lib="dom" />
// tests/e2e/conta/alt1b/alta.spec.ts
//
// ALT1b · Laboral › Dar de alta. La sesión, el marco, la cuenta y la pantalla son staging y el código de verdad. Lo que guarda
// lab_alta_guardar (ALT1a, con su prueba en supabase/staging/sql) se contesta con datos inventados (T11) y se mira QUÉ manda la
// pantalla: nada se escribe en ninguna base. Tres altas: una mínima, una entera y un reingreso (una baja que vuelve a su misma ficha).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/alt1b'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const EMP = '5a5a5a5a-0000-4000-8000-000000000001'

interface Pedido { p_datos: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any

async function preparar(page: Page, respuestas: unknown[]): Promise<Pedido[]> {
  const pedidos: Pedido[] = []
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: true, clientes: 1, puede_gestionar: true, puede_marcar: false }))
  await page.route(/\/rest\/v1\/lab_catalogo\?/, (r) => json(r, [
    { catalogo: 'contrato', codigo: '100', calle: 'Indefinido', oficial: 'INDEFINIDO TIEMPO COMPLETO – ORDINARIO', vigente: true },
    { catalogo: 'contrato', codigo: '402', calle: 'Eventual', oficial: 'DURACIÓN DETERMINADA TIEMPO COMPLETO – EVENTUAL POR CIRCUNSTANCIAS DE LA PRODUCCIÓN', vigente: true },
    { catalogo: 'ocupacion', codigo: '5110', calle: 'Camareros inventados', oficial: 'Camareros inventados', vigente: true },
    { catalogo: 'grupo_cotizacion', codigo: '5', calle: 'Oficiales de tercera', oficial: 'Oficiales de tercera', vigente: true },
  ]))
  await page.route(/\/rest\/v1\/lab_convenio\?/, (r) => json(r, [{ codigo: 'HOST', nombre: 'Convenio inventado', horas_dia: 8 }]))
  // Su tabla, sin categorías: la vista llega a staging con la tanda.
  await page.route(/\/rest\/v1\/lab_convenio_vigente\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/employees\?.*dni=/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/lab_alta_guardar/, (r) => {
    pedidos.push(r.request().postDataJSON() as Pedido)
    return json(r, respuestas[Math.min(pedidos.length - 1, respuestas.length - 1)])
  })
  return pedidos
}

async function abrir(page: Page, movil: boolean) {
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-ir-laboralAlta"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/alta/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="laboral-alta"]')).toBeVisible({ timeout: 30_000 })
}

async function elegirEmpresa(page: Page) {
  const sel = page.locator('[data-prueba="alta-empresa"]')
  const opciones = await sel.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
  expect(opciones.length, 'la cuenta de prueba no tiene ninguna empresa').toBeGreaterThan(0)
  await sel.selectOption(opciones[0])
  return opciones[0]
}

const ok = (extra: Record<string, unknown> = {}) => ({
  ok: true, employee_id: EMP, contrato_id: EMP, numero: '1', reingreso: false, avisos: [],
  falta: { seguridad_social: [{ campo: 'naf', nombre: 'Número de afiliación' }, { campo: 'cno', nombre: 'Ocupación' }], sepe: [], nomina: [], irpf: [], pago: [], total: 2 }, ...extra,
})

test('ALT1b · una alta mínima: dice lo que falta y no manda nada de más', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const pedidos = await preparar(page, [ok()])
  await abrir(page, movil)
  await elegirEmpresa(page)
  const resumen = page.locator('[data-prueba="alta-resumen"]')
  const movilBarra = movil ? 'alta-guardar-movil' : 'alta-guardar'
  // Sin nada, no se manda: dice qué falta
  await page.locator(`[data-prueba="${movilBarra}"]`).click()
  await expect(page.locator('[data-prueba="alta-error"]')).toContainText('falta el nombre', { timeout: 15_000 })
  expect(pedidos).toHaveLength(0)
  await page.locator('[data-prueba="alta-nombre"]').fill('Persona Inventada')
  await page.locator('[data-prueba="alta-nif"]').fill('12345678Z')
  await page.locator('[data-prueba="alta-alta"]').fill('01/02/2027')
  await page.locator('[data-prueba="alta-jornada-completa"]').click()
  await expect(resumen).toContainText('Persona Inventada')
  await expect(resumen).toContainText('clave 100')
  await expect(page.locator('.lab-banda h1')).toContainText('Persona empieza el 1 de febrero')
  await expect(resumen).toContainText('Sumied aún no lo comunica a la Seguridad Social ni al SEPE')
  await expect(resumen).toContainText('No cambia la cuota')
  // Lo que se usa poco va plegado y sin rellenar
  if (await page.locator('[data-prueba="alta-naf"]').count() === 0) await page.locator('[data-prueba="alta-bloque-datos"]').click()
  await expect(page.locator('[data-prueba="alta-mas-nombre"]')).toBeVisible()
  await expect(page.locator('[data-prueba="alta-apellido1"]')).toBeHidden()
  await page.screenshot({ path: `${DIR}/minima-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="alta-guardar"]').click()
  const hecha = page.locator('[data-prueba="alta-hecha"]')
  await expect(hecha).toContainText('Persona Inventada', { timeout: 30_000 })
  await expect(hecha).toContainText('Falta para la Seguridad Social: número de afiliación, ocupación')
  await expect(hecha).toContainText('Faltan 2 datos')
  expect(pedidos).toHaveLength(1)
  const d = pedidos[0].p_datos
  expect(d.contrato).toEqual({ clave: '100', fecha_alta: '2027-02-01' })
  expect(d.condicion).toEqual({ jornada: 'completa' })
  expect(d).not.toHaveProperty('salario')
  await page.screenshot({ path: `${DIR}/hecha-${info.project.name}.png`, fullPage: true })
  // Otra alta en la misma empresa: formulario limpio
  await page.locator('[data-prueba="alta-otra"]').click()
  await expect(page.locator('[data-prueba="alta-nombre"]')).toHaveValue('')
  await page.screenshot({ path: `${DIR}/vacia-${info.project.name}.png`, fullPage: true })
  expect(errores, 'errores de la página').toEqual([])
})

test('ALT1b · una alta entera: contrato temporal previsible, pagas y salario', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  test.setTimeout(150_000)
  const pedidos = await preparar(page, [ok({ avisos: [{ codigo: 'previsible_90_dias', texto: 'Un temporal previsible (campaña) no puede pasar de 90 días al año, y este dura 100.' }] })])
  await abrir(page, movil)
  const empresa = await elegirEmpresa(page)
  await page.locator('[data-prueba="alta-nombre"]').fill('Persona Entera Inventada')
  await page.locator('[data-prueba="alta-nif"]').fill('X1234567L')
  await page.locator('[data-prueba="alta-tipo-temporal"]').click()
  await page.locator('[data-prueba="alta-jornada-completa"]').click()
  await page.locator('[data-prueba="alta-motivo"]').selectOption('previsible')
  await page.locator('[data-prueba="alta-alta"]').fill('01/02/2027')
  await page.locator('[data-prueba="alta-fin"]').fill('11/05/2027')
  if (await page.locator('[data-prueba="alta-convenio"]').count() === 0) await page.locator('[data-prueba="alta-bloque-puesto"]').click()
  await page.locator('[data-prueba="alta-convenio"]').selectOption('HOST')
  await page.locator('[data-prueba="alta-salario"]').fill('1.200,00')
  await page.locator('[data-prueba="alta-pagas"]').selectOption('14')
  await page.locator('[data-prueba="alta-prorrateadas"]').selectOption('no')
  // ALT1c · dos datos de los plegados, que antes no se guardaban
  if (await page.locator('[data-prueba="alta-mas-nombre"]').count() === 0) await page.locator('[data-prueba="alta-bloque-datos"]').click()
  await page.locator('[data-prueba="alta-mas-nombre"] summary').click()
  await page.locator('[data-prueba="alta-apellido1"]').fill('Inventada')
  if (await page.locator('[data-prueba="alta-mas-cotizacion"]').count() === 0) await page.locator('[data-prueba="alta-bloque-contrato"]').click()
  await page.locator('[data-prueba="alta-mas-cotizacion"] summary').click()
  await page.locator('[data-prueba="alta-pluriempleo"]').selectOption('si')
  const resumen = page.locator('[data-prueba="alta-resumen"]')
  await expect(resumen.locator('[data-prueba="alta-resumen-salario"]')).toContainText('1.200,00 €')
  await expect(resumen.locator('[data-prueba="alta-resumen-salario"]')).toContainText('al mes · 14 pagas · 16.800,00 € al año')
  await page.screenshot({ path: `${DIR}/entera-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="alta-guardar"]').click()
  const hecha = page.locator('[data-prueba="alta-hecha"]')
  await expect(hecha.locator('[data-prueba="alta-avisos"]')).toContainText('90 días al año', { timeout: 30_000 })
  await expect(hecha).toContainText('no se han contrastado con el BOE')
  const d = pedidos[0].p_datos
  expect(d.empresa).toBe(empresa)
  expect(d.contrato).toEqual({ clave: '402', fecha_alta: '2027-02-01', fecha_fin: '2027-05-11', motivo_temporal: 'previsible' })
  expect(d.condicion).toMatchObject({ jornada: 'completa', convenio_codigo: 'HOST', pagas: 14, pagas_prorrateadas: false })
  expect(d.salario).toEqual({ importe: 1200, periodicidad: 'mes' })
  expect(d.apellido1).toBe('Inventada')
  expect(d.condicion.pluriempleo).toBe(true)
})

test('ALT1b · un reingreso: se pregunta y se abre contrato nuevo en la misma ficha', async ({ page }, info) => {
  const movil = info.project.name === 'movil'
  test.setTimeout(150_000)
  const pedidos = await preparar(page, [
    { ok: false, reingreso_posible: true, employee_id: EMP, nombre: 'Persona Inventada', fecha_baja: '2026-11-30', mensaje: 'Persona Inventada está de baja en esta empresa. Se puede abrir un contrato nuevo en su misma ficha.' },
    ok({ reingreso: true, numero: '2' }),
  ])
  await abrir(page, movil)
  await elegirEmpresa(page)
  await page.locator('[data-prueba="alta-nombre"]').fill('Persona Inventada')
  await page.locator('[data-prueba="alta-nif"]').fill('12345678Z')
  await page.locator('[data-prueba="alta-alta"]').fill('01/02/2027')
  await page.locator('[data-prueba="alta-jornada-completa"]').click()
  await page.locator('[data-prueba="alta-guardar"]').click()
  await expect(page.locator('[data-prueba="alta-reingreso"]')).toBeVisible({ timeout: 30_000 })
  expect(pedidos[0].p_datos.reingreso).toBeUndefined()
  await page.screenshot({ path: `${DIR}/reingreso-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="alta-reingreso"]').click()
  await expect(page.locator('[data-prueba="alta-hecha"]')).toContainText('Contrato 2 abierto en su misma ficha', { timeout: 30_000 })
  expect(pedidos).toHaveLength(2)
  expect(pedidos[1].p_datos.reingreso).toBe(true)
})
