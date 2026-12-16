// C1 · La nota de cargo numerada en «Revisar el cobro» (src/modules/conta/gestoria/g05/modeloCobro.ts): las emitidas en orden
// de número, las que faltan por emitir, la anulada que no cuenta como enviada y el número en el seguimiento. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { modeloCobro, notasDelMes, type DatosCobro, type FilaRecibo } from '../../../../../src/modules/conta/gestoria/g05/modeloCobro'

const E = { id: 'empresa-1', nombre: 'Autónoma Demo' }
const fila = (id: string, cliente: string, cent: number, extra: Partial<FilaRecibo> = {}): FilaRecibo => ({
  id, cliente_id: `c-${id}`, cliente, clave: `recibo:empresa-1:c-${id}:2027-01`, lineas: [], total_cent: cent, cobrar_cent: cent,
  anterior_cent: cent, cambios: [], pide_clic: null, parado: [], decision: 'aprobado', estado: 'preparado', cargo_el: null, confirmado_el: null,
  factura: null, factura_id: null, ...extra,
})
const datos = (recibos: FilaRecibo[]): DatosCobro => ({
  mes: { mes: '2027-01', sin_recibo: [], iguales_aprobados: true, aviso_el: null, cargo_el: null, preparado_at: null, preparado_por_name: null, enviado_at: null, enviado_por_name: null },
  ajustes: { dia_aviso: 2, dia_cargo: 4 }, conexion: { entorno: 'pruebas' }, recibos,
})

describe('C1 · notas de cargo', () => {
  it('las emitidas en orden de número, y las aprobadas sin número son las que se emiten', () => {
    const n = notasDelMes([
      fila('b', 'Beta Inventada', 12100, { numero: 'NC-2027-00002', emitida_at: '2026-12-29T09:00:00Z' }),
      fila('a', 'Alfa Inventada', 5300, { numero: 'NC-2027-00001', emitida_at: '2026-12-29T09:00:00Z' }),
      fila('c', 'Gamma Inventada', 2000),
      fila('d', 'Delta Pendiente', 1000, { decision: 'pendiente' }),
      fila('e', 'Épsilon Parada', 1000, { parado: ['Sin mandato'] }),
    ])
    expect(n.emitidas.map((x) => x.numero)).toEqual(['NC-2027-00001', 'NC-2027-00002'])
    expect(n.porEmitir).toBe(1)
    expect(n.porEmitirCent).toBe(2000)
    expect(n.texto).toBe('2 emitidas, de la NC-2027-00001 a la NC-2027-00002 · 1 aprobada por emitir (20,00 €)')
    expect(n.emitidas.every((x) => x.puedeAnular)).toBe(true)
  })

  it('una nota anulada se queda con su número, no se puede volver a anular y no hace que el cobro parezca enviado', () => {
    const m = modeloCobro(datos([
      fila('a', 'Alfa Inventada', 5300, { numero: 'NC-2027-00001', estado: 'cancelado', decision: 'este_mes_no', anulada_motivo: 'Se dio de baja' }),
      fila('b', 'Beta Inventada', 12100, { numero: 'NC-2027-00002' }),
    ]), E, '2027-01')
    expect(m.enviado).toBe(false)
    expect(m.notas.emitidas[0]).toMatchObject({ numero: 'NC-2027-00001', anulada: 'Se dio de baja', puedeAnular: false })
    expect(m.notas.texto).toBe('2 emitidas, de la NC-2027-00001 a la NC-2027-00002 · 1 anulada · ninguna por emitir')
    expect(m.numeroDe['recibo:empresa-1:c-b:2027-01']).toBe('NC-2027-00002')
  })

  it('ya enviada: el número de la nota sale en «Cómo va cada recibo» y ya no se anula aquí', () => {
    const m = modeloCobro(datos([fila('a', 'Alfa Inventada', 5300, { numero: 'NC-2027-00001', estado: 'enviado', cargo_el: '2027-01-04' })]), E, '2027-01')
    expect(m.enviado).toBe(true)
    expect(m.seguimiento[0].nota).toBe('NC-2027-00001')
    expect(m.notas.emitidas[0].puedeAnular).toBe(false)
    expect(notasDelMes([]).texto).toBe('Ninguna emitida · ninguna por emitir')
  })
})
