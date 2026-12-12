// tests/unit/modules/conta/r23u/otrasSeries.test.ts
//
// R23u · «Revisar las N facturas» revisa todas las del mes: la serie 1, Contasimple (serie 3, con la línea del banco como la
// 3/54) y las simplificadas (serie S). Con la forma de lo que dan la base (conta_qbo_contasimple_del_mes y
// conta_qbo_simplificadas_del_mes, medidas en producción el 01/12: 11 de Contasimple, 4 simplificadas) y datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { borradoresContasimple, borradoresSimplificadas, cuentaDeIban, desglose, notasDeSimplificadas, revisionesDeSimplificadas, type FacturaContasimple } from '@/modules/conta/gestoria/r23u/otrasSeries'
import { estadoDe, sinRevisar, avance, type RevisionGuardada } from '@/modules/conta/gestoria/r22/revision'
import { simplificadasDeLaBase } from '@/modules/conta/gestoria/r23n/simplificadas'
import { datosBorrador, pagoDe } from '@/modules/conta/gestoria/r22/pdf'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const emisor: DatosFacturaQbo['emisor'] = { nombre: 'Gestoría Inventada SL', nif: 'B00000000', direccion: ['Calle Inventada 1', '28000 Madrid'], contacto: null, logo: null }
// Como las da la base: una de GoCardless (36,30 €) y la línea de Contasimple de un cobro del banco (24,20 €, la 3/54).
const gc: FacturaContasimple = { cliente: 9097, nombre: 'Cliente Inventado Uno, S.L.', cobros: ['PM0000000000000000000000001'],
  lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 3000, iva_cent: 630 }], total_cent: 3630,
  pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 3000, importeCent: 3000 }],
    pago: { forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• 0002' }, pagado: { fecha: '2026-11-04', cent: 3630 } } }
const banco: FacturaContasimple = { cliente: 9054, nombre: 'Cliente Inventado Dos, S.L.', cobros: ['mov:00000000-0000-4000-8000-000000000054:l3'],
  lineas: [{ concepto: 'Contasimple · octubre 2026', base_cent: 2000, iva_cent: 420 }], total_cent: 2420,
  pdf: { filas: [{ tipo: 'linea', nombre: 'Contasimple', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 2000, importeCent: 2000 }],
    pago: { forma: 'Transferencia bancaria', detalle: null }, pagado: { fecha: '2026-11-16', cent: 2420 } } }
const simpl = simplificadasDeLaBase({ mes: '2026-11', serie_lista: true, ejercicio: 2026, siguiente: 1, simplificadas: [
  { clave: 'tpv:2026-11-09T14:43:54Z|60.00', fecha: '2026-11-09', via: 'Tarjeta', cent: 6000, abonado: true, texto: 'Cita online, consultas', nota: 'Pagó en la web, sin NIF', quien: 'QBO vía una persona', at: '2026-11-30T17:21:48Z' },
  { clave: 'mov:00000000-0000-4000-8000-0000000000a1', fecha: '2026-11-10', via: 'Banco', cent: 14000, abonado: true, texto: 'Gestoría mensual', nota: null, quien: 'QBO vía una persona', at: '2026-11-30T17:21:48Z' },
  { clave: 'tpv:2026-11-25T10:00:00Z|96.80', fecha: '2026-11-25', via: 'Tarjeta', cent: 9680, abonado: false, texto: 'Otros trámites', nota: null, quien: 'QBO vía una persona', at: '2026-11-30T17:21:48Z' },
] })

describe('R23u · Contasimple en la revisión', () => {
  const [a, b] = borradoresContasimple([gc, banco], [{ codigo: 9097, nombre: 'Cliente Inventado Uno, S.L.', nif: 'B00009097' }])
  it('cada factura de Contasimple es una factura de la serie 3, con la clave «3|cliente» y lo que pinta su PDF', () => {
    expect([a.clave, a.serie, a.cliente.nif, a.totalCent, a.baseCent, a.ivaCent, a.ivaFilas]).toEqual(['3|9097', '3', 'B00009097', 3630, 3000, 630, [630]])
    expect(a.filas.map((x) => x.fila)).toEqual(gc.pdf!.filas)
    expect(pagoDe(a)).toEqual({ forma: 'Domiciliación bancaria SEPA', detalle: 'IBAN ES•• •••• •••• •••• •••• 0002' })
  })
  it('la línea de Contasimple de un cobro del banco (la 3/54) sale con transferencia y su día', () => {
    expect([b.clave, b.forma, b.pagadoEl, b.lineas[0].origen, b.lineas[0].gcCobroId]).toEqual(['3|9054', 'Transferencia bancaria', '2026-11-16', 'mov:00000000-0000-4000-8000-000000000054', 'mov:00000000-0000-4000-8000-000000000054:l3'])
    const d = datosBorrador(b, emisor)
    expect([d.baseCent, d.ivaCent, d.totalCent, d.pago.forma, d.pagado]).toEqual([2000, 420, 2420, 'Transferencia bancaria', { fecha: '2026-11-16', cent: 2420 }])
  })
  it('el IBAN oculto vuelve a salir igual', () => {
    expect(cuentaDeIban('IBAN ES•• •••• •••• •••• •••• 0002')).toEqual({ pais: 'ES', final: '0002' })
    expect(cuentaDeIban(null)).toBeNull()
  })
})

describe('R23u · las simplificadas en la revisión', () => {
  const s = borradoresSimplificadas(simpl)
  it('una por cobro abonado, sin destinatario; la que no tiene abono, no', () => {
    expect(s.map((x) => [x.clave, x.serie, x.totalCent, x.baseCent, x.forma])).toEqual([
      ['S|tpv:2026-11-09T14:43:54Z|60.00', 'S', 6000, 4959, 'Tarjeta'],
      ['S|mov:00000000-0000-4000-8000-0000000000a1', 'S', 14000, 11570, 'Transferencia bancaria'],
    ])
    expect(notasDeSimplificadas(simpl).get('S|tpv:2026-11-09T14:43:54Z|60.00')).toBe('Pagó en la web, sin NIF')
  })
  it('están revisadas al decidir: las decidió una persona en Pendientes', () => {
    const rv = revisionesDeSimplificadas(simpl)
    expect(estadoDe(s[0], rv)).toEqual({ que: 'bien', quien: 'QBO vía una persona', at: '2026-11-30T17:21:48Z', porDecision: 'Revisada al decidir: factura simplificada (sin destinatario)' })
    expect(sinRevisar(s, rv)).toEqual([])
  })
})

describe('R23u · lo revisado, por la clave de la factura', () => {
  const [c3] = borradoresContasimple([banco])
  const s1 = { ...c3, clave: '1|9054', serie: '1', totalCent: 31460, mandadoCent: 31460 }
  const rv = (serie: string, total: number): RevisionGuardada => ({ cliente: 9054, serie, totalCent: total, estado: 'bien', frase: null, quien: 'Persona de Prueba', at: '2026-12-01T05:00:00Z' })
  it('un cliente con factura en la serie 1 y en la 3 tiene una revisión de cada una', () => {
    const m = new Map([['1|9054', rv('1', 31460)]])
    expect(estadoDe(s1, m).que).toBe('bien')
    expect(estadoDe(c3, m).que).toBe('sin_revisar')
    m.set('3|9054', rv('3', 2420))
    expect(avance([s1, c3], m)).toMatchObject({ total: 2, revisadas: 2, todasBien: true })
  })
  it('se sigue leyendo por el cliente si llega así (la serie 1 de antes)', () => {
    expect(estadoDe(s1, new Map([[9054, rv('1', 31460)]])).que).toBe('bien')
  })
})

describe('R23u · el desglose', () => {
  it('dice cuántas de cada serie', () => {
    expect(desglose(197, 11, 4)).toBe('197 de la serie 1 · 11 de Contasimple · 4 simplificadas')
    expect(desglose(197, 0, 1)).toBe('197 de la serie 1 · 1 simplificada')
  })
})
