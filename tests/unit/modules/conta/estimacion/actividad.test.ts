// tests/unit/modules/conta/estimacion/actividad.test.ts
//
// ACT1 · La actividad de cada factura: los criterios 1 a 6 de Julio (13/12), en su orden. Las actividades, las series y los
// conceptos son los de la autónoma de producción (leídos el 14/12, solo lectura): 799 Gestorías (profesional, principal),
// 722 Transporte (empresarial, desde el 24/04/2024), la 722 «Gestoria» mal creada (de baja el 06/11/2026) y las dos de baja
// de ERP10 (834 hasta 2021 y 849.5 hasta 2021); series 1 y 3; conceptos como «Asesoría Emprendimiento · noviembre 2026»,
// con la retención del 15 %. Los ids, inventados.
import { describe, expect, it } from 'vitest'
import { activaEn, actividadDeFactura, avisoRetencion, claveTercero, historialDe, normalizarConcepto, type ContextoActividad } from '@/modules/conta/estimacion/actividad'
import { armarLibro, type FacturaParaLibro, type Grupo } from '@/modules/conta/estimacion/libro'

const GESTORIAS = { id: 'a799', numero: 2, descripcion: 'Gestorias', kind: 'professional', inicio: null, fin: null }
const TRANSPORTE = { id: 'a722', numero: 4, descripcion: 'Transporte de mercancías por carretera', kind: 'business', inicio: '2024-04-24', fin: null }
const MAL_CREADA = { id: 'a722x', numero: null, descripcion: 'Gestoria', kind: 'business', inicio: null, fin: '2026-11-06' }
const INMOBILIARIA = { id: 'a834', numero: 1, descripcion: 'Servicios relativos a la propiedad inmobiliaria', kind: 'business', inicio: '2018-10-01', fin: '2021-04-30' }
const MENSAJERIA = { id: 'a849', numero: 3, descripcion: 'Servicios de mensajería', kind: 'business', inicio: '2018-01-02', fin: '2021-07-30' }
const TODAS = [GESTORIAS, TRANSPORTE, MAL_CREADA, INMOBILIARIA, MENSAJERIA]

const ctx = (o: Partial<ContextoActividad> = {}): ContextoActividad => ({ actividades: TODAS, porSerie: {}, catalogo: [], ...o })
const emitida = (o: Partial<Parameters<typeof actividadDeFactura>[0]> = {}) => ({
  tipo: 'ingresos' as const, fecha: '2026-11-30', serie: '1', conceptos: ['Asesoría Emprendimiento · noviembre 2026'], deSumied: true, retencionPct: 15, tercero: 'nif:B00000000', ...o,
})

describe('ACT1 · los criterios, en orden', () => {
  it('6 · hoy, sin catálogo ni series con actividad y con dos activas: por asignar, y dice por qué', () => {
    const r = actividadDeFactura(emitida(), ctx())
    expect(r).toMatchObject({ actividadId: null, criterio: 'por-asignar', aviso: null })
    expect(r.porque).toBe('hay 2 actividades activas y ni lo facturado ni la serie dicen cuál')
  })

  it('1 · por lo que se factura: todas las líneas del catálogo con la misma actividad (sin el mes, acentos ni mayúsculas)', () => {
    const c = ctx({ catalogo: [{ nombre: 'ASESORIA EMPRENDIMIENTO', actividadId: 'a799' }], porSerie: { '1': 'a722' } })
    const r = actividadDeFactura(emitida(), c)
    expect(r).toMatchObject({ actividadId: 'a799', criterio: 'producto', aviso: null })
    expect(r.porque).toBe('por lo que se factura («ASESORIA EMPRENDIMIENTO»)')
  })

  it('1 · una línea fuera del catálogo o líneas de dos actividades: el catálogo no decide y pasa a la serie', () => {
    const cat = [{ nombre: 'Asesoría Emprendimiento', actividadId: 'a799' }, { nombre: 'Portes', actividadId: 'a722' }]
    expect(actividadDeFactura(emitida({ conceptos: ['Asesoría Emprendimiento · noviembre 2026', 'Renta anual 2025'] }), ctx({ catalogo: cat, porSerie: { '1': 'a799' } })).criterio).toBe('serie')
    const mezcla = actividadDeFactura(emitida({ conceptos: ['Asesoría Emprendimiento', 'Portes'] }), ctx({ catalogo: cat }))
    expect(mezcla).toMatchObject({ actividadId: null, criterio: 'por-asignar', porque: 'sus líneas son de actividades distintas' })
  })

  it('2 · por la serie; una serie sin actividad o con una actividad que ya no existe no decide', () => {
    expect(actividadDeFactura(emitida(), ctx({ porSerie: { '1': 'a799', '3': 'a799' } }))).toMatchObject({ actividadId: 'a799', criterio: 'serie', porque: 'por la serie 1' })
    expect(actividadDeFactura(emitida({ serie: '2' }), ctx({ porSerie: { '1': 'a799' } })).criterio).toBe('por-asignar')
    expect(actividadDeFactura(emitida(), ctx({ porSerie: { '1': 'borrada' } })).criterio).toBe('por-asignar')
  })

  it('3 · una sola actividad activa en la fecha de la factura (las de baja y las que aún no empezaban no cuentan)', () => {
    // Antes del 24/04/2024 solo estaban la 799 y la mal creada (abierta por el principio): dos, no decide.
    expect(actividadDeFactura(emitida({ fecha: '2024-01-15' }), ctx()).criterio).toBe('por-asignar')
    // Sin la mal creada (la quita la 2246): en enero de 2024 solo la 799.
    const sinMal = ctx({ actividades: TODAS.filter((a) => a.id !== 'a722x') })
    expect(actividadDeFactura(emitida({ fecha: '2024-01-15' }), sinMal)).toMatchObject({ actividadId: 'a799', criterio: 'unica', porque: 'es su única actividad activa' })
    expect(activaEn(TRANSPORTE, '2024-04-23')).toBe(false)
    expect(activaEn(TRANSPORTE, '2024-04-24')).toBe(true)
    expect(activaEn(MAL_CREADA, '2026-11-07')).toBe(false)
  })

  it('4 · lo que no sale de Sumied: dos o más guardadas del mismo cliente, todas en la misma actividad', () => {
    const f = emitida({ deSumied: false, serie: null })
    const h = historialDe([{ tercero: 'nif:B00000000', actividadId: 'a722' }, { tercero: 'nif:B00000000', actividadId: 'a722' }, { tercero: 'nif:A00000000', actividadId: 'a799' }])
    expect(actividadDeFactura(f, ctx(), h)).toMatchObject({ actividadId: 'a722', criterio: 'historial' })
    // Con una sola, o con dos actividades distintas, no se adivina.
    expect(actividadDeFactura(f, ctx(), historialDe([{ tercero: 'nif:B00000000', actividadId: 'a722' }])).criterio).toBe('por-asignar')
    expect(actividadDeFactura(f, ctx(), historialDe([{ tercero: 'nif:B00000000', actividadId: 'a722' }, { tercero: 'nif:B00000000', actividadId: 'a799' }])).criterio).toBe('por-asignar')
  })

  it('4 · el historial no vale para lo que sale de Sumied (eso lo deciden el catálogo y la serie)', () => {
    const h = historialDe([{ tercero: 'nif:B00000000', actividadId: 'a722' }, { tercero: 'nif:B00000000', actividadId: 'a722' }])
    expect(actividadDeFactura(emitida(), ctx(), h).criterio).toBe('por-asignar')
  })

  it('4 · la lectura del concepto en una importada: el concepto es un producto del catálogo', () => {
    const r = actividadDeFactura(emitida({ deSumied: false }), ctx({ catalogo: [{ nombre: 'Asesoría Emprendimiento', actividadId: 'a799' }] }))
    expect(r).toMatchObject({ actividadId: 'a799', criterio: 'concepto' })
  })

  it('4 · en los gastos, el historial del proveedor; sin él, por asignar', () => {
    const g = { tipo: 'gastos' as const, fecha: '2026-10-05', deSumied: false, tercero: claveTercero('B-00000101', 'COWORKING') }
    expect(actividadDeFactura(g, ctx(), historialDe([{ tercero: 'nif:B00000101', actividadId: 'a799' }, { tercero: 'nif:B00000101', actividadId: 'a799' }])))
      .toMatchObject({ actividadId: 'a799', criterio: 'historial', porque: 'sus 2 facturas guardadas de este proveedor van a esa actividad' })
    // El 05/10/2026 también estaba «activa» la 722 mal creada (de baja el 06/11): tres. Por eso se quita (2246).
    expect(actividadDeFactura(g, ctx()).porque).toBe('hay 3 actividades activas y ni su historial ni su concepto dicen cuál')
  })
})

describe('ACT1 · 5 · la retención profesional solo en una actividad profesional', () => {
  it('15 % o 7 % en una actividad empresarial: aviso; en una profesional, nada', () => {
    expect(actividadDeFactura(emitida(), ctx({ porSerie: { '1': 'a722' } })).aviso)
      .toBe('Lleva la retención profesional del 15 % y la actividad 4 · Transporte de mercancías por carretera no es profesional: revisa la actividad.')
    expect(actividadDeFactura(emitida(), ctx({ porSerie: { '1': 'a799' } })).aviso).toBeNull()
    expect(avisoRetencion({ tipo: 'ingresos', retencionPct: 7 }, TRANSPORTE)).toMatch(/del 7 %/)
  })
  it('el 1 % (módulos), sin retención, o un gasto: nada', () => {
    expect(avisoRetencion({ tipo: 'ingresos', retencionPct: 1 }, TRANSPORTE)).toBeNull()
    expect(avisoRetencion({ tipo: 'ingresos', retencionPct: null }, TRANSPORTE)).toBeNull()
    expect(avisoRetencion({ tipo: 'gastos', retencionPct: 15 }, TRANSPORTE)).toBeNull()
  })
})

describe('ACT1 · las ayudas', () => {
  it('normaliza el concepto y la clave del tercero', () => {
    expect(normalizarConcepto('Gestión  laboral · octubre 2026')).toBe('gestion laboral')
    expect(claveTercero(' b-0000.0011 ', 'X')).toBe('nif:B00000011')
    expect(claveTercero(null, 'Alumna de Ejemplo')).toBe('nombre:alumna de ejemplo')
    expect(claveTercero('', '')).toBeNull()
  })
})

describe('ACT1 · en el libro', () => {
  const GI: Grupo[] = [{ codigo: '01', descripcion: 'Ingresos de explotación', tipoOficial: '', casilla130: '01', noComputa: false }]
  const fac = (id: string, serie: string, nif = 'B00000000'): FacturaParaLibro => ({ id, fecha: '2026-11-30', numero: `2026/${serie}/${id}`, serie, tercero: 'CLIENTE DE EJEMPLO', nif, base: 10000, iva: 2100, retencion: 1500, total: 10600, concepto: 'Asesoría Emprendimiento · noviembre 2026', retencionPct: 15 })
  const acts = [GESTORIAS, TRANSPORTE].map((a) => ({ ...a, grupoIngresos: '01', grupoGastos: '01' }))
  const reglas = { porSerie: { '*': '01' }, actividadPorDefecto: acts[0] }

  it('sin decidir: la anotación sale (cuenta en el 130) con la actividad por asignar, y el libro las cuenta', () => {
    const l = armarLibro({ tipo: 'ingresos', facturas: [fac('1', '1'), fac('2', '3')], otros: [], puestos: new Map(), actividades: acts, reglas: { ...reglas, contexto: { actividades: acts, porSerie: {}, catalogo: [] } }, grupos: GI })
    expect(l.anotaciones.map((a) => a.actividadId)).toEqual([null, null])
    expect(l.computable).toBe(20000)
    expect(l.porAsignar).toEqual({ n: 2, base: 20000 })
  })

  it('con la serie: decide; la guardada se respeta; y la retención en una empresarial avisa', () => {
    const c = { actividades: acts, porSerie: { '1': 'a799', '3': 'a722' }, catalogo: [] }
    const puestos = new Map([['9', { grupo: '01', actividadId: 'a722', quien: 'Ana' }]])
    const l = armarLibro({ tipo: 'ingresos', facturas: [fac('1', '1'), fac('2', '3'), fac('9', '1')], otros: [], puestos, actividades: acts, reglas: { ...reglas, contexto: c }, grupos: GI })
    expect(l.anotaciones.map((a) => [a.id, a.actividadId, a.actividadDe])).toEqual([['1', 'a799', 'por la serie 1'], ['9', 'a722', 'guardada'], ['2', 'a722', 'por la serie 3']])
    expect(l.porAsignar.n).toBe(0)
    expect(l.avisosActividad.map((a) => a.numero)).toEqual(['2026/3/2'])
  })

  it('por asignar, el grupo de la actividad solo si todas las activas tienen el mismo', () => {
    const sinSerie = { porSerie: {}, actividadPorDefecto: null }
    const l = armarLibro({ tipo: 'ingresos', facturas: [fac('1', '1')], otros: [], puestos: new Map(), actividades: acts, reglas: sinSerie, grupos: GI })
    expect(l.anotaciones[0]).toMatchObject({ actividadId: null, grupo: '01', grupoDe: 'de la actividad' })
    const distintos = [acts[0], { ...acts[1], grupoIngresos: '07' }]
    expect(armarLibro({ tipo: 'ingresos', facturas: [fac('1', '1')], otros: [], puestos: new Map(), actividades: distintos, reglas: sinSerie, grupos: GI }).anotaciones[0].grupo).toBeNull()
  })
})
