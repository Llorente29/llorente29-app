/// <reference lib="dom" />
// tests/e2e/conta/nom2d/nominas.spec.ts
//
// NOM2d · Laboral › Nóminas: el mes, el recibo y confirmar. La sesión, el marco y la pantalla son staging y el código de
// verdad. Lo que devuelven las funciones de nóminas (con su prueba en supabase/staging/sql) se contesta con datos inventados
// (T11): nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/nom2d'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const id = (n: number) => `9d9d9d9d-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`

const fila = (n: number, nombre: string, extra: Record<string, unknown> = {}) => ({
  recibo_id: id(10 + n), employee_id: id(n), contrato_id: id(30 + n), nombre, contrato: '1', cambios: [], calculado: true, provisional: true, motivos: [], avisos: [],
  dias: 30, devengado: 1500, ss_trabajador: 97.5, irpf: 180, otros: 0, liquido: 1222.5, ss_empresa: 480, pago_delegado: 0, coste: 1980, ...extra,
})
const SIN = fila(3, 'Kevin Inventado', { recibo_id: null, calculado: null, motivos: ['Falta que alguien confirme su sueldo.'], devengado: null, ss_trabajador: null, irpf: null, otros: null, liquido: null, ss_empresa: null, pago_delegado: null, coste: null })
const MES = {
  estado: 'borrador', oficial: false, sin_empresa: 1, puede_modificar: true, recibos: 3, personas: 3, calculados: 2, sin_calcular: 1, por_calcular: 0, cambiados: 0,
  provisionales: 2, calculado_at: '2026-12-27T10:00:00Z',
  totales: { devengado: 3000, ss_trabajador: 195, irpf: 360, otros: 0, liquido: 2445, ss_empresa: 960, pago_delegado: 0, coste: 3960 },
  filas: [fila(1, 'Paula Inventada'), fila(2, 'Nadia Inventada'), SIN],
  anterior: { anio: 2026, mes: 11, personas: [{ employee_id: id(1), devengado: 1500, ss_trabajador: 97.5, irpf: 150, otros: 0, liquido: 1252.5, retencion: 10, lineas: [] }] },
}
const CONFIRMAR = {
  puede_modificar: true, actividades: [],
  personas: [{
    employee_id: id(3), contrato_id: id(33), nombre: 'Kevin Inventado', contrato: '1', desde: '2026-12-01', hasta: '2026-12-31',
    condicion: { puesto: 'Cocina', jornada: 'completa', coef_parcial: null, cuenta_cotizacion: '00000000000' },
    retencion: { cegid: '2', pedida: null, confirmada: null, minimo: null, maximo: null }, falta_base: false,
    conceptos: [{ id: id(40), codigo: 'salario_base', nombre: 'Salario base', importe: 1480, periodicidad: 'mes', origen: 'cegid', copiado: true, toca: true, desde: '2026-12-01', hasta: '2026-12-31' }],
  }],
}
const LINEA = { orden: 1, codigo: 'salario_base', nombre: 'Salario base', clase: 'devengo', importe: 1500, explicacion: 'Su sueldo de un mes entero.' }
const CUOTA = { orden: 1, contingencia: 'comunes', paga: 'trabajador', base: 1500, tipo_pct: 4.7, importe: 97.5, explicacion: 'Sobre 1.500,00 €.' }
const RECIBO = {
  id: id(11), employee_id: id(1), calculado: true, motivos: [], avisos: ['No está su modelo 145: la retención se calcula como manda la ley en ese caso, situación 3 y sin hijos.'], provisional: true, dias: 30,
  devengado: 1500, base_comunes: 1500, base_accidentes: 1500, base_irpf: 1500, ss_trabajador: 97.5, irpf: 180, especie: 0, descuentos: 0, liquido: 1222.5, ss_empresa: 480, pago_delegado: 0, coste: 1980,
  detalle: { retencion: [{ tipo: 1200, cuenta: '1.500,00 € al 12 %' }] },
  entrada: { ficha: { nombre: 'Paula Inventada' }, contrato: { numero: '1', clave: '100', fecha_alta: '2026-01-07' }, condiciones: [{ grupo_cotizacion: '8', puesto: 'Camarera', cuenta_cotizacion: '00000000000' }] },
}

async function abrir(page: Page, movil: boolean) {
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/nom_mes_ver/, (r) => json(r, MES))
  await page.route(/\/rest\/v1\/rpc\/nom_confirmar_ver/, (r) => json(r, CONFIRMAR))
  const tabla = (filas: unknown[]) => (r: Route) => json(r, (r.request().headers().accept ?? '').includes('pgrst.object') ? filas[0] : filas)
  await page.route(/\/rest\/v1\/nom_recibo\?/, tabla([RECIBO]))
  await page.route(/\/rest\/v1\/nom_linea\?/, tabla([{ ...LINEA, recibo_id: id(11) }]))
  await page.route(/\/rest\/v1\/nom_cuota\?/, tabla([CUOTA]))
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (movil) await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-panel-personal"]').getByRole('button', { name: 'Nóminas', exact: true }).click()
  await page.locator('[data-prueba="menu-ir-nominas"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/nominas/, { timeout: 30_000 })
  await expect(page.locator('[data-prueba="nom-liquido"]')).toBeVisible({ timeout: 40_000 })
}

test('NOM2d · el mes y el recibo: una cifra con su desglose', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const movil = info.project.name === 'movil'
  await abrir(page, movil)
  await expect(page.locator('[data-prueba="nom-prueba"]')).toContainText('Cálculo de prueba')
  await expect(page.locator('[data-prueba="nom-liquido"]')).toContainText('2.445,00')
  await expect(page.locator('[data-prueba="nom-sin-calcular"]')).toContainText('Kevin Inventado')
  await expect(page.locator('[data-prueba="laboral-nominas"] [data-fila]')).toHaveCount(2)
  await page.screenshot({ path: `${DIR}/mes-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="laboral-nominas"] [data-fila]').first().click()
  await expect(page.locator('[data-prueba="laboral-recibo"]')).toContainText('Cobra 1.222,50', { timeout: 30_000 })
  await page.locator('.lab-nom-renglones button', { hasText: 'Salario base' }).click()
  await expect(page.locator('.lab-nom-renglones p')).toContainText('Su sueldo de un mes entero.')
  await page.screenshot({ path: `${DIR}/recibo-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="nom-volver"]').click()
  await expect(page.locator('[data-prueba="laboral-nominas"]')).toBeVisible()
  expect(errores, 'errores de la página').toEqual([])
})

test('NOM2d · confirmar el sueldo: la retención la calcula Sumied', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const mandado: Record<string, unknown>[] = []
  await page.route(/\/rest\/v1\/rpc\/nom_confirmar(\?|$)/, (r) => { mandado.push(r.request().postDataJSON()); return json(r, { ok: true, confirmadas: 1 }) })
  await page.route(/\/functions\/v1\/conta-nomina-calcular/, (r) => (r.request().method() === 'OPTIONS' ? r.continue() : json(r, { calculados: 3, sin_calcular: 0 })))
  await abrir(page, info.project.name === 'movil')
  await page.locator('[data-prueba="nom-ir-confirmar"]').first().click()
  await expect(page.locator('[data-prueba="nom-pendientes"]')).toContainText('2 datos por confirmar', { timeout: 30_000 })
  await page.screenshot({ path: `${DIR}/confirmar-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="nom-esta-bien"]').click()
  await expect(page.locator('[data-prueba="nom-dicho"]')).toContainText('Confirmado: Kevin Inventado', { timeout: 20_000 })
  expect(mandado[0]?.p_personas).toEqual([{ employee_id: id(3), contrato_id: id(33), sueldo: [{ id: id(40), desde: '2026-12-01', importe: '1480' }] }])
})

test('ASP6b · cómo va el mes y resumen: las mismas cifras que el mes', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await abrir(page, info.project.name === 'movil')
  await page.goto('/conta/laboral/nominas-va?mes=2026-12', { timeout: 30_000 })
  const va = page.locator('[data-prueba="laboral-nominas-va"]')
  await expect(va).toContainText('= 1 sin calcular + 2 calculadas', { timeout: 40_000 })
  await expect(va.locator('[data-fila]')).toHaveCount(3)
  await page.screenshot({ path: `${DIR}/como-va-${info.project.name}.png`, fullPage: true })
  await page.goto('/conta/laboral/nominas-resumen?mes=2026-12', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="nom-res-liquido"]')).toContainText('2.445,00', { timeout: 40_000 })
  await expect(page.locator('[data-prueba="nom-res-fuera"]')).toContainText('1 nómina sin calcular')
  await expect(page.locator('[data-prueba="nom-res-pie"]')).toContainText('Suman 2 nóminas')
  await page.screenshot({ path: `${DIR}/resumen-${info.project.name}.png`, fullPage: true })
  expect(errores, 'errores de la página').toEqual([])
})

test('ASP6c · de un trabajador y los tres totales: las mismas cifras que el mes', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await abrir(page, info.project.name === 'movil')
  await page.route(/\/rest\/v1\/nom_cuota\?/, (r) => json(r, [{ ...CUOTA, recibo_id: id(11) }]))
  // Solo diciembre tiene nóminas: los demás meses, sin nadie.
  const VACIO = { ...MES, estado: null, recibos: 0, personas: 0, calculados: 0, sin_calcular: 0, provisionales: 0, filas: [], anterior: null, totales: { devengado: 0, ss_trabajador: 0, irpf: 0, otros: 0, liquido: 0, ss_empresa: 0, pago_delegado: 0, coste: 0 } }
  await page.unroute(/\/rest\/v1\/rpc\/nom_mes_ver/)
  await page.route(/\/rest\/v1\/rpc\/nom_mes_ver/, (r) => json(r, r.request().postDataJSON().p_mes === 12 ? MES : VACIO))
  const ir = async (pagina: string, mas = '') => {
    await page.goto(`/conta/laboral/${pagina}?anio=2026${mas}`, { timeout: 30_000 })
    const p = page.locator(`[data-prueba="laboral-${pagina}"]`)
    await expect(p.locator('table')).toBeVisible({ timeout: 40_000 })
    await page.screenshot({ path: `${DIR}/${pagina}-${info.project.name}.png`, fullPage: true })
    return p
  }
  const una = await ir('nominas-trabajador', `&persona=${id(1)}`)
  await expect(una.locator('[data-fila="liquido"]')).toContainText('1.222,50')
  await expect(una.locator('[data-fila="q:comunes"]')).toContainText('97,50')
  const total = await ir('nominas-total')
  await expect(total.locator('[data-fila="total"]')).toContainText('2.445,00')
  await expect(total.locator('[data-fila="total"]')).toContainText('3.960,00')
  const detalle = await ir('nominas-total-detalle')
  await expect(detalle.locator('[data-fila="liquido"]')).toContainText('2.445,00')
  await expect(detalle.locator('[data-fila="nomina"]')).toContainText('2')
  const medida = await ir('nominas-total-medida')
  await expect(medida.locator('[data-fila="total"]')).toContainText('2.445,00')
  expect(errores, 'errores de la página').toEqual([])
})
