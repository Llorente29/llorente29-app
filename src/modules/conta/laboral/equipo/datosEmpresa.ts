// src/modules/conta/laboral/equipo/datosEmpresa.ts
//
// Los datos laborales de la empresa y de sus centros: qué campos hay, cómo se leen en pantalla y qué falta. Sin pantalla, para probarlo solo.

export type Fila = Record<string, unknown>
export interface Actividad { codigo: string; version: string; desde: string }
export interface Cuenta { cuenta: string; nota: string | null; principal: boolean; actividad: Actividad | null }
export interface Convenio { codigo: string; nombre: string | null }
export interface CentroDatos { id: string; nombre: string; direccion: string | null; telefono_local: string | null; datos: Fila }
export interface DatosDeEmpresa {
  puede_cambiar: boolean
  con_marca: boolean
  empresa: { cuenta: string; nif: string | null; tipo: string | null; direccion: string | null; telefono: string | null; correo: string | null; hacienda: string | null; logo: string | null }
  datos: Fila
  representante_ficha: { nombre: string; nif: string | null; cargo: string } | null
  hay_representante?: boolean
  cuentas: Cuenta[]
  cuentas_en_contratos: string[]
  convenios: Convenio[]
  centros: CentroDatos[]
}

export interface Opcion { valor: string; texto: string }
export type Clase = 'texto' | 'numero' | 'lista' | 'sino' | 'convenio'
export interface Campo { col: string; etiqueta: string; clase?: Clase; opciones?: Opcion[] }

const lista = (xs: readonly (readonly [string, string])[]): Opcion[] => xs.map(([valor, texto]) => ({ valor, texto }))
export const REGIMENES = lista([['general', 'General'], ['agrario', 'Agrario'], ['hogar', 'Empleados de hogar'], ['mar', 'Mar'], ['carbon', 'Minería del carbón']])
export const REGIMEN_FISCAL = lista([['comun', 'Común'], ['pais_vasco', 'País Vasco'], ['navarra', 'Navarra'], ['canarias', 'Canarias'], ['ceuta_melilla', 'Ceuta y Melilla']])
export const REGULARIZA = lista([['cada_mes', 'Cada mes'], ['cada_trimestre', 'Cada trimestre'], ['cada_semestre', 'Cada semestre'], ['cuando_cambie', 'Cuando cambie algo']])

export const SEGURIDAD_SOCIAL: Campo[] = [
  { col: 'regimen_ss', etiqueta: 'Régimen', clase: 'lista', opciones: REGIMENES },
  { col: 'mutua', etiqueta: 'Mutua' },
  { col: 'oficina_empleo', etiqueta: 'Oficina de empleo' },
  { col: 'inactiva', etiqueta: 'Sin actividad laboral', clase: 'sino' },
]
export const CONVENIO_Y_PAGAS: Campo[] = [
  { col: 'convenio_codigo', etiqueta: 'Convenio', clase: 'convenio' },
  { col: 'pagas_anuales', etiqueta: 'Pagas al año', clase: 'numero' },
  { col: 'pagas_prorrateadas', etiqueta: 'Pagas repartidas en el mes', clase: 'sino' },
  { col: 'pagas_conceptos', etiqueta: 'Conceptos que entran en la paga extra' },
  { col: 'calendario', etiqueta: 'Calendario laboral' },
]
export const REPRESENTANTE: Campo[] = [
  { col: 'municipio_codigo', etiqueta: 'Código de municipio' },
  { col: 'representante_nombre', etiqueta: 'Representante' },
  { col: 'representante_cargo', etiqueta: 'Cargo' },
  { col: 'representante_nif', etiqueta: 'NIF del representante' },
]
export const HACIENDA: Campo[] = [
  { col: 'hacienda', etiqueta: 'Código de administración' },
  { col: 'regimen_fiscal', etiqueta: 'Régimen fiscal', clase: 'lista', opciones: REGIMEN_FISCAL },
  { col: 'irpf_regulariza', etiqueta: 'El IRPF se regulariza', clase: 'lista', opciones: REGULARIZA },
]
export const CENTRO_DATOS: Campo[] = [
  { col: 'numero', etiqueta: 'Número', clase: 'numero' },
  { col: 'codigo_postal', etiqueta: 'Código postal' },
  { col: 'poblacion', etiqueta: 'Población' },
  { col: 'provincia', etiqueta: 'Provincia' },
  { col: 'municipio_codigo', etiqueta: 'Código de municipio' },
  { col: 'telefono', etiqueta: 'Teléfono' },
  { col: 'responsable', etiqueta: 'Responsable' },
]
/** Lo que un centro puede tener distinto de su empresa. */
export const CENTRO_PROPIO: Campo[] = [
  { col: 'convenio_codigo', etiqueta: 'Convenio, si es otro', clase: 'convenio' },
  { col: 'calendario', etiqueta: 'Calendario, si es otro' },
  { col: 'cnae', etiqueta: 'CNAE, si es otro' },
  { col: 'cuenta_cotizacion', etiqueta: 'Cuenta de cotización, si es otra' },
]
export const CENTRO: Campo[] = [...CENTRO_DATOS, ...CENTRO_PROPIO]

const vacio = (v: unknown) => v === null || v === undefined || v === ''

export const convenioDe = (codigo: string, convenios: readonly Convenio[]): string => {
  const c = convenios.find((x) => x.codigo === codigo)
  return c?.nombre ? `${c.nombre} (${codigo})` : codigo
}

/** Lo que se lee en pantalla; '' si no hay nada puesto. */
export function textoDe(campo: Campo, v: unknown, convenios: readonly Convenio[]): string {
  if (vacio(v)) return ''
  if (campo.clase === 'sino') return v === true ? 'Sí' : 'No'
  if (campo.clase === 'lista') return campo.opciones?.find((o) => o.valor === v)?.texto ?? String(v)
  if (campo.clase === 'convenio') return convenioDe(String(v), convenios)
  return String(v)
}

export const casillaDe = (campo: Campo, v: unknown): string => (vacio(v) ? '' : campo.clase === 'sino' ? (v === true ? 'si' : 'no') : String(v))

/** Solo lo que ha cambiado, como lo espera la base: «sí/no» como verdadero o falso y lo borrado como cadena vacía. */
export function cambiosDe(campos: readonly Campo[], fila: Fila, casillas: Record<string, string>): Fila {
  const salida: Fila = {}
  for (const c of campos) {
    const n = casillas[c.col]
    if (n === undefined || n.trim() === casillaDe(c, fila[c.col])) continue
    salida[c.col] = c.clase === 'sino' ? (n === '' ? (c.col === 'inactiva' ? false : '') : n === 'si') : n.trim()
  }
  return salida
}

const DEL_REPRESENTANTE = ['representante_nombre', 'representante_cargo', 'representante_nif']

/** El representante va entero: si se toca uno de sus tres datos se guardan los tres como se ven, también los que venían de «Socios y cargos». */
export function conRepresentanteEntero(cambios: Fila, fila: Fila): Fila {
  if (!DEL_REPRESENTANTE.some((k) => k in cambios)) return cambios
  const salida: Fila = { ...cambios }
  for (const k of DEL_REPRESENTANTE) if (!(k in salida)) salida[k] = vacio(fila[k]) ? '' : String(fila[k])
  return salida
}

/** Los datos sin los que la empresa no está completa. Devuelve sus nombres. */
export function faltanDe(d: DatosDeEmpresa): string[] {
  const principal = d.cuentas.find((c) => c.principal)
  const faltan: string[] = []
  if (vacio(d.datos.regimen_ss)) faltan.push('Régimen')
  if (!principal) faltan.push('Cuenta de cotización')
  if (d.con_marca && principal && !principal.actividad) faltan.push('CNAE')
  if (vacio(d.datos.mutua)) faltan.push('Mutua')
  if (vacio(d.datos.convenio_codigo)) faltan.push('Convenio')
  if (vacio(d.datos.calendario)) faltan.push('Calendario laboral')
  if (vacio(d.datos.representante_nombre) && !d.representante_ficha && !d.hay_representante) faltan.push('Representante')
  return faltan
}

export function resumenDe(d: DatosDeEmpresa): string {
  const n = d.centros.length, m = d.cuentas.length
  const convenio = d.datos.convenio_codigo ? convenioDe(String(d.datos.convenio_codigo), d.convenios) : 'Sin convenio'
  return `${convenio} · ${n} ${n === 1 ? 'centro' : 'centros'} · ${m} ${m === 1 ? 'cuenta de cotización' : 'cuentas de cotización'}`
}
