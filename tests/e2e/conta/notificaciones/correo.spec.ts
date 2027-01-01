// tests/e2e/conta/notificaciones/correo.spec.ts
//
// COR1 · Lo recogido del correo de contacto@, contra staging, como la cuenta A, en ordenador y en móvil: la recogida sale en «Avisos del buzón» y una
// notificación recogida trae lo leído en su documento para confirmar el plazo. La lectura del correo no se llama: las dos respuestas van sembradas,
// porque en staging no hay ningún contacto@ conectado y una persona no puede apuntar una de estas. Todo inventado (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const ID = 'c0100000-0000-4000-8000-0000000c0e01'

test('Las notificaciones recogidas de contacto@', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/cor1-${n}-${info.project.name}.png` })
  await page.route('**/rest/v1/rpc/conta_cyn_correo_estado*', (r) => r.fulfill({ json: {
    puede: true, conectado: true, activa: true, pasada_at: '2026-12-30T20:40:00Z', fallo: null, traidas: 7, mirados: 120, sin_leer: [{ asunto: 'Documento inventado', enviado_at: '2026-12-29T10:00:00Z' }] } }))
  await page.route('**/rest/v1/rpc/conta_cyn_buzon*', (r) => r.fulfill({ json: { anteriores: 0, filas: [{
    id: ID, party_id: enCarril('c0300000-0000-4000-8000-000000000011'), cliente: 'Cliente Inventado SL', nif: 'B00000000', notificado: 'CLIENTE INVENTADO SL', organismo: 'Agencia Tributaria',
    via: 'otra', tipo: 'requerimiento', asunto: 'Requerimiento inventado de IVA', detalle: 'Recogida del correo de contacto@ del 29/12/2026.', referencia: 'INV-1', puesta_at: '2026-12-28T08:00:00Z',
    abrir_hasta: '2027-01-07T08:00:00Z', estado: 'por_revisar', estado_origen: null, abierta_at: null, abierta_por: null, plazo_hasta: null, contestada_at: null, responsable_id: null, responsable: null,
    tarea_id: null, origen: 'correo', creado_at: '2026-12-30T20:40:00Z', documentos: 1, propuesta: { abierta: '2026-12-28', hasta: '2027-01-14', plazo: '10 días hábiles' },
    calculo: { que: 'obligacion', hasta: '2026-12-30', desde: '2026-12-28', segura: false, pasada: true } }] } }))

  await page.goto('/conta/despacho/notificaciones?ver=pendientes')
  await expect(page.getByText('Requerimiento inventado de IVA')).toBeVisible({ timeout: 45_000 })
  await expect(page.getByText('Falta el plazo').first()).toBeVisible()
  // LEC1 · Contando desde el correo ya habría pasado: lo dice, y tiene su pestaña.
  await expect(page.getByText('Puede estar vencida').first()).toBeVisible()
  await expect(page.getByText('desde el correo, acababa el 30/12/2026').first()).toBeVisible()
  await expect(page.getByText('Pueden estar vencidas').first()).toBeVisible()
  await foto('buzon')

  await page.goto(`/conta/despacho/notificaciones?n=${ID}`)
  const panel = page.getByRole('article', { name: 'Cliente Inventado SL' })
  await panel.getByText('Datos de la notificación').click({ timeout: 45_000 })
  await expect(panel.getByText('Recogida del correo de contacto@ el', { exact: false })).toBeVisible({ timeout: 45_000 })
  await expect(panel.getByText('notificada el 28/12/2026, con plazo «10 días hábiles»', { exact: false })).toBeVisible()
  await expect(panel.getByText('No consta qué día se notificó', { exact: false })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Guardar el plazo' })).toBeEnabled()
  await foto('propuesta')

  await page.goto('/conta/despacho/notificaciones')
  await page.getByRole('main').getByRole('button', { name: 'Avisos', exact: true }).click({ timeout: 45_000 })
  const recogida = page.getByRole('region', { name: 'Correo de contacto@' })
  await expect(recogida.getByText('Recogidas 7, de 120 correos mirados', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(recogida.getByText('Documento inventado', { exact: false })).toBeVisible()
  await recogida.getByRole('button', { name: 'Apagar la recogida' }).scrollIntoViewIfNeeded()
  await foto('recogida')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(errores).toEqual([])
})
