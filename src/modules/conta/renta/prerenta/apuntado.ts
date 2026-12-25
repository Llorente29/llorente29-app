// src/modules/conta/renta/prerenta/apuntado.ts
//
// REN11 (24/12) · Lo que da derecho a una deducción y no sale de los libros: lo apunta una persona en el panel de la renta. Se guarda en los
// datos del declarante (conta_renta_persona.datos.renta), en céntimos, y aquí se convierte en lo que pide el motor. Sin red ni pantalla.
import type { ACargo, Casillas, Datos } from '@/modules/conta/renta/motor/calcular'
import { calculaLasDe, type DeduccionesComunidad } from '@/modules/conta/renta/motor/deduccionesComunidad'
import type { DeduccionesMadrid } from '@/modules/conta/renta/motor/deduccionesMadrid'
import type { Parametros } from '@/modules/conta/renta/motor/parametros2025'
import { edadAlCierre, type PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import { leerAgrarias, leerQuiosco, type Quiosco } from './campo'
import { leerPropias, propiasDe } from './camposComunidad'
import type { ActividadAgraria } from '@/modules/conta/renta/motor/agrarias'

export type Grupo = 'casa' | 'familia' | 'eficiencia' | 'inversion' | 'otras'
export const GRUPOS: readonly { clave: Grupo; titulo: string }[] = [
  { clave: 'casa', titulo: 'Su casa y lo que alquila' }, { clave: 'familia', titulo: 'Familia y estudios' }, { clave: 'eficiencia', titulo: 'Obras, placas solares y coche eléctrico' },
  { clave: 'inversion', titulo: 'Inversiones y donativos' }, { clave: 'otras', titulo: 'Otras de su comunidad' },
]
interface CampoDe<C extends string> { clave: C; grupo: Grupo; texto: string; ayuda?: string; solo?: 'madrid' | 'fuera'; /** Otras comunidades que también la miran. */ tambien?: readonly string[]; desde?: number }
const campo = <C extends string>(clave: C, grupo: Grupo, texto: string, mas: Omit<CampoDe<C>, 'clave' | 'grupo' | 'texto'> = {}): CampoDe<C> => ({ clave, grupo, texto, ...mas })

/** Importes. `solo: 'madrid'`: solo se piden a quien vive en Madrid. `desde`: el primer ejercicio que la tiene. */
export const IMPORTES = [
  campo('alquilerVivienda', 'casa', 'Alquiler pagado por su vivienda habitual'),
  campo('gastosDeArrendador', 'casa', 'Gastos de lo que alquila como vivienda', { solo: 'madrid', ayuda: 'Reparaciones, contrato, seguros y certificado energético' }),
  campo('interesesDeMas', 'casa', 'Hipoteca: intereses de más por la subida', { solo: 'madrid', ayuda: 'Frente al euríbor de diciembre de 2022' }),
  campo('interesesHipotecaJoven', 'casa', 'Hipoteca: intereses antes de los 30 años', { solo: 'madrid' }),
  campo('viviendaPorNacimiento', 'casa', 'Precio de la casa comprada al nacer un hijo', { solo: 'madrid', ayuda: 'Con sus gastos; en los diez últimos años' }),
  campo('viviendaDespoblacion', 'casa', 'Precio de la casa en un municipio pequeño', { solo: 'madrid', ayuda: 'De menos de 2.500 habitantes y antes de los 35 años' }),
  campo('otrasBases', 'familia', 'Bases imponibles de los demás de la familia', { solo: 'madrid', tambien: ['valenciana', 'murcia'], ayuda: 'Cónyuge e hijos menores; 0 si no tienen ingresos' }),
  campo('empleadaDeHogar', 'familia', 'Seguridad Social de la persona empleada en casa', { solo: 'madrid', ayuda: 'Con un hijo menor de 3 años o alguien dependiente' }),
  campo('interesesEstudios', 'familia', 'Intereses de préstamos para estudiar', { solo: 'madrid' }),
  campo('matricula', 'familia', 'Matrícula, si trabaja y tiene menos de 30 años', { solo: 'madrid', desde: 2026 }),
  campo('eficienciaDemanda', 'eficiencia', 'Obras que bajan la calefacción y el aire'), campo('eficienciaConsumo', 'eficiencia', 'Obras que bajan el consumo de energía'),
  campo('eficienciaEdificio', 'eficiencia', 'Rehabilitación energética del edificio'),
  campo('autoconsumoPropio', 'eficiencia', 'Placas solares en su inmueble', { desde: 2026 }), campo('autoconsumoEdificio', 'eficiencia', 'Placas solares del edificio', { desde: 2026 }),
  campo('vehiculoElectrico', 'eficiencia', 'Precio del coche eléctrico'), campo('puntoRecarga', 'eficiencia', 'Instalación del punto de recarga'),
  campo('nuevasEmpresas', 'inversion', 'Acciones de empresas nuevas (deducción estatal)'), campo('empresasNuevas', 'inversion', 'Acciones de empresas nuevas de Madrid', { solo: 'madrid' }),
  campo('empresasUniversidadOLaborales', 'inversion', 'Sociedades laborales, cooperativas o de universidades', { solo: 'madrid' }),
  campo('mercadoAlternativo', 'inversion', 'Empresas en expansión, en bolsa', { solo: 'madrid' }), campo('donativosMadrid', 'inversion', 'Donativos a fundaciones y clubes de Madrid', { solo: 'madrid' }),
  campo('deduccionesDeSuComunidad', 'otras', 'Otras deducciones de su comunidad', { solo: 'fuera', ayuda: 'El total, ya calculado: aquí va lo que Sumied no calcula' }),
] as const satisfies readonly CampoDe<string>[]
export const CASILLAS_SI = [
  campo('viviendaVacia', 'casa', 'Ha alquilado una vivienda que llevaba vacía un año o más', { solo: 'madrid' }),
  campo('mudanza', 'casa', 'Se ha mudado a un municipio de menos de 2.500 habitantes, con menos de 35 años', { solo: 'madrid' }),
  campo('numerosaReciente', 'familia', 'La familia numerosa se reconoció este año o en los dos anteriores', { solo: 'madrid' }),
  campo('conyugeACargo', 'familia', 'Su cónyuge tiene discapacidad y gana hasta 8.000 €'),
  campo('monoparental', 'familia', 'Está solo con dos hijos y sin pensión de alimentos: los hijos cuentan enteros'),
  campo('autoempleo', 'otras', 'Se ha dado de alta como autónomo por primera vez, con menos de 35 años', { solo: 'madrid' }),
] as const satisfies readonly CampoDe<string>[]
export type ClaveImporte = (typeof IMPORTES)[number]['clave']
export type ClaveSi = (typeof CASILLAS_SI)[number]['clave']
export interface EstudiosHijo { escolaridad?: number; idiomas?: number; uniforme?: number; primerCiclo?: boolean }
export interface Apuntado { importes: Partial<Record<ClaveImporte, number>>; si: Partial<Record<ClaveSi, true>>; numerosa: 'general' | 'especial' | null; /** Por la persona de la familia. */ estudios: Record<string, EstudiosHijo>; /** Lo que solo pregunta su comunidad (camposComunidad.ts). */ propias: Record<string, number>; /** De quien está en módulos (campo.ts). */ quiosco: Quiosco | null; agrarias: ActividadAgraria[] }
export const NADA_APUNTADO: Apuntado = { importes: {}, si: {}, numerosa: null, estudios: {}, propias: {}, quiosco: null, agrarias: [] }

export const enMadrid = (comunidad: string | null) => comunidad === 'madrid'
/** Los que se preguntan a esta persona. */
export const sePide = (c: CampoDe<string>, comunidad: string | null, ejercicio: number) =>
  (!c.solo || (c.solo === 'madrid') === enMadrid(comunidad) || (!!comunidad && !!c.tambien?.includes(comunidad) && calculaLasDe(comunidad, ejercicio))) && (!c.desde || ejercicio >= c.desde) && !(c.solo === 'fuera' && (!comunidad || comunidad === 'ceuta' || comunidad === 'melilla'))

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
const importe = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : undefined)
/** Lo guardado, sin fiarse de su forma. */
export function leerApuntado(x: unknown): Apuntado {
  const o = objeto(x), is = objeto(o.importes), ss = objeto(o.si)
  return {
    importes: Object.fromEntries(IMPORTES.flatMap((c) => { const v = importe(is[c.clave]); return v === undefined ? [] : [[c.clave, v]] })),
    si: Object.fromEntries(CASILLAS_SI.flatMap((c) => (ss[c.clave] === true ? [[c.clave, true]] : []))),
    numerosa: o.numerosa === 'general' || o.numerosa === 'especial' ? o.numerosa : null,
    estudios: Object.fromEntries(Object.entries(objeto(o.estudios)).map(([id, e]) => { const h = objeto(e); return [id, { escolaridad: importe(h.escolaridad), idiomas: importe(h.idiomas), uniforme: importe(h.uniforme), ...(h.primerCiclo === true ? { primerCiclo: true } : {}) }] })),
    propias: leerPropias(objeto(o.propias)), quiosco: leerQuiosco(o.quiosco), agrarias: leerAgrarias(o.agrarias),
  }
}
/** Solo las deducciones: el quiosco y el campo se apuntan en su cuadro. */
export const cuantosApuntados = (a: Apuntado) => Object.keys(a.importes).length + Object.keys(a.si).length + (a.numerosa ? 1 : 0) + Object.keys(a.propias).length
  + Object.values(a.estudios).filter((e) => e.escolaridad || e.idiomas || e.uniforme).length

/** Los hijos, a medias con el otro progenitor; enteros si está solo con ellos o ha enviudado. */
export const parteDeLosHijos = (a: Apuntado, familia: readonly PersonaRenta[]) => (a.si.monoparental || (familia.some((x) => x.papel === 'conyuge' && x.fallecimiento) && !familia.some((x) => x.papel === 'conyuge' && !x.fallecimiento)) ? 1 : 0.5)
/** Un parto múltiple de este año: otro hijo nació el mismo día. */
const deUnParto = (x: PersonaRenta, todos: readonly PersonaRenta[], ejercicio: number) => edadAlCierre(x.nacimiento, ejercicio) === 0 && todos.some((y) => y !== x && y.nacimiento === x.nacimiento)

/** Los que ya no se piden (se mudó, cambió el año) no se usan. */
export function paraElMotor(a: Apuntado, familia: readonly PersonaRenta[], comunidad: string | null, p: Parametros): { entrada: Casillas; datos: Partial<Datos>; faltan: string[]; notas: string[] } {
  const i = (k: ClaveImporte) => { const c = IMPORTES.find((x) => x.clave === k)!; return sePide(c, comunidad, p.ejercicio) ? a.importes[k] || undefined : undefined }
  const s = (k: ClaveSi) => { const c = CASILLAS_SI.find((x) => x.clave === k)!; return !!a.si[k] && sePide(c, comunidad, p.ejercicio) }
  const faltan: string[] = [], notas: string[] = [], entrada: Casillas = {}
  const limpio = <T extends object>(x: T): T | undefined => { const l = Object.entries(x).filter(([, v]) => v !== undefined); return l.length ? Object.fromEntries(l) as T : undefined }
  const estatales = limpio({
    alquilerVivienda: p.alquilerVivienda ? i('alquilerVivienda') : undefined, nuevasEmpresas: i('nuevasEmpresas'), eficienciaDemanda: i('eficienciaDemanda'), eficienciaConsumo: i('eficienciaConsumo'),
    eficienciaEdificio: i('eficienciaEdificio'), vehiculoElectrico: i('vehiculoElectrico'), puntoRecarga: i('puntoRecarga'), autoconsumoPropio: i('autoconsumoPropio'), autoconsumoEdificio: i('autoconsumoEdificio'),
  })
  const vivos = familia.filter((x) => x.papel === 'descendiente' && !x.fallecimiento)
  const edad = (x: PersonaRenta) => edadAlCierre(x.nacimiento, p.ejercicio)
  const hijos = vivos.filter((x) => { const n = edad(x); return n != null && n >= 0 && (n < 25 || (x.discapacidad ?? 0) >= 33) })

  const yo = familia.find((x) => x.papel === 'declarante'), suEdad = yo ? edad(yo) : null
  const conyuge = familia.some((x) => x.papel === 'conyuge' && !x.fallecimiento), parte = parteDeLosHijos(a, familia)
  const otrasBases = a.importes.otrasBases ?? (conyuge ? null : 0), propias = propiasDe(a.propias, comunidad, p.ejercicio)

  const aCargo: ACargo[] = []
  if (a.numerosa) {
    aCargo.push({ tipo: 'numerosa', meses: 12, especial: a.numerosa === 'especial', hijosDeMas: Math.max(0, hijos.length - (a.numerosa === 'especial' ? 5 : 3)) })
    notas.push('La deducción de familia numerosa cuenta entera para el declarante y los doce meses. Si la piden los dos, va a medias.')
  }
  if (s('conyugeACargo')) aCargo.push({ tipo: 'conyuge', meses: 12 })
  if (s('monoparental')) aCargo.push({ tipo: 'monoparental', meses: 12 })

  let madrid: DeduccionesMadrid | undefined
  if (enMadrid(comunidad)) {
    // El alquiler también mira las bases de toda la familia (art. 18.1): sin saberlas no se cuenta. Con 40 años o más ya no toca, y lo dice el motor.
    const alquiler = i('alquilerVivienda'), alquilerJoven = !!alquiler && (suEdad ?? 40) < 40
    if (alquiler && (!alquilerJoven || otrasBases != null)) entrada['1129'] = alquiler
    // Los intereses de más y los de antes de los 30 son incompatibles (art. 10.4): la segunda quita más.
    const hipotecaJoven = (suEdad ?? 40) <= 30 ? i('interesesHipotecaJoven') : undefined, deMas = hipotecaJoven ? undefined : i('interesesDeMas')
    if (hipotecaJoven && i('interesesDeMas')) notas.push('La subida de la hipoteca y los intereses de antes de los 30 años no van juntas: se cuenta la segunda.')
    const nacidos = hijos.filter((x) => edad(x)! <= 2)
    const estudios = hijos.flatMap((x) => { const e = x.id ? a.estudios[x.id] : undefined; return e && (e.escolaridad || e.idiomas || e.uniforme) ? [{ ...e, parte }] : [] })
    const conUnidad = limpio({
      nacimientos: nacidos.length ? nacidos.map((x) => ({ parte, ...(deUnParto(x, nacidos, p.ejercicio) ? { multiple: true } : {}) })) : undefined, estudios: estudios.length ? estudios : undefined, interesesDeMas: deMas, mudanzaDespoblacion: s('mudanza') ? 1 : undefined,
      viviendaDespoblacion: i('viviendaDespoblacion'), viviendaPorNacimiento: i('viviendaPorNacimiento'), empleadaDeHogar: i('empleadaDeHogar') ? { cuotas: i('empleadaDeHogar')!, numerosa: !!a.numerosa } : undefined,
      numerosa: s('numerosaReciente') && a.numerosa ? a.numerosa : undefined, dosDescendientes: hijos.length >= 2 && otrasBases != null ? { otrasBases } : undefined,
    })
    const unidad = otrasBases == null ? undefined : { miembros: 1 + (conyuge ? 1 : 0) + hijos.filter((x) => edad(x)! < 18).length, otrasBases }
    if (s('numerosaReciente') && !a.numerosa) faltan.push('Decir si la familia numerosa es general o especial')
    if ((conUnidad || alquilerJoven) && !unidad) faltan.push('Las bases imponibles de los demás de la familia: sin ellas no se cuentan las deducciones de Madrid que miran las de todos')
    if (parte < 1 && (estudios.length || nacidos.length)) notas.push('En las deducciones de Madrid, los hijos cuentan a medias con el otro progenitor.')
    madrid = limpio({
      ...(unidad && (conUnidad || alquilerJoven) ? { ...conUnidad, unidad } : {}), gastosDeArrendador: i('gastosDeArrendador'), viviendasVacias: s('viviendaVacia') ? [{}] : undefined, donativos: i('donativosMadrid'),
      interesesHipotecaJoven: hipotecaJoven, interesesEstudios: i('interesesEstudios'), matricula: i('matricula'), empresasNuevas: i('empresasNuevas'),
      empresasUniversidadOLaborales: i('empresasUniversidadOLaborales'), autoempleo: s('autoempleo') ? 1 : undefined, mercadoAlternativo: i('mercadoAlternativo'),
      menoresAcogidos: propias.menoresAcogidos ? Array.from({ length: propias.menoresAcogidos }, (_, n) => ({ orden: n + 1, parte: conyuge ? 0.5 : 1 })) : undefined,
      mayoresAcogidos: propias.mayoresAcogidos ? Array.from({ length: propias.mayoresAcogidos }, () => ({ parte: conyuge ? 0.5 : 1 })) : undefined,
      adopcionesInternacionales: propias.adopciones ? Array.from({ length: propias.adopciones }, () => (conyuge ? { conAmbos: true, parte: 0.5 } : {})) : undefined,
      inversionDesdeExtranjero: propias.desdeExtranjero, desdeExtranjeroPendiente: propias.desdeExtranjeroPendiente,
    })
  } else if (i('deduccionesDeSuComunidad')) entrada['9564'] = i('deduccionesDeSuComunidad')!
  let suya: DeduccionesComunidad | undefined
  if (calculaLasDe(comunidad, p.ejercicio)) {
    suya = { propias, ...(i('alquilerVivienda') ? { alquiler: i('alquilerVivienda') } : {}), ...(a.numerosa ? { numerosa: a.numerosa } : {}), ...(a.si.monoparental ? { soloConDosHijos: true } : {}), ...(conyuge ? { conConyuge: true } : {}), ...(otrasBases != null ? { otrasBases } : {}) }
    if (comunidad === 'valenciana' && hijos.length >= 2 && otrasBases == null) faltan.push('Las bases imponibles de los demás de la familia: sin ellas no se cuenta la deducción valenciana por dos o más hijos')
    if (comunidad === 'murcia' && propias.empleadaHijos && otrasBases == null) faltan.push('Las bases imponibles de los demás de la familia: sin ellas no se cuenta la deducción de Murcia por la persona que cuida a los hijos')
  }
  return { entrada, faltan, notas, datos: { ...(estatales ? { deduccionesEstatales: estatales } : {}), ...(aCargo.length ? { aCargo } : {}), ...(madrid ? { deduccionesMadrid: madrid } : {}), ...(suya ? { deduccionesComunidad: suya } : {}) } }
}
