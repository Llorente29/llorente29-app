// tests/e2e/conta/crm/cobranza-sin-responsable.spec.ts
//
// CRMCSR · Cobranza sin responsable contra staging, en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: conta_crm_cobranza_generar es idempotente y, si staging ya tiene la 1015, responde con la clave sin_responsable (clientes, tarea_id, creada);
//   · la tarjeta «Cobranza de fin de mes»: la frase de «Generar ahora» con clientes sin responsable (respuesta inventada,
//     interceptada: staging no tiene por qué tener deuda) y con cero deudores;
//   · la tarea «Sin responsable»: su lista (inventada) dice que son clientes sin responsable y cada fila lleva
//     «Asignar responsable», que abre la ficha del cliente (donde está «Quién lo lleva»);
//   · al acabar se cancela la tarea normal (no queda abierta en staging).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo, type Sesion } from '../sesion'

async function rpc(s: Sesion, nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  return { status: r.status, cuerpo: await r.json() as Record<string, unknown> }
}

const cuota = (gc: string, party: string, cent: number, devuelto: string) => ({
  gc_id: gc, recibo_id: null, party_id: party, cliente: '', codigo: null, mes: '2026-11', estado_gc: 'failed', fecha: devuelto,
  devuelto_el: devuelto, cent, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo: null,
})

const LISTA_SIN = {
  tarea_id: 'x', mes: '2026-12', responsable_id: '00000000-0000-0000-0000-000000000000', sin_responsable: true, responsable: 'Sin responsable',
  abierta_el: '2026-12-31', hoy: '2027-01-08', cartera: 2,
  empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada', hoy: '2027-01-08', cobros_sin_cuota: [], cuotas: [
    cuota('E2ESR1', 'p1', 48400, '2026-11-10'), cuota('E2ESR2', 'p2', 12100, '2026-12-22'),
  ] }],
  clientes: [
    { party_id: 'p1', nombre: 'Cliente Inventado Uno', aviso: null, suspendido_desde: null, gestion: null },
    { party_id: 'p2', nombre: 'Cliente Inventado Dos', aviso: null, suspendido_desde: null, gestion: null },
  ],
}

test('cobranza sin responsable: generar de verdad, las frases y la tarea «Sin responsable»', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // De verdad, en staging: la clave nueva y la idempotencia.
  const g1 = await rpc(s, 'conta_crm_cobranza_generar', { p_cuenta: CUENTA_A.id, p_mes: '2026-12' })
  expect(g1.status, JSON.stringify(g1.cuerpo)).toBe(200)
  expect(g1.cuerpo).toMatchObject({ mes: '2026-12' })
  const g2 = await rpc(s, 'conta_crm_cobranza_generar', { p_cuenta: CUENTA_A.id, p_mes: '2026-12' })
  expect(g2.cuerpo).toMatchObject({ creadas: 0 })
  // La clave nueva solo está cuando staging ya tiene la 1015 (desde una rama, staging no la recibe de verdad).
  if ('sin_responsable' in g1.cuerpo) {
    expect(g1.cuerpo).toMatchObject({ sin_responsable: { clientes: expect.any(Number), creada: expect.any(Boolean) } })
    expect(g2.cuerpo).toMatchObject({ sin_responsable: { creada: false } })
  }

  // La tarjeta de Cobros, con respuestas inventadas de «Generar ahora».
  let respuesta: Record<string, unknown> = {}
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_ajuste_leer/, (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ encendida: false, dias_vence: 10, cambiado_at: null, puede_cambiar: true }) }))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_generar/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(respuesta) }))
  await page.goto('/conta/crm/cobros')
  const tarjeta = page.getByTestId('cobranza-ajuste')
  await expect(tarjeta).toBeVisible({ timeout: 30_000 })
  respuesta = { mes: '2026-12', responsables: 1, creadas: 1, ya_estaban: 0, sin_deuda: 1, tareas: [],
                sin_responsable: { clientes: 7, tarea_id: 'x', creada: true } }
  await tarjeta.getByTestId('cobranza-generar').click()
  await expect(tarjeta.getByTestId('cobranza-ajuste-frase')).toHaveText(
    'Creadas 1 tarea de 12/2026 · 7 clientes con deuda sin responsable van a la tarea «Sin responsable»: asígnalos en Reparto y usuarios. Ya existían 0. 1 responsable no tiene clientes que deban: sin tarea.')
  respuesta = { mes: '2026-12', responsables: 0, creadas: 0, ya_estaban: 0, sin_deuda: 0, tareas: [],
                sin_responsable: { clientes: 0, tarea_id: null, creada: false } }
  await tarjeta.getByTestId('cobranza-generar').click()
  await expect(tarjeta.getByTestId('cobranza-ajuste-frase')).toHaveText(
    'No hay clientes con deuda ahora mismo (Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada)')
  await page.unrouteAll({ behavior: 'ignoreErrors' })

  // Una tarea normal, servida como la «Sin responsable» (lista inventada).
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const titulo = `Prueba e2e sin responsable ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  const aviso = page.locator('.tar-tostada')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)
  const fila = { id: 'm1', mes: '2026-12', responsable_id: '00000000-0000-0000-0000-000000000000' }
  await page.route(/\/rest\/v1\/conta_crm_cobranza_mes\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(uno ? fila : [fila]) })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_lista/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LISTA_SIN) }))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const tarea = page.locator('.tl-titulo').filter({ hasText: titulo })
  await tarea.click()
  const panel = page.getByRole('region', { name: 'Tarea', exact: true })
  const cobranza = panel.getByRole('region', { name: 'Cobranza' })
  await expect(cobranza.getByTestId('cobranza-sin-responsable')).toContainText('Clientes con deuda que no tienen responsable · 2 clientes')
  const filas = cobranza.getByTestId('cobranza-lista').locator('li')
  await expect(filas).toHaveCount(2)
  const asignar = cobranza.getByTestId('cobranza-asignar-responsable')
  await expect(asignar).toHaveCount(2)
  await expect(asignar.first()).toHaveText('Asignar responsable')
  await expect(asignar.first()).toHaveAttribute('href', /\/conta\/crm\/clientes\/p1$/)

  // Limpieza: se cancela.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await panel.getByRole('button', { name: 'Estado', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')
  expect(errores).toEqual([])
})
