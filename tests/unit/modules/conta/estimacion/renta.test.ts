// tests/unit/modules/conta/estimacion/renta.test.ts
//
// REN1 · La Renta desde los libros (renta.ts): cada grupo de ERP10 a su casilla del modelo 100, por actividad, y la REGLA 1:
// lo que suma la Renta es lo mismo que el 130 del 4T de esos libros (ingresos = su 01; gastos antes del 5 % = su 02 sin el 5 %).
// Lo que sale se le da al motor de Renta y da el mismo rendimiento neto. Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import { armarLibro, type ActividadLibro, type Anotacion, type Grupo, type ReglasGrupo } from '@/modules/conta/estimacion/libro'
import { calcular130 } from '@/modules/conta/estimacion/modelo130'
import { actividadesParaLaDeclaracion } from '@/modules/conta/services/rentaLibrosService'
import { entradaMotor, rendimientoRenta, CASILLA_GASTOS, CASILLA_INGRESOS, TEXTO_CASILLA, type EntradaRenta } from '@/modules/conta/estimacion/renta'
import { calcular } from '../../../../../src/modules/conta/renta/motor/calcular'
import { PARAMETROS_2025 } from '../../../../../src/modules/conta/renta/motor/parametros2025'

const G = (tipo: 'ingresos' | 'gastos', codigo: string, tipoOficial: string, casilla130: string | null = tipo === 'ingresos' ? '01' : '02'): Grupo =>
  ({ codigo, descripcion: tipoOficial.toUpperCase(), tipoOficial, casilla130, noComputa: casilla130 === null })
const GI: Grupo[] = [G('ingresos', '01', 'Ingresos de explotación'), G('ingresos', '06', 'IVA devengado', null), G('ingresos', '07', 'Otros ingresos'), G('ingresos', '08', 'Transmisión de elementos patrimoniales')]
const GG: Grupo[] = [
  ['01', 'Compras de mercaderías'], ['04', 'Sueldos y salarios'], ['08', 'Seguridad social a cargo de la empresa'], ['09', 'Seguridad social o mutualidades alternativas'], ['12', 'Arrendamientos y cánones'],
  ['14', 'Servicios de profesionales independientes'], ['15', 'Suministros'], ['17', 'Primas de seguro'], ['22', 'Dotación amortización inmovilizado material'],
  ['23', 'Dotación amortización inmovilizado inmaterial'], ['27', 'Otros conceptos fiscalmente deducibles'], ['28', 'Provisiones'],
].map(([c, t]) => G('gastos', c, t)).concat([G('gastos', '19', 'IVA soportado'), G('gastos', '29', 'Compras de bienes de inversión', null)])

const A1: ActividadLibro = { id: 'a1', numero: 1, descripcion: 'Asesoría', grupoIngresos: '01', grupoGastos: '27' }
const A2: ActividadLibro = { id: 'a2', numero: 2, descripcion: 'Formación', grupoIngresos: '01', grupoGastos: '27' }
let n = 0
const an = (x: Partial<Anotacion> & { grupo: string; base: number }): Anotacion => ({
  origen: 'otro', id: `x${++n}`, fecha: '2026-06-30', numero: String(n), tercero: 'Inventado SL', nif: '', actividadId: 'a1', grupoDe: 'otro', concepto: '', iva: 0, retencion: 0, total: x.base, ...x,
})
const reglas = { porSerie: new Map(), contexto: undefined, actividadPorDefecto: null } as unknown as ReglasGrupo

/** Lo que haría la pantalla: los libros armados del año y el 130 del 4T de esos libros. */
function caso(ingresos: Anotacion[], gastos: Anotacion[], o: { regimen?: EntradaRenta['regimen']; actividades?: ActividadLibro[]; tecleada?: Map<string, number> } = {}) {
  const actividades = o.actividades ?? [A1]
  const li = armarLibro({ tipo: 'ingresos', facturas: [], otros: [], puestos: new Map(), actividades, reglas, grupos: GI, extras: ingresos })
  const lg = armarLibro({ tipo: 'gastos', facturas: [], otros: [], puestos: new Map(), actividades, reglas, grupos: GG, extras: gastos })
  const regimen = o.regimen ?? 'directa_simplificada'
  const tecleada = o.tecleada ?? new Map<string, number>()
  const r130 = calcular130({ regimen, ejercicio: 2025, trimestre: 4, ingresosComputables: li.computable, retenciones: 0, gastosComputables: lg.computable,
    amortizacionAnual: [...tecleada.values()].reduce((s, x) => s + x, 0), anteriores: [], rendimientoAnterior: null })
  const r = rendimientoRenta({ regimen, ejercicio: 2025, actividades, ingresos: li.anotaciones, gastos: lg.anotaciones, gruposIngresos: GI, gruposGastos: GG,
    amortizacionTecleada: tecleada, del130: { ingresos: r130.casillas['01'], gastosSinDificil: r130.casillas['02'] - r130.desglose.dificil } })
  return { r, r130 }
}

describe('REN1 · grupos de ERP10 → casillas del modelo 100', () => {
  it('cada grupo que computa en el 130 tiene casilla (salvo el 28 en simplificada) y cada casilla su texto', () => {
    for (const c of [...Object.values(CASILLA_INGRESOS), ...Object.values(CASILLA_GASTOS), '0186']) expect(TEXTO_CASILLA[c], c).toBeTruthy()
    expect(Object.keys(CASILLA_INGRESOS).sort()).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09'])
    expect(CASILLA_GASTOS['19']).toBe('0205') // COM1: el I.V.A. soportado que no se deduce computa, como en ERP10
    expect(Object.keys(CASILLA_GASTOS)).not.toContain('29')
  })

  it('una autónoma típica: ventas, RETA en el 08, alquiler, gestoría, el IVA devengado que no computa y el soportado que va al gasto; cuadra con el 130 al céntimo', () => {
    const { r, r130 } = caso(
      [an({ grupo: '01', base: 4_000_000 }), an({ grupo: '01', base: 1_234_567, suplido: 12_345 }), an({ grupo: '06', base: 99_999 })],
      [an({ grupo: '08', base: 360_000, concepto: 'CUOTA AUTÓNOMO' }), an({ grupo: '12', base: 600_000 }), an({ grupo: '14', base: 120_050 }),
        an({ grupo: '19', base: 55_555 }), an({ grupo: '29', base: 129_900 }), an({ grupo: '15', base: 45_678 })],
    )
    const c = r.actividades[0].casillas
    expect(r.actividades).toHaveLength(1)
    expect(c['0171']).toBe(5_234_567)
    expect(c['0178']).toBe(12_345) // los suplidos, como la 01 del 130
    expect(c['0186']).toBe(360_000) // sin sueldos: la cuota del titular
    expect(c['0185']).toBeUndefined()
    expect(c['0192']).toBe(600_000)
    expect(c['0199']).toBe(120_050)
    expect(c['0194']).toBe(45_678)
    expect(c['0205']).toBe(55_555)
    expect(c['0180']).toBe(5_246_912)
    expect(c['0218']).toBe(1_181_283)
    expect(c['0221']).toBe(5_246_912 - 1_181_283)
    // 5 % de 40.656,29 = 2.032,81 → tope 2.000
    expect(c['0222']).toBe(200_000)
    expect(c['0224']).toBe(5_246_912 - 1_181_283 - 200_000)
    // REGLA 1: el mismo 01, el mismo 02 y el mismo rendimiento (03) que el 130 del 4T.
    expect(r.cuadre130.cuadra).toBe(true)
    expect(c['0180']).toBe(r130.casillas['01'])
    expect(c['0223']).toBe(r130.casillas['02'])
    expect(c['0224']).toBe(r130.casillas['03'])
    expect(r.noComputan.map((l) => l.grupo).sort()).toEqual(['06', '29'])
    expect(r.avisos).toEqual([])
  })

  it('lo que sale, dado al motor de Renta, da el mismo rendimiento neto (0224) y la misma difícil justificación', () => {
    const { r } = caso([an({ grupo: '01', base: 3_000_000 })], [an({ grupo: '08', base: 300_000 }), an({ grupo: '23', base: 50_000 }), an({ grupo: '22', base: 80_000 }), an({ grupo: '19', base: 7_000 })])
    const a = r.actividades[0]
    expect(a.casillas['0227']).toBe(50_000)
    expect(a.casillas['0208']).toBe(80_000)
    const m = calcular(entradaMotor(a), { edad: 40, ccaa: 'MADRID' }, PARAMETROS_2025).casillas
    expect(a.casillas['0205']).toBe(7_000)
    expect(m['0180']).toBe(a.casillas['0180'])
    expect(m['0218']).toBe(a.casillas['0218']) // con (0227): el motor lo suma desde REN1
    expect(m['0222']).toBe(a.casillas['0222'])
    expect(m['0224']).toBe(a.casillas['0224'])
  })

  it('con sueldos, el 08 va a (0185) y avisa; el del personal del mes, sin aviso', () => {
    const { r } = caso([an({ grupo: '01', base: 2_000_000 })], [
      an({ grupo: '04', base: 1_200_000, origen: 'personal' }), an({ grupo: '08', base: 380_000, origen: 'personal' }), an({ grupo: '08', base: 300_000 }),
    ])
    const c = r.actividades[0].casillas
    expect(c['0184']).toBe(1_200_000)
    expect(c['0185']).toBe(680_000)
    expect(r.avisos.map((a) => a.tono)).toEqual(['rev'])
    expect(r.cuadre130.cuadra).toBe(true)
  })

  it('la mutua del personal del mes (grupo 09) es de los trabajadores: (0185), no (0186)', () => {
    const { r } = caso([an({ grupo: '01', base: 2_000_000 })], [an({ grupo: '04', base: 1_000_000, origen: 'personal' }), an({ grupo: '09', base: 20_000, origen: 'personal' })])
    expect(r.actividades[0].casillas['0185']).toBe(20_000)
    expect(r.actividades[0].casillas['0186']).toBeUndefined()
    expect(r.avisos).toEqual([])
  })

  it('con varias actividades, un apunte sin actividad no se reparte en silencio: va a «por asignar» en rojo', () => {
    const { r } = caso([an({ grupo: '01', base: 1_000_000 }), an({ grupo: '01', base: 50_000, actividadId: null })], [], { actividades: [A1, A2] })
    expect(r.actividades.map((a) => a.nombre)).toEqual(['1 · Asesoría', 'Actividad por asignar'])
    expect(r.avisos[0].tono).toBe('mal')
    expect(r.cuadre130.cuadra).toBe(true)
  })

  it('dos actividades: casillas por actividad; el 5 % por cada una con su (0221) positiva', () => {
    const { r, r130 } = caso(
      [an({ grupo: '01', base: 2_000_000 }), an({ grupo: '01', base: 500_000, actividadId: 'a2' })],
      [an({ grupo: '27', base: 400_000 }), an({ grupo: '27', base: 700_000, actividadId: 'a2' })],
      { actividades: [A1, A2] },
    )
    const [x, y] = r.actividades
    expect(x.nombre).toBe('1 · Asesoría')
    expect(x.casillas['0222']).toBe(80_000) // 5 % de 16.000
    expect(y.casillas['0221']).toBe(-200_000)
    expect(y.casillas['0222']).toBe(0) // negativa: sin 5 %
    expect(r.totales.rendimiento).toBe(1_600_000 - 80_000 - 200_000)
    // El 130 hace el 5 % sobre el total (14.000 → 700): la Renta da 100 € menos de gasto. Ingresos y gastos sin el 5 %, iguales.
    expect(r130.desglose.dificil).toBe(70_000)
    expect(r.cuadre130.cuadra).toBe(true)
  })

  it('tope de 2.000 € repartido entre actividades en proporción', () => {
    const { r } = caso(
      [an({ grupo: '01', base: 6_000_000 }), an({ grupo: '01', base: 2_000_000, actividadId: 'a2' })], [],
      { actividades: [A1, A2] },
    )
    expect(r.actividades.map((a) => a.casillas['0222'])).toEqual([150_000, 50_000])
  })

  it('directa normal: provisiones en (0219), sin difícil justificación', () => {
    const { r, r130 } = caso([an({ grupo: '01', base: 1_000_000 })], [an({ grupo: '28', base: 10_000 }), an({ grupo: '27', base: 90_000 })], { regimen: 'directa_normal' })
    const c = r.actividades[0].casillas
    expect(c['0219']).toBe(10_000)
    expect(c['0220']).toBe(100_000)
    expect(c['0222']).toBeUndefined()
    expect(c['0224']).toBe(900_000)
    expect(c['0224']).toBe(r130.casillas['03'])
    expect(r.cuadre130.cuadra).toBe(true)
  })

  it('simplificada: las provisiones no se deducen aparte; avisa y el cuadre con el 130 las cuenta igual', () => {
    const { r } = caso([an({ grupo: '01', base: 1_000_000 })], [an({ grupo: '28', base: 10_000 })])
    expect(r.actividades[0].casillas['0219']).toBeUndefined()
    expect(r.noComputan[0].grupo).toBe('28')
    expect(r.avisos.some((a) => a.texto.includes('Provisiones'))).toBe(true)
    expect(r.cuadre130.cuadra).toBe(true)
  })

  it('la amortización tecleada en la ficha de la actividad va a (0208)', () => {
    const { r, r130 } = caso([an({ grupo: '01', base: 1_000_000 })], [], { tecleada: new Map([['a1', 33_774]]) })
    expect(r.actividades[0].casillas['0208']).toBe(33_774)
    expect(r.cuadre130.cuadra).toBe(true)
    expect(r.actividades[0].casillas['0224']).toBe(r130.casillas['03'])
  })

  it('transmisión de elementos (grupo 08 de ingresos) → (0179) con aviso; apuntes sin actividad con varias → avisa en rojo', () => {
    const { r } = caso([an({ grupo: '08', base: 100_000 }), an({ grupo: '01', base: 50_000, actividadId: null })], [], { actividades: [A1, A2] })
    expect(r.actividades[0].casillas['0179']).toBe(100_000)
    expect(r.actividades.at(-1)?.nombre).toBe('Actividad por asignar')
    expect(r.avisos.map((a) => a.tono).sort()).toEqual(['mal', 'rev'])
  })

  it('si no cuadra con el 130 lo dice delante, en rojo', () => {
    const e = caso([an({ grupo: '01', base: 1_000_000 })], [])
    const r = rendimientoRenta({ regimen: 'directa_simplificada', ejercicio: 2025, actividades: [A1], ingresos: [an({ grupo: '01', base: 1_000_000 })], gastos: [],
      gruposIngresos: GI, gruposGastos: GG, amortizacionTecleada: new Map(), del130: { ingresos: e.r.cuadre130.ingresos + 1, gastosSinDificil: 0 } })
    expect(r.cuadre130.cuadra).toBe(false)
    expect(r.avisos[0].tono).toBe('mal')
    expect(r.avisos[0].texto).toContain('No cuadra con el 130')
  })

  it('en módulos no se calcula desde los libros', () => {
    expect(() => rendimientoRenta({ regimen: 'objetiva', ejercicio: 2025, actividades: [A1], ingresos: [], gastos: [], gruposIngresos: GI, gruposGastos: GG, amortizacionTecleada: new Map(), del130: { ingresos: 0, gastosSinDificil: 0 } }))
      .toThrow(/módulos/)
  })
})
describe('REN2 · lo que se pasa a la declaración', () => {
  it('solo las casillas de entrada, no las calculadas ni las de cero', () => {
    const r = actividadesParaLaDeclaracion([{ actividadId: 'a1', nombre: 'A', modalidad: 'simplificada', lineas: [],
      casillas: { '0171': 1000, '0180': 5, '0186': 0, '0224': 9, '0194': 70 } }])
    expect(r).toEqual([{ actividad_id: 'a1', nombre: 'A', modalidad: 'simplificada', casillas: { '0171': 1000, '0194': 70 } }])
  })
})
