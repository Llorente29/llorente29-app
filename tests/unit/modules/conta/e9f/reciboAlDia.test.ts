// tests/unit/modules/conta/e9f/reciboAlDia.test.ts
//
// E9f · «Un único dato estés donde estés» (Julio, 11/12). Desde la 20261211T1045, la base rehace el recibo guardado en el
// momento en que cambia lo pagado (K14 del servidor y de la app, la otra vía, el portal, un cargo nuevo de GoCardless, la
// tarjeta y cualquier corrección). Esta prueba vigila el contrato con la pantalla, con la población real de QBO del 11/12
// sin nombres (e9c/qbo1112.ts):
//   · el recibo que deja la base al día (lo que hace conta_recibos_control_igualar con el pago de _conta_cuota_devuelta_pagada,
//     el mismo de conta_impagados) es lo que dice el cálculo en vivo: recibosAlDia no tiene nada que corregir, no hay
//     «Sin número», y «Devuelto: te deben» es teDebenHoy de la base al céntimo; después de CADA camino;
//   · el de antes del E9f (rehecho solo de noche) sí iba por detrás: la prueba lo distingue (no es un espejo);
//   · «Se tenía que cobrar» cuenta solo los recibos DEL MES: ni el «Sin número» ni el recibo que solo lleva lo de meses
//     anteriores suman un recibo con 0 € (medido abajo, antes y después).

import { describe, expect, it } from 'vitest'
import { clasificar, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { cifras, construirFilas, recibosAlDia, teDebenDeLaBase, type ImpagadosBd, type LineaBd, type ReciboBd, type RecibosBd, type SinFichaBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'
import { CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, SIN_FICHA_QBO_1112 } from '../e9c/qbo1112'

const HOY = '2026-12-11'
const MES = '2026-12'

const impDe = (cuotas: readonly CuotaDevuelta[]): ImpagadosBd => ({
  hoy: HOY, empresa: 'Gestoría Inventada',
  cuotas: cuotas.map((c) => ({ gc_id: c.gcId, recibo_id: c.reciboId, party_id: c.partyId, cliente: c.cliente, mes: c.mes, estado_gc: c.estadoGc, fecha: c.fecha,
    devuelto_el: c.devueltoEl, cent: c.cent, motivo: c.motivo, pagado_por: c.pagadoPor, pagado_el: c.pagadoEl, correo: c.correo })),
  cobros_sin_cuota: SIN_CUOTA_QBO_1112.map((s) => ({ party_id: s.partyId, via: s.via, fecha: s.fecha, cent: s.cent })),
  ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: false }, tpv: false, iban: null, avisos: [], paradas: [], recibos_cerrados: [],
  sin_ficha: { cuotas: 2, cent: 16100 },
})

const PAGADO_POR: Record<string, string> = { banco: 'banco', otra_via: 'otra vía', gocardless: 'GoCardless' }

/**
 * Los recibos de diciembre como los deja conta_recibos_control_igualar con estas cuotas (la 2245): las de diciembre, devueltas
 * con su pago si lo tienen; las de noviembre sin pagar, arrastradas; las de noviembre pagadas en diciembre, arrastradas
 * «pagado»; las pagadas antes de diciembre no se arrastran. Estado: devuelto si algo se debe; pagado si no.
 */
function recibosGuardados(cuotas: readonly CuotaDevuelta[]): RecibosBd {
  const partes = [...new Set(cuotas.map((c) => c.partyId))]
  const recibos: ReciboBd[] = []
  partes.forEach((p, i) => {
    const suyas = cuotas.filter((c) => c.partyId === p)
    const dic = suyas.filter((c) => c.mes === MES)
    const nov = suyas.filter((c) => c.mes < MES && !(c.pagadoEl && c.pagadoEl < `${MES}-01`))
    const linea = (c: CuotaDevuelta, x: Partial<LineaBd>): LineaBd => ({
      via: 'gocardless', id: c.gcId, clase: 'devuelto', cent: c.cent, fecha: c.fecha, motivo: c.motivo, concepto: 'GESTORIA MENSUAL', estado_gc: c.estadoGc,
      causa: 'insufficient_funds', pagado_el: null, pagado_via: null, ...x,
    })
    const lineas = [
      ...dic.map((c) => linea(c, c.pagadoEl ? { pagado_el: c.pagadoEl, pagado_via: PAGADO_POR[c.pagadoPor ?? ''] ?? null } : {})),
      ...nov.map((c) => linea(c, { arrastrado: true, origen: c.mes, ...(c.pagadoEl ? { clase: 'pagado', pagado_el: c.pagadoEl, pagado_via: PAGADO_POR[c.pagadoPor ?? ''] ?? null } : {}) })),
    ]
    if (!lineas.length) return
    const debe = lineas.some((l) => (l.clase === 'devuelto' && (l.arrastrado || !l.pagado_el)))
    recibos.push({
      id: `r${i + 1}`, numero: i + 1, party_id: p, nombre: suyas[0].cliente, nif: null, codigo: null, correo: null, movil: null, pagador: null,
      estado: debe ? 'devuelto' : 'pagado', forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0,
      devuelto_cent: dic.reduce((t, c) => t + c.cent, 0), arrastrado_cent: nov.filter((c) => !c.pagadoEl).reduce((t, c) => t + c.cent, 0), recargo_cent: 0, sin_cargo: false,
      devuelto_el: dic.length ? '2026-12-08' : null, cobrado_el: null, motivo: null, anulado_motivo: null, lineas, facturas: [], historial: [],
    })
  })
  const pagadores = [...new Set(SIN_FICHA_QBO_1112.map((x) => x.pagadorId))]
  const sinFicha: SinFichaBd[] = pagadores.map((id, i) => {
    const xs = SIN_FICHA_QBO_1112.filter((x) => x.pagadorId === id)
    return { gc_cliente_id: id, nombre: xs[0].pagador ?? '', nif: null, numero: 900 + i, cuotas: xs.map((x) => ({
      id: x.id, estado_gc: x.estadoGc, fecha: x.fecha, cent: x.cent, motivo: x.motivo, causa: null, devuelto_el: x.fecha, concepto: 'GESTORIA MENSUAL' })) }
  })
  return { mes: MES, recibos, sin_ficha: sinFicha, gocardless_leido_at: null, bancos: [] }
}

/**
 * Lo que el cálculo en vivo (el motor sobre conta_impagados) dice distinto del recibo guardado: cada cuota (pagada o no, y
 * el día), cada estado de recibo (pagado si no debe nada; devuelto si debe) y los recibos «Sin número» que tendría que
 * añadir la pantalla porque la base no los tiene.
 */
function loQueCorrigeLoVivo(bd: RecibosBd, imp: ImpagadosBd): string[] {
  const cs = clasificar(CUOTAS_A_MOTOR(imp), SIN_CUOTA_QBO_1112, HOY)
  const porGc = new Map(cs.map((c) => [c.gcId, c]))
  const dif: string[] = []
  for (const r of bd.recibos) {
    let debe = false
    for (const l of r.lineas.filter((x) => x.via === 'gocardless' && ['devuelto', 'sin_cargo', 'pagado'].includes(x.clase))) {
      const c = porGc.get(l.id)
      const guardado = l.clase === 'pagado' || !!l.pagado_el ? l.pagado_el ?? 'pagada' : 'sin pagar'
      const vivo = c?.pagadoEl ?? 'sin pagar'
      if (guardado !== vivo) dif.push(`${l.id}: guardado ${guardado}, en vivo ${vivo}`)
      if (vivo === 'sin pagar') debe = true
    }
    const estadoVivo = debe ? 'devuelto' : 'pagado'
    if (r.estado !== estadoVivo) dif.push(`recibo ${r.numero}: guardado ${r.estado}, en vivo ${estadoVivo}`)
  }
  // Lo que la pantalla tendría que añadir porque la base no lo tiene: cuotas que se deben fuera de todo recibo.
  const vivo = recibosAlDia(bd, cs, HOY)
  const guardadas = new Set(bd.recibos.flatMap((r) => r.lineas.map((l) => l.id)))
  for (const l of vivo.recibos.flatMap((r) => r.lineas)) if (!guardadas.has(l.id)) dif.push(`${l.id}: no está en ningún recibo y se debe`)
  const n = vivo.recibos.length - bd.recibos.length
  if (n) dif.push(`${n} recibos «Sin número»`)
  return dif
}
const CUOTAS_A_MOTOR = (imp: ImpagadosBd): CuotaDevuelta[] => imp.cuotas.map((c) => ({
  gcId: String(c.gc_id), reciboId: c.recibo_id, partyId: String(c.party_id), cliente: String(c.cliente), mes: String(c.mes), estadoGc: String(c.estado_gc),
  fecha: String(c.fecha), devueltoEl: c.devuelto_el, cent: Number(c.cent), motivo: c.motivo, pagadoPor: c.pagado_por, pagadoEl: c.pagado_el, correo: c.correo ?? null,
}))

/** Un camino que paga (o deja de pagar) una cuota: lo que diría _conta_cuota_devuelta_pagada después. */
const conPago = (gcId: string, por: string | null, el: string | null): CuotaDevuelta[] =>
  CUOTAS_QBO_1112.map((c) => (c.gcId === gcId ? { ...c, pagadoPor: por, pagadoEl: el } : c))

// Una cuota de diciembre sin pagar, una de noviembre sin pagar y la de noviembre pagada en noviembre, de la población.
const DIC = CUOTAS_QBO_1112.find((c) => c.mes === MES && !c.pagadoEl)!
const NOV = CUOTAS_QBO_1112.find((c) => c.mes === '2026-11' && !c.pagadoEl)!
const NOV_PAGADA = CUOTAS_QBO_1112.find((c) => c.mes === '2026-11' && c.pagadoEl)!

describe('E9f · el recibo guardado, al día con el cálculo en vivo después de cada camino', () => {
  const caminos: [string, CuotaDevuelta[]][] = [
    ['la lectura de la noche (nada cambia)', [...CUOTAS_QBO_1112]],
    ['K14 casa con el banco una cuota de diciembre', conPago(DIC.gcId, 'banco', '2026-12-11')],
    ['K14 casa con el banco una cuota de noviembre (arrastrada)', conPago(NOV.gcId, 'banco', '2026-12-11')],
    ['«pagado por otra vía» (Clientes y cuotas, el portal)', conPago(DIC.gcId, 'otra_via', '2026-12-10')],
    ['un cargo nuevo de GoCardless por la cuota', conPago(NOV.gcId, 'gocardless', '2026-12-09')],
    ['una corrección descasa lo pagado (la 2331 del K14f)', conPago(NOV_PAGADA.gcId, null, null)],
  ]
  for (const [camino, cuotas] of caminos) {
    it(`${camino}: lo guardado es lo vivo, y «te deben» es el de la base`, () => {
      const imp = impDe(cuotas)
      const bd = recibosGuardados(cuotas)
      expect(loQueCorrigeLoVivo(bd, imp)).toEqual([])
      const c = cifras(construirFilas(bd, imp))
      expect(c.devuelto.cent).toBe(teDebenDeLaBase(imp))
    })
  }

  it('el recibo de antes del E9f (rehecho solo de noche) iba por detrás: la prueba lo ve', () => {
    const despues = conPago(DIC.gcId, 'banco', '2026-12-11')
    expect(loQueCorrigeLoVivo(recibosGuardados(CUOTAS_QBO_1112), impDe(despues))).toEqual([`${DIC.gcId}: guardado sin pagar, en vivo 2026-12-11`, expect.stringMatching(/^recibo \d+: guardado devuelto, en vivo pagado$/)].slice(0, CUOTAS_QBO_1112.filter((c) => c.partyId === DIC.partyId && !c.pagadoEl).length === 1 ? 2 : 1))
    // Lo del 11/12 (K14f devolvió a «debe» una de noviembre que el recibo daba por pagada antes de diciembre): no estaba.
    const descasada = conPago(NOV_PAGADA.gcId, null, null)
    expect(loQueCorrigeLoVivo(recibosGuardados(CUOTAS_QBO_1112), impDe(descasada))).toContain(`${NOV_PAGADA.gcId}: no está en ningún recibo y se debe`)
  })
})

describe('E9f · «Se tenía que cobrar» cuenta solo los recibos del mes', () => {
  const imp = impDe(CUOTAS_QBO_1112)
  const bd = recibosGuardados(CUOTAS_QBO_1112)
  const conDic = new Set(CUOTAS_QBO_1112.filter((c) => c.mes === MES).map((c) => c.partyId))
  const soloAntes = bd.recibos.filter((r) => !conDic.has(r.party_id))

  it('medido con la población: el recibo que solo lleva lo de noviembre no es un recibo de diciembre', () => {
    const f = construirFilas(bd, imp)
    const c = cifras(f)
    // Antes (main): todos los recibos vivos y los dos sin ficha. Después: solo los que llevan algo de diciembre.
    const todos = f.filter((x) => !x.anulado).length
    expect([bd.recibos.length, soloAntes.length, todos]).toEqual([39, 12, 41])
    expect(c.seTenia.recibos).toBe(todos - soloAntes.length)
    expect(c.seTenia.recibos).toBe(conDic.size + 2)
    expect(c.seTenia.clientes).toBe(conDic.size + 2)
    // Lo que se debe de antes sigue en «te deben»; la lista no esconde ninguna fila (regla 7).
    expect(c.devuelto.cent).toBe(teDebenDeLaBase(imp))
    expect(f.filter((x) => !x.delMes).every((x) => x.importeCent === 0 && x.debeCent > 0)).toBe(true)
  })

  it('el «Sin número» (sin recibo este mes, solo debe de antes) no suma un recibo con 0 € a «Se tenía que cobrar»', () => {
    const solo = soloAntes[0]
    const sinSuRecibo = { ...bd, recibos: bd.recibos.filter((r) => r.party_id !== solo.party_id) }
    const filas = construirFilas(sinSuRecibo, imp)
    const sn = filas.find((x) => x.partyId === solo.party_id)!
    expect(sn.numero).toBe('Sin número')
    expect([sn.delMes, sn.importeCent]).toEqual([false, 0])
    const c = cifras(filas)
    expect(c.seTenia).toEqual(cifras(construirFilas(bd, imp)).seTenia)
    expect(c.devuelto.cent).toBe(teDebenDeLaBase(imp))
  })

  it('el pagador sin ficha con lo devuelto de meses anteriores: se debe, pero no es de este mes', () => {
    const antes: SinFichaBd = { gc_cliente_id: 'CU-E9F-SF9', nombre: 'Pagador Antiguo Inventado', nif: null, numero: 0, cuotas: [
      { id: 'PM-E9F-SF9', estado_gc: 'failed', fecha: '2026-11-04', cent: 5000, motivo: 'Sin saldo en la cuenta', causa: null, devuelto_el: '2026-11-06', concepto: 'GESTORIA MENSUAL' }] }
    const filas = construirFilas(bd, { ...imp, sin_ficha: { cuotas: 3, cent: 21100 } }, undefined, [antes])
    const f = filas.find((x) => x.clave === 'gc:CU-E9F-SF9')!
    expect([f.numero, f.delMes, f.importeCent, f.debeCent]).toEqual(['Sin número', false, 0, 5000])
    expect(cifras(filas).seTenia).toEqual(cifras(construirFilas(bd, imp)).seTenia)
  })
})
