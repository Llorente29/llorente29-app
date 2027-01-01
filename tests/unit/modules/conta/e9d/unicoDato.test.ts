// tests/unit/modules/conta/e9d/unicoDato.test.ts
//
// E9d · «Un único dato, estés donde estés» (Julio, 11/12 09:36). La pantalla «Recibos y cobros» (diciembre, el mes de hoy)
// y el informe «Situación de cobros» dicen lo mismo de lo que se debe, al céntimo, aunque el recibo guardado vaya por detrás.
//
// La población es la real de QBO del 11/12 sin nombres (e9c/qbo1112.ts: las 86 cuotas de conta_impagados, las 2 de
// pagadores sin ficha y lo cargado por GoCardless). Los recibos de diciembre se arman como los deja la lectura de la noche
// (cada cliente, su recibo con sus cuotas de diciembre y lo que debe de noviembre arrastrado) y se reproduce lo medido en
// producción el 11/12: el recibo se rehízo a las 03:19 UTC cuando una cuota de noviembre de 96,80 € se daba por pagada, y
// K14f la devolvió a «debe» a las 06:11. Con el recibo así la pantalla decía 6.876,90 € y el PDF 6.973,70 €.

import { describe, expect, it } from 'vitest'
import { clasificar, euros } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { calcularSituacion } from '../../../../../src/modules/conta/facturacion/recibos/situacion'
import { cifras, construirFilas, teDebenDeLaBase, teDebenNoCuadra, type ImpagadosBd, type LineaBd, type ReciboBd, type RecibosBd, type SinFichaBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'
import { debePorCliente, teDebenHoy } from '../../../../../src/modules/conta/facturacion/recibos/teDeben'
import { CARGADO_QBO_1112, CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, SIN_FICHA_QBO_1112 } from '../e9c/qbo1112'

const HOY = '2026-12-11'
const MES = '2026-12'
/** La cuota de noviembre que K14f devolvió a «debe» (en la población, la de 96,80 € de un cliente que también debe otras). */
const K14F = 'PM-E9C-041'

/** conta_impagados tal cual (lo que lee la pantalla y el PDF), desde la población. */
const IMP: ImpagadosBd = {
  hoy: HOY, empresa: 'Gestoría Inventada',
  cuotas: CUOTAS_QBO_1112.map((c) => ({ gc_id: c.gcId, recibo_id: c.reciboId, party_id: c.partyId, cliente: c.cliente, mes: c.mes, estado_gc: c.estadoGc, fecha: c.fecha,
    devuelto_el: c.devueltoEl, cent: c.cent, motivo: c.motivo, pagado_por: c.pagadoPor, pagado_el: c.pagadoEl, correo: c.correo })),
  cobros_sin_cuota: SIN_CUOTA_QBO_1112.map((s) => ({ party_id: s.partyId, via: s.via, fecha: s.fecha, cent: s.cent })),
  ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: false }, tpv: false, iban: null, avisos: [], paradas: [], recibos_cerrados: [],
  sin_ficha: { cuotas: 2, cent: 16100 },
}

const linea = (c: (typeof CUOTAS_QBO_1112)[number], x: Partial<LineaBd> = {}): LineaBd => ({
  via: 'gocardless', id: c.gcId, clase: 'devuelto', cent: c.cent, fecha: c.fecha, motivo: c.motivo, concepto: 'GESTORIA MENSUAL', estado_gc: c.estadoGc,
  causa: 'insufficient_funds', ...(c.mes < MES ? { arrastrado: true, origen: c.mes } : {}), ...x,
})

/** Los recibos de diciembre como los deja la lectura de la noche; `rehechoAntesDeK14f`: sin la cuota que K14f volvió a deber. */
function recibosDeDiciembre(rehechoAntesDeK14f: boolean): RecibosBd {
  const partes = [...new Set(CUOTAS_QBO_1112.map((c) => c.partyId))]
  const recibos: ReciboBd[] = partes.map((p, i) => {
    const suyas = CUOTAS_QBO_1112.filter((c) => c.partyId === p)
    const dic = suyas.filter((c) => c.mes === MES)
    // De noviembre se arrastra lo que se debe (lo pagado antes de diciembre no se arrastra).
    const nov = suyas.filter((c) => c.mes < MES && !c.pagadoEl && !(rehechoAntesDeK14f && c.gcId === K14F))
    const lineas = [...dic.map((c) => linea(c)), ...nov.map((c) => linea(c))]
    return {
      id: `r${i + 1}`, numero: i + 1, party_id: p, nombre: suyas[0].cliente, nif: null, codigo: null, correo: null, movil: null, pagador: null,
      estado: lineas.length ? 'devuelto' : 'pagado', forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0,
      devuelto_cent: dic.reduce((t, c) => t + c.cent, 0), arrastrado_cent: nov.reduce((t, c) => t + c.cent, 0), recargo_cent: 0, sin_cargo: false,
      devuelto_el: dic.length ? '2026-12-08' : null, cobrado_el: null, motivo: null, anulado_motivo: null, lineas, facturas: [], historial: [],
    }
  })
  const pagadores = [...new Set(SIN_FICHA_QBO_1112.map((x) => x.pagadorId))]
  const sinFicha: SinFichaBd[] = pagadores.map((id, i) => {
    const xs = SIN_FICHA_QBO_1112.filter((x) => x.pagadorId === id)
    return { gc_cliente_id: id, nombre: xs[0].pagador ?? '', nif: null, numero: 900 + i, cuotas: xs.map((x) => ({
      id: x.id, estado_gc: x.estadoGc, fecha: x.fecha, cent: x.cent, motivo: x.motivo, causa: null, devuelto_el: x.fecha, concepto: 'GESTORIA MENSUAL' })) }
  })
  return { mes: MES, recibos, sin_ficha: sinFicha, gocardless_leido_at: null, bancos: [] }
}

const PDF = calcularSituacion({
  hoy: HOY, empresa: 'Gestoría Inventada', cuotas: clasificar(CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, HOY), cargado: CARGADO_QBO_1112, sinFicha: SIN_FICHA_QBO_1112,
})

describe('E9d · «Te deben»: la pantalla y el PDF, la misma cifra', () => {
  it('el PDF: 6.973,70 € de 40 (teDebenHoy, la única cuenta)', () => {
    expect([euros(PDF.teDeben.cent), PDF.teDeben.clientes]).toEqual(['6.973,70 €', 40])
    expect(teDebenDeLaBase(IMP)).toBe(PDF.teDeben.cent)
  })

  it('CLI27 · cliente a cliente (la lista de «Clientes»), la suma y los que deben son los mismos', () => {
    const cs = clasificar(CUOTAS_QBO_1112, SIN_CUOTA_QBO_1112, HOY)
    const m = debePorCliente([...cs, cs[0]]) // una cuota repetida no suma dos veces
    expect([[...m.values()].reduce((t, n) => t + n, 0), m.size]).toEqual([teDebenHoy(cs).cent, teDebenHoy(cs).clientes])
  })

  it('con los recibos al día, la pantalla de diciembre dice lo mismo: 6.973,70 € · 40 recibos', () => {
    const c = cifras(construirFilas(recibosDeDiciembre(false), IMP))
    expect([euros(c.devuelto.cent), c.devuelto.recibos]).toEqual(['6.973,70 €', 40])
    expect(teDebenNoCuadra(c, IMP, MES)).toBeNull()
  })

  it('con el recibo rehecho ANTES de K14f (lo del 11/12), la pantalla ya no dice 6.876,90: lee en vivo y dice 6.973,70', () => {
    const bd = recibosDeDiciembre(true)
    expect(bd.recibos.flatMap((r) => r.lineas).some((l) => l.id === K14F)).toBe(false)
    const filas = construirFilas(bd, IMP)
    const c = cifras(filas)
    expect([euros(c.devuelto.cent), c.devuelto.recibos]).toEqual([euros(PDF.teDeben.cent), 40])
    expect(teDebenNoCuadra(c, IMP, MES)).toBeNull()
    // La cuota entra en el recibo de su cliente, como lo que debe de noviembre.
    const f = filas.find((x) => x.cuotasQueDebe.includes(K14F))!
    expect(f.numero).not.toBe('Sin número')
    expect(f.mesesAnteriores).toEqual(['2026-11'])
  })

  it('una arrastrada que el recibo da por pagada y el motor dice que se debe, cuenta (y al revés no)', () => {
    const bd = recibosDeDiciembre(true)
    const c = CUOTAS_QBO_1112.find((x) => x.gcId === K14F)!
    const i = bd.recibos.findIndex((r) => r.party_id === c.partyId)
    bd.recibos[i] = { ...bd.recibos[i], lineas: [...bd.recibos[i].lineas, linea(c, { clase: 'pagado', pagado_el: '2026-11-20', pagado_via: 'transferencia' })] }
    expect(cifras(construirFilas(bd, IMP)).devuelto.cent).toBe(PDF.teDeben.cent)
    // Y si la base dice que está pagada pero el recibo aún la lleva como devuelta, no cuenta.
    const imp2: ImpagadosBd = { ...IMP, cuotas: IMP.cuotas.map((x) => (x.gc_id === K14F ? { ...x, pagado_por: 'banco', pagado_el: '2026-12-11' } : x)) }
    const otra = cifras(construirFilas(recibosDeDiciembre(false), imp2))
    expect(otra.devuelto.cent).toBe(PDF.teDeben.cent - c.cent)
    expect(otra.devuelto.cent).toBe(teDebenDeLaBase(imp2))
    expect(otra.recuperado.cent).toBe(c.cent)
  })

  it('un cliente que solo debe de noviembre y no tiene recibo de diciembre sale igual, «Sin número»', () => {
    const bd = recibosDeDiciembre(false)
    const solo = CUOTAS_QBO_1112.filter((c) => c.mes === '2026-11' && !c.pagadoEl)
      .find((c) => CUOTAS_QBO_1112.filter((y) => y.partyId === c.partyId).every((y) => y.mes === '2026-11'))!
    const sinSuRecibo = { ...bd, recibos: bd.recibos.filter((r) => r.party_id !== solo.partyId) }
    const filas = construirFilas(sinSuRecibo, IMP)
    expect(cifras(filas).devuelto.cent).toBe(PDF.teDeben.cent)
    expect(filas.find((f) => f.partyId === solo.partyId)!.numero).toBe('Sin número')
  })

  it('lo cubierto por un cobro sin cuota (por revisar) es deuda en los dos sitios: o pagado o no pagado', () => {
    const cs = clasificar(CUOTAS_QBO_1112, [{ partyId: CUOTAS_QBO_1112[1].partyId, via: 'transferencia', fecha: '2026-12-10', cent: 13310 }], HOY)
    expect(cs.some((c) => c.situacion === 'cubierto')).toBe(true)
    const imp: ImpagadosBd = { ...IMP, cobros_sin_cuota: [...IMP.cobros_sin_cuota, { party_id: CUOTAS_QBO_1112[1].partyId, via: 'transferencia', fecha: '2026-12-10', cent: 13310 }] }
    expect(cifras(construirFilas(recibosDeDiciembre(false), imp)).devuelto.cent).toBe(teDebenHoy(cs).cent + 16100)
    expect(teDebenHoy(cs).cent + 16100).toBe(PDF.teDeben.cent)
  })

  it('en otro mes no se compara (la pantalla dice lo de los recibos de ese mes)', () => {
    expect(teDebenNoCuadra({ ...cifras([]) }, IMP, '2026-11')).toBeNull()
    expect(teDebenNoCuadra({ ...cifras([]) }, IMP, MES)).toMatch(/no es lo que dice la base hoy \(6\.973,70 €\)/)
  })
})
