/// <reference lib="dom" />
// tests/e2e/conta/a19/el-mes.spec.ts
//
// A19 · «El mes» (Cobros del mes), a 1366 y a 1920, fiel a la maqueta 3 aprobada: el título del mes, las cinco cifras
// (que cuadran: se tenía que cobrar = cobrado + devuelto + en curso), el aviso de las cuotas sin cliente, los filtros con
// su cuenta, el buscador, una fila por cliente con su estado en palabras y su frase, las cuotas de un cliente al pulsar su
// nombre (con el concepto de Cegid y el trabajador), la explicación de una cifra al tocarla y el panel «¿Cómo funciona?».
//
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE (una sola llamada,
// conta_lista_del_mes) se simula, como en ../r21/facturar-mes.spec.ts, con datos inventados (T11). Nada se escribe.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/a19'
const MES = '2026-12'

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

type Fila = Record<string, unknown>
const objeto = (r: Route, x: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(x) })

const linea = (id: string, clase: string, cent: number, fecha: string, extra: Fila = {}) =>
  ({ via: 'gocardless', id, clase, cent, fecha, motivo: null, concepto: 'GESTORIA MENSUAL', ...extra })
const recibo = (n: number, nombre: string, estado: string, lineas: Fila[], extra: Fila = {}) => ({
  id: `00000000-0000-4000-8000-0000000a19${String(n).padStart(2, '0')}`, party_id: `00000000-0000-4000-8000-0000000b19${String(n).padStart(2, '0')}`,
  nombre, codigo: 90000 + n, estado, forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0,
  arrastrado_cent: 0, recargo_cent: 0, sin_cargo: false, devuelto_el: null, cobrado_el: null, motivo: null, anulado_motivo: null, lineas, ...extra,
})
const ARR = (id: string, cent: number) => linea(id, 'devuelto', cent, '2026-11-04', { arrastrado: true, origen: '2026-11', recargo: 200, causa: 'insufficient_funds', motivo: 'Sin saldo en la cuenta' })

/** Diciembre de una gestoría inventada, con un cliente de cada caso. */
const LISTA = {
  mes: MES, igualado_at: '2026-12-04T02:19:00Z',
  recibos: [
    recibo(1, 'Construcciones Ficticias, S.A.', 'cobrado', [linea('PMA1', 'cobrado', 12100, '2026-12-04'),
      linea('PMA2', 'cobrado', 2420, '2026-12-04', { concepto: 'GESTION LABORAL ANA PRUEBA EJEMPLO' })], { cobrado_cent: 14520, cobrado_el: '2026-12-04' }),
    recibo(2, 'Talleres de Prueba, S.L.', 'devuelto', [linea('PMB1', 'devuelto', 6050, '2026-12-04', { causa: 'insufficient_funds', motivo: 'Sin saldo en la cuenta' })],
      { devuelto_cent: 6050, devuelto_el: '2026-12-04', motivo: 'Sin saldo en la cuenta' }),
    recibo(3, 'Panadería Inventada, S.L.', 'devuelto', [ARR('PMC0', 3630), linea('PMC1', 'cobrado', 3630, '2026-12-04')],
      { cobrado_cent: 3630, cobrado_el: '2026-12-04', arrastrado_cent: 3630, recargo_cent: 200 }),
    recibo(4, 'Autónomo de Ejemplo', 'mandado', [linea('PMD1', 'mandado', 8470, '2026-12-03')], { mandado_cent: 8470 }),
    recibo(5, 'Alta Nueva de Prueba, S.L.', 'previsto', [linea('PME1', 'previsto', 12100, '2026-12-04')], { previsto_cent: 12100 }),
    recibo(6, 'Ficha Unida de Prueba, S.L.', 'anulado', [linea('PMF1', 'previsto', 4840, '2026-12-04')],
      { previsto_cent: 4840, anulado_motivo: 'Ya no tiene ninguna cuota este mes en GoCardless ni cobros del banco: la ficha se unió a otra o la cuota se quitó.' }),
  ],
  sin_cargo: [{ party_id: '00000000-0000-4000-8000-0000000b1907', nombre: 'Comercio Sin Cuota, S.L.', codigo: 90007, situacion: 'activo', en_gocardless: false }],
  sin_ficha: { cuotas: 2, cent: 13915 },
}

async function simular(page: Page, Q: string) {
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => {
      if (String(x.id) !== Q) return x
      const y: Fila = { ...x, sector: 'gestoria', is_hospitality: false }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = 'Gestoría de Prueba Norte, S.L.'
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  const pedidas: Fila[] = []
  await page.route(/\/rest\/v1\/rpc\/conta_lista_del_mes/, (r) => {
    pedidas.push((r.request().postDataJSON() ?? {}) as Fila)
    return objeto(r, LISTA)
  })
  return pedidas
}

const foto = async (page: Page, nombre: string) => {
  mkdirSync(DIR, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${DIR}/${nombre}.png`, fullPage: true })
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«El mes» a ${ancho}: cinco cifras que cuadran, filtros, buscador, frases, cuotas de un cliente y «¿Cómo funciona?»`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El mes, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    const pedidas = await simular(page, Q)
    await page.goto(`/conta/ventas/clientes-y-cuotas/el-mes?empresa=${Q}&mes=${MES}`, { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Cobros de diciembre de 2026' })).toBeVisible({ timeout: 30_000 })
    expect(pedidas[0]).toEqual({ p_company: Q, p_mes: MES })

    // Las cinco cifras: 145,20 + 60,50 + 36,30 + 84,70 + 121,00 = 447,70 € (lo anulado y lo de noviembre no cuentan).
    const cifras = page.getByRole('region', { name: 'Las cifras del mes' })
    await expect(cifras.getByRole('button')).toHaveCount(5)
    await expect(cifras.getByRole('button').nth(0)).toContainText('447,70 €')
    await expect(cifras.getByRole('button').nth(0)).toContainText('5 clientes · 6 cuotas')
    await expect(cifras.getByRole('button').nth(1)).toContainText('181,50 €')
    await expect(cifras.getByRole('button').nth(2)).toContainText('60,50 €')
    await expect(cifras.getByRole('button').nth(2)).toContainText('y 38,30 € de noviembre (1 cliente)')
    await expect(cifras.getByRole('button').nth(3)).toContainText('205,70 €')
    await expect(cifras.getByRole('button').nth(4)).toContainText('1 cliente')
    await expect(page.locator('.a19-aviso')).toContainText('2 cuotas de GoCardless (139,15 €) aún no tienen cliente')

    // Las filas: estado en palabras y su frase; el anulado, al final.
    const tabla = page.getByRole('table', { name: 'Clientes de diciembre de 2026' })
    await expect(tabla.getByRole('row').filter({ hasText: 'Talleres de Prueba' })).toContainText('Devuelto 04/12 · sin saldo')
    await expect(tabla.getByRole('row').filter({ hasText: 'Talleres de Prueba' })).toContainText('60,50 € del 04/12 sin cobrar: el banco lo devolvió (sin saldo). Hay que reclamárselo.')
    await expect(tabla.getByRole('row').filter({ hasText: 'Construcciones Ficticias' })).toContainText('Cobrado 04/12')
    await expect(tabla.getByRole('row').filter({ hasText: 'Panadería Inventada' })).toContainText('Debe 1 cuota devuelta de noviembre: 36,30 € más 2,00 € de recargo. Este mes pagó 36,30 €.')
    await expect(tabla.getByRole('row').filter({ hasText: 'Comercio Sin Cuota' })).toContainText('Sin cargo este mes')
    await expect(tabla.getByRole('row').last()).toContainText('Anulado')
    await foto(page, `el-mes-${ancho}`)

    // Una cifra explicada al tocarla.
    await cifras.getByRole('button').nth(3).click()
    await expect(page.getByRole('tooltip')).toContainText('Lo que aún no se sabe si se ha cobrado')

    // Filtros y buscador.
    const filtros = page.getByRole('group', { name: 'Qué clientes ver' })
    await filtros.getByRole('button', { name: /^Devueltos/ }).click()
    await expect(tabla.getByRole('row')).toHaveCount(1 + 2)
    await filtros.getByRole('button', { name: /^Sin cargo/ }).click()
    await expect(tabla.getByRole('row')).toHaveCount(1 + 1)
    await filtros.getByRole('button', { name: /^Todos/ }).click()
    await page.getByRole('textbox', { name: 'Buscar cliente' }).fill('90004')
    await expect(tabla.getByRole('row')).toHaveCount(1 + 1)
    await expect(tabla.getByRole('row').nth(1)).toContainText('En curso · 03/12')
    await page.getByRole('textbox', { name: 'Buscar cliente' }).fill('')

    // Las cuotas de un cliente: concepto de Cegid y trabajador.
    await page.getByRole('button', { name: /Construcciones Ficticias/ }).click()
    const cuotas = page.getByRole('list', { name: 'Cuotas de Construcciones Ficticias, S.A.' })
    await expect(cuotas).toContainText('Gestoría mensual (00001)')
    await expect(cuotas).toContainText('Gestión laboral (0008) · Ana Prueba Ejemplo')

    // «¿Cómo funciona?»: el panel lateral.
    await page.getByRole('button', { name: '¿Cómo funciona?' }).click()
    const panel = page.getByRole('dialog', { name: '¿Cómo funciona?' })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('listitem')).toHaveCount(5)
    await foto(page, `el-mes-ayuda-${ancho}`)
    await panel.getByRole('button', { name: 'Cerrar' }).click()
    await expect(panel).toHaveCount(0)

    // Sin jerga en pantalla.
    const texto = (await page.locator('.a19').innerText()).replace(/sin cargo/gi, '')
    expect(texto).not.toMatch(/\b(cargos?|mandatos?|payouts?)\b/i)
    expect(errores).toEqual([])
  })
}
