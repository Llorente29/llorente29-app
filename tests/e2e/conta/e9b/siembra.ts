/// <reference lib="dom" />
// tests/e2e/conta/e9b/siembra.ts
//
// E9b · Lo que lee «Recibos y cobros», simulado: la empresa de prueba como gestoría (como la e2e de la Q10) y las dos
// lecturas de la pantalla (conta_recibos_cobros y conta_impagados), con la forma de las de producción del 10/12 y todo
// inventado (T11): nombres, NIF de ceros, IBAN del banco 9999. Nada se escribe.
// Paso 2: también la tabla de las paradas (conta_recobro_parada) y las dos funciones del R24r que escriben
// (conta_recobro_parar y conta_recobro_incobrable), simuladas con las frases de las de producción: lo que «escriben»
// cambia lo que se lee después, en memoria del navegador de la prueba. Ni staging ni producción reciben nada.
// Paso 3: también lo del banco de K14 (conta_banco_cobro con su movimiento y su banco, conta_banco_cobro_recibo) y las tres
// funciones que usa «Cobrado por otra vía» (conta_banco_cobro_decidir, conta_banco_cobros_datos y conta_banco_cobros_guardar).
// El motor K14 que casa es el de verdad (corre en el navegador); lo que guarda paga la cuota en lo que lee conta_impagados
// (pagado_por «banco»), como hace la base con _conta_cuota_devuelta_pagada.
// E9f · Y lo que hace la base sola al confirmar conta_banco_cobros_guardar (los disparadores de la 20261211T1045): rehace
// los recibos como conta_recibos_control_igualar —la entrada casada entra en el recibo de su cliente como línea «mov:»
// cobrada, con lo cobrado y su día—; la pantalla ya no lo pide. Y la lectura de las casadas del mes (conta_banco_cobro con
// estado=casado: su recargo y su cobro del mes).

import type { Page, Route } from '@playwright/test'

type Fila = Record<string, unknown>

/** Paso 5 · El nombre (inventado) del despacho de la cuenta de prueba: sale en «Lo decide …», nunca «QBO». */
export const DESPACHO = 'Gestoría Inventada Sur'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })

/** Hoy en Madrid (AAAA-MM-DD) y un día desde hoy. */
export const hoy = () => fijado ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
let fijado: string | null = null
/** Los cargos de la siembra son de hace seis días: del 1 al 6 caerían en el mes anterior y el recibo de este mes no
 *  cuadraría. Esos días, la siembra y el navegador van al último día del mes pasado (se llama antes de `simular`). */
export async function alMesPasadoSiAcabaDeEmpezar(page: Page) {
  fijado = null
  const d = hoy()
  if (Number(d.slice(8)) > 6) return
  fijado = new Date(Date.parse(`${d.slice(0, 7)}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  await page.clock.setFixedTime(new Date(`${fijado}T12:00:00Z`))
}
const dia = (n: number) => new Date(Date.parse(`${hoy()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

const cobrada = (id: string, cent: number, fecha: string, concepto = 'GESTORIA MENSUAL') => ({ via: 'gocardless', id, clase: 'cobrado', cent, fecha, motivo: null, concepto, estado_gc: 'paid_out' })
const devuelta = (id: string, cent: number, fecha: string, causa = 'insufficient_funds', motivo = 'Sin saldo en la cuenta') =>
  ({ via: 'gocardless', id, clase: 'devuelto', cent, fecha, motivo, concepto: 'GESTORIA MENSUAL', estado_gc: causa === 'refund_requested' ? 'charged_back' : 'failed', causa })

/** Paso 3 · Los movimientos del banco que K14 no ha casado (inventados, banco 9999). */
export const MOV_4 = '00000000-0000-4000-8000-0000000e9d01'
export const MOV_OTRO = '00000000-0000-4000-8000-0000000e9d02'
function movimientos(mes: string) {
  return [
    { movement_id: MOV_4, fecha: dia(-1), importe: 74.6, via: 'transferencia', estado: 'por_confirmar', ordenante: 'PERSONA INVENTADA DOS', porque: 'El que paga: «PERSONA INVENTADA DOS» se parece, pero no basta (2 palabras)', party_id: null,
      concepto: `TRANSFERENCIA, PERSONA INVENTADA DOS, REC ${mes}/0004` },
    { movement_id: MOV_OTRO, fecha: dia(-2), importe: 120, via: 'transferencia', estado: 'sin_cliente', ordenante: 'OTRA EMPRESA INVENTADA SL', porque: 'Ningún cliente se llama «OTRA EMPRESA INVENTADA SL»', party_id: null,
      concepto: 'TRANSFERENCIA, OTRA EMPRESA INVENTADA SL, FACTURA 12' },
  ].map((m) => ({ ...m, recargo: 0, cobro: 0, decidido_en: null as string | null, decidido_party: null as string | null, recibos: [] as { gc_id: string; importe: number }[] }))
}

/** Los recibos del mes de hoy: cobrados (uno con su factura), uno en curso, tres devueltos, uno anulado y un pagador sin ficha. */
export function recibosDelMes(mes: string) {
  const cargo = dia(-6)
  const devuelto = dia(-6)
  const r = (n: number, nombre: string, nif: string | null, x: Fila) => ({
    id: `00000000-0000-4000-8000-0000000e9b0${n}`, numero: n, party_id: `00000000-0000-4000-8000-0000000e9c0${n}`, nombre, nif, codigo: 4300000 + n,
    correo: `cliente${n}@ejemplo.test`, movil: null, pagador: `${nombre} (pagador)`, estado: 'cobrado', forma_pago: 'gocardless',
    previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0, arrastrado_cent: 0, recargo_cent: 0, sin_cargo: false, devuelto_el: null, cobrado_el: null,
    motivo: null, anulado_motivo: null, lineas: [], facturas: [], historial: [], ...x,
  })
  return {
    mes,
    recibos: [
      r(1, 'Asesorados de Prueba, S.L.', 'B00000001', { cobrado_cent: 20570, cobrado_el: cargo, lineas: [cobrada('PM-E9B-1', 20570, cargo)],
        facturas: [{ id: 'f1', numero: '2026/1/9001', fecha: dia(-1), estado: 'issued' }] }),
      r(2, 'Cliente Cobrado Inventado', '00000000T', { cobrado_cent: 7260, cobrado_el: cargo, lineas: [cobrada('PM-E9B-2', 7260, cargo)] }),
      r(3, 'Cambios de Ejemplo, S.L.', 'B00000003', { estado: 'devuelto', devuelto_cent: 27830, devuelto_el: devuelto, motivo: 'El banco lo ha devuelto',
        lineas: [{ ...devuelta('PM-E9B-3a', 3630, cargo, 'refer_to_payer', 'El banco lo ha devuelto: el cliente tiene que hablar con su banco'), concepto: 'CONTASIMPLE SOFTWARE' },
          devuelta('PM-E9B-3b', 24200, cargo, 'refer_to_payer', 'El banco lo ha devuelto: el cliente tiene que hablar con su banco')] }),
      r(4, 'Persona Inventada Dos', '00000000T', { estado: 'devuelto', devuelto_cent: 7260, devuelto_el: devuelto, lineas: [devuelta('PM-E9B-4', 7260, cargo)],
        // E9e · Lo que propone K14 para el 4: la transferencia de 74,60 € (la cuota y sus gastos de devolución), por confirmar.
        propuestas: [{ movement_id: MOV_4, fecha: dia(-1), cent: 7460, ordenante: 'PERSONA INVENTADA DOS', via: 'transferencia', estado: 'por_confirmar', por: 'importe', porque: 'Trae justo lo que debe: 74,60 €' }],
        historial: [{ de: 'devuelto', a: 'devuelto', texto: 'Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco.', quien: 'Persona de Prueba', cuando: `${dia(-3)}T10:00:00Z` }] }),
      r(5, 'Reclamante de Prueba, S.L.', 'B00000005', { estado: 'devuelto', devuelto_cent: 2420, devuelto_el: devuelto, lineas: [devuelta('PM-E9B-5', 2420, cargo, 'refund_requested', 'El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)')] }),
      r(6, 'En Curso de Prueba, S.L.', 'B00000006', { estado: 'mandado', mandado_cent: 4477, lineas: [{ ...cobrada('PM-E9B-6', 4477, dia(1)), clase: 'mandado', estado_gc: 'submitted' }] }),
      // A19c (#1089): solo cuotas canceladas antes de cobrarse → recibo «Anulado», sin cifras, con sus líneas «Anulada» y su motivo.
      r(7, 'Anulado de Prueba, S.L.', 'B00000007', { estado: 'anulado', forma_pago: null,
        anulado_motivo: 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.',
        lineas: [{ ...cobrada('PM-E9B-7a', 5300, cargo), clase: 'anulada', estado_gc: 'cancelled' }, { ...cobrada('PM-E9B-7b', 1815, cargo), clase: 'anulada', estado_gc: 'cancelled' }] }),
    ],
    sin_ficha: [{ gc_cliente_id: 'CU-E9B-8', nombre: 'Pagador Sin Ficha de Prueba', nif: null, numero: 8,
      cuotas: [{ id: 'PM-E9B-8', estado_gc: 'failed', fecha: cargo, cent: 15730, motivo: 'Sin saldo en la cuenta', causa: 'insufficient_funds', devuelto_el: devuelto, concepto: 'GESTORIA MENSUAL' }] }],
    gocardless_leido_at: `${hoy()}T02:00:00Z`,
    bancos: [{ nombre: 'Banco de Prueba', hasta: dia(-2) }],
    // E9e · La última pasada de K14 (la de la lectura de cada noche, después de GoCardless).
    banco_cruzado_at: `${hoy()}T02:19:00Z`,
  }
}

/** Lo devuelto y su recobro: el 3 lleva dos avisos, el 4 «dice que ha pagado». «Reclamar solo» apagado y sin TPV. */
export function impagados(mes: string, recibos: ReturnType<typeof recibosDelMes>) {
  const cuota = (gc: string, n: number, cent: number, x: Fila = {}) => {
    const rec = recibos.recibos[n - 1]
    return { gc_id: gc, recibo_id: rec.id, party_id: rec.party_id, cliente: rec.nombre, mes, estado_gc: 'failed', fecha: dia(-6), devuelto_el: dia(-6), cent,
      motivo: 'Sin saldo en la cuenta', pagado_por: null, pagado_el: null, correo: rec.correo, ...x }
  }
  return {
    hoy: hoy(), desde: '2026-11-01', empresa: 'Gestoría de Prueba Norte',
    cuotas: [cuota('PM-E9B-3a', 3, 3630), cuota('PM-E9B-3b', 3, 24200), cuota('PM-E9B-4', 4, 7260), cuota('PM-E9B-5', 5, 2420, { estado_gc: 'charged_back' })],
    cobros_sin_cuota: [], sin_ficha: { cuotas: 1, cent: 15730 }, sin_asignar: { cobros: 0, cent: 0 },
    ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: false, reclamar_solo_at: null, reclamar_solo_por: null, actualizar_bitrix24: false },
    tpv: false, iban: 'ES0099990000000000000000',
    avisos: [{ recibo_id: recibos.recibos[2].id, n: 1, el: dia(-6) }, { recibo_id: recibos.recibos[2].id, n: 2, el: dia(-3) }],
    paradas: [{ recibo_id: recibos.recibos[3].id, parada: 'dice_que_ha_pagado' }],
    recibos_cerrados: [],
  }
}

/** Lo que llamó la pantalla a las funciones que escriben (para comprobar a qué recibo y con qué). */
export interface Escrito { f: string; args: Fila }

/** Las paradas con quién y cuándo (la tabla conta_recobro_parada): la del 4, el día de su historial. */
const detalleDe = (recibos: ReturnType<typeof recibosDelMes>) => [{ recibo_id: recibos.recibos[3].id, parada: 'dice_que_ha_pagado', por: 'Persona de Prueba', at: `${dia(-3)}T10:00:00Z` }]

/** La empresa de prueba, como gestoría (copiado de la e2e de la Q10), las lecturas de la pantalla y las operaciones. */
export async function simular(page: Page, Q: string): Promise<{ mes: string; escritos: Escrito[]; paradaDel4Hace: (dias: number) => void }> {
  const mes = hoy().slice(0, 7)
  const rec = recibosDelMes(mes)
  const imp = impagados(mes, rec)
  let detalle: Fila[] = detalleDe(rec)
  const escritos: Escrito[] = []
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => {
      if (String(x.id) !== Q) return x
      const y: Fila = { ...x, sector: 'gestoria', is_hospitality: false, tax_id: 'B00000000', fiscal_street: 'Calle Inventada 1', fiscal_postal_code: '28000', fiscal_city: 'Madrid', email: 'gestoria@ejemplo.test' }
      for (const k of ['legal_name', 'trade_name', 'name', 'nombre', 'commercial_name']) if (k in y) y[k] = 'Gestoría de Prueba Norte, S.L.'
      // Paso 5 · El nombre del despacho de la cuenta (accounts.name por company_account_id_fkey), para «Lo decide …».
      if ('cuenta' in y) y.cuenta = { name: DESPACHO }
      return y
    }
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  await page.route(/\/rest\/v1\/rpc\/(conta_recibos_cobros|conta_impagados)/, (r) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(r.request().url())![1]
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (f === 'conta_recibos_cobros') return json(r, cuerpo.p_mes === mes ? rec : { mes: cuerpo.p_mes, recibos: [], sin_ficha: [], gocardless_leido_at: rec.gocardless_leido_at, bancos: rec.bancos, banco_cruzado_at: rec.banco_cruzado_at })
    return json(r, imp)
  })
  // CS1 · Los recibos del cliente que lee la tabla de la situación del aviso (solo sus conceptos).
  // CSF2 · Lo cobrado sin factura: la empresa de prueba no está vigilada (cobrado_sin_factura.spec.ts pone las suyas).
  await page.route(/\/rest\/v1\/rpc\/conta_cobrado_sin_factura/, (r) => json(r, { aplica: false }))
  await page.route(/\/rest\/v1\/conta_recibo_control\?/, (r) => json(r, /party_id=eq\.00000000-0000-4000-8000-0000000e9c03/.test(r.request().url())
    ? [{ mes, lineas: [{ id: 'PM-E9B-3a', concepto: 'GESTORIA MENSUAL' }, { id: 'PM-E9B-3b', concepto: 'IMPUESTO DE SOCIEDADES' }] }] : []))
  await page.route(/\/rest\/v1\/conta_recobro_parada\?/, (r) => json(r, detalle))
  await page.route(/\/rest\/v1\/rpc\/(conta_recobro_parar|conta_recobro_incobrable)/, (r) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(r.request().url())![1]
    const args = (r.request().postDataJSON() ?? {}) as Fila
    escritos.push({ f, args })
    const id = String(args.p_recibo)
    if (f === 'conta_recobro_parar') {
      // «Pausar los avisos» lo hace quien no es administrador ni encargado: la base lo para con su frase (como en producción).
      if (args.p_parada === 'pausado') {
        return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'Solo un administrador o un encargado para o sigue un recobro.', details: null, hint: null }) })
      }
      imp.paradas = imp.paradas.filter((p) => p.recibo_id !== id)
      detalle = detalle.filter((p) => p.recibo_id !== id)
      if (args.p_parada === null) return json(r, { frase: 'El recobro sigue: vuelven a tocar los avisos.' })
      imp.paradas.push({ recibo_id: id, parada: String(args.p_parada) })
      detalle.push({ recibo_id: id, parada: String(args.p_parada), por: 'Persona de Prueba', at: new Date().toISOString() })
      return json(r, { frase: 'Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco.' })
    }
    const x = rec.recibos.find((y) => y.id === id)
    if (x) x.estado = 'incobrable'
    imp.recibos_cerrados.push({ recibo_id: id, estado: 'incobrable' } as never)
    return json(r, { frase: 'Dado por incobrable: no salen más avisos.' })
  })
  // Paso 3 · Lo del banco de K14.
  const banco = movimientos(mes)
  const conMovimiento = (m: (typeof banco)[number]) => ({ ...m, company_id: Q, bank_movement: { bank_concept: m.concepto, treasury_account: { name: 'Banco de Prueba, cuenta 9999', short_name: 'Banco de Prueba' } } })
  await page.route(/\/rest\/v1\/conta_banco_cobro\?/, (r) => {
    const u = decodeURIComponent(r.request().url())
    const uno = /movement_id=eq\.([0-9a-f-]+)/.exec(u)?.[1]
    if (/estado=eq\.casado/.test(u)) return json(r, banco.filter((m) => m.estado === 'casado').map((m) => ({ movement_id: m.movement_id, recargo: m.recargo, cobro: m.cobro })))
    if (uno) {
      const m = banco.find((x) => x.movement_id === uno)!
      return json(r, { estado: m.estado, fecha: m.fecha, importe: m.importe, via: m.via, recargo: m.recargo, cobro: m.cobro })
    }
    return json(r, banco.filter((m) => ['por_confirmar', 'sin_cliente'].includes(m.estado) && !m.decidido_en).map(conMovimiento))
  })
  await page.route(/\/rest\/v1\/conta_banco_cobro_recibo\?/, (r) => {
    const id = /movement_id=eq\.([0-9a-f-]+)/.exec(decodeURIComponent(r.request().url()))?.[1]
    return json(r, (banco.find((m) => m.movement_id === id)?.recibos ?? []).map((x) => ({ gc_id: x.gc_id })))
  })
  // E9f · Lo que hace la base al confirmar una escritura de lo pagado (los disparadores e9f_recibos_al_dia): los recibos
  // del mes, rehechos como conta_recibos_control_igualar. Se apunta como «rehace la base», no como una llamada de la pantalla.
  const rehaceLaBase = () => {
    escritos.push({ f: 'rehace la base', args: { p_company: null } })
    for (const m of banco.filter((y) => y.estado === 'casado' && y.party_id && y.fecha.slice(0, 7) === mes)) {
      const x = rec.recibos.find((y) => y.party_id === m.party_id)
      if (!x) continue
      const id = `mov:${m.movement_id}`
      const lineas = x.lineas as Fila[]
      if (!lineas.some((l) => l.id === id)) lineas.push({ via: m.via, id, clase: 'cobrado', cent: Math.round(m.importe * 100), fecha: m.fecha, motivo: null, concepto: null, estado_gc: null })
      const cobradas = lineas.filter((l) => l.clase === 'cobrado' && !l.arrastrado)
      Object.assign(x, { cobrado_cent: cobradas.reduce((t, l) => t + Number(l.cent), 0), cobrado_el: cobradas.map((l) => String(l.fecha)).sort().at(-1) ?? null })
    }
  }
  await page.route(/\/rest\/v1\/rpc\/conta_recibos_control_rehacer/, (r) => {
    // E9f · La pantalla ya no la llama: si la llamara, se ve en «escritos» y la prueba lo dice.
    escritos.push({ f: 'conta_recibos_control_rehacer', args: (r.request().postDataJSON() ?? {}) as Fila })
    return json(r, { meses: [], frase: '' })
  })
  await page.route(/\/rest\/v1\/rpc\/(conta_banco_cobro_decidir|conta_banco_cobros_datos|conta_banco_cobros_guardar)/, (r) => {
    const f = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(r.request().url())![1]
    const args = (r.request().postDataJSON() ?? {}) as Fila
    escritos.push({ f, args })
    if (f === 'conta_banco_cobro_decidir') {
      const m = banco.find((x) => x.movement_id === args.p_movement)!
      m.decidido_party = String(args.p_party)
      m.decidido_en = new Date().toISOString()
      const x = rec.recibos.find((y) => y.party_id === args.p_party)!
      return json(r, `Apuntado: la entrada del ${m.fecha.slice(8, 10)}/${m.fecha.slice(5, 7)} de ${Math.floor(m.importe)},${String(Math.round(m.importe * 100) % 100).padStart(2, '0')} € es de ${x.nombre}.`)
    }
    if (f === 'conta_banco_cobros_datos') {
      const pagadas = new Set(banco.flatMap((m) => m.recibos.map((x) => x.gc_id)))
      return json(r, {
        aplica: true,
        entradas: banco.map((m) => ({ id: m.movement_id, fecha: m.fecha, importe: m.importe, concepto: m.concepto })),
        clientes: rec.recibos.map((x) => ({ party_id: x.party_id, nombre: x.nombre, nif: x.nif, nombres_gc: [] })),
        recibos: imp.cuotas.filter((c) => !pagadas.has(String(c.gc_id))).map((c) => ({ gc_id: c.gc_id, party_id: c.party_id, fecha: c.fecha, importe: Number(c.cent) / 100 })),
        decisiones: banco.filter((m) => m.decidido_en).map((m) => ({ movement_id: m.movement_id, party_id: m.decidido_party, ninguno: false })),
      })
    }
    // conta_banco_cobros_guardar: lo que casó el motor, y las cuotas que paga quedan pagadas por el banco.
    for (const x of (args.p_filas ?? []) as Fila[]) {
      const m = banco.find((y) => y.movement_id === x.movement_id)
      if (!m) continue
      Object.assign(m, { estado: x.estado, party_id: x.party_id, recargo: x.recargo, cobro: x.cobro, recibos: x.recibos })
      for (const q of (x.recibos ?? []) as { gc_id: string }[]) {
        const c = imp.cuotas.find((y) => y.gc_id === q.gc_id)
        if (c) Object.assign(c, { pagado_por: 'banco', pagado_el: m.fecha })
      }
    }
    rehaceLaBase()
    return json(r, { guardadas: banco.length, casados: banco.filter((m) => m.estado === 'casado').length, casados_importe: 0, por_confirmar: 0, por_confirmar_importe: 0, tarjeta_importe: 0, recibos: 0 })
  })

  return {
    mes, escritos,
    // La parada del 4, puesta hace n días (para ver el aviso a la gestoría a los 5 días).
    paradaDel4Hace: (n: number) => { detalle = detalle.map((p) => (p.recibo_id === rec.recibos[3].id ? { ...p, at: `${dia(-n)}T10:00:00Z` } : p)) },
  }
}
