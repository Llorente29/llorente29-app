// REC1 · El recargo por devolución, configurable por empresa. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { clasificar, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados'
import {
  AJUSTES_DE_SERIE, avisosDeHoy, importeEnlaceCent, RECARGO_SERIE_CENT, recargoDe, recargoDevuelto, recargoValido, textoAviso, type ReciboEnRecobro,
} from '../../../../../supabase/functions/_shared/cobros/recobro'
import { aplicar } from '../../../../../supabase/functions/_shared/cobro/porBanco'
import { centDeTexto } from '../../../../../src/modules/conta/ventas/RecargoDevolucion'

const cuota = (x: Partial<CuotaDevuelta> = {}): CuotaDevuelta => ({
  gcId: 'PM1', reciboId: 'R-A-11', partyId: 'A', cliente: 'CLIENTE A', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-04', devueltoEl: null,
  cent: 6050, motivo: 'Fondos insuficientes', pagadoPor: null, pagadoEl: null, correo: 'a@ejemplo.test', ...x,
})
const recibo = (x: Partial<ReciboEnRecobro> = {}): ReciboEnRecobro => ({
  reciboId: 'R1', cliente: 'CLIENTE A', emisor: 'GESTORÍA DE EJEMPLO', mes: '2026-11', devueltoCent: 6050, devueltoEl: '2026-11-04', parada: null, avisosEnviados: [], ...x,
})

describe('REC1 · el recargo de la empresa', () => {
  it('sin valor, el de serie: 2,00 € = 1,65 € + 0,35 € de IVA', () => {
    expect(recargoDevuelto()).toEqual({ concepto: '0018', baseCent: 165, ivaPct: 21, ivaCent: 35, totalCent: 200 })
    expect(recargoDevuelto(null).totalCent).toBe(RECARGO_SERIE_CENT)
    expect(recargoDe(AJUSTES_DE_SERIE)).toBe(200)
  })
  it('con otro valor se desglosa con el IVA del 21 %, y 0 es un valor', () => {
    expect(recargoDevuelto(350)).toEqual({ concepto: '0018', baseCent: 289, ivaPct: 21, ivaCent: 61, totalCent: 350 })
    expect(recargoDevuelto(0).totalCent).toBe(0)
    expect(recargoDe({ recargoCent: 0 })).toBe(0)
  })
  it('un valor roto vuelve al de serie, y solo valen céntimos enteros de 0 a 20,00 €', () => {
    expect(recargoDevuelto(-5).totalCent).toBe(200)
    expect(recargoDevuelto(2.5).totalCent).toBe(200)
    expect(recargoValido(0)).toBeNull()
    expect(recargoValido(2000)).toBeNull()
    expect(recargoValido(2001)).not.toBeNull()
    expect(recargoValido(-1)).not.toBeNull()
    expect(recargoValido(1.5)).not.toBeNull()
  })
  it('el enlace de pago suma el de la empresa (de serie, 2,00 €)', () => {
    expect(importeEnlaceCent(4840)).toBe(5040)
    expect(importeEnlaceCent(4840, 350)).toBe(5190)
    expect(importeEnlaceCent(4840, 0)).toBe(4840)
  })
})

describe('REC1 · los impagados llevan el de la empresa', () => {
  it('de serie, 2,00 €; con 3,50 €, 3,50 €; sin recargo, 0; una deuda anterior nunca lo lleva', () => {
    expect(clasificar([cuota()], [], '2026-12-10')[0].recargoCent).toBe(200)
    const c = clasificar([cuota()], [], '2026-12-10', 350)[0]
    expect([c.recargoCent, c.debeCent]).toEqual([350, 6050])
    expect(clasificar([cuota()], [], '2026-12-10', 0)[0].recargoCent).toBe(0)
  })
  it('una cuota rechazada por el cliente (sin cargo) no lleva recargo, sea cual sea', () => {
    expect(clasificar([cuota({ estadoGc: 'customer_approval_denied' })], [], '2026-12-10', 350)[0].recargoCent).toBe(0)
  })
})

describe('REC1 · los avisos lo dicen con el de la empresa', () => {
  it('el texto y el enlace del aviso: sin ajuste 2,00 €; con 3,50 €, 3,50 €; con 0, sin la frase de gastos', () => {
    expect(textoAviso(recibo(), 1, 3)).toContain('incluye 2,00 € de gastos de devolución')
    expect(textoAviso(recibo(), 1, 3, { tipo: 'enlace' }, { recargoCent: 350 })).toContain('El total es 64,00 €: incluye 3,50 € de gastos de devolución.')
    expect(textoAviso(recibo(), 1, 3, { tipo: 'enlace' }, { recargoCent: 0 })).not.toContain('gastos de devolución')
    const h = avisosDeHoy([recibo()], '2026-11-04', { ...AJUSTES_DE_SERIE, recargoCent: 350 })
    expect(h.avisos[0].enlaceCent).toBe(6400)
    expect(avisosDeHoy([recibo()], '2026-11-04', AJUSTES_DE_SERIE).avisos[0].enlaceCent).toBe(6250)
  })
  it('el recargo guardado en el recibo manda sobre el de la empresa', () => {
    expect(avisosDeHoy([recibo({ recargoCent: 0 })], '2026-11-04', { ...AJUSTES_DE_SERIE, recargoCent: 350 }).avisos[0].enlaceCent).toBe(6050)
  })
})

describe('REC1 · el banco paga recibos y su recargo, el de la empresa', () => {
  const rec = [{ gcId: 'PM-1', partyId: 'p', fecha: '2026-11-04', importeCent: 7260 }]
  it('de serie, hasta 2,00 € por recibo; con 3,50 €, hasta 3,50 €; sin recargo, todo lo que sobre es cobro', () => {
    expect(aplicar(7460, '2026-11-19', rec)).toEqual({ recibos: [{ gcId: 'PM-1', importeCent: 7260 }], recargoCent: 200, cobroCent: 0 })
    expect(aplicar(7610, '2026-11-19', rec, 350)).toEqual({ recibos: [{ gcId: 'PM-1', importeCent: 7260 }], recargoCent: 350, cobroCent: 0 })
    expect(aplicar(7460, '2026-11-19', rec, 0)).toEqual({ recibos: [{ gcId: 'PM-1', importeCent: 7260 }], recargoCent: 0, cobroCent: 200 })
  })
})

describe('REC1 · la pantalla de Ajustes lee el importe', () => {
  it('«2,5», «2.50», «2,50 €» y «350»; lo que no es un importe, nada', () => {
    expect(centDeTexto('2,5')).toBe(250)
    expect(centDeTexto('2.50')).toBe(250)
    expect(centDeTexto('2,50 €')).toBe(250)
    expect(centDeTexto('350')).toBe(35000)
    expect(centDeTexto('')).toBeNull()
    expect(centDeTexto('dos')).toBeNull()
    expect(centDeTexto('2,555')).toBeNull()
  })
})

describe('REC1 · la pasada del banco lee el recargo de la empresa', () => {
  it('un cobro de 76,10 € paga el recibo de 72,60 €: con 2,00 € de recargo sobran 1,50 € de cobro; con 3,50 €, no sobra nada', async () => {
    const { casarCobrosDelBanco } = await import('../../../../../supabase/functions/_shared/cobro/porBancoBd')
    const guardado: Record<string, unknown>[][] = []
    const crear = (recargo: number) => async <T,>(nombre: string, args: Record<string, unknown>): Promise<T> => {
      if (nombre === 'conta_recargo_devuelto_cent') return recargo as T
      if (nombre === 'conta_banco_cobros_datos') return ({ aplica: true,
        entradas: [{ id: 'm1', fecha: '2026-11-19', importe: 76.1, concepto: 'TRANSFERENCIA INMEDIATA A SU FAVOR, ARALIA QUIMERA, Recibo' }],
        clientes: [{ party_id: 'p', nombre: 'ARALIA QUIMERA', nif: null, nombres_gc: ['Aralia Quimera'] }],
        recibos: [{ gc_id: 'PM-AQ', party_id: 'p', fecha: '2026-11-04', importe: 72.6 }], decisiones: [] }) as T
      if (nombre === 'conta_banco_cobros_guardar') { guardado.push(args.p_filas as Record<string, unknown>[]) }
      return { guardadas: 1, casados: 1, casados_importe: 74.6, por_confirmar: 0, por_confirmar_importe: 0, tarjeta: 0, tarjeta_importe: 0, recibos: 1 } as T
    }
    await casarCobrosDelBanco(crear(200), 'emp')
    await casarCobrosDelBanco(crear(350), 'emp')
    expect(guardado).toHaveLength(2)
    expect(guardado[0][0]).toMatchObject({ recargo: 2, cobro: 1.5 })
    expect(guardado[1][0]).toMatchObject({ recargo: 3.5, cobro: 0 })
  })
})
