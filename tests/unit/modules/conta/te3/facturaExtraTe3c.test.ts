// TE3c · La factura de una nota extra: lo que se le pasa al PDF «Sumied» (reciboDeNotaExtra) y el periodo «Trabajo extra · …».
// Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { reciboDeNotaExtra } from '../../../../../supabase/functions/_shared/cobro/facturaExtra'
import { montarDatosSumied } from '../../../../../supabase/functions/_shared/cobro/facturaSumiedDatos'

const nota = {
  party_id: 'p0000000-0000-4000-8000-000000000001', numero: 'NC-2026-00231', confirmado_el: '2026-12-23', cargo_el: '2026-12-22', mandato_gc_id: 'MD0000TE3C1',
  lineas: [{ concepto: 'Aparte inventado', cantidad: 1, precioCent: 48182, ivaPct: 21, retencionPct: 0 }],
}

describe('TE3c · reciboDeNotaExtra', () => {
  it('pone la base de cada línea, el mes del cobro y el periodo del trabajo', () => {
    const r = reciboDeNotaExtra(nota)
    expect(r.mes).toBe('2026-12')
    expect(r.periodo).toBe('Trabajo extra · Aparte inventado')
    expect(((r.factura as { lineas: { baseCent: number }[] }).lineas)[0].baseCent).toBe(48182)
    expect(r.numero).toBe('NC-2026-00231')
  })
  it('sin confirmar usa el día del cargo, y sin concepto el periodo es «Trabajo extra»', () => {
    const r = reciboDeNotaExtra({ ...nota, confirmado_el: null, lineas: [{ cantidad: 1, precioCent: 100 }] })
    expect(r.mes).toBe('2026-12')
    expect(r.periodo).toBe('Trabajo extra')
  })
  it('el PDF dice «Trabajo extra · …» y no «Servicios de …»', () => {
    const d = montarDatosSumied({
      factura: { numero: '1/2026/9', fecha: '2026-12-24', base: 481.82, iva: 101.18, retencion: 0, total: 583, cliente: { nombre: 'Cliente Inventado', nif: '12345678Z', calle: null, cp: null, ciudad: null, provincia: null }, lineas: [] },
      recibo: reciboDeNotaExtra(nota) as never, empresa: { legal_name: 'Empresa Inventada', tax_id: 'B00000000' }, codigoCliente: 9401,
      asignaciones: [], niveles: [], servicios: [], paquetes: [], cuenta: null, logo: null, demo: true, verifactu: null,
    } as never)
    expect(d.periodo).toBe('Trabajo extra · Aparte inventado')
    expect(d.lineas[0].importeCent).toBe(48182)
  })
})

describe('TE3e · la factura de un extra pagado por enlace', () => {
  const datos = (metodo: string) => montarDatosSumied({
    factura: { numero: '1/2026/9', fecha: '2026-12-24', base: 481.82, iva: 101.18, retencion: 0, total: 583, cliente: { nombre: 'Cliente Inventado', nif: '12345678Z', calle: null, cp: null, ciudad: null, provincia: null }, lineas: [] },
    recibo: reciboDeNotaExtra({ ...nota, medio: 'enlace', cargo_el: null, mandato_gc_id: null }, metodo) as never, empresa: { legal_name: 'Empresa Inventada', tax_id: 'B00000000' }, codigoCliente: 9401,
    asignaciones: [], niveles: [], servicios: [], paquetes: [], cuenta: null, logo: null, demo: true, verifactu: null,
  } as never)
  it('dice con qué se pagó y nunca «Domiciliación SEPA»', () => {
    expect(datos('bizum').pago).toEqual({ forma: 'Bizum', cuenta: null, texto: 'Pagada el 23 de diciembre por enlace de pago · nota de cargo NC-2026-00231' })
    expect(datos('tarjeta').pago.forma).toBe('Tarjeta')
  })
})
