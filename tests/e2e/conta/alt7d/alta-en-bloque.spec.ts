// tests/e2e/conta/alt7d/alta-en-bloque.spec.ts
//
// ALT7d · Despacho › Semáforo de autónomos › panel «Alta en bloque». Se llega DESDE EL BOTÓN de la cinta (NAV0). La sesión y el marco
// son staging y el código de verdad; el semáforo (tablas conta_semaforo_*) y el alta en bloque (conta_alta_bloque*, sus funciones y los
// PDF) se simulan por la red con datos inventados en memoria: nada se escribe en staging ni se da de alta a nadie (T11). Recorrido:
//   1. Nadie viene marcado; sale primero el que tiene facturas esperando; el de módulos no se puede marcar; «Para mirar después» aparta y
//      devuelve. Con tres marcados, el botón dice «…los 3 marcados». La confirmación lista código, nombre, tramo y modalidad
//      (simplificada por defecto; en «Más de 300.000 €» hay que elegirla) y la frase exacta.
//   2. «Sí, dar de alta ya» manda el lote con la frase y responde con contenido (regla 8): «Lote preparado: 3 autónomos…».
//   3. El panel enseña el lote (parado) con su causa en palabras, los ítems con paso, documentos, PDF «n de m» y cuadre.
//   4. «Seguir» y «Pasar a salida real» responden con contenido.
// Captura en el artefacto del run (docs/conta/capturas/alt7d, sin commitear).
import { test, expect, type Page, type Route } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { GESTORIA, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'
import { irPorElMenu } from '../menuNuevo'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/alt7d'
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(cuerpo) })
type Fila = Record<string, unknown>

const SITUACIONES = ['recargo', 'caja', 'prorrata', 'trabajadores', 'existencias', 'alquiler_paga', 'profesionales_paga', 'ue_compras', 'ue_ventas', 'bienes_usados', 'agricola', 'venta_distancia', 'alquiler_cobra']
const hoy = () => new Date().toISOString()
const autonomo = (codigo: string, nombre: string, tramo: number, movimientos: number): Fila => ({
  codigo, nombre, nif: null, origen: 'pegado', tipo_contabilidad: 1, lectura: { evidencias: {}, actividades: [], actividad: { ejercicio: 2026, tramo, movimientos } },
  leido_en: hoy(), error: null, quitado_en: null, quitado_motivo: null,
})

async function simular(page: Page) {
  const lista = [autonomo('9001', 'AUTÓNOMO DE PRUEBA UNO', 2, 40), autonomo('9002', 'AUTÓNOMO DE PRUEBA DOS', 3, 90), autonomo('9003', 'AUTÓNOMO DE PRUEBA TRES', 6, 400)]
  lista.push({ ...autonomo('9004', 'AUTÓNOMO DE PRUEBA CUATRO', 1, 10), tipo_contabilidad: 2 })
  const marcas: Fila[] = lista.flatMap((a) => SITUACIONES.map((s) => ({ codigo: a.codigo, situacion: s, valor: 'no', nota: null, marcado_por: 'u-prueba', marcado_en: hoy() })))
  const lotes: Fila[] = []
  const items: Fila[] = []
  const llamadas: { fn: string; cuerpo: Record<string, unknown> }[] = []
  await page.route('**/rest/v1/conta_semaforo_autonomo*', (r) => json(r, lista))
  await page.route('**/rest/v1/conta_semaforo_marca_historial*', (r) => json(r, []))
  await page.route('**/rest/v1/conta_semaforo_marca?*', (r) => json(r, marcas))
  await page.route('**/rest/v1/conta_despacho_empresa*', (r) => json(r, []))
  await page.route('**/rest/v1/user_profiles*', (r) => (decodeURIComponent(r.request().url()).includes('select=user_id,display_name') ? json(r, [{ user_id: 'u-prueba', display_name: 'Marta de Prueba' }]) : r.fallback()))
  await page.route('**/rest/v1/account_connector*', (r) => (decodeURIComponent(r.request().url()).includes('connector.code=eq.erp10') ? json(r, [{ id: 'c1' }]) : r.fallback()))
  await page.route('**/rest/v1/conta_alta_bloque_item?*', (r) => json(r, items))
  await page.route('**/rest/v1/conta_alta_bloque?*', (r) => json(r, lotes))
  await page.route('**/rest/v1/conta_estimacion_erp10_pdf?*', (r) => {
    const u = decodeURIComponent(r.request().url())
    const n = u.includes('guardado') ? 10 : u.includes('sin_pdf') ? 2 : 14
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': `*/${n}`, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, body: '[]' })
  })
  await page.route('**/rest/v1/rpc/conta_alta_bloque_*', async (r) => {
    const fn = r.request().url().split('/rpc/')[1].split('?')[0]
    const cuerpo = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    llamadas.push({ fn, cuerpo })
    if (fn === 'conta_alta_bloque_crear') {
      const its = cuerpo.p_items as { codigo: string; regimen: string }[]
      lotes.push({ id: 'lote-1', estado: 'frenado', n_items: its.length, ok_por_nombre: 'Marta de Prueba', ok_en: hoy(), ok_texto: String(cuerpo.p_texto),
        frenado_causa: 'erp10_tarde', frenado_n: 4, frenado_en: hoy(), acabado_en: null, creado_en: hoy() })
      const base = { lote_id: 'lote-1', causa: null, causa_texto: null, company_id: null, cuadre_estado: null, cuadre_diferencias: null, en_salida_en: null }
      const reg = (c: string) => its.find((x) => x.codigo === c)!.regimen
      items.push(
        { ...base, id: 'i1', codigo: '9001', orden: 1, regimen: reg('9001'), estado: 'en_prueba', company_id: 'emp-1', cuadre_estado: 'cuadra', cuadre_diferencias: 0,
          pasos: { alta: { ok: true, n: 1 }, recibidas: { ok: true, n: 964 }, ingresos: { ok: true, n: 168 }, bienes: { ok: true, n: 1 } } },
        { ...base, id: 'i2', codigo: '9002', orden: 2, regimen: reg('9002'), estado: 'fallo', causa: 'erp10_tarde', pasos: { alta: { ok: true, n: 1 } } },
        { ...base, id: 'i3', codigo: '9003', orden: 3, regimen: reg('9003'), estado: 'pendiente', pasos: {} },
      )
      return json(r, { lote_id: 'lote-1', n: its.length, texto: `Lote preparado: ${its.length} autónomos, esta noche entre las 00:00 y las 02:45. OK de Marta de Prueba, 19/12 18:40.` })
    }
    if (fn === 'conta_alta_bloque_seguir') { lotes[0].estado = 'en_marcha'; return json(r, { texto: 'ok' }) }
    if (fn === 'conta_alta_bloque_encender') { items[0].estado = 'en_salida'; return json(r, { texto: 'ok' }) }
    return json(r, { texto: 'ok' })
  })
  await page.route('**/rest/v1/rpc/conta_alta_bloque_*', async (r) => {
    const fn = r.request().url().split('/rpc/')[1].split('?')[0]
    const cuerpo = JSON.parse(r.request().postData() ?? '{}') as Record<string, unknown>
    if (fn === 'conta_alta_bloque_esperando') return json(r, [{ codigo: '9002', n: 5 }])
    if (fn === 'conta_alta_bloque_aplazar') {
      lista.find((a) => a.codigo === cuerpo.p_codigo)!.aplazado_en = cuerpo.p_aplazar ? hoy() : null
      return json(r, { texto: cuerpo.p_aplazar ? `El ${cuerpo.p_codigo} queda «Para mirar después».` : `El ${cuerpo.p_codigo} vuelve a la lista para elegir.` })
    }
    return r.fallback()
  })
  return { llamadas }
}

test('ALT7d · desde el semáforo: confirmar el lote, ver el panel, seguir y pasar a salida real', async ({ page }, info) => {
  test.setTimeout(180_000)
  fs.mkdirSync(DIR, { recursive: true })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize(info.project.name === 'movil' ? { width: 390, height: 844 } : { width: 1440, height: 1000 })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 60_000 })
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`)) // un despacho: la cartera solo sale a quien lleva clientes
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  const sim = await simular(page)
  await page.goto('/conta/despacho/empresas?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="empresas-despacho"]').last()).toBeVisible({ timeout: 60_000 })

  // NAV0: la pantalla se abre desde su botón.
  await irPorElMenu(page, 'clientes', 'semaforo')
  await expect(page).toHaveURL(/\/conta\/despacho\/semaforo-autonomos/)
  const panel = page.getByTestId('alta-bloque')
  await expect(panel).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText('Todavía no se ha preparado ningún lote.')).toBeVisible()

  // 1 · La confirmación.
  await expect(panel.getByTestId('alta-resumen')).toHaveText('4 fuera de Sumied: 4 se pueden marcar · 0 todavía no · 0 para mirar después')
  await expect(panel.getByRole('button', { name: 'Marca a quién dar de alta' })).toBeDisabled()
  await expect(panel.locator('[data-testid^="alta-elegir-"]').first()).toHaveAttribute('data-testid', 'alta-elegir-9002')
  await expect(panel.getByLabel('Dar de alta 9004')).toBeEnabled() // el de módulos, desde el 28/12
  await panel.getByTestId('alta-elegir-9001').getByRole('button', { name: 'Para mirar después' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'El 9001 queda' })).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Para mirar después (1)' })).toBeVisible()
  await panel.getByTestId('alta-elegir-9001').getByRole('button', { name: 'Devolver a la lista' }).click()
  await expect(panel.getByRole('heading', { name: 'Para mirar después (0)' })).toBeVisible()
  for (const c of ['9001', '9002', '9003']) await panel.getByLabel(`Dar de alta ${c}`).check()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/0_elegir_${info.project.name}.png`, fullPage: true })
  await panel.getByRole('button', { name: 'Dar de alta los 3 marcados' }).click()
  const dialogo = page.getByRole('dialog', { name: 'Dar de alta 3 autónomos' })
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByLabel('Modalidad de 9001')).toHaveValue('simplificada')
  await expect(dialogo.getByLabel('Modalidad de 9003')).toHaveValue('')
  await expect(dialogo.getByRole('button', { name: 'Sí, dar de alta ya' })).toBeDisabled()
  await expect(dialogo.getByTestId('alta-frase')).toContainText('Se darán de alta 3 autónomos en prueba, empezando enseguida (de 07:30 a 02:45; los que no quepan siguen los días siguientes)')
  await expect(dialogo.getByTestId('alta-frase')).toContainText('no sale nada a ERP10')
  await dialogo.getByLabel('Modalidad de 9003').selectOption('normal')
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/1_confirmacion_${info.project.name}.png` })
  await dialogo.getByRole('button', { name: 'Sí, dar de alta ya' }).click()

  // 2 · Responde con contenido y manda el lote con la frase.
  await expect(page.getByRole('status').filter({ hasText: 'Lote preparado: 3 autónomos' })).toBeVisible()
  const crear = sim.llamadas.find((x) => x.fn === 'conta_alta_bloque_crear')!
  // El orden es el de la lista: más facturas esperando primero y después por código.
  expect(crear.cuerpo.p_items).toEqual([{ codigo: '9002', regimen: 'simplificada' }, { codigo: '9001', regimen: 'simplificada' }, { codigo: '9003', regimen: 'normal' }])
  expect(String(crear.cuerpo.p_texto)).toContain('no sale nada a ERP10')

  // 3 · El panel: lote parado, causa en palabras, ítems.
  await expect(panel.getByText('Parado: 4 fallaron por “ERP10 tardó más de 90 s”')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Seguir', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Anular lo que falta' })).toBeVisible()
  const i1 = panel.getByTestId('alta-item-9001')
  await expect(i1).toContainText('En prueba')
  await expect(i1).toContainText('recibidas 964')
  await expect(i1).toContainText('PDF 12 de 14 (2 sin PDF en ERP10)')
  await expect(i1).toContainText('Cuadra al céntimo')
  await expect(panel.getByTestId('alta-item-9002')).toContainText('ERP10 tardó más de 90 s')
  await expect(panel.getByTestId('alta-item-9003')).toContainText('Esperando su turno')
  await page.mouse.move(0, 0)
  await page.screenshot({ path: `${DIR}/2_panel_${info.project.name}.png`, fullPage: true })

  // 4 · Seguir y pasar a salida real.
  await panel.getByRole('button', { name: 'Seguir', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Lote reanudado con tu OK' })).toBeVisible()
  await i1.getByRole('button', { name: 'Pasar a salida real' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'El 9001 pasa a salida real' })).toBeVisible()
  expect(sim.llamadas.map((x) => x.fn)).toEqual(['conta_alta_bloque_crear', 'conta_alta_bloque_seguir', 'conta_alta_bloque_encender'])
  expect(errores).toEqual([])
})
