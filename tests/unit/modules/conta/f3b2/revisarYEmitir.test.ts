// F3b-2 · El paso 3 «Revisar y emitir»: las filas que se emiten ya, su fecha (la del cobro, o la de la última de la serie si es
// posterior: decisión 6), su número previsto en el orden de las fechas, el visto bueno de esta lista y lo que se puede enviar.
// Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { filasPaso3, paraEnviar, rangoDeSerie, rangosEmitidos, vistoBuenoVale } from '@/modules/conta/gestoria/f3/revisarYEmitir'
import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import type { FacturaAEmitir } from '@/modules/conta/gestoria/r23/emitir'
import type { NumeracionSumied } from '@/modules/conta/gestoria/r23/numeracion'
import type { FacturaParaEnviar } from '@/modules/conta/services/enviarFacturasService'

const fac = (cliente: number, nombre: string, base: number, iva: number, suplidos = 0): FacturaAEmitir => ({ cliente, nombre, cobros: [`PM${cliente}`],
  lineas: [{ concepto: 'Asesoría', base_cent: base, iva_cent: iva }], suplidos: suplidos ? [{ frase: 'Tasas', cent: suplidos }] : [], total_cent: base + iva + suplidos })
const bor = (codigo: number, nombre: string, pagadoEl: string): Borrador => ({ clave: `1|${codigo}`, serie: '1', cliente: { codigo, nombre, nif: `B0000000${codigo % 10}`, conNombre: true },
  lineas: [{ gcCobroId: `PM${codigo}`, texto: 'CUOTA', concepto: { codigo: '0001', nombre: 'Asesoría fiscal y contable' }, baseCent: 0, ivaPct: 21, totalCent: 0, origen: null }],
  pagadoEl } as unknown as Borrador)
const num: NumeracionSumied = { encendido: true, desde: '2026-11-01', quien: null, cuando: null, ejercicio: 2099, cegidLeidoAt: null,
  series: [{ serie: '1', ultimoCegid: 411, ultimoSumied: 411, siguiente: 412, siguienteTexto: '2099/1/412', conFormato: true, cegidPorDelante: false },
    { serie: '3', ultimoCegid: 87, ultimoSumied: 87, siguiente: 88, siguienteTexto: '2099/3/88', conFormato: true, cegidPorDelante: false }] }

describe('F3b-2 · las filas del paso 3', () => {
  const serie1 = [fac(2, 'Cliente Ejemplo 002 SL', 10000, 2100), fac(1, 'Cliente Ejemplo 001 SL', 5000, 1050, 1840)]
  const borradores = [bor(2, 'Cliente Ejemplo 002 SL', '2099-12-05'), bor(1, 'Cliente Ejemplo 001 SL', '2099-12-02')]
  it('cada una con su fecha de cobro y su número, en el orden de sus fechas, a continuación del último', () => {
    const f = filasPaso3({ serie1, borradores, contasimple: [], numeracion: num, fechas: null })
    expect(f.map((x) => [x.cliente, x.fecha, x.numero])).toEqual([['Cliente Ejemplo 001 SL', '2099-12-02', '2099/1/412'], ['Cliente Ejemplo 002 SL', '2099-12-05', '2099/1/413']])
    expect(f[0]).toMatchObject({ nif: 'B00000001', concepto: 'Asesoría fiscal y contable', baseCent: 5000, ivaCent: 1050, totalCent: 7890, conSuplido: true, ajustada: false })
    expect(rangoDeSerie(f, '1')).toBe('2099/1/412 – 2099/1/413')
  })
  it('la que se cobró antes de la última factura de la serie lleva la fecha de esa última (y se dice)', () => {
    const f = filasPaso3({ serie1, borradores, contasimple: [], numeracion: num, fechas: [{ serie: '1', n: 2, desde: '2099-12-04', hasta: '2099-12-05', arrastradas: 1, ultima: '2099-12-04' }] })
    expect(f.find((x) => x.cliente.endsWith('001 SL'))).toMatchObject({ cobro: '2099-12-02', fecha: '2099-12-04', ajustada: true, numero: '2099/1/412' })
    expect(f.find((x) => x.cliente.endsWith('002 SL'))).toMatchObject({ fecha: '2099-12-05', ajustada: false })
  })
  it('Contasimple, en su serie y con su numeración; sin numeración, sin número', () => {
    const cs = [{ cliente: 9, nombre: 'Autónomo Ejemplo 009', cobros: ['PMCS'], lineas: [{ concepto: 'Facturación electrónica', base_cent: 1000, iva_cent: 210 }], total_cent: 1210 }]
    const f = filasPaso3({ serie1: [], borradores: [], contasimple: cs, fechaCobro: () => '2099-12-03', numeracion: num, fechas: null })
    expect(f[0]).toMatchObject({ serie: '3', numero: '2099/3/88', fecha: '2099-12-03', totalCent: 1210 })
    expect(filasPaso3({ serie1: [], borradores: [], contasimple: cs, numeracion: null, fechas: null })[0].numero).toBeNull()
  })
})

describe('F3b-2 · visto bueno, lo emitido y el envío', () => {
  it('el visto bueno vale solo para la misma lista (mismas facturas y mismo total)', () => {
    expect(vistoBuenoVale({ facturas: 2, totalCent: 20990 }, 2, 20990)).toBe(true)
    expect(vistoBuenoVale({ facturas: 2, totalCent: 20990 }, 3, 25000)).toBe(false)
    expect(vistoBuenoVale(null, 2, 20990)).toBe(false)
    expect(vistoBuenoVale({ facturas: 0, totalCent: 0 }, 0, 0)).toBe(false)
  })
  it('los números emitidos, por serie', () => {
    expect(rangosEmitidos([{ serie: '1', numero: '2099/1/413' }, { serie: '1', numero: '2099/1/412' }, { serie: '3', numero: '2099/3/88' }])).toBe('2099/1/412 a la 2099/1/413 · 2099/3/88')
  })
  it('lo que se puede enviar ya y cuántas no tienen correo', () => {
    const f = (x: Partial<FacturaParaEnviar>): FacturaParaEnviar => ({ invoiceId: 'i', serie: '1', clienteCodigo: 1, prueba: false, numero: '2099/1/1', fecha: '2099-12-02', totalCent: 100,
      partyId: 'p', cliente: 'Cliente Ejemplo', correo: 'cliente@ejemplo.invalid', correoVale: true, pdfPath: 'x.pdf', conPdf: true, envios: 0, yaEnviada: false, ultimo: null, ...x })
    const r = paraEnviar([f({}), f({ correo: null, correoVale: false }), f({ correo: 'mal', correoVale: false }), f({ yaEnviada: true }), f({ conPdf: false })])
    expect([r.listas.length, r.sinCorreo, r.enviadas, r.sinPdf]).toEqual([1, 2, 1, 1])
  })
})
