// tests/e2e/conta/notificaciones/respuesta.spec.ts
//
// REQ1 · La contestación de un requerimiento, contra staging, como la cuenta A, en ordenador y en móvil: qué pide, qué hay en los libros y el borrador,
// que se cambia y se guarda, paso a paso. La notificación y lo leído van sembrados, porque en staging no se llama a la IA. Todo inventado (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const ID = 'c0100000-0000-4000-8000-0000000c0e02'

test('La contestación de un requerimiento', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  let borrador = 'A LA AGENCIA TRIBUTARIA\n\nEXPONE\n\nPrimero. Escrito inventado.\n\nSOLICITA\n\nQue se tenga por contestado.', guardado = ''
  await page.route('**/rest/v1/rpc/conta_cyn_buzon*', (r) => r.fulfill({ json: { anteriores: 0, filas: [{
    id: ID, party_id: enCarril('c0300000-0000-4000-8000-000000000011'), cliente: 'Cliente Inventado SL', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'otra', tipo: 'requerimiento',
    asunto: 'Requerimiento inventado de IVA', detalle: null, referencia: 'INV-1', puesta_at: '2026-12-28T08:00:00Z', abrir_hasta: '2027-01-07T08:00:00Z', estado: 'por_revisar', estado_origen: null, abierta_at: null,
    abierta_por: null, plazo_hasta: null, contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'correo', creado_at: '2026-12-30T20:40:00Z', documentos: 1, propuesta: { plazo: '15 días hábiles' } }] } }))
  await page.route('**/rest/v1/rpc/conta_cyn_plazo_carta*', (r) => r.fulfill({ json: { hasta: '2027-01-22' } }))
  await page.route('**/rest/v1/rpc/conta_cyn_respuesta_ver*', (r) => r.fulfill({ json: {
    lectura: { estado: 'lista', fallo: null, hecha_at: null, datos: { modelo: '303', impuesto: 'IVA', ejercicio: 2025, periodos: ['1T'], pide: ['Las facturas recibidas del primer trimestre'], facturas: [], motivos: [], recurso: [], donde: null,
      resumen: 'Hacienda comprueba el IVA del primer trimestre.', importes: [{ concepto: 'Cuota inventada', importe: 63, periodo: '1T', casilla: null, declarado: null, comprobado: null }] } },
    respuesta: { estado: 'lista', borrador, faltan: ['La factura INV-9 inventada'], fallo: null, hecha_at: null, editado_at: guardado ? '2026-12-30T21:00:00Z' : null, editado_por: guardado ? 'Admin Inventado' : null },
    expediente: { empresa: { id: 'e', account_id: 'c', nombre: 'Cliente Inventado SL', nif: 'B00000000' }, ejercicio: 2025, facturas: [
      { periodo: '1T', libro: 'recibida', numero: 'INV-1', fecha: '2025-02-10', nombre: 'Proveedor Inventado', nif: 'B00000011', base: 100, tipo: 21, cuota: 21, deducible: 21, origen: 'manual', origen_id: null, documento: false }],
      periodos: [{ periodo: '1T', declaracion: null, libro: { emitidas: 0, repercutido: 0, recibidas: 1, soportado: 21, deducible: 21, sin_documento: 1 } }],
      pedidas: [{ numero: 'INV-9', nif: null, nombre: null, fecha: null, importe: null, sentido: null, esta: false, documento: false, cuota_libro: null }] } } }))
  await page.route('**/rest/v1/rpc/conta_cyn_respuesta_escribir*', async (r) => {
    guardado = (r.request().postDataJSON() as { p_texto: string }).p_texto; borrador = guardado
    await r.fulfill({ json: 'Borrador guardado en Sumied. No se ha enviado ni presentado.' })
  })

  await page.goto(`/conta/despacho/notificaciones?n=${ID}`)
  const carta = page.getByRole('article', { name: 'Cliente Inventado SL' }), pasos = page.getByRole('list', { name: 'Los pasos de esta carta' })
  await expect(page.getByText('Contando lo que dice la carta desde ese día: el 22/01/2027', { exact: false })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByText('Lo normal en este tipo', { exact: false })).toHaveCount(0)

  await pasos.getByRole('button', { name: /Comprobar$/ }).click()
  const s = page.getByRole('region', { name: 'Qué piden' })
  await expect(s.getByText('Las facturas recibidas del primer trimestre')).toBeVisible()
  await expect(s.getByText('En el libro, 0 emitidas y 1 recibida (1 sin documento)', { exact: false })).toBeVisible()
  await expect(s.getByText('No está: INV-9')).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/notificaciones/req1-expediente-${info.project.name}.png`, fullPage: true })

  await pasos.getByRole('button', { name: /Completar$/ }).click()
  await expect(carta.getByRole('heading', { name: 'Falta una cosa' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Lo que falta' }).getByText('Factura INV-9')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mensaje para el cliente' }).getByRole('button', { name: 'Copiar el mensaje' })).toBeEnabled()

  await pasos.getByRole('button', { name: /Contestar$/ }).click()
  const b = page.getByRole('region', { name: 'Contestación' }), caja = b.getByRole('textbox', { name: 'Borrador' })
  await caja.fill(`${borrador}\n\nCambiado por una persona.`)
  await b.getByRole('button', { name: 'Guardar el borrador' }).click()
  await expect(page.getByText('Borrador guardado en Sumied', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(b.getByText('Cambiado por Admin Inventado.')).toBeVisible()
  expect(guardado).toContain('Cambiado por una persona.')
  await b.getByRole('button', { name: 'Escribirlo de nuevo' }).click()
  await expect(b.getByRole('button', { name: 'Sí, escribirlo de nuevo y perder este' })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/notificaciones/req1-borrador-${info.project.name}.png`, fullPage: true })

  await pasos.getByRole('button', { name: /Presentar$/ }).click()
  await expect(carta.getByRole('link', { name: 'Abrir la sede de la Agencia Tributaria' })).toHaveAttribute('href', 'https://sede.agenciatributaria.gob.es')
  const bajada = page.waitForEvent('download')
  await carta.getByRole('button', { name: 'Bajar las facturas en Excel' }).click()
  expect((await bajada).suggestedFilename()).toBe('Facturas Cliente Inventado SL 2025.xlsx')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(errores).toEqual([])
})
