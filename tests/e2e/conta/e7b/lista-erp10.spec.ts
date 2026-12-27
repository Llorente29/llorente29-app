// tests/e2e/conta/e7b/lista-erp10.spec.ts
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
import { abrirSeleccion, elMarco, ventanaSeleccion } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/e7b'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const filas = (page: Page) => ventanaSeleccion(page).locator('[data-prueba="fila-empresa"]')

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
  const estado = { leidaEn: haceCuatro(), leidas: 0, probadas: 0, claves: null as Record<string, string> | null }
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
  return estado
}

async function entrar(page: Page, ancho: number, alto: number) {
  await page.setViewportSize({ width: ancho, height: alto })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E7b · la lista de ERP10 a ${ancho} × ${alto}: columnas, filtros, «al día», la conexión y «Leer la lista ahora»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'La ventana de ordenador')
    test.setTimeout(180_000)
    fs.mkdirSync(DIR, { recursive: true })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const estado = await preparar(page)
    await entrar(page, ancho, alto)

    // 1 · La ventana (un despacho la ve al entrar).
    const v = await abrirSeleccion(page)
    await expect(v).toBeVisible({ timeout: 30_000 })
    await expect(v.locator('[data-prueba="al-dia-erp10"]')).toHaveText('Lista del despacho al día con ERP10 · hace 4 min')
    await expect(v.getByRole('button', { name: 'Laboral' })).not.toHaveAttribute('aria-disabled', 'true')
    const asador = filas(page).filter({ hasText: 'ASADOR DE PRUEBA ROBLEDAL SL' }).first()
    await expect(asador).toContainText('Directa')
    await expect(asador).toContainText('Solo en ERP10')
    await expect(filas(page).filter({ hasText: GESTORIA }).first()).toContainText('Aquí')
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `${DIR}/e7b_1_ventana_${ancho}.png` })
    // El filtro General: solo las de contabilidad general (y se suelta).
    await v.getByRole('button', { name: 'General' }).click()
    await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(`${NOMBRES.filter((n, k) => CONTAB[k % CONTAB.length] === 'general' && !(n.includes(',') && k % 4 === 0)).length} empresas activas`)
    await expect(filas(page).filter({ hasText: 'ASADOR DE PRUEBA ROBLEDAL SL' })).toHaveCount(0)
    await page.screenshot({ path: `${DIR}/e7b_1b_filtro_general_${ancho}.png` })
    await v.getByRole('button', { name: 'General' }).click()
    await page.keyboard.press('Escape')
    await expect(v).toHaveCount(0)

    // 2 · Despacho › Empresas.
    await page.goto('/conta/despacho/empresas?marca=sumied', { timeout: 30_000 })
    const pantalla = page.locator('[data-prueba="empresas-despacho"]').last()
    await expect(pantalla).toBeVisible({ timeout: 30_000 })
    await expect(pantalla.locator('[data-prueba="al-dia-erp10"]')).toHaveText('Al día con ERP10 · hace 4 min')
    // La ficha de una que está solo en ERP10.
    await pantalla.locator('[data-prueba="fila-empresa"]').filter({ hasText: 'ASADOR DE PRUEBA ROBLEDAL SL' }).first().click()
    const ficha = pantalla.locator('[data-prueba="ficha-empresa"]')
    await expect(ficha).toContainText('Aún no lleva su contabilidad en Sumied')
    await expect(ficha.locator('[data-prueba="servicios"]')).toContainText('Contabilidad')
    await expect(ficha.locator('[data-prueba="servicios"]')).toContainText('Directa')
    await expect(ficha.locator('[data-prueba="situacion"]')).toHaveText('Activa, sin fecha de baja')
    await expect(ficha).toContainText('14/03/2019')
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `${DIR}/e7b_3_despacho_empresas_${ancho}.png` })

    // La conexión: sin claves, las pide; guardarlas y «Probar».
    await pantalla.locator('[data-prueba="conexion-erp10"]').click()
    const tarjeta = pantalla.locator('[data-prueba="tarjeta-conexion-erp10"]')
    await expect(tarjeta.locator('[data-prueba="estado-claves"]')).toHaveText('Sin claves todavía')
    await tarjeta.getByLabel('Identificador de cliente', { exact: true }).fill('id-de-prueba')
    await tarjeta.getByLabel('Clave de cliente', { exact: true }).fill('secreto-de-prueba')
    await tarjeta.getByLabel('Usuario de ERP10', { exact: true }).fill('usuario-de-prueba')
    await tarjeta.getByLabel('Contraseña de ese usuario', { exact: true }).fill('clave-de-prueba')
    await page.screenshot({ path: `${DIR}/e7b_2_conexion_${ancho}.png` })
    await tarjeta.getByRole('button', { name: 'Guardar las claves' }).click()
    await expect(tarjeta.getByRole('status')).toHaveText('Claves guardadas, cifradas. Ahora pulsa «Probar».')
    expect(estado.claves).toEqual({ client_id: 'id-de-prueba', client_secret: 'secreto-de-prueba', username: 'usuario-de-prueba', password: 'clave-de-prueba' })
    await expect(tarjeta.locator('[data-prueba="estado-claves"]')).toContainText('Claves guardadas (cifradas)')
    await tarjeta.locator('[data-prueba="probar-erp10"]').click()
    await expect(tarjeta.getByRole('status')).toHaveText(`Conectada con ERP10 (despacho 1): ${NOMBRES.length} empresas en la lista.`)
    await page.screenshot({ path: `${DIR}/e7b_2b_probada_${ancho}.png` })
    await tarjeta.getByRole('button', { name: 'Cerrar' }).click()

    // «Leer la lista de ERP10 ahora»: confirma en pantalla y queda al día.
    await pantalla.locator('[data-prueba="leer-lista-erp10"]').click()
    await expect(pantalla.getByRole('alert')).toHaveText(`Lista leída de ERP10: ${NOMBRES.length} empresas en ERP10, 2 con cambios.`)
    await expect(pantalla.locator('[data-prueba="al-dia-erp10"]')).toHaveText('Al día con ERP10 · hace un momento', { timeout: 30_000 })
    expect(estado.leidas).toBe(1)
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `${DIR}/e7b_3b_leida_${ancho}.png` })
    expect(errores).toEqual([])
  })
}
