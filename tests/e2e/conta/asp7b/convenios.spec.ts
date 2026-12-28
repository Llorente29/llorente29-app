/// <reference lib="dom" />
// tests/e2e/conta/asp7b/convenios.spec.ts
//
// ASP7 · Laboral › Convenios. La sesión, el marco y la pantalla son staging y el código de verdad. Las tablas de convenio y las
// funciones de NOM1c (con su prueba en supabase/staging/sql) se contestan con datos inventados (T11): nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/asp7b'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const id = (n: number) => `7b7b7b7b-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`

const version = (n: number, extra: Record<string, unknown>) => ({
  id: id(n), account_id: 'cuenta', convenio_codigo: '900', codigo_oficial: null, nombre: 'Convenio inventado de hostelería', desde: '2025-01-01', desde_supuesto: false,
  hasta: null, estado: 'vigente', origen: 'cegid', boletin: null, enlace: null, nota: null, ...extra,
})
const VERSIONES = [version(1, {}), version(2, { account_id: null, convenio_codigo: '90000000000001', nombre: 'Convenio inventado de reparto', origen: 'boletin', estado: 'borrador' }),
  version(3, { estado: 'borrador', origen: 'mano', desde: '2027-01-01' })]
const importe = (categoria: string, nombre: string, euros: number) => ({
  categoria, categoria_nombre: nombre, grupo_profesional: null, grupo_cotizacion: null, concepto_codigo: 'salario_base', concepto_nombre: 'Salario base',
  importe: euros, unidad: 'mes', cada_mes: true, meses: 12, modo_pago: null, pagina: null, duda: null,
})
const IMPORTES = [importe('10', 'Cocinera inventada', 1300), importe('20', 'Camarero inventado', 1200)]
// El borrador de 2027 llama de otra manera a las categorías de Cegid: con el mismo sueldo y la clase de local, Sumied propone.
const NUEVAS = [importe('III B', 'Nivel III, clase B', 1300), importe('III C', 'Nivel III, clase C', 1200)]
const DE_CEGID = [importe('10', 'COCINERA INVENTADA (REST.3 TENED)', 1300), importe('20', 'CAMARERO INVENTADO', 1200)]
const COMPARADA = {
  personas: 1, suben: 0, bajan: 0, igual: 0, por_mirar: 1, sube_al_anio: 0, atrasos_desde: null, antes: id(1), dudas: [],
  filas: [{ employee_id: id(9), nombre: 'Persona Inventada', categoria: '208', categoria_nombre: null, jornada: 1, antes: 16800, luego: null, cobra: null, sube: null, absorbe: null, falta: 'categoria_desconocida' }],
}

test('ASP7 · convenios: la lista suma, la ficha enseña sueldos y no deja activar si alguien se queda sin tabla', async ({ page }, info) => {
  test.setTimeout(150_000)
  mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/lab_convenio_version\?/, (r) => json(r, VERSIONES))
  await page.route(/\/rest\/v1\/lab_convenio_importe\?/, (r) => {
    const q = new URL(r.request().url()).searchParams
    const suyos = q.get('version_id') === `eq.${id(3)}` ? NUEVAS : q.get('version_id') === `eq.${id(1)}` ? DE_CEGID : IMPORTES
    return json(r, q.get('select') === 'categoria' ? suyos.map((i) => ({ categoria: i.categoria })) : suyos)
  })
  const parejas: { categoria: string; categoria_nueva: string }[] = []
  await page.route(/\/rest\/v1\/lab_convenio_equivalencia\?/, (r) => json(r, parejas))
  await page.route(/\/rest\/v1\/rpc\/lab_convenio_emparejar/, (r) => {
    for (const x of r.request().postDataJSON().p_parejas as { categoria: string; nueva: string }[]) parejas.push({ categoria: x.categoria, categoria_nueva: x.nueva })
    return json(r, { ok: true, puestas: parejas.length, quitadas: 0 })
  })
  await page.route(/\/rest\/v1\/lab_convenio_(paga|regla)\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/lab_convenio_comparar/, (r) => json(r, COMPARADA))
  await page.goto('/conta/inicio/resumen', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="marco-menu"]')).toBeVisible({ timeout: 40_000 })
  if (info.project.name === 'movil') await page.locator('[data-prueba="menu-cajon"]').click()
  await page.locator('[data-prueba="menu-personal"]').click()
  await page.locator('[data-prueba="menu-ir-laboralConvenios"]').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/convenios/, { timeout: 30_000 })
  const filas = page.locator('[data-prueba="conv-fila"]')
  await expect(filas).toHaveCount(3, { timeout: 30_000 })
  await expect(page.locator('.s-frase-pagina')).toContainText('3 tablas de convenio: 1 activada, 1 borrador, 1 en la biblioteca, sin copiar.')
  await page.screenshot({ path: `${DIR}/lista-${info.project.name}.png`, fullPage: true })
  await page.locator('[data-prueba="conv-fila"][data-clase="borrador"]').click()
  await expect(page.locator('[data-prueba="conv-categoria"]')).toHaveCount(2)
  await expect(page.locator('[data-prueba="conv-atascado"]')).toContainText('1 persona se quedaría sin sueldo de tabla')
  await expect(page.locator('[data-prueba="conv-activar"]')).toBeDisabled()
  await page.screenshot({ path: `${DIR}/ficha-${info.project.name}.png`, fullPage: true })
  // Nada viene emparejado: se marca la clara, se revisa y se guarda. La dudosa se queda para mirarla.
  await page.getByRole('button', { name: /Categorías de Cegid sin emparejar/ }).or(page.getByRole('tab', { name: /Categorías de Cegid sin emparejar/ })).click()
  await expect(page.locator('[data-prueba="conv-pareja"]')).toHaveCount(2)
  await expect(page.locator('[data-prueba="conv-parejas-cuenta"]')).toContainText('0 emparejadas y 2 sin emparejar (1 con propuesta clara y 1 que hay que mirar)')
  await page.screenshot({ path: `${DIR}/parejas-${info.project.name}.png`, fullPage: true })
  await page.getByRole('checkbox', { name: /Marcar COCINERA INVENTADA/ }).check()
  await page.locator('[data-prueba="conv-emparejar-marcadas"]').click()
  await page.locator('[data-prueba="conv-emparejar-si"]').click()
  await expect(page.locator('[data-prueba="conv-aviso"]')).toContainText('Guardada 1 pareja.')
  await expect(page.locator('[data-prueba="conv-parejas-cuenta"]')).toContainText('1 emparejada y 1 sin emparejar')
  await page.locator('[data-prueba="conv-volver"]').click()
  await expect(filas).toHaveCount(3)
  expect(errores).toEqual([])
})
