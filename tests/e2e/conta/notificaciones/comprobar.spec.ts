// tests/e2e/conta/notificaciones/comprobar.spec.ts
//
// CMP1 · Comprobar una carta, contra staging, como la cuenta A, en ordenador y en móvil: lo liquidado contra lo presentado, el embargo de un
// proveedor, el de un sueldo y los aplazamientos. Las respuestas van sembradas (las cuentas de la base las prueba 20261230_cmp1_comprobar_prueba.sql).
// Nada se guarda ni se envía. Todo inventado (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const id = (n: number) => `c0100000-0000-4000-8000-0000000c3d0${n}`
const fila = (n: number, tipo: string, asunto: string) => ({
  id: id(n), party_id: enCarril('c0300000-0000-4000-8000-000000000011'), cliente: 'Cliente Inventado SL', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo, asunto,
  detalle: null, referencia: null, puesta_at: '2026-12-28T08:00:00Z', abrir_hasta: '2027-01-07T08:00:00Z', estado: 'abierta', estado_origen: null, abierta_at: '2026-12-29T08:00:00Z', abierta_por: null,
  plazo_hasta: '2027-01-14', contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'manual', creado_at: '2026-12-28T08:00:00Z', documentos: 0, propuesta: null })
const base = { hoy: '2026-12-30', corregido: null, corregido_at: null, corregido_por: null, empresa: { id: id(9), nombre: 'Cliente Inventado SL' }, declaraciones: [], proveedores: [], facturas: [], trabajador: null,
  smi: { valor: 1221, norma: 'Real Decreto 126/2026', enlace: null, anio: 2026 } }
const RESPUESTAS: Record<string, unknown> = {
  [id(1)]: { ...base, lectura: { estado: 'lista', datos: { modelo: '303', ejercicio: '2026', periodos: ['2T'], importes: [{ concepto: 'IVA soportado', casilla: '29', declarado: 1050, comprobado: 840 }], embargo: null } },
    declaraciones: [{ periodo: '2T', secuencia: 1, clase: 'normal', presentada: true, presentada_el: '2026-07-18', resultado: 'to_pay', importe: 900, csv: 'INVENTADO0000001', casillas: { '29': 1050 } }] },
  [id(2)]: { ...base, lectura: { estado: 'lista', datos: { embargo: { deudor: 'Proveedor Inventado SL', deudor_nif: 'B00000000', que: 'creditos', importe: 500 } } }, proveedores: [{ id: id(8), nombre: 'Proveedor Inventado SL' }],
    facturas: [{ id: id(7), numero: 'F-1', fecha: '2026-11-01', vence: '2026-12-01', total: 300, pendiente: 300, aprobada: true, en_pago: 300 }] },
  [id(3)]: { ...base, lectura: { estado: 'lista', datos: { embargo: { deudor: 'Persona Inventada', deudor_nif: '00000000T', que: 'sueldo', importe: 3100 } } },
    trabajador: { nombre: 'Persona Inventada', baja: null, nomina: { anio: 2026, mes: 11, origen: 'cegid', liquido: 2721, provisional: false } } },
}

test('Comprobar una carta y ver los aplazamientos', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = [], tareas: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  page.on('request', (r) => { if (/conta_crm_tarea_crear|conta_cyn_comprobar_guardar/.test(r.url())) tareas.push(r.url()) })
  await entrarComo(page, CUENTA_A.email)
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/cmp1-${n}-${info.project.name}.png` })
  await page.route('**/rest/v1/rpc/conta_cyn_buzon*', (r) => r.fulfill({ json: { anteriores: 0, filas: [fila(1, 'propuesta_liquidacion', 'Propuesta inventada'), fila(2, 'embargo', 'Embargo de créditos inventado'), fila(3, 'embargo', 'Embargo de sueldo inventado')] } }))
  await page.route('**/rest/v1/rpc/conta_cyn_comprobar', (r) => r.fulfill({ json: RESPUESTAS[(r.request().postDataJSON() as { p_notificacion: string }).p_notificacion] }))
  const cuota = { contrato: id(6), nombre: 'Aplazamiento inventado', empresa: id(9), cliente: 'Cliente Inventado SL', nif: null, party_id: null, saldo: 1000, saldo_el: '2026-12-28', cargo: null, mirado: false }
  await page.route('**/rest/v1/rpc/conta_cyn_aplazamientos*', (r) => r.fulfill({ json: { hoy: '2026-12-30', empresas: 1, sin_cuadro: [], cuotas: [{ ...cuota, fecha: '2027-01-05', importe: 700, antes: 0 }, { ...cuota, fecha: '2027-01-20', importe: 700, antes: 700 }] } }))

  const bloque = page.getByRole('region', { name: 'Comprobación de la carta' })
  await page.goto(`/conta/despacho/notificaciones?n=${id(1)}`)
  await expect(bloque.getByText('Hacienda cambia 1 importe.')).toBeVisible({ timeout: 45_000 })
  await expect(bloque.getByText('-210,00 €')).toBeVisible()
  await bloque.scrollIntoViewIfNeeded()
  await foto('liquidacion')

  await page.goto(`/conta/despacho/notificaciones?n=${id(2)}`)
  await expect(bloque.getByText('Retener 300,00 € de lo que se le debe a Proveedor Inventado SL.')).toBeVisible({ timeout: 45_000 })
  await expect(bloque.getByText('Páralos a mano antes de que salgan', { exact: false })).toBeVisible()
  await foto('proveedor')

  await page.goto(`/conta/despacho/notificaciones?n=${id(3)}`)
  // 2.721 − 1.221 protegidos: 30 % de 1.221 y 50 % de 279.
  await expect(bloque.getByText('Retener 505,80 € al mes a Persona Inventada.')).toBeVisible({ timeout: 45_000 })
  await foto('sueldo')

  await page.goto('/conta/despacho/notificaciones')
  await page.getByRole('button', { name: 'Aplazamientos · 1' }).click({ timeout: 45_000 })
  const lado = page.getByRole('dialog', { name: 'Aplazamientos' })
  await expect(lado.getByText('No llega el saldo')).toBeVisible()
  await expect(lado.getByText('Faltan 400,00 €.', { exact: false })).toBeVisible()
  await foto('aplazamientos')

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(tareas, 'mirar no apunta ni guarda nada').toEqual([])
  expect(errores).toEqual([])
})
