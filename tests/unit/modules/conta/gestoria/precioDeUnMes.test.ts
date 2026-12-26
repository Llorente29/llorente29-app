// Un precio puesto a una cuota para unos meses (conta_linea_precio_mes): esos meses, ese; los demás, el de siempre. Es el cálculo del
// cobro (catalogoYAsignaciones + reciboDelMes), el mismo que usan la pantalla y conta-cobro. Datos inventados.
import { describe, expect, it } from 'vitest'
import { catalogoYAsignaciones, type FilasDeLaTarifa } from '../../../../../supabase/functions/_shared/cobro/datos'
import { reciboDelMes } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { cuotasDelMes } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const puesto = (desde: string, hasta: string | null, importe: number) => ({ id: `${desde}-x`, desde: `${desde}-01`, hasta: hasta && `${hasta}-01`, importe, motivo: 'Mes flojo', por: 'Persona Inventada' })
const linea = (o: Record<string, unknown>) => ({ id: 'linea:l1', empresa_id: 'e', cliente_id: 'c', tipo: 'cuota', servicio_id: 's', nivel_id: null, paquete_id: null, detalle: null, empleado_nombre: null,
  importe_propio: null, periodo: 'mes', desde: '2026-01-01', hasta: null, precios_mes: null, ...o })
const tarifa = (o: Record<string, unknown> = {}) => ({ id: 't', empresa_id: 'e', servicio_id: 's', nivel_id: null, paquete_id: null, cliente_id: null, forma: 'fijo', periodo: 'mes', importe: 60, desde: '2026-01-01', hasta: null, ...o })
const filas = (asignaciones: Record<string, unknown>[], precios: Record<string, unknown>[] = [], o: Partial<FilasDeLaTarifa> = {}): FilasDeLaTarifa =>
  ({ servicios: [{ id: 's', company_id: 'e', nombre: 'Asesoría', forma: 'fijo_mes' }], precios, asignaciones, niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [], ...o })
const deMeses = (d: FilasDeLaTarifa, meses: string[]) => {
  const { catalogo, asignaciones } = catalogoYAsignaciones(d)
  return meses.map((m) => reciboDelMes(catalogo, asignaciones, 'c', 'e', m).lineas.map((l) => l.importeCent))
}

describe('un precio para unos meses', () => {
  it('una cuota con su importe puesto: solo cambia ese mes', () => {
    const d = filas([linea({ importe_propio: 110, precios_mes: [puesto('2027-01', '2027-01', 80)] })])
    expect(deMeses(d, ['2026-12', '2027-01', '2027-02'])).toEqual([[11000], [8000], [11000]])
  })
  it('varios seguidos, en desorden, y uno en adelante', () => {
    const d = filas([linea({ importe_propio: 110, precios_mes: [puesto('2027-04', null, 130), puesto('2027-01', '2027-02', 90)] })])
    expect(deMeses(d, ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2028-06'])).toEqual([[11000], [9000], [9000], [11000], [13000], [13000]])
  })
  it('una de la tarifa: los demás meses siguen con la tarifa, o con el precio especial del cliente aunque empiece después', () => {
    const pm = [puesto('2027-01', '2027-02', 0)]
    expect(deMeses(filas([linea({ precios_mes: pm })], [tarifa()]), ['2026-12', '2027-01', '2027-03'])).toEqual([[6000], [0], [6000]])
    const especial = tarifa({ id: 'u', cliente_id: 'c', importe: 50, desde: '2027-02-01' })
    expect(deMeses(filas([linea({ precios_mes: pm })], [tarifa(), especial]), ['2026-12', '2027-01', '2027-02', '2027-03'])).toEqual([[6000], [0], [0], [5000]])
  })
  it('solo cambia esa cuota, no la de otro cliente ni otra igual', () => {
    const d = filas([linea({ precios_mes: [puesto('2027-01', null, 10)] }), linea({ id: 'linea:l2' })], [tarifa()])
    expect(deMeses(d, ['2027-01'])).toEqual([[1000, 6000]])
  })
  it('con nivel, conserva su nombre', () => {
    const d = filas([linea({ nivel_id: 'n', precios_mes: [puesto('2027-01', '2027-01', 10)] })], [tarifa({ nivel_id: 'n' })], { niveles: [{ id: 'n', servicio_id: 's', nombre: 'Avanzado' }] })
    const { catalogo, asignaciones } = catalogoYAsignaciones(d)
    expect(reciboDelMes(catalogo, asignaciones, 'c', 'e', '2027-01').lineas[0]).toMatchObject({ texto: 'Asesoría · Avanzado', importeCent: 1000, asignacionId: 'linea:l1' })
    expect(reciboDelMes(catalogo, asignaciones, 'c', 'e', '2027-02').lineas[0]).toMatchObject({ texto: 'Asesoría · Avanzado', importeCent: 6000 })
  })
  it('sin precios puestos, el catálogo es el de siempre', () => {
    const a = (precios_mes: unknown) => [linea({ importe_propio: 110, precios_mes }), linea({ id: 'linea:l2', precios_mes })]
    // Con la vista de antes (sin la columna), con la columna vacía y con la lista vacía.
    expect(catalogoYAsignaciones(filas(a(undefined), [tarifa()]))).toEqual(catalogoYAsignaciones(filas(a(null), [tarifa()])))
    expect(catalogoYAsignaciones(filas(a([]), [tarifa()])).catalogo.precios.map((x) => x.id)).toEqual(['t', 'propio:linea:l1'])
  })
  it('«Lo que se cobrará» no ofrece igualar una cuota con el precio puesto ese mes', () => {
    const d = filas([linea({ importe_propio: 110, suscripcion_gc_id: 'SB1', precios_mes: [puesto('2027-01', '2027-01', 80)] })])
    const f = cuotasDelMes({ ...d, clientes: [{ empresa_id: 'e', cliente_id: 'c', cliente: 'Cliente Inventado SL', cliente_en_gocardless: 'CU1' }] } as never,
      [{ gcId: 'SB1', gcClienteId: 'CU1', nombre: 'Asesoría', importe: 110, fecha: '2027-01-05', estado: 'active' }], [], 'e', '2027-01')
    expect(f[0]).toMatchObject({ sumiedCent: 8000, gcCent: 11000, estado: 'no_cuadra', igualar: { puede: false, porque: expect.stringContaining('Mes flojo') } })
  })
})
