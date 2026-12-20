// tests/e2e/conta/crm/cobranza-reclamar.spec.ts
//
// CBV3 · Cobranza viva (entrega 3) contra staging, en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: conta_crm_cobranza_gestion_guardar admite el tipo «carta» (de una tarea que no es de cobranza dice «no es
//     de cobranza», no «tipo desconocido»);
//   · la pantalla, con datos inventados (los clientes con deuda de staging son de Cobros, que aquí solo se lee). «Reclamar»
//     enseña antes qué aviso sale, a quién y por cuánto (el importe de Recibos y cobros, con su recargo), y manda a
//     conta-recobro-enviar LO MISMO que «Reclamar ahora». La edge está INTERCEPTADA (page.route): no sale nada a nadie.
//     Si sale, el texto del envío en pantalla y una gestión «carta» en el historial; si no sale, el texto en rojo, ninguna
//     gestión y el botón a Recibos y cobros. La fila «a suspensión» solo propone: su fecha y el botón a Recibos y cobros;
//   · la tarjeta «Cobranza de fin de mes» en Cobros: lectura y guardar INTERCEPTADOS (no se cambia el ajuste de staging);
//     «Generar ahora la de este mes» DE VERDAD (idempotente), con su frase;
//   · al acabar se cancela la tarea (no queda abierta en staging).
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

/** Un día de Madrid, AAAA-MM-DD, a tantos días de hoy. */
const dia = (mas: number) => {
  const d = new Date(Date.now() + mas * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const EMPRESA = '00000000-0000-4000-8000-0000000cb3e1'
const RECIBO_UNO = '00000000-0000-4000-8000-0000000cb301'
const RECIBO_DOS = '00000000-0000-4000-8000-0000000cb302'
const RECIBO_TRES = '00000000-0000-4000-8000-0000000cb303'
const DEVUELTO = dia(-40)

const cuota = (gc: string, recibo: string, party: string, nombre: string, cent: number, correo: string) => ({
  gc_id: gc, recibo_id: recibo, party_id: party, cliente: nombre, codigo: null, mes: DEVUELTO.slice(0, 7), estado_gc: 'failed', fecha: DEVUELTO,
  devuelto_el: DEVUELTO, cent, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo,
})
const CUOTAS = [
  cuota('C3E1', RECIBO_UNO, 'p1', 'Cliente Inventado Uno', 12100, 'uno@ejemplo.test'),
  cuota('C3E2', RECIBO_DOS, 'p2', 'Cliente Inventado Dos', 9680, 'dos@ejemplo.test'),
  cuota('C3E3', RECIBO_TRES, 'p3', 'Cliente Inventado Tres', 48400, 'tres@ejemplo.test'),
]
// El último aviso de Tres salió a las 23:30 UTC: en Madrid ya es el día siguiente (regla 4).
const AVISO_TRES = `${dia(-3)}T23:30:00Z`

const lista = () => ({
  tarea_id: 'x', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: dia(-3), hoy: dia(0), cartera: 3,
  empresas: [{ company_id: EMPRESA, empresa: 'Empresa Inventada', hoy: dia(0), cobros_sin_cuota: [], cuotas: CUOTAS }],
  clientes: [
    { party_id: 'p1', nombre: 'Cliente Inventado Uno', aviso: { n: 1, de: 3, at: `${dia(-10)}T09:00:00Z` }, suspendido_desde: null, gestion: null },
    { party_id: 'p2', nombre: 'Cliente Inventado Dos', aviso: null, suspendido_desde: null, gestion: null },
    { party_id: 'p3', nombre: 'Cliente Inventado Tres', aviso: { n: 3, de: 3, at: AVISO_TRES }, suspendido_desde: null, gestion: null },
  ],
})

/** Lo que lee Recibos y cobros, inventado: sin recibos guardados este mes, y la deuda viva de conta_impagados. */
const impagados = () => ({
  hoy: dia(0), empresa: 'Empresa Inventada', cuotas: CUOTAS, cobros_sin_cuota: [],
  ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: true, recargo_cent: 350 }, tpv: false, iban: null, avisos: [], paradas: [], recibos_cerrados: [],
})

interface Guardada { p_tipo: string; p_party: string; p_nota: string | null }
interface Envio { recibo: string; tipo: string; prueba: boolean; a_mano: boolean; importe_cent: number; referencia: string | null; situacion: boolean }

async function servir(page: Page, gestiones: Record<string, unknown>[], guardadas: Guardada[], envios: Envio[]) {
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  const fila = { id: 'm1', mes: '2026-12', responsable_id: 'u1' }
  await page.route(/\/rest\/v1\/conta_crm_cobranza_mes\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return r.fulfill({ ...json(uno ? fila : [fila]), headers: { 'content-range': '0-0/1' } })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_lista/, (r) => r.fulfill(json(lista())))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_gestiones/, (r) => r.fulfill(json(gestiones)))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_gestion_guardar/, (r) => {
    const a = r.request().postDataJSON() as Guardada
    guardadas.push(a)
    gestiones.unshift({ id: `g${guardadas.length}`, party_id: a.p_party, tipo: a.p_tipo, fecha_promesa: null, nota: a.p_nota, at: new Date().toISOString(), autor: 'Responsable Inventada', archivo: null })
    return r.fulfill(json({ id: `g${guardadas.length}`, tipo: a.p_tipo, cliente: 'Cliente' }))
  })
  // Recibos y cobros de la empresa inventada.
  await page.route(/\/rest\/v1\/rpc\/conta_recibos_cobros/, (r) =>
    r.fulfill(json({ recibos: [], sin_ficha: [], gocardless_leido_at: null, bancos: [], banco_cruzado_at: null })))
  await page.route(/\/rest\/v1\/rpc\/conta_impagados/, (r) => r.fulfill(json(impagados())))
  await page.route(/\/rest\/v1\/rpc\/conta_recobro_(modelo|suspensiones|correos)/, (r) =>
    r.fulfill(json(r.request().url().includes('modelo') ? { suspension_dia: null } : [])))
  // EL ENVÍO, INTERCEPTADO: nada sale a nadie. Uno sale; Dos, no (hoy ya salió uno).
  await page.route(/\/functions\/v1\/conta-recobro-enviar/, (r) => {
    const b = r.request().postDataJSON() as Envio
    envios.push(b)
    return r.fulfill(json(b.recibo === RECIBO_UNO
      ? { enviado: true, texto: 'Enviado el aviso 2 de 3 a uno@ejemplo.test por el Gmail de la empresa.' }
      : { enviado: false, texto: 'No ha salido: hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' }))
  })
}

test('cobranza viva · reclamar: el aviso de Recibos y cobros desde la fila, y la propuesta de suspensión', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // De verdad, en staging: «carta» ya es un tipo (para antes en «no es de cobranza», no en el tipo).
  const ajena = '00000000-0000-4000-8000-0000000c0b01'
  const g = await rpc(s, 'conta_crm_cobranza_gestion_guardar', { p_tarea: ajena, p_party: ajena, p_tipo: 'carta', p_nota: 'x' })
  expect(g.status).not.toBe(200)
  expect(String(g.cuerpo.message ?? '')).toContain('no es de cobranza')

  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e reclamar cobranza ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)

  const gestiones: Record<string, unknown>[] = []
  const guardadas: Guardada[] = []
  const envios: Envio[] = []
  await servir(page, gestiones, guardadas, envios)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('.tl-titulo').filter({ hasText: titulo }).click()
  const panel = page.getByRole('region', { name: 'Tarea', exact: true })
  const cobranza = panel.getByRole('region', { name: 'Cobranza' })
  const filas = cobranza.getByTestId('cobranza-fila')
  await expect(filas).toHaveCount(3)
  const uno = filas.filter({ hasText: 'Cliente Inventado Uno' })
  const dos = filas.filter({ hasText: 'Cliente Inventado Dos' })
  const tres = filas.filter({ hasText: 'Cliente Inventado Tres' })

  // La fila «a suspensión» solo propone: su fecha (Madrid) y el botón a Recibos y cobros. Sin «Reclamar».
  await expect(tres).toHaveAttribute('data-estado', 'a_suspension')
  const sus = tres.getByTestId('cobranza-suspension')
  await expect(sus).toContainText(`Propuesta de suspensión desde el ${ddmm(dia(-2))}`)
  await expect(sus).toContainText('aquí no se suspende nada')
  const ir = tres.getByTestId('cobranza-ir-suspension')
  await expect(ir).toHaveText('Abre Recibos y cobros y busca a Cliente Inventado Tres')
  await expect(ir).toHaveAttribute('href', /recibos-y-cobros/)
  await expect(tres.getByTestId('cobranza-reclamar')).toHaveCount(0)

  // Reclamar a Uno: antes, qué sale, a quién y por cuánto (12100 + 350 de recargo, como «Reclamar ahora»).
  await uno.getByTestId('cobranza-reclamar').click()
  const dlg = page.getByTestId('cobranza-dialogo-reclamar')
  const reclamo = dlg.getByTestId('cobranza-reclamo')
  await expect(reclamo).toContainText('El aviso 2 de 3')
  await expect(reclamo).toContainText('Cliente Inventado Uno · uno@ejemplo.test')
  await expect(reclamo).toContainText('124,50 €')
  await expect(dlg.getByTestId('cobranza-reclamo-mes')).toContainText('Recibos y cobros de')
  await expect(dlg.getByTestId('cobranza-reclamo-frase')).toHaveText('Sale el aviso 2 de 3 a Cliente Inventado Uno por 124,50 € (recibo sin número).')
  await expect(dlg).toContainText('La base decide al enviar')
  expect(envios).toHaveLength(0)
  await dlg.getByTestId('cobranza-reclamar-enviar').click()
  const res = dlg.getByTestId('cobranza-reclamo-resultado')
  await expect(res).toHaveAttribute('data-ok', 'true')
  await expect(res).toContainText('Enviado el aviso 2 de 3 a uno@ejemplo.test por el Gmail de la empresa. Apuntada como carta en el historial.')
  expect(envios[0]).toMatchObject({ recibo: RECIBO_UNO, tipo: 'aviso', prueba: false, a_mano: true, importe_cent: 12450, referencia: null, situacion: false })
  expect(guardadas[0]).toMatchObject({ p_tipo: 'carta', p_party: 'p1', p_nota: 'Enviado el aviso 2 de 3 a uno@ejemplo.test por el Gmail de la empresa.' })
  await dlg.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await expect(dlg).toHaveCount(0)
  await expect(cobranza.getByRole('status')).toContainText('Enviado el aviso 2 de 3')
  await expect(uno.getByTestId('cobranza-ultima')).toContainText('Carta de impagado del')

  // Reclamar a Dos desde el menú «⋯»: la base no lo deja salir. El texto en rojo, ninguna gestión y el camino a Recibos.
  await dos.getByTestId('cobranza-menu').click()
  await page.getByTestId('cobranza-menu-reclamar').click()
  const dd = page.getByTestId('cobranza-dialogo-reclamar')
  await expect(dd.getByTestId('cobranza-reclamo')).toContainText('El primer aviso')
  await expect(dd.getByTestId('cobranza-reclamo')).toContainText('100,30 €')
  await dd.getByTestId('cobranza-reclamar-enviar').click()
  const r2 = dd.getByTestId('cobranza-reclamo-resultado')
  await expect(r2).toHaveAttribute('data-ok', 'false')
  await expect(r2).toContainText('No ha salido: hoy ya salió un aviso de este recibo')
  await expect(dd.getByRole('link', { name: 'Abre Recibos y cobros y busca a Cliente Inventado Dos' })).toBeVisible()
  expect(envios[1]).toMatchObject({ recibo: RECIBO_DOS, importe_cent: 9680 + 350 })
  expect(guardadas).toHaveLength(1)
  await dd.getByRole('button', { name: 'Cancelar' }).click()

  // Limpieza: se cancela.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await panel.getByRole('button', { name: 'Estado', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})

test('cobranza viva · la tarjeta «Cobranza de fin de mes» en Cobros', async ({ page }) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const guardados: Record<string, unknown>[] = []
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_ajuste_leer/, (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ encendida: guardados.length > 0, dias_vence: guardados.length ? 7 : 10, cambiado_at: null, puede_cambiar: true }) }))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_ajuste_guardar/, (r) => {
    guardados.push(r.request().postDataJSON() as Record<string, unknown>)
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ encendida: true, dias_vence: 7 }) })
  })
  await page.goto('/conta/crm/cobros')
  const tarjeta = page.getByTestId('cobranza-ajuste')
  await expect(tarjeta).toBeVisible({ timeout: 30_000 })
  await expect(tarjeta).toContainText('Apagada: no nace ninguna tarea de cobranza a fin de mes.')
  await expect(tarjeta.getByTestId('cobranza-ajuste-guardar')).toBeDisabled()
  await tarjeta.getByTestId('cobranza-ajuste-encendida').check()
  await tarjeta.getByTestId('cobranza-ajuste-dias').fill('7')
  await tarjeta.getByTestId('cobranza-ajuste-guardar').click()
  await expect(tarjeta.getByTestId('cobranza-ajuste-frase')).toHaveText('Guardado. Cobranza encendida: el último día hábil del mes nace una tarea por responsable, que vence en 7 días.')
  expect(guardados[0]).toMatchObject({ p_cuenta: CUENTA_A.id, p_encendida: true, p_dias: 7 })
  // De verdad (idempotente): dice qué creó y qué ya estaba.
  await tarjeta.getByTestId('cobranza-generar').click()
  await expect(tarjeta.getByTestId('cobranza-ajuste-frase')).toHaveText(/^(Creadas \d+ tareas? de \d{2}\/\d{4}(: una por responsable con clientes que deben| · \d+ clientes? con deuda sin responsable (?:va|van) a la tarea «Sin responsable»: asígnalos en Reparto y usuarios)\. Ya existían \d+\.|No hay clientes con deuda ahora mismo \()/, { timeout: 30_000 })
  expect(errores).toEqual([])
})
