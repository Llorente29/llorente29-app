// DA1 (16/12) · La deuda anterior a noviembre, apuntada a mano por cliente, en el motor de impagados y en «Te deben»
// (_shared/cobros/impagados.ts, teDeben.ts y recibosAlDia de modelo.ts). Datos inventados (T11): «CLIENTE A…», ids de nadie.
import { describe, expect, it } from 'vitest'
import {
  ESTADO_DEUDA_ANTERIOR, claseImpagado, clasificar, esDeudaAnterior, loDeHoy, recibosEnRecobro, type CuotaDevuelta, type DatosRecobro,
} from '../../../../../supabase/functions/_shared/cobros/impagados'
import { AJUSTES_DE_SERIE } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { teDebenHoy } from '../../../../../src/modules/conta/facturacion/recibos/teDeben'
import { recibosAlDia, type RecibosBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const HOY = '2026-12-16'
const devuelta = (x: Partial<CuotaDevuelta> = {}): CuotaDevuelta => ({
  gcId: 'PM-A-11', reciboId: 'R-A-11', partyId: 'A', cliente: 'CLIENTE A', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-04', devueltoEl: null,
  cent: 10600, motivo: 'Fondos insuficientes', pagadoPor: null, pagadoEl: null, correo: 'a@ejemplo.test', ...x,
})
// Como la da conta_impagados: id «deuda:…», estado «deuda_anterior», su día de origen y el mes del recibo donde vive.
const deuda = (x: Partial<CuotaDevuelta> = {}): CuotaDevuelta => devuelta({
  gcId: 'deuda:0001', estadoGc: ESTADO_DEUDA_ANTERIOR, fecha: '2025-07-25', cent: 104500, motivo: null, concepto: 'Impuesto de Sociedades 2024', ...x,
})
const datos = (x: Partial<DatosRecobro> = {}): DatosRecobro => ({
  emisor: 'GESTORÍA DE EJEMPLO', ajustes: AJUSTES_DE_SERIE, reclamarSolo: true, tpv: false, iban: 'ES00 9999 0000 0000 0000 0000',
  avisosEnviados: new Map(), paradas: new Map(), estadoRecibo: new Map(), ...x,
})

describe('DA1 · la deuda anterior en el motor', () => {
  it('cuenta como devuelta, sin recargo, con su concepto, y es de más de 90 días', () => {
    expect(claseImpagado(ESTADO_DEUDA_ANTERIOR)).toBe('devuelto')
    expect(esDeudaAnterior({ gcId: 'deuda:0001' })).toBe(true)
    expect(esDeudaAnterior({ gcId: 'PM123' })).toBe(false)
    const [c] = clasificar([deuda()], [], HOY)
    expect(c).toMatchObject({ situacion: 'impagado', debeCent: 104500, recargoCent: 0, tramo: '>90', porque: 'Deuda anterior a noviembre: Impuesto de Sociedades 2024.' })
  })

  it('pagada por otra vía, no se debe', () => {
    const [c] = clasificar([deuda({ pagadoPor: 'otra_via', pagadoEl: '2026-12-16' })], [], HOY)
    expect(c).toMatchObject({ situacion: 'pagado', debeCent: 0 })
  })

  it('un cobro del cliente sin cuota cubre su devuelta de noviembre, nunca la deuda vieja', () => {
    const cs = clasificar([deuda(), devuelta()], [{ partyId: 'A', via: 'transferencia', fecha: '2026-12-01', cent: 200000 }], HOY)
    expect(cs.find((c) => c.gcId === 'PM-A-11')).toMatchObject({ situacion: 'cubierto', debeCent: 0 })
    expect(cs.find((c) => c.gcId === 'deuda:0001')).toMatchObject({ situacion: 'impagado', debeCent: 104500, cubiertoCent: 0 })
  })

  it('entra en «Te deben» y en el aviso del recibo donde vive, sumada a lo devuelto (y el recargo, solo el de la devuelta)', () => {
    const cs = clasificar([deuda(), devuelta()], [], HOY)
    expect(teDebenHoy(cs)).toEqual({ cent: 115100, clientes: 1, cuotas: 2 })
    const [r] = recibosEnRecobro(cs, datos())
    expect(r).toMatchObject({ reciboId: 'R-A-11', mes: '2026-11', devueltoCent: 115100, recargoCent: 200, cuotas: 2 })
    expect(loDeHoy(cs, HOY, datos()).saldria[0]?.totalCent).toBe(115300)
  })
})

describe('DA1 · la línea «deuda» del recibo, al momento', () => {
  const bd = (clase: string): RecibosBd => ({
    mes: '2026-12', recibos: [{
      id: 'R-A-12', numero: 1, party_id: 'A', nombre: 'CLIENTE A', nif: null, codigo: null, correo: null, movil: null, pagador: null, estado: 'devuelto',
      forma_pago: 'transferencia', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0, arrastrado_cent: 104500, recargo_cent: 0,
      sin_cargo: false, devuelto_el: null, cobrado_el: null, motivo: null, anulado_motivo: null, facturas: [], historial: [],
      lineas: [{ via: 'deuda', id: 'deuda:0001', clase, cent: 104500, fecha: '2025-07-25', motivo: null, concepto: 'Impuesto de Sociedades 2024', estado_gc: null,
        causa: null, arrastrado: true, origen: '2025-07', recargo: 0, pagado_el: null, pagado_via: null }],
    }],
  } as unknown as RecibosBd)

  it('si se cobra después de rehacer el recibo, la pantalla la da por pagada al momento', () => {
    const cs = clasificar([deuda({ reciboId: 'R-A-12', mes: '2026-12', pagadoPor: 'otra_via', pagadoEl: '2026-12-16' })], [], HOY)
    const l = recibosAlDia(bd('devuelto'), cs, HOY).recibos[0].lineas[0]
    expect(l).toMatchObject({ clase: 'pagado', pagado_el: '2026-12-16', pagado_via: 'otra vía' })
  })

  it('apuntada y aún sin recibo rehecho, entra en el recibo de hoy como línea «deuda» arrastrada', () => {
    const vacio = { ...bd('devuelto'), recibos: [] } as RecibosBd
    const cs = clasificar([deuda({ reciboId: null, mes: '2026-12' })], [], HOY)
    const [r] = recibosAlDia(vacio, cs, HOY).recibos
    expect(r.lineas[0]).toMatchObject({ via: 'deuda', arrastrado: true, origen: '2025-07', concepto: 'Impuesto de Sociedades 2024' })
  })
})
