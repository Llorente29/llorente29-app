// FQM2 · La factura de un recibo con el modelo de «Facturar el mes» cuando la empresa lo usa. Datos inventados (T11).
import { jsPDF } from 'jspdf'
import { describe, expect, it } from 'vitest'
import { montarDatosSumied } from '../../../../../../supabase/functions/_shared/cobro/facturaSumiedDatos'
import { datosQboDeRecibo } from '../../../../../../supabase/functions/_shared/cobro/qboDeRecibo'
import { facturaQboPdf } from '../../../../../../supabase/functions/_shared/facturaQboPdf'

const emisor = { nombre: 'Gestoría Demo, S.L.', nif: 'B00000026', direccion: ['C/ del Ejemplo 12', '28001 Madrid'], contacto: null, logo: null }
const sumied = (trab = 2) => montarDatosSumied({
  factura: { numero: '2026/1/141', fecha: '2026-12-04', base: 130, iva: 27.3, retencion: 0, total: 157.3,
    cliente: { nombre: 'Talleres Ejemplo, S.L.', nif: 'B00000034', calle: 'Polígono de Prueba, nave 7', cp: '28320', ciudad: 'Pinto', provincia: 'Madrid' },
    lineas: [{ tipo: 21, importe: 50, cuota: 10.5 }, { tipo: 21, importe: 80, cuota: 16.8 }] },
  recibo: { mes: '2026-12', confirmado_el: '2026-12-04', factura: { lineas: [
    { concepto: 'Gestoría Estándar', cantidad: 1, precioCent: 5000, baseCent: 5000 },
    { concepto: `Gestión laboral · ${trab} trabajadores`, cantidad: trab, precioCent: 8000 / trab, baseCent: 8000, trabajadoresEn: 'linea',
      trabajadores: Array.from({ length: trab }, (_, i) => ({ nombre: `Persona Prueba ${i + 1}`, desde: '2019-03-03' })) },
  ] } },
  empresa: { legal_name: 'Gestoría Demo, S.L.', tax_id: 'B00000026' }, codigoCliente: 52,
  asignaciones: [], niveles: [], servicios: [], paquetes: [], cuenta: { pais: 'ES', final: '21' }, logo: null, demo: false, verifactu: null,
})

describe('FQM2 · el recibo con el modelo de QBO', () => {
  it('mismas cifras, el mes en cada línea, cuenta y cobro; y tiene PDF', () => {
    const q = datosQboDeRecibo(sumied(), emisor, '2026-12')
    expect([q.numero, q.fecha, q.periodo, q.baseCent, q.ivaCent, q.totalCent]).toEqual(['2026/1/141', '2026-12-04', 'diciembre 2026', 13000, 2730, 15730])
    expect(q.filas.map((f) => f.tipo === 'linea' && [f.nombre, f.mes, f.importeCent])).toEqual([['Gestoría Estándar', 'diciembre 2026', 5000], ['Gestión laboral', 'diciembre 2026', 8000]])
    expect(q.pago.detalle).toBe('IBAN ES•• •••• •••• •••• •••• ••21')
    expect(q.pagado).toEqual({ fecha: '2026-12-04', cent: 15730 })
    expect(q.cliente.codigo).toBe(52)
    expect(() => facturaQboPdf(jsPDF, q)).not.toThrow()
  })
  it('hasta 10 trabajadores, en la línea; con más, en una nota', () => {
    const f = datosQboDeRecibo(sumied(2), emisor, '2026-12').filas[1]
    expect(f.tipo === 'linea' && f.explicacion).toContain('Persona Prueba 2')
    const q = datosQboDeRecibo(sumied(12), emisor, '2026-12')
    expect(q.notas?.[0]).toContain('Persona Prueba 12')
  })
  it('con QR de VERI*FACTU no se hace en silencio', () => {
    expect(() => datosQboDeRecibo({ ...sumied(), verifactu: { modulos: [[true]], prueba: false } }, emisor, '2026-12')).toThrow(/VERI\*FACTU/)
  })
})
