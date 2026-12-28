/// <reference lib="dom" />
// tests/e2e/conta/lab3f/traer-de-cegid.spec.ts
//
// LAB3f · Laboral › Traer de Cegid, por la conexión. La sesión, el marco y la pantalla son staging y el código de verdad. Lo que
// contestan Cegid (conta-erp10-laboral) y la base (lab_listado_*, con su prueba en supabase/staging/sql) son datos inventados
// (T11): se mira QUÉ manda la pantalla y que enseña lo vacío. Nada se lee de Cegid ni se escribe en ninguna base.

import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { encender } from '../d5/comun'

const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const EMPRESA = '5a5a5a5a-0000-4000-8000-000000000011'
const COLUMNAS = [['Empresa', 'empresa_codigo'], ['Código', 'trabajador_codigo'], ['Nombre', 'nombre'], ['Afiliación', 'naf'], ['Contrato', 'contrato_codigo'], ['Sueldo del contrato', ''], ['IRPF del contrato (%)', '']]
const COLUMNAS_CONTRATOS = [['Empresa', 'empresa_codigo'], ['Código', 'trabajador_codigo'], ['Número de contrato', 'contrato_numero'], ['Inicio del contrato', 'contrato_alta'], ['Final del contrato', 'contrato_baja']]
const contrato = (persona: string, numero: string, alta: string, baja?: string) => ({ Empresa: '1140', Código: persona, 'Número de contrato': numero, 'Inicio del contrato': alta, ...(baja ? { 'Final del contrato': baja } : {}) })
const PERSONAS = [
  { codigo: 1, datos: { Empresa: '1140', Código: '1', Nombre: 'PERSONA INVENTADA UNO', Afiliación: '280000000192', Contrato: '100', 'Sueldo del contrato': JSON.stringify([{ codigo: 1, nombre: 'SALARIO BASE', importe: 1200, modalidad: 1 }]), 'IRPF del contrato (%)': '12' }, contratos: [contrato('1', '2', '2024-03-01'), contrato('1', '1', '2022-01-01', '2022-06-30')], vacio: ['IBAN'], avisos: [], aparta: null },
  { codigo: 2, datos: { Empresa: '1140', Código: '2', Nombre: 'PERSONA INVENTADA DOS', Contrato: '200' }, contratos: [contrato('2', '1', '2024-05-01')], vacio: ['IBAN', 'número de afiliación', '% de IRPF'], avisos: [], aparta: null },
]
const RESUMEN = {
  filas: 2, acciones: { crear: 1, completar: 0, igual: 1, espera_empresa: 0, duda: 0, ignorar: 0 }, empresas: { crear: 1, completar: 0, espera_empresa: 0 },
  con_diferencias: 0, con_avisos: 0, centros_sin_casar: [], ya_no_vienen: [], huella: 'h',
}

test('LAB3f · una empresa por la conexión: se lee por tandas, se revisa lo vacío y se trae con confirmación', async ({ page }) => {
  const pedido: Record<string, unknown[]> = {}
  const apunta = (que: string, r: Route) => { (pedido[que] ??= []).push(r.request().postDataJSON()) }
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: true, clientes: 1, puede_gestionar: true, puede_marcar: false }))
  await page.route(/\/rest\/v1\/connector\?.*erp10_laboral/, (r) => json(r, { id: EMPRESA }))
  await page.route(/\/rest\/v1\/account_connector\?/, (r) => json(r, { id: EMPRESA }))
  await page.route(/\/functions\/v1\/connector-credentials/, (r) => json(r, { ok: true, hasCredentials: true }))
  await page.route(/\/rest\/v1\/conta_despacho_empresa\?/, (r) => json(r, [{ id: EMPRESA, codigo: '1140', company_id: EMPRESA, company: { legal_name: 'Empresa Inventada, S.L.', trade_name: null } }]))
  await page.route(/\/functions\/v1\/conta-erp10-laboral/, (r) => {
    apunta('cegid', r)
    const segunda = (r.request().postDataJSON() as { desde: number }).desde === 1
    return json(r, { ok: true, columnas: COLUMNAS, columnasContratos: COLUMNAS_CONTRATOS, empresa: { codigo: 1140, nombre: 'Empresa Inventada, S.L.', nif: null }, empresaLeida: true, total: 3, deAlta: 2, deBaja: 1, pedidos: 2, avisos: [], filas: [PERSONAS[segunda ? 1 : 0]], sigue: segunda ? null : 1 })
  })
  await page.route(/\/rest\/v1\/rpc\/lab_listado_(\w+)/, (r) => {
    const que = r.request().url().match(/lab_listado_(\w+)/)![1]
    apunta(que, r)
    if (que === 'abrir') return json(r, { id: EMPRESA, repetido: false, estado: 'abierto', subido_at: '2026-12-28T08:00:00Z', filas: 0, mapeo: null, recordado: false, datos: [] })
    if (que === 'ensayar') return json(r, RESUMEN)
    if (que === 'aplicar') return json(r, { creadas: 1, empresas: 1, completadas: 0, iguales: 1, esperan: 0, dudas: 0, apartadas: 0, filas: 2 })
    return json(r, {})
  })
  await page.route(/\/rest\/v1\/lab_import_lote\?/, (r) => json(r, []))
  // La hoja de contratos sale cuando la pantalla ya la ha cargado: los dos de la nueva se crean; el de la que ya estaba, igual.
  await page.route(/\/rest\/v1\/lab_import_fila\?/, (r) => {
    if (!r.request().url().includes('hoja=eq.contratos')) return json(r, ['crear', 'igual'].map((accion, i) => ({ id: `f${i}`, fila_n: i + 1, accion, mensajes: [], elegido: null, plan: null })))
    const cargados = (pedido.cargar as { p_filas: { fila: number; hoja: string }[] }[] | undefined)?.flatMap((c) => c.p_filas).filter((f) => f.hoja === 'contratos') ?? []
    return json(r, cargados.map((f) => ({ id: `c${f.fila}`, fila_n: f.fila, accion: f.fila < 2000 ? 'completar' : 'igual', mensajes: [], elegido: null, plan: f.fila < 2000 ? { contrato: {} } : null })))
  })

  await page.goto('/conta/laboral/importar-historial', { timeout: 30_000 })
  await page.locator('[data-prueba="conexion-empresa"]').waitFor({ timeout: 40_000 })
  await page.locator('[data-prueba="conexion-buscar"]').fill('1140')
  await page.locator('[data-prueba="conexion-leer"]').first().click()

  await expect(page.locator('[data-prueba="listado-resumen"]')).toContainText('2 trabajadores leídos de Cegid', { timeout: 20_000 })
  await expect(page.locator('[data-prueba="conexion-cuenta"]')).toContainText('En Cegid hay 3: 2 de alta y 1 de baja')
  await expect(page.locator('[data-prueba="conexion-faltas"]')).toContainText('2 de 2')
  await expect(page.locator('[data-prueba="listado-fila"]').first()).toContainText('IRPF 12 %')
  await expect(page.locator('[data-prueba="listado-fila"]').nth(1)).toContainText('número de afiliación')
  expect((pedido.cegid as { accion: string; desde: number }[]).map((x) => [x.accion, x.desde])).toEqual([['traer', 0], ['traer', 1]])
  expect(pedido.abrir[0]).toMatchObject({ p_via: 'conexion' })
  expect((pedido.cargar[0] as { p_filas: unknown[] }).p_filas).toHaveLength(2)
  expect(pedido.mapear[0]).toMatchObject({ p_mapeo: { trabajadores: { Afiliación: 'naf', Contrato: 'contrato_codigo' } } })
  const contratos = (pedido.cargar[1] as { p_filas: { hoja: string; datos: Record<string, string> }[] }).p_filas
  expect(contratos.map((f) => [f.hoja, f.datos.Código, f.datos['Número de contrato'] ?? 'sin número'])).toEqual([['contratos', '1', '2'], ['contratos', '1', '1'], ['contratos', '2', 'sin número']])
  await expect(page.locator('[data-prueba="conexion-contratos"]')).toContainText('entran 2 contratos')
  expect(JSON.stringify(pedido.mapear[0]), 'el sueldo y el IRPF no pasan a la ficha').not.toContain('IRPF')

  await page.locator('[data-prueba="listado-traer"]').first().click()
  expect(pedido.aplicar, 'sin confirmar no se trae a nadie').toBeUndefined()
  await page.locator('[data-prueba="listado-traer-si"]').click()
  await expect(page.locator('[data-prueba="listado-traidas"]')).toContainText('Creada 1 ficha en 1 empresa', { timeout: 20_000 })
  expect(pedido.aplicar[0]).toMatchObject({ p_resumen_visto: { huella: 'h' } })
})

test('LAB3f · todas las empresas: la que falla no es «sin trabajadores», se repite sola, y se trae con un solo sí', async ({ page }) => {
  const OTRA = EMPRESA.replace(/11$/, '12')
  const aplicados: string[] = []
  const lotes = new Map<string, number>()
  let falla = true
  await entrarComo(page, CUENTA_A.email, { menu: 'nuevo' })
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: true, clientes: 1, puede_gestionar: true, puede_marcar: false }))
  await page.route(/\/rest\/v1\/connector\?.*erp10_laboral/, (r) => json(r, { id: EMPRESA }))
  await page.route(/\/rest\/v1\/account_connector\?/, (r) => json(r, { id: EMPRESA }))
  await page.route(/\/functions\/v1\/connector-credentials/, (r) => json(r, { ok: true, hasCredentials: true }))
  await page.route(/\/rest\/v1\/conta_despacho_empresa\?/, (r) => json(r, [[EMPRESA, '1140', 'Empresa Inventada, S.L.'], [OTRA, '17', 'Otra Inventada, S.L.']]
    .map(([id, codigo, legal_name]) => ({ id, codigo, company_id: id, company: { legal_name, trade_name: null } }))))
  await page.route(/\/functions\/v1\/conta-erp10-laboral/, (r) => {
    const x = r.request().postDataJSON() as { empresa: string; bajas: boolean }
    expect(x.bajas, 'con los de baja').toBe(true)
    if (x.empresa === OTRA && falla) { falla = false; return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Cegid no contesta.' }) }) }
    return json(r, { ok: true, columnas: COLUMNAS, columnasContratos: COLUMNAS_CONTRATOS, empresa: { codigo: 1, nombre: 'x', nif: null }, empresaLeida: true, total: 1, deAlta: 1, deBaja: 0, pedidos: 1, avisos: [], filas: [PERSONAS[0]], sigue: null })
  })
  await page.route(/\/rest\/v1\/lab_import_lote\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/lab_listado_(\w+)/, (r) => {
    const que = r.request().url().match(/lab_listado_(\w+)/)![1]
    const x = r.request().postDataJSON() as { p_lote: string; p_nombre: string; p_filas: { hoja: string }[] }
    if (que === 'abrir') return json(r, { id: x.p_nombre.includes('(17)') ? OTRA : EMPRESA, repetido: false, estado: 'abierto', subido_at: '2026-12-28T08:00:00Z', filas: 0, mapeo: null, recordado: false, datos: [] })
    if (que === 'cargar' && x.p_filas[0].hoja === 'contratos') lotes.set(x.p_lote, x.p_filas.length)
    if (que === 'ensayar') return json(r, { ...RESUMEN, filas: 1, acciones: { ...RESUMEN.acciones, igual: 0 } })
    if (que === 'aplicar') { aplicados.push(x.p_lote); return json(r, {}) }
    return json(r, {})
  })
  await page.route(/\/rest\/v1\/lab_import_fila\?/, (r) => {
    const u = new URL(r.request().url())
    const fila = { mensajes: [], elegido: null, plan: null }
    if (u.searchParams.get('hoja') !== 'eq.contratos') return json(r, [{ ...fila, id: 'f1', fila_n: 1, accion: 'crear' }])
    return json(r, Array.from({ length: lotes.get(u.searchParams.get('lote_id')!.slice(3)) ?? 0 }, (_, i) => ({ ...fila, id: `c${i}`, fila_n: 1000 + i, accion: 'completar', plan: { contrato: {} } })))
  })

  await page.goto('/conta/laboral/importar-historial', { timeout: 30_000 })
  await page.locator('[data-prueba="conexion-todas"]').click({ timeout: 40_000 })
  await page.locator('[data-prueba="todas-leer"]').first().click()
  const empresas = page.locator('[data-prueba="todas-empresas-suma"]')
  await expect(empresas).toContainText('1 con trabajadores + 0 sin ninguno en Cegid + 0 traídas antes + 1 que no se han podido + 0 por leer = 2', { timeout: 20_000 })
  await page.getByRole('tab', { name: /^No se han podido/ }).or(page.getByRole('button', { name: /^No se han podido/ })).first().click()
  await page.locator('[data-prueba="todas-otra-vez"]').click()
  await expect(empresas).toContainText('2 con trabajadores', { timeout: 20_000 })
  await expect(page.locator('[data-prueba="todas-suma"]')).toContainText('2 se crean + 0 se completan + 0 ya están igual + 0 por decidir + 0 con dudas = 2')
  await page.locator('[data-prueba="todas-traer"]').first().click()
  expect(aplicados, 'sin confirmar no se trae a nadie').toEqual([])
  await page.locator('[data-prueba="todas-traer-si"]').click()
  await expect(page.locator('[data-prueba="todas-hecho"]')).toContainText('2 fichas creadas y 0 completadas en 2 empresas, con 4 contratos', { timeout: 20_000 })
  expect(aplicados).toEqual([EMPRESA, OTRA])
})
