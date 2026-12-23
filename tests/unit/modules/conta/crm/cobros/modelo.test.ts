import { describe, expect, it } from 'vitest'
import { cifras, clienteDe, columnas, diaMes, euros, mesesDe, nombreMes, type PasoCobro, type TarjetaCobro } from '@/modules/conta/crm/cobros/modelo'

const paso = (clave: string, orden: number, extra: Partial<PasoCobro> = {}): PasoCobro =>
  ({ id: `p-${clave}`, clave, nombre: clave, orden, color: null, dias_max: null, cierre: null, ...extra })
const PASOS = [
  paso('cobrado', 30, { cierre: 'ganado' }), paso('por_cargar', 10), paso('cargado', 20, { dias_max: 10 }),
  paso('devuelto', 40, { dias_max: 3 }), paso('cerrado', 90, { cierre: 'ganado' }), paso('anulado', 100, { cierre: 'perdido' }),
]
const tarjeta = (id: string, clave: string, importe: number, desde: string, mes = '2027-01'): TarjetaCobro =>
  ({ id, titulo: `NC-2027-000${id} · Cliente Inventado ${id}`, importe, paso_id: `p-${clave}`, paso_desde: desde, responsable_id: null, party_id: null,
     datos: { numero: `NC-2027-000${id}`, mes } })
const AHORA = new Date('2027-01-10T12:00:00Z')

describe('C7a · el tablero de Cobros', () => {
  const ts = [
    tarjeta('11', 'por_cargar', 53, '2027-01-09T10:00:00Z'), tarjeta('12', 'devuelto', 55, '2027-01-05T10:00:00Z'),
    tarjeta('13', 'devuelto', 53, '2027-01-09T10:00:00Z'), tarjeta('14', 'cobrado', 121, '2027-01-06T10:00:00Z'),
    tarjeta('15', 'cerrado', 53, '2027-01-08T10:00:00Z'), tarjeta('16', 'anulado', 40, '2027-01-02T10:00:00Z'),
    tarjeta('17', 'por_cargar', 10, '2027-01-09T10:00:00Z', '2027-02'),
  ]
  it('columnas en el orden de los pasos; dentro, primero la que más días lleva; parada si pasa sus días', () => {
    const cols = columnas(PASOS, ts, [{ registro_id: '12', titulo: 'Llamar', responsable_id: 'u1', vence_at: '2027-01-12T17:00:00Z' }], AHORA)
    expect(cols.map((c) => c.paso.clave)).toEqual(['por_cargar', 'cargado', 'cobrado', 'devuelto', 'cerrado', 'anulado'])
    const dev = cols.find((c) => c.paso.clave === 'devuelto')!
    expect(dev.tarjetas.map((t) => [t.id, t.dias, t.parada])).toEqual([['12', 5, true], ['13', 1, false]])
    expect(dev.tarjetas[0].tarea?.responsable_id).toBe('u1')
    expect(dev.totalCent).toBe(10800)
  })
  it('cifras: sin las anuladas; cobrado = lo que cierra ganando; en recobro = devueltas sin cobrar', () => {
    expect(cifras(PASOS, ts.filter((t) => t.datos.mes === '2027-01'))).toEqual({ notas: 5, totalCent: 33500, cobradoCent: 17400, pendienteCent: 16100, devueltas: 2 })
  })
  it('meses, del más nuevo al más viejo, y textos', () => {
    expect(mesesDe(ts)).toEqual(['2027-02', '2027-01'])
    expect(nombreMes('2027-01')).toBe('enero 2027')
    expect(euros(5300)).toBe('53,00 €')
    expect(clienteDe(ts[0])).toBe('Cliente Inventado 11')
    expect(diaMes('2027-01-04')).toBe('04/01')
    expect(diaMes(null)).toBeNull()
  })
})
