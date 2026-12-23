// tests/e2e/conta/alt5/alta-desde-erp10.spec.ts
//
// E7b (09/12) · «Leer la lista de ERP10 ahora» y la lista de ERP10 en «Selección de empresa» y Despacho › Empresas
// (maqueta E7, estados 1, 1b y 3). Con la cuenta del núcleo y, por la red, un despacho inventado cuya lista ya trae lo de
// ERP10 (staging no tiene despacho con claves de ERP10, y en una prueba nunca se entra en el ERP10 de nadie: el servidor,
// conta-erp10-empresas, es un doble):
//   1. La ventana: las columnas Laboral, Contabilidad, Obligaciones y Facturación con su dato, «En Sumied» («Aquí» o «Solo
//      en ERP10»), los filtros de ERP10 encendidos (General deja solo las de contabilidad general) y abajo «Lista del
//      despacho al día con ERP10 · hace 4 min».
//   2. Despacho › Empresas: «Al día con ERP10» abre «Conexión con ERP10» (las cuatro claves, «Guardar las claves» y
//      «Probar», con lo que dice) y
//      «Leer la lista de ERP10 ahora», que confirma en pantalla con lo que ha pasado y vuelve a leer la lista; en la ficha,
//      lo que le lleva el despacho, el alta y la situación.
// Las capturas: docs/conta/capturas/e7b/e7b_*.png (para la sección Diseño del PR).

import { test, expect, type Page, type Route } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { EMPRESA, GESTORIA, NUCLEO } from '../k02/comun'
import { ventanaSeleccion } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/alt5'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })

const NOMBRES = ['PANADERÍA DE PRUEBA SOTILLO SL', 'ASADOR DE PRUEBA ROBLEDAL SL', 'EVENTOS DE PRUEBA LUNA SL', 'ACADEMIA DE PRUEBA CHAMBERÍ SL',
  'PRUEBA BRAVO, ÁLVARO', 'ESTUDIO DE PRUEBA NORTE SLP', 'GARCÍA DE PRUEBA, LUCÍA', 'TALLERES DE PRUEBA ARGANDA SL', 'ROMERO DE PRUEBA, ANTONIO',
  'REFORMAS DE PRUEBA CASTELLANA SL', 'ORTIZ DE PRUEBA, DAVID', 'CLÍNICA DE PRUEBA VALDEZARZA SLP', 'SALAZAR DE PRUEBA, MARÍA', 'DISTRIBUCIONES LÓPEZ GARRIDO DE PRUEBA SL',
  'NAVARRO DE PRUEBA, SERGIO', 'BLANCO DE PRUEBA, ELENA', 'ÓPTICA DE PRUEBA MIRASIERRA SL', 'TRANSPORTES DE PRUEBA HENARES SL']
const POB = [['MADRID', 'MADRID'], ['ÁVILA', 'ÁVILA'], ['TOLEDO', 'TOLEDO'], ['GETAFE', 'MADRID'], ['MÓSTOLES', 'MADRID'], ['ALCORCÓN', 'MADRID']]
const CONTAB = ['general', 'directa', 'general', 'modulos', 'directa', 'general']
/** Hace 4 min (la maqueta), contado desde ahora. */
const haceCuatro = () => new Date(Date.now() - 4 * 60_000 - 10_000).toISOString()

function lista(gestoriaId: string, empresaId: string, leidaEn: string) {
  const empresas = NOMBRES.map((nombre, k) => {
    const persona = nombre.includes(',')
    // Las de la cuenta del núcleo (0 y 2) se abren; la mitad de las demás está en Sumied (inventadas) y el resto, solo en ERP10.
    const empresa = k === 2 ? gestoriaId : k === 0 ? empresaId : k % 2 === 0 ? `00000000-0000-4000-8000-0000000${String(1000 + k).padStart(5, '0')}` : null
    return {
      registro: `00000000-0000-4000-8000-1e7b0${String(k).padStart(6, '0')}`, codigo: String(1501 + k), origen: 'erp10', empresa,
      cuenta: empresa ? NUCLEO.id : null, cuenta_nombre: empresa ? 'Asesoría de Prueba' : null, nombre: k === 0 ? EMPRESA : k === 2 ? GESTORIA : nombre, comercial: null,
      nif: persona ? `0000${String(1000 + k).slice(-4)}T` : `B0000${String(1000 + k).slice(-4)}`,
      poblacion: POB[k % POB.length][0], provincia: POB[k % POB.length][1], activa: true, puede_abrir: k === 0 || k === 2,
      contabilidad_desde: empresa ? '2026-01-01' : null, ejercicio_abierto: empresa ? '2026' : null, responsable: null, responsable_nombre: null,
      fijada: k === 0, abierta_en: k === 2 ? '2026-12-08T09:00:00Z' : null, ultima_en: null, ultima_quien: null,
      erp10: { laboral: k % 3 === 0, contabilidad: persona && k % 4 === 0 ? null : CONTAB[k % CONTAB.length], obligaciones: k % 4 !== 1, renta: persona,
        facturacion: k % 5 === 0, facturacion_servicios: k % 5 === 0, alta: '2019-03-14' },
      erp10_falta_desde: null,
    }
  })
  return {
    despacho: { id: NUCLEO.id, nombre: 'Asesoría de Prueba', logo: null, empresas_de: 'erp10', administrador: true, erp10_conexion: true,
      erp10_lectura: { leida_en: leidaEn, total: NOMBRES.length, nuevas: 0, cambiadas: 0, bajas: 0, faltan: 0, codigo_repetido: [] } },
    empresas, despachos: [], cuentas_en_despacho: [],
  }
}

async function preparar(page: Page) {
  const estado = { leidaEn: haceCuatro(), leidas: 0, probadas: 0, claves: null as Record<string, string> | null, altas: [] as Record<string, unknown>[] }
  let ids: { g: string; e: string } | null = null
  await page.route('**/rest/v1/rpc/conta_seleccion_empresas_de', async (r) => {
    if (!ids) {
      const real = await (await r.fetch()).json() as { empresas: { empresa: string; nombre: string }[] }
      ids = { g: real.empresas.find((x) => x.nombre === GESTORIA)?.empresa ?? '', e: real.empresas.find((x) => x.nombre === EMPRESA)?.empresa ?? '' }
    }
    return json(r, lista(ids.g, ids.e, estado.leidaEn))
  })
  await page.route('**/rest/v1/rpc/conta_despacho_responsables', (r) => json(r, []))
  await page.route('**/rest/v1/rpc/conta_empresa_abierta', (r) => json(r, null))
  // La conexión del despacho: el conector y su conexión (inventados) y el Vault dice que hay claves solo después de guardarlas.
  const objeto = (r: Route, x: unknown) => json(r, (r.request().headers().accept ?? '').includes('vnd.pgrst.object') ? x : [x])
  await page.route('**/rest/v1/connector?*', (r) => objeto(r, { id: '00000000-0000-4000-8000-0000000e7b01' }))
  await page.route('**/rest/v1/account_connector?*', (r) => (r.request().method() === 'GET' ? objeto(r, { id: '00000000-0000-4000-8000-0000000e7b02' }) : json(r, { id: '00000000-0000-4000-8000-0000000e7b02' })))
  await page.route('**/functions/v1/connector-credentials', async (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { action: string; secrets?: Record<string, string> }
    if (b.action === 'save') { estado.claves = b.secrets ?? null; return json(r, { ok: true, status: 'connected' }) }
    return json(r, { ok: true, hasCredentials: estado.claves !== null })
  })
  // El doble del servidor: nunca sale a ERP10.
  await page.route('**/functions/v1/conta-erp10-empresas', async (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as { despacho: string; accion: string }
    expect(b.despacho).toBe(NUCLEO.id)
    if (b.accion === 'probar') { estado.probadas++; return json(r, { ok: true, frase: `Conectada con ERP10 (despacho 1): ${NOMBRES.length} empresas en la lista.` }) }
    estado.leidas++
    estado.leidaEn = new Date().toISOString()
    return json(r, { ok: true, frase: `Lista leída de ERP10: ${NOMBRES.length} empresas en ERP10, 2 con cambios.` })
  })
  // El doble de conta-erp10-alta (nunca sale a ERP10 ni da de alta una empresa real).
  await page.route('**/functions/v1/conta-erp10-alta', async (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    expect(b.despacho).toBe(NUCLEO.id)
    if (b.accion === 'ver') {
      if (b.codigo === '31') return json(r, { error: 'Ya está: 31 es EMPRESA DE PRUEBA. Abrirla.', frenos: ['Ya está: 31 es EMPRESA DE PRUEBA. Abrirla.'], empresaYa: { nombre: 'EMPRESA DE PRUEBA' }, empresaConEseNif: null }, 409)
      if (b.codigo === '51') return json(r, { ok: true, ejercicio: 2026, empresaYa: null, empresaConEseNif: null, propuesta: {
        ok: true, frenos: [], avisos: ['Está en módulos. ERP10 no da sus datos-base (personal, vehículos, metros…): hay que ponerlos en «Modelo 131».'],
        ficha: { legal_name: 'TRANSPORTISTA DE PRUEBA, LEO', trade_name: null, tax_id: '00000051T', poblacion: null, provincia: null, falta_direccion: true },
        perfil: { tax_regime_propuesto: 'modulos', puede_elegir_simplificada: false, vat_scheme_code: 'simplificado', tax_territory: 'peninsula_baleares', territorio_a_elegir: false },
        actividades: [{ erp10_number: 2, description: 'Transporte de prueba', iae_code: '1_722', started_on: '2024-01-01', ended_on: null, is_main: true }],
        modelos: ['303', '131'], documentos: { emitidas: 9, recibidas: 108 } } })
      return json(r, { ok: true, ejercicio: 2026, empresaYa: null, empresaConEseNif: null, propuesta: {
        ok: true, frenos: [], avisos: ['Falta la dirección: no impide el alta.'],
        ficha: { legal_name: 'AUTÓNOMO DE PRUEBA, ÁNGEL', trade_name: null, tax_id: '00000022T', poblacion: null, provincia: null, falta_direccion: true },
        perfil: { tax_regime_propuesto: 'simplificada', puede_elegir_simplificada: true, tax_territory: 'peninsula_baleares', territorio_a_elegir: false },
        actividades: [{ erp10_number: 1, description: 'Servicios de prueba', iae_code: '1_844', started_on: '2020-01-01', ended_on: null, is_main: true }],
        modelos: ['303', '390', '130'], documentos: { emitidas: 19, recibidas: 172 } } })
    }
    estado.altas.push(b)
    return json(r, { ok: true, company_id: '00000000-0000-4000-8000-0000000a1750', avisos: [], traida: { leidas: { recibidas: 172, otros: 28 } }, ingresos: { leidas: { emitidas: 19, otros: 2 } },
      frase: 'Dada de alta: 22 · AUTÓNOMO DE PRUEBA, ÁNGEL · 1 actividad · traídas 19 emitidas, 2 otros ingresos, 172 recibidas y 28 otros gastos (2025 y 2026). Los bienes de inversión y los PDF llegan en los siguientes pasos.' })
  })
  return estado
}

async function entrar(page: Page, ancho: number, alto: number) {
  await page.setViewportSize({ width: ancho, height: alto })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
}


test('ALT5 · «Dar de alta desde ERP10»: pie de Selección, vista previa, elegir y dar de alta; y «Traer a Sumied» en la ficha', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La ventana de ordenador')
  test.setTimeout(180_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const estado = await preparar(page)
  await entrar(page, 1366, 768)
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible({ timeout: 30_000 })

  // 1 · El botón ya no está apagado y abre la tarjeta.
  await v.locator('[data-prueba="dar-de-alta-erp10"]').click()
  const t = v.locator('[data-prueba="alta-erp10"]')
  await expect(t).toBeVisible()
  // Un código que ya está: el freno en palabras, sin escribir nada.
  await t.getByLabel('Código en ERP10').fill('31')
  await t.locator('[data-prueba="alta-ver"]').click()
  await expect(t.locator('[data-prueba="alta-frenos"]')).toContainText('Ya está: 31 es EMPRESA DE PRUEBA')
  expect(estado.altas).toHaveLength(0)
  // Uno en módulos: la única modalidad es la de ERP10, se confirma, y lleva el 131 en vez del 130.
  await t.getByLabel('Código en ERP10').fill('51')
  await t.locator('[data-prueba="alta-ver"]').click()
  await expect(t.locator('[data-prueba="alta-vista-previa"]')).toContainText('TRANSPORTISTA DE PRUEBA, LEO')
  await expect(t.locator('[data-prueba="alta-regimen"]').getByRole('radio')).toHaveCount(1)
  await expect(t.getByLabel('131', { exact: true })).toBeChecked()
  await expect(t.getByLabel('130', { exact: true })).toHaveCount(0)
  await expect(t.locator('[data-prueba="alta-dar"]')).toBeDisabled()
  await t.getByLabel('Módulos (estimación objetiva), con el I.V.A. simplificado').check()
  await expect(t.locator('[data-prueba="alta-dar"]')).toBeEnabled()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/alt5_1b_modulos.png` })
  // Un código nuevo: vista previa; sin elegir la modalidad no se da de alta.
  await t.getByLabel('Código en ERP10').fill('22')
  await t.locator('[data-prueba="alta-ver"]').click()
  await expect(t.locator('[data-prueba="alta-vista-previa"]')).toContainText('AUTÓNOMO DE PRUEBA, ÁNGEL')
  await expect(t.locator('[data-prueba="alta-vista-previa"]')).toContainText('19 emitidas · 172 recibidas')
  await expect(t.locator('[data-prueba="alta-dar"]')).toBeDisabled()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/alt5_1_vista_previa.png` })
  await t.getByLabel('Normal').check()
  await t.getByLabel('111', { exact: true }).check()
  await t.locator('[data-prueba="alta-dar"]').click()
  await expect(t.locator('[data-prueba="alta-frase"]')).toContainText('Dada de alta: 22 · AUTÓNOMO DE PRUEBA, ÁNGEL · 1 actividad')
  await expect(t.locator('[data-prueba="alta-resultado"]')).toContainText('Emitidas')
  expect(estado.altas).toEqual([expect.objectContaining({ codigo: '22', accion: 'dar_de_alta', regimen: 'normal', modelos: ['303', '390', '130', '111'] })])
  await page.screenshot({ path: `${DIR}/alt5_2_dada_de_alta.png` })
  await t.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await page.keyboard.press('Escape')

  // 2 · Despacho › Empresas: «Traer a Sumied» solo en una fila «Solo en ERP10», con el código puesto.
  await page.goto('/conta/despacho/empresas?marca=sumied', { timeout: 30_000 })
  const pantalla = page.locator('[data-prueba="empresas-despacho"]').last()
  await expect(pantalla).toBeVisible({ timeout: 30_000 })
  await pantalla.locator('[data-prueba="fila-empresa"]').filter({ hasText: 'ASADOR DE PRUEBA ROBLEDAL SL' }).first().click()
  await pantalla.locator('[data-prueba="traer-a-sumied"]').click()
  await expect(pantalla.getByLabel('Código en ERP10')).toHaveValue('1502')
  await pantalla.locator('[data-prueba="fila-empresa"]').filter({ hasText: GESTORIA }).first().click()
  await expect(pantalla.locator('[data-prueba="traer-a-sumied"]')).toHaveCount(0)
  expect(errores).toEqual([])
})
