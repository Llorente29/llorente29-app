// REN11 · Lo que se apunta en «Deducciones» y los módulos del 131, hasta la pre-renta. Casos INVENTADOS (T11); los importes, de la ley y la Orden.
import { describe, it, expect } from 'vitest'
import { modulosDelAnio, pagosDel131 } from '@/modules/conta/estimacion/modulosRenta'
import type { ActividadModulos, FilaModulos } from '@/modules/conta/estimacion/modelo131Pantalla'
import { CASILLAS_131, type Casillas131 } from '@/modules/conta/estimacion/modulos'
import { personaNueva, paraGuardar, type PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import { CASILLAS_SI, IMPORTES, leerApuntado, NADA_APUNTADO, paraElMotor, sePide, type Apuntado } from '@/modules/conta/renta/prerenta/apuntado'
import { errorAgraria, type Quiosco } from '@/modules/conta/renta/prerenta/campo'
import { calcularPrerenta, porPersona, type EntradaPrerenta, type FilaCandidato } from '@/modules/conta/renta/prerenta/modelo'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 as P } from '@/modules/conta/renta/motor/parametros2026'

const apuntado = (c: Partial<Apuntado>): Apuntado => ({ ...NADA_APUNTADO, ...c })
const yo = (c: Partial<PersonaRenta> = {}): PersonaRenta => ({ ...personaNueva('declarante'), id: 'yo', nombre: 'Ana Inventada', nacimiento: '1995-05-01', comunidad: 'madrid', ...c })
const hijo = (id: string, nacimiento: string): PersonaRenta => ({ ...personaNueva('descendiente'), id, nombre: `Hijo ${id}`, nacimiento })
const conyuge: PersonaRenta = { ...personaNueva('conyuge'), id: 'c', nombre: 'Luis Supuesto' }

const bar: ActividadModulos = { id: 'a', descripcion: 'Bar', epigrafe: '673.2', inicio: '2015-01-01', fin: null }
const fila = (c: Partial<FilaModulos> = {}): FilaModulos => ({
  id: 'f', actividadId: 'a', ejercicio: 2026, momento: 'inicio', unidades: { no_asalariado: 1, potencia: 10, mesas: 8, barra: 5, maquinas_a: 0, maquinas_b: 1 }, vehiculos: 0, asalariados: 0, porcentajePago: null, temporadaDias: null,
  sinDatosBase: false, viviendaDt18: false, gastosExtraordinarios: 0, reduccionesIva: 0, cuotasOtrosPaises: 0, indiceTransporte: null, pequenaDimension: false, poblacion: null, temporadaDesde: null, temporadaHasta: null,
  inicioNueva: false, inicioDiscapacidad: false, cambiadoEn: '', cambiadoPor: null, ...c,
})
const anio = (actividades: ActividadModulos[], filas: FilaModulos[]) => modulosDelAnio({ ejercicio: 2026, actividades, filas, bienes: [] })
const c131 = (c15: number): Casillas131 => ({ ...(Object.fromEntries(CASILLAS_131.map((k) => [k, 0])) as Casillas131), '15': c15 })
const PAGOS = pagosDel131(200_00, [{ trimestre: 1, casillas: c131(300_00) }, { trimestre: 2, casillas: c131(-50_00) }])
const entrada = (c: Partial<EntradaPrerenta> = {}): EntradaPrerenta => ({
  ejercicio: 2026, hoy: '2027-01-20', codigoPostal: null, provincia: null, familia: [yo()], empresas: [{ actividades: [], pagos: PAGOS, reciente: false, modulos: anio([bar], [fila()]) }], ...c,
})

describe('REN11 · de los datos del 131 a la Renta', () => {
  it('con los de enero lo dice; con los definitivos, esos', () => {
    const r = anio([bar], [fila()])
    expect(r.faltas).toEqual([])
    expect(r.notas.join()).toContain('1 de enero')
    expect(r.actividades[0]).toMatchObject({ epigrafe: '673.2', unidades: { mesas: 8, asalariado: 0 }, asalariadosAnterior: null })
    const d = anio([bar], [fila(), fila({ momento: 'anual', unidades: { ...fila().unidades, mesas: 9 }, gastosExtraordinarios: 100_00 }), fila({ ejercicio: 2025, momento: 'anual', asalariados: 2 })])
    expect(d.notas).toEqual([])
    expect(d.actividades[0]).toMatchObject({ unidades: { mesas: 9 }, asalariadosAnterior: 2, gastosExtraordinarios: 100_00 })
  })
  it('lo que falta se dice y no se inventa', () => {
    const falta = (a: Partial<ActividadModulos>, f: FilaModulos[] = [fila()]) => anio([{ ...bar, ...a }], f).faltas.join()
    expect(falta({}, [])).toContain('faltan sus datos-base')
    expect(falta({ epigrafe: null })).toContain('no tiene epígrafe')
    expect(falta({ epigrafe: '999.9' })).toContain('no está en los módulos')
    expect(falta({ profesional: true })).toContain('profesional')
    expect(falta({ inicio: '2026-04-01' })).toContain('definitivos')
    expect(falta({}, [fila({ unidades: {} })])).toContain('Mesas')
    expect(falta({}, [fila({ pequenaDimension: null })])).toContain('pequeña dimensión')
    expect(anio([{ ...bar, fin: '2025-06-30' }], [fila()]).faltas.join()).toContain('No hay ninguna actividad')
  })
  it('el quiosco lleva su tabla y su índice por el municipio; sin decirlo, es una librería', () => {
    const prensa: ActividadModulos = { ...bar, descripcion: 'Prensa', epigrafe: '659.4' }, f = fila({ unidades: { no_asalariado: 1, energia: 10, superficie: 6, potencia_fiscal: 0 }, poblacion: 'mas_de_100000', pequenaDimension: true })
    const con = (quiosco: Quiosco | null) => modulosDelAnio({ ejercicio: 2026, actividades: [prensa], filas: [f], bienes: [], quiosco })
    expect(con('resto')).toMatchObject({ faltas: [], actividades: [{ epigrafe: '659.4-quiosco', quiosco: 'resto', pequena: 'mas_de_5000' }] })
    expect(con(null).actividades[0]).toMatchObject({ epigrafe: '659.4', quiosco: null })
    expect(con(null).notas.join()).toContain('como librería')
    const neto = (q: Quiosco) => calcularPrerenta(entrada({ empresas: [{ actividades: [], pagos: PAGOS, reciente: false, modulos: con(q) }] })).detalle.rendimiento
    expect(neto('resto') / neto('madrid_barcelona')).toBeCloseTo(0.8, 5)
  })
  it('el campo se calcula con lo apuntado, sin epígrafe ni datos-base, y una sola vez', () => {
    const olivar: ActividadModulos = { ...bar, descripcion: 'Olivar', epigrafe: null }
    const con = (agrarias: Apuntado['agrarias'], casa = 'andalucia') => calcularPrerenta(entrada({
      familia: [yo({ comunidad: casa, renta: { ...NADA_APUNTADO, agrarias } })],
      empresas: [1, 2].map(() => ({ actividades: [], pagos: PAGOS, reciente: false, modulos: modulosDelAnio({ ejercicio: 2026, actividades: [olivar], filas: [], bienes: [], campoApuntado: agrarias.length > 0 }) })),
    }))
    expect(con([])).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('Quiosco o campo') } })
    // 50.000 × 0,26 = 13.000; menos el 15 % de reducción, 11.050.
    const r = con([{ productos: [{ producto: 'cereales_citricos_horticolas_olivar', ingresos: 50_000_00 }] }])
    expect(r.detalle).toMatchObject({ porque: null, rendimiento: 11_050_00 })
    const enCeuta = con([{ productos: [{ producto: 'cereales_citricos_horticolas_olivar', ingresos: 200_000_00 }] }], 'ceuta')
    expect(enCeuta.detalle.cuota!).toBeLessThan(con([{ productos: [{ producto: 'cereales_citricos_horticolas_olivar', ingresos: 200_000_00 }] }]).detalle.cuota! * 0.5)
  })
  it('lo guardado del campo se lee sin fiarse: cada clase, con lo suyo', () => {
    const a = leerApuntado({ quiosco: 'luna', agrarias: [
      { productos: [{ producto: 'forestal_hasta_30', ingresos: 10_000_00 }], gasoleo: 500_00, planForestal: true }, { productos: [{ producto: 'mejillon', ingresos: 1_00, transformado: true }], bateas: 3 },
      { productos: [{ producto: 'no existe', ingresos: 1 }] }, { productos: [{ producto: 'tabaco', ingresos: 5_00, transformado: true }], arrendadas: 101, regadioElectrico: 40, ecologica: true, gasoleo: -1 }, 'nada',
    ] })
    expect(a.quiosco).toBeNull()
    expect(a.agrarias).toEqual([
      { productos: [{ producto: 'forestal_hasta_30', ingresos: 10_000_00 }], planForestal: true }, { productos: [{ producto: 'mejillon', ingresos: 1_00 }], bateas: 3 },
      { productos: [{ producto: 'tabaco', ingresos: 5_00, transformado: true }], regadioElectrico: 40, ecologica: true },
    ])
    expect(errorAgraria({ productos: [{ producto: 'mejillon', ingresos: 1 }, { producto: 'tabaco', ingresos: 1 }] })).toContain('aparte')
    expect(errorAgraria({ productos: [] })).toContain('al menos un producto')
  })
  it('la pre-renta sale de los módulos, con los 131 pagados; un negativo no resta', () => {
    const r = calcularPrerenta(entrada())
    // 17.081,79 − 10 %
    expect(r.detalle).toMatchObject({ porque: null, rendimiento: 15_373_61, pagado: 300_00, retenciones: 200_00, modelo: '131' })
    expect(r.detalle.cuota! - r.resultado!).toBe(500_00)
    expect(r.detalle.faltan).toContain('Presentar el 131 del 2T, 3T y 4T de 2026'.replace('2T, ', ''))
    const mal = calcularPrerenta(entrada({ empresas: [{ actividades: [], pagos: PAGOS, reciente: false, modulos: anio([bar], []) }] }))
    expect(mal).toMatchObject({ resultado: null, detalle: { porque: expect.stringContaining('En módulos. «Bar»: faltan sus datos-base') } })
  })
  it('en la lista, los de módulos se pueden elegir desde 2026', () => {
    const f: FilaCandidato = { cliente: 'c', nombre: 'Ana', company_id: 'e', regimen: 'objetiva', codigo_postal: null, provincia: null, activo: true, declaracion_id: null, estado: null }
    expect(porPersona([f], 2026)[0]).toMatchObject({ noSePuede: null, enModulos: ['e'] })
    expect(porPersona([f], 2025)[0].noSePuede).toContain('En módulos')
  })
})

describe('REN11 · lo apuntado', () => {
  const de = (a: Partial<Apuntado>, familia: PersonaRenta[] = [yo()], comunidad: string | null = 'madrid', p = P) => paraElMotor(apuntado(a), familia, comunidad, p)
  it('cada comunidad y cada año, lo suyo', () => {
    const claves = (c: string | null, e: number) => [...IMPORTES, ...CASILLAS_SI].filter((x) => sePide(x, c, e)).map((x) => x.clave)
    expect(claves('madrid', 2026)).toEqual(expect.arrayContaining(['matricula', 'autoconsumoPropio', 'viviendaVacia']))
    expect(claves('madrid', 2026)).not.toContain('deduccionesDeSuComunidad')
    expect(claves('madrid', 2025)).not.toContain('matricula')
    expect(claves('aragon', 2026)).toContain('deduccionesDeSuComunidad')
    for (const c of ['ceuta', null]) expect(claves(c, 2026)).not.toEqual(expect.arrayContaining(['deduccionesDeSuComunidad']))
  })
  it('el alquiler va a la estatal de 2026 y a la de Madrid; en 2025, solo a la de Madrid', () => {
    expect(de({ importes: { alquilerVivienda: 6_000_00 } })).toMatchObject({ entrada: { '1129': 6_000_00 }, datos: { deduccionesEstatales: { alquilerVivienda: 6_000_00 } } })
    expect(de({ importes: { alquilerVivienda: 6_000_00 } }, undefined, undefined, PARAMETROS_2025).datos.deduccionesEstatales).toBeUndefined()
    // Se mudó: lo de Madrid no cuenta y lo de su comunidad sí.
    expect(de({ importes: { donativosMadrid: 100_00, deduccionesDeSuComunidad: 80_00 } }, undefined, 'aragon')).toMatchObject({ entrada: { '9564': 80_00 }, datos: {} })
  })
  it('las que miran las bases de todos esperan a saberlas si hay cónyuge', () => {
    const familia = [yo(), conyuge, hijo('h1', '2025-03-01'), hijo('h2', '2018-03-01')]
    const sin = de({ estudios: { h2: { escolaridad: 1_000_00 } }, importes: { interesesEstudios: 50_00 } }, familia)
    expect(sin.datos.deduccionesMadrid).toEqual({ interesesEstudios: 50_00 })
    expect(sin.faltan.join()).toContain('bases imponibles de los demás')
    const con = de({ estudios: { h2: { escolaridad: 1_000_00 } }, importes: { otrasBases: 10_000_00 } }, familia)
    expect(con.datos.deduccionesMadrid).toMatchObject({ unidad: { miembros: 4, otrasBases: 10_000_00 }, nacimientos: [{ parte: 0.5 }], estudios: [{ escolaridad: 1_000_00, parte: 0.5 }], dosDescendientes: { otrasBases: 10_000_00 } })
  })
  it('el alquiler de Madrid también espera a las bases de todos; con 40 años no, porque ya no toca', () => {
    const a = { importes: { alquilerVivienda: 6_000_00 } }
    const sin = de(a, [yo(), conyuge])
    expect([sin.entrada['1129'], sin.datos.deduccionesMadrid]).toEqual([undefined, undefined])
    expect(sin.faltan.join()).toContain('bases imponibles de los demás')
    expect(de({ importes: { ...a.importes, otrasBases: 50_000_00 } }, [yo(), conyuge])).toMatchObject({ entrada: { '1129': 6_000_00 }, datos: { deduccionesMadrid: { unidad: { miembros: 2, otrasBases: 50_000_00 } } } })
    expect(de(a, [yo({ nacimiento: '1980-05-01' }), conyuge])).toMatchObject({ entrada: { '1129': 6_000_00 }, faltan: [] })
  })
  it('las dos de la hipoteca no van juntas, los mellizos cuentan doble su año y los hijos, enteros si está solo', () => {
    const hipoteca = { importes: { interesesDeMas: 1_000_00, interesesHipotecaJoven: 2_000_00 } }
    expect(de(hipoteca, [yo({ nacimiento: '1998-05-01' })]).datos.deduccionesMadrid).toEqual({ interesesHipotecaJoven: 2_000_00 })
    expect(de(hipoteca, [yo({ nacimiento: '1990-05-01' })]).datos.deduccionesMadrid).toMatchObject({ interesesDeMas: 1_000_00 })
    const mellizos = [yo(), hijo('1', '2026-02-01'), hijo('2', '2026-02-01'), hijo('3', '2024-02-01')]
    expect(de({}, mellizos).datos.deduccionesMadrid?.nacimientos).toEqual([{ parte: 0.5, multiple: true }, { parte: 0.5, multiple: true }, { parte: 0.5 }])
    expect(de({ si: { monoparental: true } }, mellizos).datos.deduccionesMadrid?.nacimientos?.[2]).toEqual({ parte: 1 })
    expect(de({}, [...mellizos, { ...conyuge, fallecimiento: '2025-01-01' }]).datos.deduccionesMadrid?.nacimientos?.[2]).toEqual({ parte: 1 })
  })
  it('lo que faltaba de Madrid: acogidos, adopciones y quien viene del extranjero', () => {
    expect(de({ propias: { 'madrid.menoresAcogidos': 2, 'madrid.mayoresAcogidos': 1, 'madrid.adopciones': 1, 'madrid.desdeExtranjero': 1_000_00, 'madrid.desdeExtranjeroPendiente': 50_00 } }, [yo(), conyuge]).datos.deduccionesMadrid).toEqual({
      menoresAcogidos: [{ orden: 1, parte: 0.5 }, { orden: 2, parte: 0.5 }], mayoresAcogidos: [{ parte: 0.5 }], adopcionesInternacionales: [{ conAmbos: true, parte: 0.5 }], inversionDesdeExtranjero: 1_000_00, desdeExtranjeroPendiente: 50_00,
    })
  })
  it('otra comunidad: solo lo suyo, desde 2026, y con lo de todas', () => {
    const a: Partial<Apuntado> = { numerosa: 'general', importes: { alquilerVivienda: 6_000_00, deduccionesDeSuComunidad: 40_00 }, propias: { 'cataluna.celiacos': 1, 'galicia.internet': 300_00, 'madrid.adopciones': 1 } }
    expect(de(a, [yo(), conyuge], 'cataluna')).toMatchObject({ entrada: { '9564': 40_00 }, datos: { deduccionesComunidad: { propias: { celiacos: 1 }, alquiler: 6_000_00, numerosa: 'general', conConyuge: true } } })
    expect(de(a, undefined, 'cataluna', PARAMETROS_2025).datos.deduccionesComunidad).toBeUndefined()
    expect(de(a, undefined, 'ceuta').datos.deduccionesComunidad).toBeUndefined()
    const dos = [yo(), conyuge, hijo('1', '2015-01-01'), hijo('2', '2017-01-01')]
    expect(de({}, dos, 'valenciana').faltan.join()).toContain('deducción valenciana por dos o más hijos')
    expect(sePide(IMPORTES.find((c) => c.clave === 'otrasBases')!, 'valenciana', 2026)).toBe(true)
    expect(de({ propias: { 'murcia.empleadaHijos': 900_00 } }, dos, 'murcia').faltan.join()).toContain('deducción de Murcia')
    expect(de({ si: { monoparental: true } }, undefined, 'extremadura').datos.deduccionesComunidad).toMatchObject({ soloConDosHijos: true })
  })
  it('los mayores a cargo cuentan en la pre-renta, y sin fecha se pide', () => {
    const mayor = (nacimiento: string): PersonaRenta => ({ ...personaNueva('ascendiente'), id: 'm', nombre: 'Abuela Inventada', nacimiento })
    const sin = calcularPrerenta(entrada()), con = calcularPrerenta(entrada({ familia: [yo(), mayor('1945-01-01')] }))
    // 515,50 € de Madrid, más sus mínimos.
    expect(sin.detalle.cuota! - con.detalle.cuota!).toBeGreaterThan(515_50)
    expect(con.detalle.notas.join()).toContain('Los mayores a cargo cuentan enteros')
    expect(calcularPrerenta(entrada({ familia: [yo(), mayor('')] })).detalle.faltan.join()).toContain('de algún mayor a cargo')
    expect(calcularPrerenta(entrada({ familia: [yo(), mayor('1970-01-01')] })).resultado).toBe(sin.resultado)
  })
  it('familia numerosa: cuenta los hijos de más', () => {
    const cuatro = [yo(), ...['1', '2', '3', '4'].map((x) => hijo(x, '2015-01-01'))]
    expect(de({ numerosa: 'general' }, cuatro).datos.aCargo).toEqual([{ tipo: 'numerosa', meses: 12, especial: false, hijosDeMas: 1 }])
  })
  it('en la pre-renta baja lo que sale a pagar y deja de pedirlas', () => {
    const sin = calcularPrerenta(entrada()), con = calcularPrerenta(entrada({ familia: [yo({ renta: apuntado({ importes: { interesesEstudios: 100_00, puntoRecarga: 1_000_00 } }) })] }))
    expect(sin.detalle.faltan.join()).toContain('apúntalas en «Deducciones»')
    expect(con.detalle.faltan.join()).not.toContain('apúntalas')
    // 100 + 15 % de 1.000
    expect(sin.resultado! - con.resultado!).toBe(250_00)
  })
  it('lo guardado se lee sin fiarse de su forma, y se guarda solo si se ha puesto', () => {
    expect(leerApuntado({ importes: { alquilerVivienda: 100, otraCosa: 5, puntoRecarga: -1, matricula: '7' }, si: { mudanza: true, x: true }, numerosa: 'otra', estudios: { h: { idiomas: 3 } }, propias: { 'cataluna.celiacos': 21, 'cataluna.paro': 1, 'castilla_la_mancha.zonaRural': 20, 'castilla_la_mancha.traslado': 2, x: 1 } }))
      .toMatchObject({ propias: { 'cataluna.paro': 1, 'castilla_la_mancha.zonaRural': 20 }, importes: { alquilerVivienda: 100 }, si: { mudanza: true }, numerosa: null, estudios: { h: { idiomas: 3 } } })
    expect(leerApuntado(null)).toEqual(NADA_APUNTADO)
    expect(paraGuardar([yo()])[0].datos).toEqual({ origen: 'persona', comunidad: 'madrid' })
    expect(paraGuardar([yo({ renta: NADA_APUNTADO })])[0].datos).toMatchObject({ renta: NADA_APUNTADO })
  })
})
