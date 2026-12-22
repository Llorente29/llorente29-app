// tests/e2e/conta/crm/cobranza.spec.ts
//
// CBV1 · Cobranza viva (entrega 1) contra staging, en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: conta_crm_cobranza_generar responde con sus recuentos (idempotente: la segunda vez no crea ninguna) y
//     conta_crm_cobranza_lista de una tarea que no es de cobranza dice que no lo es;
//   · la pantalla: una tarea abierta en el panel enseña arriba su lista viva. Los clientes con deuda de staging no se
//     fabrican (son de Cobros, que aquí solo se lee): la fila de cobranza y su lista se sirven con datos inventados, y se
//     comprueban el resumen en una línea, de dónde sale la deuda, una fila por cliente, lo cobrado tachado al final, el
//     orden y «Actualizar» (que dice lo que ha leído);
//   · una tarea normal no enseña nada de cobranza;
//   · al acabar se cancela (no queda abierta en staging).
import { test, expect, type Page } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo, type Sesion } from '../sesion'

async function rpc(s: Sesion, nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return { status: r.status, cuerpo: await r.json() as Record<string, unknown> }
}

const cuota = (gc: string, party: string, cent: number, devuelto: string, o: Record<string, unknown> = {}) => ({
  gc_id: gc, recibo_id: null, party_id: party, cliente: '', codigo: null, mes: '2026-11', estado_gc: 'failed', fecha: devuelto,
  devuelto_el: devuelto, cent, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo: null, ...o,
})

const LISTA = {
  tarea_id: 'x', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: '2026-12-31', hoy: '2027-01-08', cartera: 12,
  empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada', hoy: '2027-01-08', cobros_sin_cuota: [], cuotas: [
    cuota('E2E1', 'p1', 48400, '2026-11-10'),
    cuota('E2E2', 'p2', 12100, '2026-12-22', { mes: '2026-12' }),
    cuota('E2E3', 'p3', 9680, '2026-12-09', { mes: '2026-12', pagado_por: 'banco', pagado_el: '2027-01-05' }),
  ] }],
  clientes: [
    { party_id: 'p1', nombre: 'Cliente Inventado Uno', aviso: { n: 2, de: 3, at: '2026-12-15T09:00:00Z' }, suspendido_desde: null,
      gestion: { tipo: 'llamada', texto: 'Promete pagar el viernes.', at: '2027-01-05T10:00:00Z' } },
    { party_id: 'p2', nombre: 'Cliente Inventado Dos', aviso: null, suspendido_desde: null, gestion: null },
    { party_id: 'p3', nombre: 'Cliente Inventado Tres', aviso: null, suspendido_desde: null, gestion: null },
  ],
}

/** Sirve la fila de cobranza y su lista inventada para la tarea que se abra a continuación. */
async function servirCobranza(page: Page) {
  const fila = { id: 'm1', mes: '2026-12', responsable_id: 'u1' }
  await page.route(/\/rest\/v1\/conta_crm_cobranza_mes\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(uno ? fila : [fila]) })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_lista/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LISTA) }))
}

test('cobranza viva: generar de verdad y la lista viva en el panel de la tarea', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // De verdad, en staging.
  const g1 = await rpc(s, 'conta_crm_cobranza_generar', { p_cuenta: CUENTA_A.id, p_mes: '2026-12' })
  expect(g1.status, JSON.stringify(g1.cuerpo)).toBe(200)
  expect(g1.cuerpo).toMatchObject({ mes: '2026-12' })
  const g2 = await rpc(s, 'conta_crm_cobranza_generar', { p_cuenta: CUENTA_A.id, p_mes: '2026-12' })
  expect(g2.cuerpo).toMatchObject({ creadas: 0 })
  const ajena = await rpc(s, 'conta_crm_cobranza_lista', { p_tarea: '00000000-0000-4000-8000-0000000c0b01' })
  expect(ajena.status).not.toBe(200)
  expect(String(ajena.cuerpo.message ?? '')).toContain('no es de cobranza')

  // Una tarea normal: sin cobranza.
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e cobranza ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)
  const fila = page.locator('.tl-titulo').filter({ hasText: titulo })
  await fila.click()
  const panel = page.getByRole('region', { name: 'Tarea', exact: true })
  await expect(panel.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(titulo)
  await expect(panel.getByRole('region', { name: 'Cobranza' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Cerrar la tarea y volver a la lista' }).click()
  await expect(panel).toHaveCount(0)

  // La misma tarea, como si fuera de cobranza (lista inventada). Se recarga para que no quede la primera lectura.
  await servirCobranza(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await fila.click()
  const cobranza = panel.getByRole('region', { name: 'Cobranza' })
  await expect(cobranza.getByRole('heading', { name: 'Cobranza de diciembre de 2026' })).toBeVisible()
  await expect(cobranza.getByTestId('cobranza-resumen')).toHaveText('2 clientes · 605,00 € · 1 cobrado desde el 31/12')
  await expect(cobranza).toContainText('Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada')
  const filas = cobranza.getByTestId('cobranza-lista').locator('li')
  await expect(filas).toHaveCount(3)
  await expect(filas.nth(0)).toContainText('Cliente Inventado Uno')
  await expect(filas.nth(0)).toContainText('484,00 €')
  await expect(filas.nth(0)).toContainText('Aviso 2 de 3 · 15/12')
  await expect(filas.nth(0)).toContainText('Llamada del 05/01: Promete pagar el viernes.')
  await expect(filas.nth(2)).toHaveAttribute('data-estado', 'cobrado')
  await expect(filas.nth(2)).toContainText('Cobrado el 05/01')
  await cobranza.getByRole('button', { name: 'Por antigüedad' }).click()
  await expect(filas.nth(0)).toContainText('Cliente Inventado Uno')
  await cobranza.getByRole('button', { name: 'Actualizar la lista' }).click()
  await expect(cobranza.getByRole('status')).toHaveText('Lista al día: 2 clientes · 605,00 € · 1 cobrado desde el 31/12.')

  // Limpieza: se cancela.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await panel.getByRole('button', { name: 'Estado', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})
