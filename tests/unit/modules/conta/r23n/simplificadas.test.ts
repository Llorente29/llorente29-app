// tests/unit/modules/conta/r23n/simplificadas.test.ts
//
// R23n · Las facturas simplificadas (serie S, sin destinatario): lo que da la base, el número previsto de cada una (en el orden
// en que la base las numera), la frase de antes de emitir y su PDF («Factura simplificada», sin el recuadro del cliente).
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { datosDeSimplificada, fraseConfirmarSimplificadas, numeroPrevisto, porEmitir, simplificadasDeLaBase } from '@/modules/conta/gestoria/r23n/simplificadas'
import { facturaQboPdf, type DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const emisor: DatosFacturaQbo['emisor'] = { nombre: 'Gestoría Inventada SL', nif: 'B00000000', direccion: ['Calle Inventada 1', '28000 Madrid'], contacto: null, logo: null }
const base = {
  mes: '2026-11', serie_lista: true, ejercicio: 2026, siguiente: 1,
  simplificadas: [
    { clave: 'mov:B', fecha: '2026-11-10', via: 'Banco', cent: 14000, abonado: true, texto: 'Gestoría mensual', nota: 'Transferencia sin nombre' },
    { clave: 'tpv:A', fecha: '2026-11-09', via: 'Tarjeta', cent: 6000, abonado: true, texto: 'Cita online, consultas', nota: null },
    { clave: 'tpv:C', fecha: '2026-11-25', via: 'Tarjeta', cent: 9680, abonado: false, texto: 'Cita online, consultas', nota: null },
  ],
}

describe('R23n · las facturas simplificadas', () => {
  it('numera las que quedan en el orden de los cobros; la que no tiene abono, no', () => {
    const s = simplificadasDeLaBase(base)
    expect(porEmitir(s).map((x) => x.clave)).toEqual(['tpv:A', 'mov:B'])
    expect([numeroPrevisto(s, 'tpv:A'), numeroPrevisto(s, 'mov:B'), numeroPrevisto(s, 'tpv:C')]).toEqual(['2026/S/1', '2026/S/2', null])
    expect(fraseConfirmarSimplificadas(s)).toBe('Vas a emitir 2 facturas simplificadas, de la 2026/S/1 a la 2026/S/2, por 200,00 €. ¿Emitir?')
    expect(numeroPrevisto({ ...s, siguiente: 5 }, 'mov:B')).toBe('2026/S/6')
  })
  it('una emitida lleva su número; su PDF dice «Factura simplificada» y no lleva el recuadro del cliente', () => {
    const s = simplificadasDeLaBase({ ...base, simplificadas: [{ ...base.simplificadas[0], invoice_id: 'f1', numero: '2026/S/2', fecha_factura: '2026-11-30', base_cent: 11570, iva_cent: 2430, total_cent: 14000,
      pdf_datos: { simplificada: true, filas: [{ tipo: 'linea', nombre: 'Gestoría mensual', mes: null, explicacion: null, cantidad: 1, precioCent: 11570, importeCent: 11570 }],
        pago: { forma: 'Transferencia bancaria', detalle: null }, pagado: { fecha: '2026-11-10', cent: 14000 } } }] })
    expect(numeroPrevisto(s, 'mov:B')).toBe('2026/S/2')
    const d = datosDeSimplificada(s.lista[0], emisor)
    expect([d.simplificada, d.numero, d.totalCent, d.cliente.nif, d.cliente.codigo]).toEqual([true, '2026/S/2', 14000, null, null])
    const textos: string[] = []
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const doc = new jsPDF(o)
      const text = doc.text.bind(doc)
      doc.text = ((x: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(x) ? x : [x])); return (text as (...a: unknown[]) => typeof doc)(x, ...resto) }) as typeof doc.text
      return doc
    }
    facturaQboPdf(Espia as unknown as typeof jsPDF, d)
    expect(textos).toContain('Factura simplificada')
    expect(textos).toContain('Nº 2026/S/2')
    expect(textos.some((t) => /^CLIENTE$/i.test(t) || /Sin destinatario/.test(t))).toBe(false)
    expect(() => datosDeSimplificada(simplificadasDeLaBase(base).lista[0], emisor)).toThrow(/no está emitida/)
  })
})
