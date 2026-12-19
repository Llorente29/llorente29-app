// supabase/functions/_shared/estimacion/modelo131Fichero.ts
//
// M131d3 (19/12) · EL FICHERO OFICIAL DEL 131 (diseño de registro DR131_2026.xlsx de la AEAT, «131 - Ejercicios 2026, actualizado 01/12/26»,
// https://sede.agenciatributaria.gob.es/static_files/Sede/Disenyo_registro/DR_100_199/archivos_26/DR131_2026.xlsx). Núcleo puro, como el del 130.
//
// Las posiciones y longitudes son las del diseño; un test suma las de cada página contra el TOTAL que da la AEAT (cabecera 328 + contenido,
// página 01 = 831, DPA00 = 598, DID00 = 257). Lo que el diseño pide y Sumied no sabe (horas de personal, mesas, incentivos, índices
// correctores…) va a ceros o en blanco: el diseño lo marca como numérico sin signo / alfanumérico y no inventamos un dato.
//
// Estructura: <T1310EEEEPP0000><AUX…></AUX> + página 01 (siempre) + una DPA00 por actividad con módulos + DID00 (solo si se domicilia) + </T1310EEEEPP0000>.
import { alfanumerico, numeroAeat, bytesLatin1 } from './modelo130.ts'
import type { Casillas131, Trimestre131 } from './modulos.ts'

export { bytesLatin1 }
export type Tipo131 = 'I' | 'N' | 'G' | 'U' | 'B'

export interface ActividadPagina1 {
  /** Epígrafe IAE (4 posiciones: «722» → «0722»? No: tal cual lo lleva la actividad, sin puntos). */
  epigrafe: string
  /** Rendimiento neto de la actividad, en céntimos (con signo). */
  rendimiento: number
  /** Porcentaje aplicable en centésimas (4 % = 400). */
  porcentaje: number
  /** Resultado de aplicar el porcentaje, en céntimos. */
  resultado: number
}

export interface ModuloDpa { unidades: number /* centésimas */; rendimiento: number /* céntimos */ }

export interface ActividadDpa {
  epigrafe: string
  /** Epígrafes 659.4 y 691.9: «1» o «2» (Nota 2); null = blanco. */
  auxiliar?: '1' | '2' | null
  participacionCentesimas?: number
  temporadaDiasAnioAnterior?: number
  anioInicio?: number
  ceutaMelilla?: 0 | 1 | 2
  unSoloLocal?: 0 | 1 | 2
  vehiculos?: number
  tractocamionesSinSemirremolques?: boolean
  unTractocamionSinSemirremolques?: boolean
  cargaSuperior1000?: 0 | 1 | 2
  municipio?: number
  ceuta4T?: 0 | 1 | 2
  /** Porcentaje superior al normativo, en centésimas (hasta 2 enteros y 2 decimales). */
  porcentajeSuperior?: number
  /** Los módulos en el orden de la Orden (Nota 8): hasta 7. */
  modulos?: readonly ModuloDpa[]
  incentivoEmpleo?: number
  incentivoInversion?: number
  /** Índices correctores en centésimas (0,90 = 90): especiales, pequeña dimensión, temporada, exceso, inicio. */
  indices?: readonly [number, number, number, number, number]
  diasTrimestre?: number
  rendimientoCeuta?: number
}

export interface DatosFichero131 {
  ejercicio: number
  trimestre: Trimestre131
  nif: string
  /** «APELLIDOS, NOMBRE» como lo lleva ERP10; sin coma, todo va a apellidos. */
  nombre: string
  tipo: Tipo131
  casillas: Casillas131
  /** Hasta 5 actividades en la página 01. */
  actividades: readonly ActividadPagina1[]
  /** Páginas DPA00 (una por actividad con módulos). */
  detalle?: readonly ActividadDpa[]
  discapacidad33?: boolean
  /** Casilla 03/04: volumen de ventas de quien no puede determinar datos-base va ya en las casillas; este es el de la página 01 (céntimos). */
  ingresosSinDatosBase?: number
  /** Tramo del rendimiento del año anterior (≤ 12.000 €) para la deducción 110.3 c: 0 blanco, 1 a 4 (Nota 3). */
  tramoDeduccion?: 0 | 1 | 2 | 3 | 4
  complementaria?: { justificanteAnterior: string } | null
  iban?: string | null
  /** Versión del programa (4) y NIF de la entidad desarrolladora (9). */
  version?: string
  nifDesarrollo?: string
}

const an = (s: string, n: number) => alfanumerico(s).slice(0, n).padEnd(n, ' ')
const blancos = (n: number) => ' '.repeat(n)
/** Numérico sin signo (Num): ceros a la izquierda; si no cabe (negativo o demasiado grande) falla, no recorta. */
const num = (v: number, n: number) => {
  const r = Math.round(v)
  if (r < 0 || String(r).length > n) throw new Error(`El valor ${r} no cabe en un campo numérico sin signo de ${n} posiciones del 131.`)
  return String(r).padStart(n, '0')
}
/** Con signo (N), 15 enteros y 2 decimales. */
const sig = (c: number) => numeroAeat(c, 17)
const x = (b: boolean | undefined) => (b ? 'X' : ' ')

/** Tramo (Nota 3) del rendimiento neto del año anterior en céntimos: ≤9.000 → 1 … 11.000–12.000 → 4; más de 12.000 → 0 (en blanco). */
export function tramoDeduccion131(rendimientoAnterior: number | null): 0 | 1 | 2 | 3 | 4 {
  if (rendimientoAnterior === null) return 0
  return rendimientoAnterior <= 900000 ? 1 : rendimientoAnterior <= 1000000 ? 2 : rendimientoAnterior <= 1100000 ? 3 : rendimientoAnterior <= 1200000 ? 4 : 0
}

/** Tipo de autoliquidación (Nota 1) por la casilla 15, como en el 130: a deducir (B) en 1T–3T si sale negativo, N (negativa) si cero o en el 4T. */
export function tipo131(c15: number, t: Trimestre131, forma: 'domiciliacion' | 'ingreso' | 'cuenta_corriente'): Tipo131 {
  if (c15 < 0) return t < 4 ? 'B' : 'N'
  if (c15 === 0) return 'N'
  return forma === 'domiciliacion' ? 'U' : forma === 'cuenta_corriente' ? 'G' : 'I'
}

/** Página 01 (831 posiciones). */
export function pagina01(d: DatosFichero131): string {
  if (!d.nif.trim()) throw new Error('El 131 necesita el NIF del declarante.')
  if (d.actividades.length > 5) throw new Error('El 131 lleva como mucho 5 actividades en la página 01.')
  const coma = d.nombre.indexOf(',')
  const apellidos = coma >= 0 ? d.nombre.slice(0, coma) : d.nombre
  const nombre = coma >= 0 ? d.nombre.slice(coma + 1) : ''
  const c = d.casillas
  const filas = Array.from({ length: 5 }, (_, i) => {
    const a = d.actividades[i]
    return a ? `${an(a.epigrafe, 4)}${sig(a.rendimiento)}${num(a.porcentaje, 5)}${sig(a.resultado)}` : `${blancos(4)}${sig(0)}${num(0, 5)}${sig(0)}`
  }).join('')
  return [
    '<T', '131', '01000', '>', ' ', d.tipo,
    an(d.nif, 9), an(apellidos, 60), an(nombre, 20), num(d.ejercicio, 4), `${d.trimestre}T`, x(d.discapacidad33),
    filas,
    sig(c['01']), sig(c['02']),
    // 35–40: sin datos-base (Ceuta/Melilla «0» blanco, ventas, % superior, vivienda: ingresos y días) → ceros salvo las ventas.
    '0', num(d.ingresosSinDatosBase ?? 0, 10), num(0, 4), num(0, 10), num(0, 3), num(0, 3),
    sig(c['03']), sig(c['04']),
    // 43–51: agrícolas, ganaderas, forestales y pesqueras (ningún cliente): ceros.
    num(0, 10), num(0, 10), num(0, 4), num(0, 10), num(0, 10), num(0, 4), num(0, 10), num(0, 3), num(0, 3),
    sig(c['05']), sig(c['06']), sig(c['07']), sig(c['08']),
    String(d.tramoDeduccion ?? 0), num(0, 5), sig(c['09']), sig(c['10']), sig(c['11']),
    ' ', num(0, 10), sig(c['12']), sig(c['13']), sig(c['14']), sig(c['15']),
    d.complementaria ? 'X' : ' ', an(d.complementaria?.justificanteAnterior ?? '', 13),
    blancos(101), blancos(13), '</T13101000>',
  ].join('')
}

/** Página DPA00 de una actividad (598 posiciones). */
export function paginaDpa(a: ActividadDpa): string {
  const mods = Array.from({ length: 7 }, (_, i) => `${num(a.modulos?.[i]?.unidades ?? 0, 10)}${num(a.modulos?.[i]?.rendimiento ?? 0, 17)}`).join('')
  const idx = (a.indices ?? [0, 0, 0, 0, 0]).map((v) => num(v, 4)).join('')
  return [
    '<T', '131', 'DPA00', '>', ' ',
    an(a.epigrafe, 4), a.auxiliar ?? ' ', num(a.participacionCentesimas ?? 0, 4), num(a.temporadaDiasAnioAnterior ?? 0, 3), num(a.anioInicio ?? 0, 4),
    String(a.ceutaMelilla ?? 0), String(a.unSoloLocal ?? 0), num(a.vehiculos ?? 0, 2), x(a.tractocamionesSinSemirremolques), x(a.unTractocamionSinSemirremolques),
    String(a.cargaSuperior1000 ?? 0), String(a.municipio ?? 0), String(a.ceuta4T ?? 0),
    blancos(3), blancos(1), blancos(1), num(a.porcentajeSuperior ?? 0, 4),
    // 23–30 horas de personal asalariado (7,7,7,4 ×2), 31–33 no asalariado (4,4,7): sin dato en Sumied → ceros.
    num(0, 7), num(0, 7), num(0, 7), num(0, 4), num(0, 7), num(0, 7), num(0, 7), num(0, 4), num(0, 4), num(0, 4), num(0, 7),
    // 34–41 mesas (capacidad 2, mesas 4) ×4
    ...Array.from({ length: 4 }, () => `${num(0, 2)}${num(0, 4)}`),
    mods,
    num(a.incentivoEmpleo ?? 0, 10), num(a.incentivoInversion ?? 0, 10), idx, blancos(10), blancos(10),
    num(a.diasTrimestre ?? 0, 2), num(a.rendimientoCeuta ?? 0, 17), blancos(183), '</T131DPA00>',
  ].join('')
}

/** Página DID00 (257 posiciones): la cuenta de la domiciliación. */
export function paginaDid(iban: string | null | undefined): string {
  if (!/^ES\d{22}$/.test((iban ?? '').replace(/\s/g, '').toUpperCase())) throw new Error('Para domiciliar el 131 hace falta un IBAN español válido.')
  return ['<T', '131', 'DID00', '>', an((iban ?? '').replace(/\s/g, ''), 34), blancos(200), '</T131DID00>'].join('')
}

/** El fichero entero: sobre <T1310EEEEPP0000>, cabecera auxiliar y las páginas. Texto en ISO-8859-1 (bytesLatin1). */
export function fichero131(d: DatosFichero131): string {
  const periodo = `${d.trimestre}T`
  const sobre = `<T1310${num(d.ejercicio, 4)}${periodo}0000>`
  const aux = `<AUX>${blancos(70)}${an(d.version ?? '', 4)}${blancos(4)}${an(d.nifDesarrollo ?? '', 9)}${blancos(213)}</AUX>`
  const paginas = [pagina01(d), ...(d.detalle ?? []).map(paginaDpa), ...(d.tipo === 'U' ? [paginaDid(d.iban)] : [])]
  return `${sobre}${aux}${paginas.join('')}</T1310${num(d.ejercicio, 4)}${periodo}0000>`
}
