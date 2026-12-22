// CUO1 · «Lo que se cobrará en el mes» cuota a cuota: cuadra / no cuadra / solo en uno / sin atar, la base inversa exacta (y la que no
// existe), el filtro y el Excel. Datos INVENTADOS (T11). El importe de Sumied sale del cálculo del cobro (reciboDelMes), no de aquí.
import { describe, expect, it } from 'vitest'
import {
  CABECERA_EXCEL, SIN_FILTRO, baseInversa, cuotasDelMes, filasExcel, filtrarCuotas, igualables, nombreExcel, resumirCuotas,
  type Pantalla, type SuscripcionGc,
} from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const E = 'e0000000-0000-4000-8000-000000000001'
const S = 's0000000-0000-4000-8000-000000000001'
const MES = '2027-01'

const cliente = (id: string, nombre: string, nif: string, gc: string | null) => ({ empresa_id: E, cliente_id: id, cliente: nombre, nif, ficha_en_el_crm: `C-${id}`, cliente_en_gocardless: gc })
const linea = (n: string, cli: string, importe: number | null, gc: string | null, extra: Record<string, unknown> = {}) => ({
  id: `linea:${n}`, empresa_id: E, cliente_id: cli, tipo: 'cuota', servicio_id: S, nivel_id: null, paquete_id: null, detalle: null, empleado_nombre: null,
  importe_propio: importe, periodo: 'mes', desde: '2026-01-01', hasta: null, alta_el: null, baja_el: null, origen: 'gocardless', suscripcion_gc_id: gc, ...extra,
})
const pantalla = (asignaciones: Record<string, unknown>[], clientes: Record<string, unknown>[], conIva = false): Pantalla => ({
  clientes, asignaciones, precios: [], niveles: [], paquetes: [], lineasDePaquete: [], ajustes: [],
  servicios: [{ id: S, company_id: E, clave: 'g', nombre: 'Gestión inventada', forma: 'fijo_mes', activo: true }],
  fiscal: { empresas: [{ company_id: E, precios_con_iva: conIva, iva_pct: 21, retiene_por_cliente: true }], retienen: [{ party_id: 'p-ret', pct: 15 }], servicios_sin_retencion: [] },
})
const gc = (id: string, cli: string, importe: number, fecha = '2027-01-04', estado = 'active'): SuscripcionGc => ({ gcId: id, gcClienteId: cli, nombre: `Cuota ${id}`, importe, fecha, estado })

describe('baseInversa', () => {
  it('da la base cuyo IVA y retención, redondeados línea a línea, dan lo de GoCardless', () => {
    expect(baseInversa(1210, 21, 0)).toBe(1000)
    expect(baseInversa(1000 + 210 - 150, 21, 15)).toBe(1000)
    const b = baseInversa(2540, 21, 15, 2400)!
    expect(b + Math.round(b * 21 / 100) - Math.round(b * 15 / 100)).toBe(2540)
  })
  it('es null si ninguna base lo da (no se inventa)', () => {
    // Con un 21 % de IVA hay importes con céntimos que ninguna base entera de céntimos alcanza: se busca uno.
    const sinBase = Array.from({ length: 400 }, (_, i) => 1000 + i).find((g) => baseInversa(g, 21, 0) === null)
    expect(sinBase).toBeDefined()
  })
})

describe('cuotasDelMes', () => {
  const p = pantalla([
    linea('1', 'p1', 10, 'SB1'), // 10 + 2,10 = 12,10 → cuadra
    linea('2', 'p1', 20, 'SB2'), // 20 + 4,20 = 24,20; GC cobra 24,01 → no cuadra, base 19,84 (+4,17 = 24,01)
    linea('3', 'p-ret', 20, 'SB3'), // con 15 % de retención: 20 + 4,20 − 3 = 21,20 → cuadra
    linea('4', 'p1', 15, 'SB4'), // GC no cobra en enero
    linea('5', 'p1', 15, null), // sin atar
    linea('6', 'p1', 30, 'SB6', { empleado_nombre: 'Una Trabajadora' }), // por trabajador: no se iguala
  ], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1'), cliente('p-ret', 'Beto Inventado SL', 'B00000001', 'CU2')])
  const susc = [gc('SB1', 'CU1', 12.1), gc('SB2', 'CU1', 24.01), gc('SB3', 'CU2', 21.2), gc('SB4', 'CU1', 12.1, '2027-02-04'), gc('SB6', 'CU1', 40), gc('SB9', 'CU1', 5)]
  const filas = cuotasDelMes(p, susc, [{ gcId: 'CU1', nombre: 'Ana GC', partyId: 'p1' }], E, MES)
  const por = (n: string) => filas.find((f) => f.clave === `linea:${n}` || f.clave === n)!

  it('clasifica cada cuota', () => {
    expect(por('1').estado).toBe('cuadra')
    expect(por('2').estado).toBe('no_cuadra')
    expect(por('3').estado).toBe('cuadra')
    expect(por('4').estado).toBe('solo_sumied')
    expect(por('5').estado).toBe('sin_atar')
    expect(por('gc:SB9').estado).toBe('solo_gc')
    expect(por('gc:SB9').cliente).toBe('Ana Inventada')
  })
  it('el importe de Sumied es el del cobro, con IVA y retención', () => {
    expect(por('1')).toMatchObject({ baseCent: 1000, sumiedCent: 1210, gcCent: 1210 })
    expect(por('3')).toMatchObject({ baseCent: 2000, sumiedCent: 2120, gcCent: 2120 })
  })
  it('«igualar» pone la base que deja Sumied = GoCardless y la comprueba recalculando', () => {
    const f = por('2')
    expect(f.difCent).toBe(2401 - 2420)
    expect(f.igualar.puede).toBe(true)
    const b = f.igualar.baseCent!
    expect(b + Math.round(b * 21 / 100)).toBe(2401)
  })
  it('no toca lo que no se puede igualar y dice por qué', () => {
    expect(por('6').estado).toBe('no_cuadra')
    expect(por('6').igualar.puede).toBe(false)
    expect(por('6').igualar.porque).toMatch(/trabajador/)
    expect(por('gc:SB9').igualar.puede).toBe(false)
  })
  it('sin base exacta: no se toca', () => {
    const g = Array.from({ length: 400 }, (_, i) => 1000 + i).find((x) => baseInversa(x, 21, 0) === null)!
    const q = cuotasDelMes(pantalla([linea('7', 'p1', 10, 'SB7')], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1')]), [gc('SB7', 'CU1', g / 100)], [], E, MES)
    expect(q[0]!.estado).toBe('no_cuadra')
    expect(q[0]!.igualar.puede).toBe(false)
    expect(q[0]!.igualar.porque).toMatch(/Ninguna base/)
  })
  it('con precios con IVA, la base es lo de GoCardless', () => {
    const q = cuotasDelMes(pantalla([linea('8', 'p1', 12.1, 'SB8')], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1')], true), [gc('SB8', 'CU1', 13)], [], E, MES)
    expect(q[0]).toMatchObject({ estado: 'no_cuadra', sumiedCent: 1210, gcCent: 1300 })
    expect(q[0]!.igualar).toEqual({ puede: true, baseCent: 1300 })
  })
  it('ordena lo que no cuadra arriba y suma en céntimos', () => {
    expect(filas[0]!.estado).toBe('no_cuadra')
    expect(filas[filas.length - 1]!.estado).toBe('cuadra')
    const r = resumirCuotas(filas)
    expect(r.cuotas).toBe(7)
    expect(r.gcCent).toBe(1210 + 2401 + 2120 + 4000 + 500)
    expect(r.porEstado.cuadra).toBe(2)
    expect(igualables(filas).map((x) => x.clave)).toEqual(['linea:2'])
  })
  it('filtra por nombre, NIF, código, concepto, estado y tipo', () => {
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, q: 'beto' })).toHaveLength(1)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, q: 'b00000001' })).toHaveLength(1)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, q: 'c-p-ret' })).toHaveLength(1)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, estado: 'solo_gc' })).toHaveLength(1)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, figura: 'Sociedad' })).toHaveLength(1)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, concepto: 'gestion' }).length).toBeGreaterThan(3)
  })
  it('PREV1 · la fecha de cobro sale de GoCardless y la que no cobra en el mes no la lleva', () => {
    expect(por('1').fecha).toBe('2027-01-04')
    expect(por('gc:SB9').fecha).toBe('2027-01-04')
    expect(por('4').fecha).toBeNull()
    expect(por('4').motivo).toMatch(/no cobra/)
    expect(por('1').motivo).toBeNull()
  })
  it('PREV1 · dentro de un estado, por fecha', () => {
    const q = cuotasDelMes(pantalla([linea('a', 'p1', 10, 'SA'), linea('b', 'p1', 10, 'SB')], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1')]),
      [gc('SA', 'CU1', 99, '2027-01-09'), gc('SB', 'CU1', 98, '2027-01-05')], [], E, MES)
    expect(q.map((x) => x.fecha)).toEqual(['2027-01-05', '2027-01-09'])
  })
  it('PREV1 · «sin ficha»: GoCardless cobra a quien no tiene ficha en Sumied; con ficha sigue siendo «solo GoCardless»', () => {
    const q = cuotasDelMes(pantalla([linea('1', 'p1', 10, 'SB1')], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1')]),
      [gc('SB1', 'CU1', 12.1), gc('SX', 'CU9', 84.7, '2027-01-04'), gc('SY', 'CU1', 5)], [{ gcId: 'CU9', nombre: 'Cliente Inventado GC', partyId: null }], E, MES)
    const x = q.find((r) => r.gcId === 'SX')!
    expect(x).toMatchObject({ estado: 'sin_ficha', cliente: 'Cliente Inventado GC', clienteId: null, gcClienteId: 'CU9', gcCent: 8470, fecha: '2027-01-04' })
    expect(q.find((r) => r.gcId === 'SY')!.estado).toBe('solo_gc')
    const r = resumirCuotas(q)
    expect(r).toMatchObject({ sinFicha: 1, sinFichaCent: 8470, cobros: 3, primera: '2027-01-04', ultima: '2027-01-04' })
  })
  it('PREV1 · filtra por fecha de cobro (ambos días incluidos)', () => {
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, desde: '2027-01-04', hasta: '2027-01-04' }).length).toBe(filas.filter((x) => x.fecha === '2027-01-04').length)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, desde: '2027-01-05' })).toHaveLength(0)
    expect(filtrarCuotas(filas, { ...SIN_FILTRO, hasta: '2027-01-03' })).toHaveLength(0)
  })
  it('el Excel lleva las mismas filas y su total', () => {
    const x = filasExcel(filas)
    expect(x).toHaveLength(filas.length + 1)
    expect(x[0]).toHaveLength(CABECERA_EXCEL.length)
    expect(x[x.length - 1]![1]).toBe('TOTAL · 7 cuotas')
    expect(CABECERA_EXCEL).toEqual(expect.arrayContaining(['Fecha de cobro', 'Id GoCardless', 'Motivo (fuera)']))
    expect(x[0]![0]).toBe(filas[0]!.fecha)
    expect(nombreExcel('Anny Zerpa Ñ', MES)).toBe('cobro_Anny_Zerpa_N_2027-01.xlsx')
  })
})

describe('sin base exacta (24,00 con un 21 % de IVA)', () => {
  it('ninguna base de céntimos da 24,00: no se toca', () => {
    expect(baseInversa(2400, 21, 0)).toBeNull()
  })
})

describe('cuota anual de la tarifa', () => {
  it('no se iguala: con un importe propio al mes se cobraría cada mes', () => {
    const p = pantalla([linea('9', 'p1', null, 'SB9')], [cliente('p1', 'Ana Inventada', '00000001R', 'CU1')])
    p.precios = [{ id: 'pr1', empresa_id: E, servicio_id: S, nivel_id: null, paquete_id: null, cliente_id: null, forma: 'fijo', periodo: 'anio', importe: 240, desde: '2026-01-01', hasta: null, tramos: [] }]
    const q = cuotasDelMes(p, [gc('SB9', 'CU1', 290.41)], [], E, MES)
    expect(q[0]).toMatchObject({ estado: 'no_cuadra', sumiedCent: 29040 })
    expect(q[0]!.igualar.puede).toBe(false)
    expect(q[0]!.igualar.porque).toMatch(/anual/)
  })
})
