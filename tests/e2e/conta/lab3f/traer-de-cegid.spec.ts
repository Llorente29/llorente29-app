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
  await entrarComo(page, CUENTA_A.email)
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
  await page.route(/\/rest\/v1\/rpc\/lab_cegid_estado/, (r) => json(r, { conexion: true, abre: true, vuelta: null, empresas: [], revisar: [] }))
  await page.route(/\/rest\/v1\/lab_import_lote\?/, (r) => json(r, []))
  // La hoja de contratos sale cuando la pantalla ya la ha cargado: los dos de la nueva se crean; el de la que ya estaba, igual.
  await page.route(/\/rest\/v1\/lab_import_fila\?/, (r) => {
    if (!r.request().url().includes('hoja=eq.contratos')) return json(r, ['crear', 'igual'].map((accion, i) => ({ id: `f${i}`, fila_n: i + 1, accion, mensajes: [], elegido: null, plan: null })))
    const cargados = (pedido.cargar as { p_filas: { fila: number; hoja: string }[] }[] | undefined)?.flatMap((c) => c.p_filas).filter((f) => f.hoja === 'contratos') ?? []
    return json(r, cargados.map((f) => ({ id: `c${f.fila}`, fila_n: f.fila, accion: f.fila < 2000 ? 'completar' : 'igual', mensajes: [], elegido: null, plan: f.fila < 2000 ? { contrato: {} } : null })))
  })

  await page.goto('/conta/laboral/importar-historial', { timeout: 30_000 })
  await page.locator('[data-prueba="traer-otras-formas"] > summary').click({ timeout: 40_000 })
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

test('LAB3f · «Actualizar con Cegid»: un botón, el avance, una cifra que suma y un sí o un no por persona', async ({ page }) => {
  const cuenta = { personas: 3, deAlta: 2, deBaja: 1, crear: 2, completar: 0, igual: 0, revisar: 1, noTraer: 0, contratos: 4, otroContrato: 0, situacion: 0, sinCentro: 0, repetidas: 1, vacios: { IBAN: 2 } }
  const empresa = (codigo: string, nombre: string, x: object) => ({ id: EMPRESA.replace(/11$/, codigo.padStart(2, '0').slice(-2)), codigo, nombre, estado: 'hecha', motivo: null, cuenta: null, hecha_en: '2026-12-28T10:05:00Z', traidos: [], ...x })
  const persona = { empresa: EMPRESA.replace(/11$/, '40'), codigo: 7, que: 'por_aclarar', motivo: 'Cegid le pone la baja antes del alta.', nombre: 'PERSONA INVENTADA SIETE', alta: '2024-03-01', baja: null, dicho: false }
  // 0, sin pedir; 1, en marcha; 2, acabada; 3, dicho que no y acabada.
  let paso = 0
  const dicho: unknown[] = []
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: true, clientes: 1, puede_gestionar: true, puede_marcar: false }))
  await page.route(/\/rest\/v1\/conta_despacho_empresa\?/, (r) => json(r, []))
  await page.route(/\/rest\/v1\/rpc\/lab_cegid_(\w+)/, (r) => {
    const que = r.request().url().match(/lab_cegid_(\w+)/)![1]
    if (que === 'actualizar') { paso = 1; return json(r, true) }
    if (que === 'decidir') { dicho.push(r.request().postDataJSON()); paso = 3; return json(r, null) }
    const estado = {
      conexion: true, abre: true, nominas: null,
      vuelta: paso === 0 ? null : { pedida_en: '2026-12-28T10:00:00Z', acabada_en: paso === 1 ? null : '2026-12-28T10:10:00Z', automatica: false, cada_dia: true, espera_hasta: null },
      empresas: paso === 0 ? [] : [
        empresa('1140', 'Empresa Inventada, S.L.', { cuenta: paso === 3 ? { ...cuenta, revisar: 0, noTraer: 1 } : cuenta, traidos: ['l1'] }),
        paso === 1 ? empresa('17', 'Otra Inventada, S.L.', { estado: 'pendiente' }) : empresa('17', 'Otra Inventada, S.L.', { estado: 'fallo', motivo: 'Cegid no contesta.' }), empresa('18', 'Sin Nadie Inventada, S.L.', { estado: 'sin_nadie' })],
      revisar: paso === 1 || paso === 2 ? [persona] : paso === 3 ? [{ ...persona, que: 'no' }] : [],
    }
    // En marcha solo una vez: la lectura siguiente la encuentra acabada.
    if (paso === 1) paso = 2
    return json(r, estado)
  })

  await page.goto('/conta/laboral/importar-historial', { timeout: 30_000 })
  await page.locator('[data-prueba="cegid-actualizar"]').first().click({ timeout: 40_000 })
  await expect(page.locator('[data-prueba="cegid-avance"]')).toContainText('Miradas 2 de 3 empresas', { timeout: 20_000 })
  await expect(page.locator('[data-prueba="cegid-cuando"]')).toContainText('Actualizado el 28 de diciembre', { timeout: 20_000 })
  await expect(page.locator('[data-prueba="cegid-suma"]')).toHaveText('2 están en Sumied + 1 por revisar = 3')
  await expect(page.locator('[data-prueba="cegid-repetidas"]')).toContainText('1 ficha repetida en Cegid')
  await expect(page.locator('[data-prueba="cegid-fallos"]')).toContainText('1 empresa no se ha podido leer')
  await expect(page.locator('[data-prueba="cegid-empresas"] summary')).toContainText('1 con trabajadores + 1 sin ninguno + 1 que no se han podido = 3 empresas')
  await page.locator('[data-prueba="cegid-no"]').click()
  await expect(page.locator('[data-prueba="cegid-hecho"]')).toContainText('PERSONA INVENTADA SIETE: no se trae', { timeout: 20_000 })
  await expect(page.locator('[data-prueba="cegid-suma"]')).toHaveText('2 están en Sumied + 0 por revisar + 1 que has dicho que no = 3')
  expect(dicho).toEqual([{ p_empresa: persona.empresa, p_codigo: 7, p_traer: false }])
  await expect(page.locator('[data-prueba="cegid-que-no"] summary')).toContainText('Has dicho que no: 1')
})

test('LAB3f · En la cuenta de un cliente no hay nada que pulsar: dice quién trae a sus trabajadores', async ({ page }) => {
  await entrarComo(page, CUENTA_A.email)
  await encender(page, ['conta_laboral'])
  await page.route(/\/rest\/v1\/rpc\/conta_despacho_soy/, (r) => json(r, { asesoria: false, clientes: 0, puede_gestionar: false, puede_marcar: false }))
  await page.route(/\/rest\/v1\/rpc\/lab_cegid_estado/, (r) => json(r, { conexion: false, lo_lleva: 'Despacho Inventado', abre: true, vuelta: null, empresas: [], revisar: [] }))
  await page.goto('/conta/laboral/importar-historial', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="cegid-lo-lleva"]')).toContainText('Los trae Despacho Inventado de Cegid a las 7:00', { timeout: 40_000 })
  await expect(page.locator('[data-prueba="cegid-actualizar"]')).toHaveCount(0)
  await expect(page.getByText('Poner las claves de Cegid')).toHaveCount(0)
})
