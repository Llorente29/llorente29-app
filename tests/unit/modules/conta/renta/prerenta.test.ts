// REN4 · Las pre-rentas, sin red ni pantalla: los pagos del año, el cálculo aproximado, cuándo no hay cifra, lo que falta y lo que se dice.
// Datos inventados.
import { describe, expect, it } from 'vitest'
import { acumuladoHasta, calcularLibrosRenta, casiTodoConRetencion, pagosDelAnio, porQueNoSePasa, type LibrosRenta } from '@/modules/conta/estimacion/librosRenta'
import { armarLibro, type Anotacion, type Grupo } from '@/modules/conta/estimacion/libro'
import type { DatosEstimacion } from '@/modules/conta/estimacion/useEstimacion'
import { calcular130, CASILLAS_130, type Casillas as Casillas130, type Presentado } from '@/modules/conta/estimacion/modelo130'
import type { ActividadRenta, ResultadoRenta } from '@/modules/conta/estimacion/renta'
import { pagosParaLaDeclaracion } from '@/modules/conta/services/rentaLibrosService'
import { calcular } from '@/modules/conta/renta/motor/calcular'
import { PARAMETROS_2026 } from '@/modules/conta/renta/motor/parametros2026'
import { columnas, personaNueva, type PersonaRenta, type RentaMesa } from '@/modules/conta/renta/mesa/modelo'
import { calcularPrerenta, fraseDePrerentas, porPersona, textoAproximado, type EntradaPrerenta, type FilaCandidato } from '@/modules/conta/renta/prerenta/modelo'

const c130 = (x: Partial<Casillas130>): Casillas130 => ({ ...(Object.fromEntries(CASILLAS_130.map((k) => [k, 0])) as Casillas130), ...x })
const presentado = (trimestre: 1 | 2 | 3 | 4, c19: number): Presentado => ({ trimestre, casillas: c130({ '19': c19 }), origen: 'sumied', presentadoEl: '', presentadoEn: '' })
const actividad = (ingresos: number, reta: number, modalidad: 'normal' | 'simplificada' = 'simplificada'): ActividadRenta => ({
  actividadId: 'a', nombre: 'Actividad inventada', modalidad, lineas: [], casillas: { '0171': ingresos, '0186': reta, '0180': ingresos, '0218': reta, '0224': ingresos - reta },
})
const yo = (c: Partial<PersonaRenta> = {}): PersonaRenta => ({ ...personaNueva('declarante'), nombre: 'Ana Inventada', nacimiento: '1980-05-01', comunidad: 'madrid', ...c })
const PAGOS = pagosDelAnio(1_500_00, [presentado(1, 700_00), presentado(2, 700_00), presentado(3, 700_00)], 650_00)
const entrada = (c: Partial<EntradaPrerenta> = {}): EntradaPrerenta => ({
  ejercicio: 2026, hoy: '2027-01-20', codigoPostal: null, provincia: null, familia: [yo()], empresas: [{ actividades: [actividad(30_000_00, 3_000_00)], pagos: PAGOS, reciente: false }], ...c,
})

describe('REN4 · lo ya pagado', () => {
  it('suma los 130 que salieron a ingresar; un negativo no resta', () => {
    expect(pagosDelAnio(100, [presentado(1, 500), presentado(2, -300), presentado(3, 200), presentado(4, 50)], 999))
      .toEqual({ retenciones: 100, pagado: 750, presentados: [1, 2, 3, 4], sinPresentar: [], previsto4T: null, estimados: [], estimado: 0, casiTodoRetenido: false })
  })
  it('el 4T se prevé si presenta el 130; sin ninguno presentado, no se inventa un pago', () => {
    expect(PAGOS).toMatchObject({ pagado: 2_100_00, sinPresentar: [4], previsto4T: 650_00 })
    expect(pagosDelAnio(0, [], 400_00)).toMatchObject({ pagado: 0, previsto4T: null, sinPresentar: [1, 2, 3, 4] })
    expect(pagosDelAnio(-20, [presentado(1, 5)], -10)).toMatchObject({ retenciones: 0, previsto4T: 0 })
  })
  it('a la declaración va lo pagado, no lo previsto', () => {
    expect(pagosParaLaDeclaracion(PAGOS)).toEqual({ pagos: { '0599': 1_500_00, '0604': 2_100_00 }, de: { trimestres: [1, 2, 3] } })
  })
  it('REN2 sigue igual: lo que no cuadra o tiene un aviso en rojo no se pasa', () => {
    const r = (c: Partial<ResultadoRenta>): ResultadoRenta => ({ actividades: [actividad(1, 0)], noComputan: [], avisos: [], totales: { ingresos: 0, gastos: 0, dificil: 0, rendimiento: 0 }, cuadre130: { ingresos: 0, gastos: 0, ingresosRenta: 0, gastosRenta: 0, cuadra: true }, ...c })
    expect(porQueNoSePasa(r({}), 2026)).toBeNull()
    expect(porQueNoSePasa(r({ actividades: [] }), 2026)).toContain('Sin ingresos ni gastos')
    expect(porQueNoSePasa(r({ cuadre130: { ...r({}).cuadre130, cuadra: false } }), 2026)).toContain('No cuadra')
    expect(porQueNoSePasa(r({ avisos: [{ tono: 'mal', texto: 'x' }] }), 2026)).toContain('avisos en rojo')
    expect(porQueNoSePasa(r({ avisos: [{ tono: 'rev', texto: 'x' }] }), 2026)).toBeNull()
  })
})

describe('REN7 · los 130 que no constan se sacan de los libros', () => {
  const gi = [{ codigo: '01', descripcion: 'Ingresos', casilla130: '01', noComputa: false }] as unknown as Grupo[]
  const gg = [{ codigo: '08', descripcion: 'Seguridad Social', casilla130: '02', noComputa: false }, { codigo: '99', descripcion: 'No computa', casilla130: null, noComputa: true }] as unknown as Grupo[]
  const nota = (fecha: string, grupo: string, base: number, retencion = 0): Anotacion => ({ origen: 'otro', id: fecha + grupo, fecha, numero: '1', tercero: '', nif: '', actividadId: 'a', grupo, grupoDe: '', concepto: '', base, iva: 0, retencion, total: base })
  const libro = (tipo: 'ingresos' | 'gastos', extras: Anotacion[]) => armarLibro({ tipo, facturas: [], otros: [], puestos: new Map(), actividades: [], reglas: {} as never, grupos: tipo === 'ingresos' ? gi : gg, extras })
  const ingresos = libro('ingresos', [nota('2026-02-10', '01', 10_000_00), nota('2026-05-10', '01', 8_000_00, 1_200_00), nota('2026-08-10', '01', 1_000_00), nota('2026-11-10', '01', 9_000_00)])
  const gastos = libro('gastos', [nota('2026-01-31', '08', 1_000_00), nota('2026-03-31', '99', 500_00), nota('2026-07-31', '08', 3_000_00)])
  const e = { regimen: 'directa_simplificada', actividades: [{ id: 'a', inicio: '2015-01-01' }], reglas: { actividadPorDefecto: { id: 'a' } }, grupos: gg } as unknown as DatosEstimacion
  const datos = (modelos: Map<number, unknown> = new Map(), i = ingresos) => ({ mods: { modelos }, modsAnterior: { modelos: new Map() }, ajustes: { amortizaciones: new Map(), rendimientoAnterior: 20_000_00 }, libros: { ingresos: i, gastos, movidos: [], deErp10: 0 }, gi, bienes: [] }) as unknown as LibrosRenta
  const pagos = (hoy: string, d = datos()) => calcularLibrosRenta(e, d, 2026, hoy).pagos

  it('acumula como el 130: lo que no computa, fuera, y solo hasta ese día', () => {
    expect(acumuladoHasta(ingresos, gi, '2026-06-30')).toEqual({ computable: 18_000_00, retencion: 1_200_00 })
    expect(acumuladoHasta(gastos, gg, '2026-03-31').computable).toBe(1_000_00)
    expect(acumuladoHasta(ingresos, gi, '2026-12-31').computable).toBe(ingresos.computable)
    expect(acumuladoHasta(gastos, gg, '2026-12-31').computable).toBe(gastos.computable)
  })
  it('encadena los trimestres cerrados, como los haría la pantalla del 130', () => {
    const p = pagos('2026-12-24')
    const uno = calcular130({ regimen: 'directa_simplificada', ejercicio: 2026, trimestre: 1, ingresosComputables: 10_000_00, retenciones: 0, gastosComputables: 1_000_00, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: 20_000_00 }).casillas
    const dos = calcular130({ regimen: 'directa_simplificada', ejercicio: 2026, trimestre: 2, ingresosComputables: 18_000_00, retenciones: 1_200_00, gastosComputables: 1_000_00, amortizacionAnual: 0, anteriores: [{ trimestre: 1, casillas: uno, origen: 'sumied', presentadoEl: '', presentadoEn: '' }], rendimientoAnterior: 20_000_00 }).casillas
    expect(uno['19']).toBeGreaterThan(0)
    expect(p.estimados).toEqual([1, 2, 3])
    // El 3T sale negativo (más gasto que ingreso): no resta de lo pagado.
    expect(p.estimado).toBe(uno['19'] + dos['19'])
    expect(p).toMatchObject({ pagado: 0, casiTodoRetenido: false })
    expect(p.previsto4T).toBeGreaterThan(0)
  })
  it('un trimestre sin cerrar no se supone, y el que consta presentado manda', () => {
    expect(pagos('2026-05-02').estimados).toEqual([1])
    const p = pagos('2026-12-24', datos(new Map([[1, { trimestre: 1, estado: 'presentado', casillas: c130({ '07': 900_00, '19': 900_00 }), origen: 'sumied', presentadoEl: '2026-04-15', presentadoEn: '2026-04-15T10:00:00Z' }]])))
    expect(p).toMatchObject({ pagado: 900_00, presentados: [1], estimados: [2, 3] })
  })
  it('con el 70 % o más con retención no se supone ningún 130', () => {
    const casi = libro('ingresos', [nota('2026-02-10', '01', 7_000_00, 1_050_00), nota('2026-05-10', '01', 3_000_00)])
    expect([casiTodoConRetencion(casi), casiTodoConRetencion(ingresos), casiTodoConRetencion(libro('ingresos', []))]).toEqual([true, false, false])
    expect(pagos('2026-12-24', datos(new Map(), casi))).toMatchObject({ estimados: [], estimado: 0, previsto4T: null, casiTodoRetenido: true })
  })
  it('la pre-renta los descuenta, dice que hay que comprobarlos y ya no dice «sin contar»', () => {
    const p = pagos('2026-12-24')
    const con = (pagos: typeof p) => calcularPrerenta(entrada({ hoy: '2026-12-24', empresas: [{ actividades: [actividad(28_000_00, 4_000_00)], pagos, reciente: false }] }))
    const r = con(p), sin = con({ ...p, estimado: 0 })
    expect(sin.resultado! - r.resultado!).toBe(p.estimado)
    expect(r.detalle).toMatchObject({ sin130: false, estimado: p.estimado, pagado: 0 })
    expect(r.detalle.faltan.join()).toContain('Comprobar lo pagado con el 130 del 1T, 2T y 3T')
    // A la declaración solo va lo que consta pagado.
    expect(pagosParaLaDeclaracion(p).pagos['0604'] ?? 0).toBe(0)
    expect(con(pagosDelAnio(4_200_00, [], 1, [], true)).detalle).toMatchObject({ sin130: false, notas: expect.arrayContaining([expect.stringContaining('se supone que no presenta el 130')]) })
  })
})

describe('REN4 · el cálculo', () => {
  it('es el del motor con los libros, las retenciones y los 130 (el previsto del 4T incluido)', () => {
    const r = calcularPrerenta(entrada())
    const m = calcular({ '0171': 30_000_00, '0186': 3_000_00, '0599': 1_500_00, '0604': 2_750_00 }, { edad: 46, ccaa: 'MADRID', modalidad: 'simplificada' }, PARAMETROS_2026).casillas
    expect(r.resultado).toBe(m['0670'])
    expect(r.detalle).toMatchObject({ porque: null, cuota: m['0595'], rendimiento: m['0231'], retenciones: 1_500_00, pagado: 2_100_00, previsto4T: 650_00 })
    // Los pagos cuentan céntimo a céntimo.
    expect(m['0595'] - r.resultado!).toBe(1_500_00 + 2_750_00)
    // La parte de la comunidad está dentro.
    expect(m['0546']).toBeGreaterThan(0)
  })
  it('cada comunidad con lo suyo; el código postal vale si nadie la ha apuntado, y sin saberla no hay cifra', () => {
    const con = (comunidad: string, codigoPostal: string | null, provincia: string | null = null) => calcularPrerenta(entrada({ familia: [yo({ comunidad })], codigoPostal, provincia }))
    expect(con('', '28013').detalle.notas).toContain('Se toma Madrid por su domicilio fiscal.')
    expect(con('', '45001').detalle.notas).toContain('Se toma Castilla-La Mancha por su domicilio fiscal.')
    expect(con('', '50001').detalle.faltan).toContain('Las deducciones propias de Aragón: no se cuentan')
    expect(con('', '45001').detalle.faltan.join()).not.toContain('deducciones propias')
    expect(con('madrid', null).detalle.faltan.join()).not.toContain('deducciones propias')
    expect(con('', null)).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('No se sabe en qué comunidad') } })
    expect(con('', '48001')).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('su propia renta') } })
    const ceuta = con('ceuta', null)
    expect(ceuta.detalle.notas).toContain('Su actividad cuenta como hecha en Ceuta, con su deducción del 60 %.')
    expect(ceuta.resultado!).toBeLessThan(con('melilla', null).resultado!)
    expect(con('melilla', null).resultado!).toBeLessThan(con('castilla_la_mancha', null).resultado!)
    // Sin código postal, la provincia de su ficha; con los dos, el código postal. Lo apuntado manda sobre los dos.
    expect(con('', null, 'MADRID').resultado).toBe(con('madrid', null).resultado)
    expect(con('', '45001', 'Madrid').resultado).toBe(con('castilla_la_mancha', null).resultado)
    expect(con('andalucia', '28013').resultado).toBe(con('andalucia', null).resultado)
    expect(con('andalucia', null).resultado).not.toBe(con('madrid', null).resultado)
    expect(con('', null, 'Toledo').resultado).toBeNull()
  })
  it('los hijos menores de 25 con fecha cuentan a medias; sin fecha se pide', () => {
    const hijo = (nacimiento: string): PersonaRenta => ({ ...personaNueva('descendiente'), nombre: 'Leo Inventado', nacimiento })
    const sin = calcularPrerenta(entrada()).resultado!
    const con = calcularPrerenta(entrada({ familia: [yo(), hijo('2015-03-01')] }))
    expect(con.resultado!).toBeLessThan(sin)
    expect(con.detalle.notas.join()).toContain('a medias')
    expect(calcularPrerenta(entrada({ familia: [yo(), hijo('1995-03-01')] })).resultado).toBe(sin)
    const f = calcularPrerenta(entrada({ familia: [yo(), hijo('')] }))
    expect(f.resultado).toBe(sin)
    expect(f.detalle.faltan.join()).toContain('algún hijo')
  })
  it('dos actividades suman; las de distinta modalidad no se calculan (art. 28.1)', () => {
    const dos = calcularPrerenta(entrada({ empresas: [{ actividades: [actividad(20_000_00, 3_000_00), actividad(10_000_00, 0)], pagos: PAGOS, reciente: false }] }))
    expect(dos.resultado).toBe(calcularPrerenta(entrada()).resultado)
    const mal = calcularPrerenta(entrada({ empresas: [{ actividades: [actividad(1_00, 0), actividad(1_00, 0, 'normal')], pagos: PAGOS, reciente: false }] }))
    expect(mal).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('misma modalidad') } })
  })
  it('dice lo que falta y con qué cifras se ha hecho', () => {
    const d = calcularPrerenta(entrada({ hoy: '2026-12-24', familia: [yo({ nacimiento: '' })] })).detalle
    expect(d.faltan).toEqual(expect.arrayContaining(['Lo que quede por apuntar de 2026', 'Presentar el 130 del 4T de 2026', 'Su fecha de nacimiento', 'Si tiene cónyuge, hijos o mayores a cargo']))
    for (const ejercicio of [2025, 2026]) {
      const r = calcularPrerenta(entrada({ ejercicio }))
      expect([r.reglas, r.detalle.notas.join(' ').includes('Con las cifras')]).toEqual([ejercicio, false])
    }
    expect(calcularPrerenta(entrada({ ejercicio: 2027 })).detalle.notas).toContain('Con las cifras de 2026: las de 2027 aún no están cargadas.')
    const sin = calcularPrerenta(entrada({ empresas: [{ actividades: [actividad(30_000_00, 0)], pagos: pagosDelAnio(0, [], 1), reciente: true }] })).detalle
    expect(sin.faltan.join()).toContain('no hay ninguno presentado en Sumied')
    expect(sin.notas.join()).toContain('inicio de actividad')
  })
})

describe('REN7 · las casas y los alquileres, como en la renta anterior', () => {
  it('suben el resultado lo que dice el motor y se pide confirmarlos', () => {
    const casasAntes = [{ uso: 'habitual' as const, porcentaje: 50 }, { uso: 'disposicion' as const, imputada: 800_00 }, { uso: 'alquilada' as const, neto: 2_400_00 }, { uso: 'disposicion' as const, imputada: 999_00, delConyuge: true as const }]
    const r = calcularPrerenta(entrada({ casasAntes })), sin = calcularPrerenta(entrada())
    const m = calcular({ '0171': 30_000_00, '0186': 3_000_00, '0155': 800_00, '0156': 2_400_00, '0599': 1_500_00, '0604': 2_750_00 }, { edad: 46, ccaa: 'MADRID', modalidad: 'simplificada' }, PARAMETROS_2026).casillas
    expect(r.resultado).toBe(m['0670'])
    expect(r.resultado!).toBeGreaterThan(sin.resultado!)
    expect(r.detalle).toMatchObject({ imputado: 800_00, alquileres: 2_400_00 })
    expect(r.detalle.faltan).toEqual(expect.arrayContaining(['Confirmar que sus casas y alquileres siguen como en 2025', 'Bancos e inversiones']))
    expect(r.detalle.notas).toContain('Sus alquileres cuentan como en 2025: 2.400 € netos.')
  })
  it('una casa sin importe no se inventa, y sin la renta anterior todo sigue pendiente', () => {
    expect(calcularPrerenta(entrada({ casasAntes: [{ uso: 'alquilada', ingresos: 9_000_00 }] })).detalle.faltan).toContain('Una casa de su renta de 2025 sin importe leído: no se cuenta')
    expect(calcularPrerenta(entrada({ casasAntes: null })).detalle.faltan).toContain('Casas, alquileres, bancos e inversiones')
    expect(calcularPrerenta(entrada({ casasAntes: [] })).resultado).toBe(calcularPrerenta(entrada()).resultado)
  })
})

describe('REN8 · la discapacidad cuenta en la pre-renta', () => {
  it('la suya y la de un hijo mayor bajan el resultado, y pregunta por la deducción', () => {
    const f = (d: number | null) => [{ ...yo(), discapacidad: d }, { ...yo(), papel: 'descendiente' as const, nacimiento: '1996-01-01', discapacidad: d }]
    const sin = calcularPrerenta(entrada({ familia: f(null) })), con = calcularPrerenta(entrada({ familia: f(33) }))
    expect(con.resultado!).toBeLessThan(sin.resultado!)
    expect(con.detalle.notas).toContain('La discapacidad cuenta en los mínimos.')
    expect(con.detalle.faltan.join()).toContain('hijo con discapacidad a cargo')
  })
})

describe('REN4 · en bloque y en la mesa', () => {
  const fila = (c: Partial<FilaCandidato>): FilaCandidato => ({ cliente: 'c1', nombre: 'Ana Inventada', company_id: 'e1', regimen: 'directa_simplificada', codigo_postal: '28001', provincia: null, activo: true, declaracion_id: null, estado: null, ...c })
  it('una persona, una fila; módulos y presentadas salen al final con su porqué (regla 7)', () => {
    const l = porPersona([fila({ cliente: 'c0', nombre: 'Aarón Supuesto', regimen: 'objetiva' }), fila({}), fila({ company_id: 'e2' }), fila({ cliente: 'c3', nombre: 'Bea Inventada', declaracion_id: 'd', estado: 'presentada' })], 2025)
    expect(l.map((c) => [c.cliente, c.empresas.length, c.noSePuede])).toEqual([['c1', 2, null], ['c0', 1, 'En módulos: aún no se calcula'], ['c3', 1, 'Ya está presentada']])
  })
  it('dice cuántas y cuántas sin cifra (regla 8)', () => {
    const h = { cliente: 'c', nombre: 'x', declaracion: null, creada: false, sin130: false, porque: null }
    expect(fraseDePrerentas([{ ...h, resultado: 1 }, { ...h, resultado: 0 }, { ...h, resultado: null }])).toBe('Calculadas 2 pre-rentas. Una se ha quedado sin cifra: mira el porqué.')
    expect(fraseDePrerentas([])).toBe('Ninguna pre-renta calculada.')
  })
  it('en la tarjeta sale «Aprox.» y sin céntimos; si está presentada, manda lo presentado', () => {
    expect(textoAproximado(5060, true)).toBe('Aprox. a ingresar 51 €, sin contar ningún 130')
    expect([-131249, 5060, 0, null].map((x) => textoAproximado(x))).toEqual(['Aprox. a devolver 1.312 €', 'Aprox. a ingresar 51 €', 'Aprox. ni a pagar ni a devolver', null])
    const paso = { id: 'p1', clave: 'por_pedir', nombre: 'Por pedir', orden: 1, dias_max: null, cierre: null }
    const r: RentaMesa = { id: 'd1', estado: 'borrador', modalidad: 'individual', titular_party_id: 'c1', quien: 'Ana Inventada', conyuge: null, hijos: 0, mayores: 0, comunidad: null, registro_id: 'r1', paso_id: 'p1',
      paso_desde: null, responsable_id: null, datos: 0, resultado_cents: null, calculado_at: null, presentada_at: null, justificante: null, creado_at: '2027-01-01T10:00:00Z' }
    const una = (x: RentaMesa) => columnas([paso], [x], undefined, new Date('2027-01-20T10:00:00Z'), () => ({ texto: 'Aprox. a devolver 10 €', cents: -1000 }))[0].tarjetas[0]
    expect(una(r)).toMatchObject({ importe: 'Aprox. a devolver 10 €', importeCent: 1000 })
    expect(una({ ...r, resultado_cents: 5000 }).importe).toBe('A ingresar 50,00 €')
  })
})
