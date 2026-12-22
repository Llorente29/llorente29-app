// tests/e2e/conta/crm/cobranza-promesas.spec.ts
//
// CBV4 · Cobranza viva (entrega 4) contra staging, en ordenador y en móvil, como la cuenta A:
//   · DE VERDAD: conta_crm_cobranza_promesa_guardar (con p_importe_cent) existe (de una tarea que no es de cobranza dice
//     «no es de cobranza», no «function not found») y conta_crm_cobranza_gestiones también;
//   · la pantalla, con datos inventados (los clientes con deuda de staging son de Cobros, que aquí solo se lee): el formulario
//     de promesa trae de serie lo que debe y lo manda en céntimos; el estado de cada promesa en la fila y en el historial
//     (pendiente, cumplida, cumplida en parte con lo que falta, incumplida dd/mm) y el resumen «2 promesas pendientes · 1 incumplida»;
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

const pagada = (gc: string, party: string, cent: number, devuelto: string, pagadoEl: string) => ({
  ...cuota(gc, party, cent, devuelto), pagado_por: 'banco', pagado_el: pagadoEl,
})

/** Cuatro clientes: Uno (484,00 €) apuntará una promesa; Dos, cumplida; Tres, en parte; Cuatro, incumplida; Cinco, pendiente. */
const listaPromesas = () => ({
  tarea_id: 'x', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: dia(-10), hoy: dia(0), cartera: 5,
  empresas: [{ company_id: '00000000-0000-4000-8000-0000000000e1', empresa: 'Empresa Inventada', hoy: dia(0), cobros_sin_cuota: [], cuotas: [
    cuota('G4E1', 'p1', 48400, '2026-11-10'),
    pagada('G4E2', 'p2', 12100, '2026-11-12', dia(-3)),
    pagada('G4E3A', 'p3', 6000, '2026-11-15', dia(-3)), cuota('G4E3B', 'p3', 6100, '2026-11-15'),
    cuota('G4E4', 'p4', 9680, '2026-11-15'),
    cuota('G4E5', 'p5', 7000, '2026-11-15'),
  ] }],
  clientes: ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((n, i) => ({ party_id: `p${i + 1}`, nombre: `Cliente Inventado ${n}`, aviso: null, suspendido_desde: null, gestion: null })),
})

const promesaDe = (id: string, party: string, fecha: string, importe: number | null, at: string) => ({
  id, party_id: party, tipo: 'promesa', fecha_promesa: fecha, importe_prometido_cent: importe, tarea_incumplida_id: null, nota: null, at,
  autor: 'Responsable Inventada', archivo: null,
})

interface Guardada { p_party: string; p_fecha: string | null; p_importe_cent: number | null; p_nota: string | null }

async function servir(page: Page, gestiones: Record<string, unknown>[], guardadas: Guardada[]) {
  const fila = { id: 'm1', mes: '2026-12', responsable_id: 'u1' }
  await page.route(/\/rest\/v1\/conta_crm_cobranza_mes\?/, (r) => {
    const uno = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(uno ? fila : [fila]) })
  })
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_lista/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(listaPromesas()) }))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_gestiones/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gestiones) }))
  await page.route(/\/rest\/v1\/rpc\/conta_crm_cobranza_promesa_guardar/, (r) => {
    const a = r.request().postDataJSON() as Guardada
    guardadas.push(a)
    gestiones.unshift(promesaDe(`g${guardadas.length}`, a.p_party, a.p_fecha ?? dia(1), a.p_importe_cent, new Date().toISOString()))
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: `g${guardadas.length}`, tipo: 'promesa', cliente: 'Cliente' }) })
  })
}

test('cobranza viva · promesas: importe, estado en la fila y en el historial, y el resumen', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // De verdad, en staging: la firma con importe existe y contesta lo de siempre.
  const ajena = '00000000-0000-4000-8000-0000000c0b01'
  const g1 = await rpc(s, 'conta_crm_cobranza_promesa_guardar', { p_tarea: ajena, p_party: ajena, p_fecha: dia(3), p_importe_cent: 12100 })
  expect(g1.status).not.toBe(200)
  expect(String(g1.cuerpo.message ?? '')).toContain('no es de cobranza')
  const g2 = await rpc(s, 'conta_crm_cobranza_gestiones', { p_tarea: ajena })
  expect(String(g2.cuerpo.message ?? '')).toContain('no es de cobranza')

  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.tar-tostada')
  const titulo = `Prueba e2e promesas cobranza ${info.project.name} ${Date.now()}`
  const nueva = page.getByRole('textbox', { name: 'Nueva tarea' })
  await nueva.fill(titulo)
  await nueva.press('Enter')
  await expect(aviso).toContainText(`Tarea creada para ti: «${titulo}»`)

  const gestiones: Record<string, unknown>[] = [
    // Dos prometió 121,00 € y pagó los 121,00 (hace 3 días): cumplida.
    promesaDe('gd', 'p2', dia(-1), 12100, `${dia(-6)}T10:00:00Z`),
    // Tres prometió 121,00 € y pagó 60,00: cumplida en parte, faltan 61,00 €.
    promesaDe('gt', 'p3', dia(-1), 12100, `${dia(-6)}T10:00:00Z`),
    // Cuatro prometió 96,80 € para ayer y no pagó nada.
    promesaDe('gc', 'p4', dia(-1), 9680, `${dia(-6)}T10:00:00Z`),
    // Cinco prometió 70,00 € para dentro de cuatro días.
    promesaDe('gv', 'p5', dia(4), 7000, `${dia(-1)}T10:00:00Z`),
  ]
  const guardadas: Guardada[] = []
  await servir(page, gestiones, guardadas)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('.tl-titulo').filter({ hasText: titulo }).click()
  const panel = page.getByRole('region', { name: 'Tarea', exact: true })
  const cobranza = panel.getByRole('region', { name: 'Cobranza' })
  const filas = cobranza.getByTestId('cobranza-fila')
  await expect(filas).toHaveCount(5)
  const por = (n: string) => filas.filter({ hasText: `Cliente Inventado ${n}` })

  // El estado de cada promesa, en la fila.
  await expect(por('Dos').getByTestId('cobranza-promesa')).toHaveAttribute('data-promesa', 'cumplida')
  await expect(por('Dos').getByTestId('cobranza-promesa')).toContainText('Promesa cumplida: cobrado 121,00 €')
  await expect(por('Tres').getByTestId('cobranza-promesa')).toHaveAttribute('data-promesa', 'parcial')
  await expect(por('Tres').getByTestId('cobranza-promesa')).toContainText('Promesa cumplida en parte: faltan 61,00 €')
  await expect(por('Cuatro').getByTestId('cobranza-promesa')).toHaveAttribute('data-promesa', 'incumplida')
  await expect(por('Cuatro').getByTestId('cobranza-promesa')).toContainText(`Promesa incumplida ${ddmm(dia(-1))}`)
  await expect(por('Cinco').getByTestId('cobranza-promesa')).toHaveAttribute('data-promesa', 'pendiente')
  await expect(por('Cinco').getByTestId('cobranza-promesa')).toContainText(`Pagará 70,00 € el ${ddmm(dia(4))}`)

  // El resumen: 1 pendiente (Cinco) y 1 incumplida (Cuatro) y 1 en parte (Tres).
  await expect(cobranza.getByTestId('cobranza-resumen')).toContainText('1 promesa pendiente · 1 cumplida en parte · 1 incumplida')

  // El historial dice el estado de cada promesa y su importe.
  await por('Cuatro').getByRole('button', { name: /Historial de gestiones \(1\)/ }).click()
  const hist = por('Cuatro').getByTestId('cobranza-historial')
  await expect(hist).toContainText('Promesa de pago')
  await expect(hist).toContainText('96,80 €')
  await expect(hist.getByTestId('cobranza-promesa-historial')).toContainText(`Promesa incumplida ${ddmm(dia(-1))}`)

  // El formulario: trae de serie lo que debe y lo manda en céntimos; con otro importe, ese.
  const uno = por('Uno')
  await uno.getByTestId('cobranza-menu').click()
  await page.getByRole('menuitem', { name: 'Promesa de pago' }).click()
  const dlg = page.getByTestId('cobranza-dialogo-promesa')
  await expect(dlg.getByTestId('cobranza-importe')).toHaveValue('484,00')
  await dlg.getByTestId('cobranza-fecha').fill(dia(5))
  await dlg.getByTestId('cobranza-importe').fill('abc')
  await dlg.getByTestId('cobranza-guardar').click()
  await expect(dlg.getByRole('alert')).toContainText('El importe prometido')
  await dlg.getByTestId('cobranza-importe').fill('200,50')
  await dlg.getByTestId('cobranza-guardar').click()
  await expect(dlg).toHaveCount(0)
  await expect(cobranza.getByRole('status')).toContainText(`Promesa de 200,50 € apuntada para el ${ddmm(dia(5))}.`)
  expect(guardadas[0]).toMatchObject({ p_fecha: dia(5), p_importe_cent: 20050 })
  await expect(uno.getByTestId('cobranza-promesa')).toContainText(`Pagará 200,50 € el ${ddmm(dia(5))}`)
  await expect(cobranza.getByTestId('cobranza-resumen')).toContainText('2 promesas pendientes')

  // Con el importe de serie (lo que debe).
  const cinco = por('Cinco')
  await cinco.getByTestId('cobranza-menu').click()
  await page.getByRole('menuitem', { name: 'Promesa de pago' }).click()
  const d2 = page.getByTestId('cobranza-dialogo-promesa')
  await expect(d2.getByTestId('cobranza-importe')).toHaveValue('70,00')
  await d2.getByTestId('cobranza-fecha').fill(dia(6))
  await d2.getByTestId('cobranza-guardar').click()
  await expect(d2).toHaveCount(0)
  expect(guardadas[1]).toMatchObject({ p_party: 'p5', p_importe_cent: 7000 })

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await panel.getByRole('button', { name: 'Estado', exact: true }).click()
  await panel.getByRole('menuitem', { name: 'Cancelada' }).click()
  await expect(aviso).toContainText('Estado: Cancelada')
  expect(errores).toEqual([])
})
