// tests/unit/modules/conta/d2recibidas/lista.test.ts
//
// D2 · La lista de recibidas con la piel nueva: los segmentos de la maqueta sobre las pestañas de hoy, el pago de cada
// fila y lo pendiente de pago del pie (la suma de la columna «Pago»), y «Contabilizadas» como filtro de la dirección.

import { describe, expect, it } from 'vitest'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import { filasDeLaLista, filtrosDe, pestanaDe, queCuentaLaCola } from '@/modules/conta/documentos/recibidas'
import { SEGMENTOS, contabilizadas, pagoDeLaFila, pendienteDePago, textoDelEstado, tonoDelEstado } from '@/modules/conta/piel/recibidas/lista'

const fila = (id: string, estado: string, total: number | null, tipo: FilaDocumento['tipo'] = 'factura'): FilaDocumento => ({
  id, tipo, estado: estado as FilaDocumento['estado'], proveedor: { id: 'p', nombre: 'Proveedor Ejemplo' }, numero: id, fecha: '2026-11-01', total,
  canal: 'correo', confianza: null, porque: null, entendido: null, recepcion: null, asiento: null, llego: `2026-11-0${id.length}T10:00:00Z`,
})
const extra = (x: Partial<ExtraFactura>): ExtraFactura => ({ base: null, iva: null, pagada: null, comoPagada: null, localId: null, local: null, ...x })

const filas = [fila('a', 'para_mirar', 40), fila('bb', 'apuntada', 100), fila('ccc', 'apuntada', 50), fila('dddd', 'apuntada', 10), fila('eeeee', 'por_aclarar', 7), fila('ffffff', 'repetida', 3)]
const extras = new Map([['bb', extra({ pagada: '2026-11-03' })], ['dddd', extra({ sola: 'Seguro al 100 %' })]])

describe('D2 · los segmentos de la maqueta', () => {
  it('Todas · Por revisar · Contabilizadas · Pendientes de pago, en ese orden', () => {
    expect(SEGMENTOS.map((s) => s.texto)).toEqual(['Todas', 'Por revisar', 'Contabilizadas', 'Pendientes de pago'])
  })
  it('«Contabilizadas» suma Apuntadas solas, Por pagar y Pagadas (las de hoy, con los mismos filtros)', () => {
    expect(contabilizadas([{ id: 'todas', etiqueta: 'Todas', n: 9 }, { id: 'por-revisar', etiqueta: '', n: 2 }, { id: 'solas', etiqueta: '', n: 1 }, { id: 'por-pagar', etiqueta: '', n: 3 }, { id: 'pagadas', etiqueta: '', n: 2 }, { id: 'otras', etiqueta: '', n: 1 }])).toBe(6)
  })
  it('«?ver=contabilizadas» trae las tres con el asiento hecho, y nada más', () => {
    expect(pestanaDe('contabilizadas')).toBe('contabilizadas')
    const r = filasDeLaLista(filas, extras, filtrosDe(new URLSearchParams('ver=contabilizadas')))
    expect(r.map((x) => x.id).sort()).toEqual(['bb', 'ccc', 'dddd'])
    expect(queCuentaLaCola('contabilizadas')).toBe('contabilizadas')
  })
  it('las pestañas de hoy siguen igual (Por pagar: contabilizadas sin pagar)', () => {
    const r = filasDeLaLista(filas, extras, filtrosDe(new URLSearchParams('ver=por-pagar')))
    expect(r.map((x) => x.id)).toEqual(['ccc'])
  })
})

describe('D2 · el pago y lo pendiente', () => {
  it('pagada, con su día; sin pagar, lo que falta; ni de las apartadas ni sin importe', () => {
    expect(pagoDeLaFila(filas[1], extras.get('bb'))).toEqual({ pagada: true, cuando: '2026-11-03' })
    expect(pagoDeLaFila(filas[0], undefined)).toEqual({ pagada: false, pendiente: 40 })
    expect(pagoDeLaFila(filas[4], undefined)).toBeNull()
    expect(pagoDeLaFila(filas[5], undefined)).toBeNull()
    expect(pagoDeLaFila(fila('x', 'para_mirar', null), undefined)).toBeNull()
  })
  it('el pie suma exactamente los «Pend.» de la columna', () => {
    expect(pendienteDePago(filas, extras)).toBe(100)   // 40 (por revisar) + 50 + 10 (contabilizadas sin pagar)
  })
  it('el estado: por revisar en azul, contabilizada en turquesa, lo que pide algo en rojo', () => {
    expect(tonoDelEstado(filas[0], 'duda')).toBe('revisar')
    expect(tonoDelEstado(filas[1], 'seguro')).toBe('hecho')
    expect(tonoDelEstado(filas[4], 'duda')).toBe('aviso')
    expect(tonoDelEstado(filas[5], 'neutro')).toBe('gris')
    expect(textoDelEstado(filas[1], { texto: 'Pagada' }, false)).toBe('Contabilizada')
    expect(textoDelEstado(filas[3], { texto: 'Apuntada sola' }, true)).toBe('Contabilizada sola')
    expect(textoDelEstado(filas[4], { texto: 'Por aclarar' }, false)).toBe('Por aclarar')
  })
})
