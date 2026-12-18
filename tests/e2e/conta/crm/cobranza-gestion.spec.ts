// tests/e2e/conta/crm/cobranza-gestion.spec.ts
//
// CBV2 · Cobranza viva (entrega 2) contra staging, en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: las dos RPC nuevas (conta_crm_cobranza_gestion_guardar y conta_crm_cobranza_gestiones) dicen «no es de
//     cobranza» (P0002) de una tarea que no lo es;
//   · la pantalla, con datos inventados (los clientes con deuda de staging son de Cobros, que aquí solo se lee): el menú «⋯»
//     de cada fila, la promesa de pago con fecha (la fila pasa a «Prometido»), la llamada (sale como última gestión), el
//     justificante (imagen o PDF: «Justificante recibido», pendiente de banco), confirmar cobro (con su frase: es solo una
//     marca y no toca Recibos y cobros), el historial de la fila y el enlace «Abrir en Recibos y cobros»;
//   · una promesa vencida vuelve a «Por reclamar» con «Promesa incumplida dd/mm»;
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

const cuota = (gc: string, party: string, cent: number, devuelto: string) => ({
  gc_id: gc, recibo_id: null, party_id: party, cliente: '', codigo: null, mes: '2026-11', estado_gc: 'failed', fecha: devuelto,
  devuelto_el: devuelto, cent, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo: null,
})

const lista = () => ({
  tarea_id: 'x', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: dia(-3), hoy: dia(0), cartera: 4,
  empresas: [{ company_id: '00000000-0000-4000-8000-0000000000e1', empresa: 'Empresa Inventada', hoy: dia(0), cobros_sin_cuota: [], cuotas: [
    cuota('G2E1', 'p1', 48400, '2026-11-10'), cuota('G2E2', 'p2', 12100, '2026-11-12'), cuota('G2E3', 'p3', 9680, '2026-11-15'),
  ] }],
  clientes: [
    { party_id: 'p1', nombre: 'Cliente Inventado Uno', aviso: null, suspendido_desde: null, gestion: null },
    { party_id: 'p2', nombre: 'Cliente Inventado Dos', aviso: null, suspendido_desde: null, gestion: null },
    { party_id: 'p3', nombre: 'Cliente Inventado Tres', aviso: null, suspendido_desde: null, gestion: null },
  ],
})

interface Guardada { p_tipo: string; p_party: string; p_fecha: string | null; p_archivo: string | null; p_nota: string | null; p_importe_cent?: number | null }

/** Sirve la fila de cobranza, su lista y las gestiones (con memoria: lo que se apunta aparece en el historial). */
async function servirCobranza(page: Page, gestiones: Record<string, unknown>[], guardadas: Guardada[], previas: Record<string, unknown>[] = []) {
  gestiones.push(...previas)
  const fila = { id: 'm1', mes: '2026-12', responsable_id: 'u1' }
  await page.route(/\/rest\/v1\/conta_crm_cobranza_mes\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(uno ? fila : [fila]) })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_lista/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(lista()) }))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_gestiones/, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gestiones) }))
  // CBV4 · La promesa va por conta_crm_cobranza_promesa_guardar (con su importe); lo demás, por conta_crm_cobranza_gestion_guardar.
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_(gestion|promesa)_guardar/, (r) => {
    const a = { ...(r.request().postDataJSON() as Guardada), ...(r.request().url().includes('promesa_guardar') ? { p_tipo: 'promesa' } : {}) }
    guardadas.push(a)
    gestiones.unshift({
      id: `g${guardadas.length}`, party_id: a.p_party, tipo: a.p_tipo, fecha_promesa: a.p_fecha, nota: a.p_nota, at: new Date().toISOString(),
      autor: 'Responsable Inventada',
      archivo: a.p_archivo ? { id: a.p_archivo, nombre: 'justificante-inventado.pdf', ruta: 'x/justificante-inventado.pdf' } : null,
    })
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: `g${guardadas.length}`, tipo: a.p_tipo, cliente: 'Cliente' }) })
  })
  // El justificante: ni el archivo ni su fila llegan a staging.
  await page.route(/\/storage\/v1\/object\/conta-crm\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'conta-crm/x' }) }))
  await page.route(/\/rest\/v1\/conta_crm_archivo(\?|$)/, (r) =>
    r.request().method() === 'POST'
      ? r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-4000-8000-00000000a001' }) })
      : r.continue())
}

test('cobranza viva · gestión: promesa, llamada, justificante, confirmar y el historial', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // De verdad, en staging: una tarea que no es de cobranza.
  const ajena = '00000000-0000-4000-8000-0000000c0b01'
  const g1 = await rpc(s, 'conta_crm_cobranza_gestion_guardar', { p_tarea: ajena, p_party: ajena, p_tipo: 'confirmado' })
  expect(g1.status).not.toBe(200)
  expect(String(g1.cuerpo.message ?? '')).toContain('no es de cobranza')
  const g2 = await rpc(s, 'conta_crm_cobranza_gestiones', { p_tarea: ajena })
  expect(String(g2.cuerpo.message ?? '')).toContain('no es de cobranza')

  // Una tarea normal, que luego «es de cobranza» con datos inventados.
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e gestión cobranza ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)

  const gestiones: Record<string, unknown>[] = []
  const guardadas: Guardada[] = []
  await servirCobranza(page, gestiones, guardadas, [
    // Dos tiene una promesa de ayer, sin cobro: vuelve a reclamarse.
    { id: 'gp', party_id: 'p2', tipo: 'promesa', fecha_promesa: dia(-1), nota: null, at: `${dia(-4)}T10:00:00Z`, autor: 'Responsable Inventada', archivo: null },
  ])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const fila = page.locator('.tar-fila-cuerpo').filter({ hasText: titulo })
  await fila.click()
  const panel = page.getByRole('dialog', { name: 'Tarea' })
  const cobranza = panel.getByRole('region', { name: 'Cobranza' })
  const filas = cobranza.getByTestId('cobranza-fila')
  await expect(filas).toHaveCount(3)
  const uno = filas.filter({ hasText: 'Cliente Inventado Uno' })
  const dos = filas.filter({ hasText: 'Cliente Inventado Dos' })
  const tres = filas.filter({ hasText: 'Cliente Inventado Tres' })

  // La promesa vencida de Dos: otra vez por reclamar, con su marca.
  await expect(dos).toHaveAttribute('data-estado', 'por_reclamar')
  await expect(dos).toContainText(`Promesa incumplida ${ddmm(dia(-1))}`)
  await expect(dos.getByTestId('cobranza-ultima')).toContainText('Promesa de pago')

  // Promesa de pago (Uno).
  await uno.getByTestId('cobranza-menu').click()
  await expect(page.getByRole('menuitem', { name: 'Abrir en Recibos y cobros' })).toHaveAttribute('href', /\/conta\/ventas\/clientes-y-cuotas\/cliente\/p1/)
  await page.getByRole('menuitem', { name: 'Promesa de pago' }).click()
  const dlg = page.getByTestId('cobranza-dialogo-promesa')
  await dlg.getByTestId('cobranza-guardar').click()
  await expect(dlg.getByRole('alert')).toContainText('Elige el día')
  await dlg.getByTestId('cobranza-fecha').fill(dia(5))
  await dlg.getByTestId('cobranza-nota').fill('Dice que paga el viernes')
  await dlg.getByTestId('cobranza-guardar').click()
  await expect(dlg).toHaveCount(0)
  // CBV3 · La confirmación avisa de que los avisos de Recibos y cobros no se enteran, con el enlace a esa pantalla.
  await expect(cobranza.getByRole('status')).toContainText(`Promesa de 484,00 € apuntada para el ${ddmm(dia(5))}. Ojo: los avisos de Recibos y cobros no se enteran.`)
  await expect(cobranza.getByTestId('cobranza-aviso-recibos')).toHaveAttribute('href', /recibos-y-cobros/)
  await expect(uno).toHaveAttribute('data-estado', 'prometido')
  await expect(uno).toContainText(`Pagará 484,00 € el ${ddmm(dia(5))}`)
  expect(guardadas[0]).toMatchObject({ p_tipo: 'promesa', p_fecha: dia(5), p_nota: 'Dice que paga el viernes', p_importe_cent: 48400 })

  // Llamada (Uno): sale como última gestión.
  await uno.getByTestId('cobranza-menu').click()
  await page.getByRole('menuitem', { name: 'Registrar llamada o gestión' }).click()
  const dl = page.getByTestId('cobranza-dialogo-llamada')
  await dl.getByTestId('cobranza-guardar').click()
  await expect(dl.getByRole('alert')).toContainText('Cuenta en una línea')
  await dl.getByTestId('cobranza-nota').fill('Contesta su gerente')
  await dl.getByTestId('cobranza-guardar').click()
  await expect(cobranza.getByRole('status')).toContainText('Llamada apuntada en la tarea y en la ficha de Cliente Inventado Uno')
  await expect(uno.getByTestId('cobranza-ultima')).toContainText('Llamada o gestión del')
  await expect(uno.getByTestId('cobranza-ultima')).toContainText('Contesta su gerente')

  // Justificante (Dos): pendiente de banco.
  await dos.getByTestId('cobranza-menu').click()
  await page.getByRole('menuitem', { name: 'Subir justificante' }).click()
  const dj = page.getByTestId('cobranza-dialogo-justificante')
  await dj.getByTestId('cobranza-guardar').click()
  await expect(dj.getByRole('alert')).toContainText('Elige la imagen o el PDF')
  await dj.getByTestId('cobranza-archivo').setInputFiles({ name: 'justificante-inventado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 inventado') })
  await dj.getByTestId('cobranza-guardar').click()
  await expect(cobranza.getByRole('status')).toContainText('Justificante de Cliente Inventado Dos subido («justificante-inventado.pdf»): queda pendiente de banco')
  await expect(dos).toHaveAttribute('data-estado', 'justificante')
  await expect(dos).toContainText('Pendiente de banco')

  // Confirmar cobro (Tres): con su frase; es una marca y la fila sigue debiendo hasta que el banco lo diga.
  await tres.getByTestId('cobranza-menu').click()
  await page.getByRole('menuitem', { name: 'Confirmar cobro' }).click()
  const dc = page.getByTestId('cobranza-dialogo-confirmar')
  await expect(dc).toContainText('no apunta ningún cobro ni toca Recibos y cobros')
  await dc.getByTestId('cobranza-guardar').click()
  await expect(cobranza.getByRole('status')).toContainText('marcado como confirmado. Es una marca de gestión: no se ha apuntado ningún cobro.')
  await expect(tres).toContainText('Cobro confirmado el')
  await expect(tres).toHaveAttribute('data-estado', 'por_reclamar')

  // El historial de Uno (promesa y llamada), con quién y cuándo.
  await uno.getByRole('button', { name: /Historial de gestiones \(2\)/ }).click()
  const hist = uno.getByTestId('cobranza-historial')
  await expect(hist.locator('li')).toHaveCount(2)
  await expect(hist).toContainText('Responsable Inventada')
  await expect(hist).toContainText('Promesa de pago')

  expect(guardadas.map((g) => g.p_tipo)).toEqual(['promesa', 'llamada', 'justificante', 'confirmado'])

  // Limpieza: se cancela.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await panel.getByRole('combobox', { name: 'Estado' }).selectOption('cancelada')
  await expect(aviso).toContainText('Estado: Cancelada')

  expect(errores).toEqual([])
})
