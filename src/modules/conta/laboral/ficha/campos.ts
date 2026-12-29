// src/modules/conta/laboral/ficha/campos.ts
//
// Todo lo que se guarda de un trabajador, por tarjetas: cómo se llama cada dato, de qué tabla es y cómo se escribe.
// Sin pantalla, para probarlo solo. Al guardar va SOLO lo que ha cambiado (lab_ficha_guardar apunta cada uno en el historial).

import { numeroDe, type Dia } from '../alta/altaForm'
import type { Catalogos } from '../alta/altaService'

export type Seccion = 'persona' | 'contrato' | 'condicion' | 'modelo_145'
export type Clase = 'texto' | 'fecha' | 'numero' | 'entero' | 'sino' | 'lista'
export interface Opcion { valor: string; texto: string }
export interface Listas { catalogos: Catalogos | null; centros: Opcion[]; categorias: Opcion[] }
export interface Campo {
  sec: Seccion
  col: string
  etiqueta: string
  clase?: Clase
  opciones?: (l: Listas) => Opcion[]
  /** El nombre de la fila para las pruebas, y lo que se dice si falta. */
  prueba?: string
  falta?: string
}
export type Fila = Record<string, unknown>
export interface Concepto { codigo: string; nombre: string | null; importe: number | string; periodicidad: 'mes' | 'paga'; origen: 'pactado' | 'convenio' }
export interface Cambio { id: string; campo: string; tabla: string; antes: unknown; despues: unknown; fecha_efecto: string | null; motivo: string | null; cuando: string; quien: string | null }
export interface Datos {
  persona: Fila
  empresa: string | null
  contrato: Fila | null
  condicion: Fila | null
  modelo_145: Fila | null
  conceptos: Concepto[]
  historial: Cambio[]
}

const lista = (xs: readonly (readonly [string, string])[]) => () => xs.map(([valor, texto]) => ({ valor, texto }))
const cat = (k: Exclude<keyof Catalogos, 'convenios'>, conCodigo = true) => (l: Listas) =>
  (l.catalogos?.[k] ?? []).map((x) => ({ valor: x.codigo, texto: conCodigo ? `${x.codigo} · ${x.texto}` : x.texto }))

const SEXOS = lista([['Mujer', 'Mujer'], ['Hombre', 'Hombre']])
const NIVELES = lista(([['11', 'Primaria sin terminar'], ['12', 'Primaria'], ['22', 'Primera etapa de secundaria'], ['23', 'ESO'], ['32', 'Bachillerato'], ['33', 'Grado medio de FP'],
  ['51', 'Grado superior de FP'], ['55', 'Grado universitario'], ['60', 'Máster'], ['61', 'Doctorado'], ['80', 'Sin estudios']] as const).map(([v, t]) => [v, `${v} · ${t}`] as const))
const VIAS = lista(['Calle', 'Avenida', 'Plaza', 'Paseo', 'Camino', 'Carretera', 'Otra'].map((v) => [v, v] as const))
export const DISC145 = [{ valor: '33', texto: 'Del 33 % al 65 %' }, { valor: '65', texto: 'Del 65 % o más' }, { valor: 'AYUDA', texto: 'Necesita ayuda o movilidad reducida' }]

const p = (col: string, etiqueta: string, clase?: Clase, opciones?: Campo['opciones']): Campo => ({ sec: 'persona', col, etiqueta, clase, opciones })
const k = (col: string, etiqueta: string, clase?: Clase, opciones?: Campo['opciones']): Campo => ({ sec: 'contrato', col, etiqueta, clase, opciones })
const c = (col: string, etiqueta: string, clase?: Clase, opciones?: Campo['opciones']): Campo => ({ sec: 'condicion', col, etiqueta, clase, opciones })
const m = (col: string, etiqueta: string, clase?: Clase, opciones?: Campo['opciones']): Campo => ({ sec: 'modelo_145', col, etiqueta, clase, opciones })

export const QUIEN_ES: Campo[] = [
  p('name', 'Nombre y apellidos'), p('dni', 'NIF o NIE'), p('birth_date', 'Nacimiento', 'fecha'), p('sexo', 'Sexo', 'lista', SEXOS),
  p('nacionalidad', 'Nacionalidad', 'lista', cat('paises', false)), p('naf', 'Número de afiliación'), p('nivel_formativo', 'Nivel formativo', 'lista', NIVELES),
  p('discapacidad', 'Discapacidad (%)', 'numero'), p('phone', 'Móvil'), p('email', 'Correo'), p('domicilio', 'Domicilio'), p('cp', 'Código postal'), p('poblacion', 'Municipio'), p('provincia', 'Provincia'),
]
export const DOMICILIO: Campo[] = [
  p('tipo_via', 'Tipo de vía', 'lista', VIAS), p('via_numero', 'Número'), p('via_escalera', 'Escalera'), p('via_piso', 'Piso'), p('via_puerta', 'Puerta'), p('municipio_codigo', 'Código de municipio'),
]
export const DOCUMENTO: Campo[] = [
  p('nombre_pila', 'Nombre'), p('apellido1', 'Primer apellido'), p('apellido2', 'Segundo apellido'),
  p('documento_tipo', 'Tipo de documento', 'lista', lista([['nif', 'NIF'], ['nie', 'NIE'], ['pasaporte', 'Pasaporte']])), p('no_residente', 'No residente', 'sino'),
]
export const OTROS: Campo[] = [
  p('telefono_fijo', 'Teléfono fijo'), p('estado_civil', 'Estado civil', 'lista', lista([['soltero', 'Soltero o soltera'], ['casado', 'Casado o casada'], ['separado', 'Separado o separada'], ['viudo', 'Viudo o viuda']])),
  p('estudios', 'Estudios'), p('profesion', 'Profesión'), p('autonomo', 'Trabajador autónomo', 'sino'),
]
export const CUENTAS: Campo[] = [
  p('iban2', 'Segunda cuenta (IBAN)'), p('iban3', 'Tercera cuenta (IBAN)'), p('iban_fijo_principal', 'Fijo en la principal (€)', 'numero'), p('cuenta_contable', 'Cuenta contable'),
]

/** ASP3b · La pestaña Contrato enseña el contrato y, aparte, el puesto: son las mismas columnas de antes, en dos tarjetas. */
export const CONTRATO_DATOS: Campo[] = [
  { ...k('clave', 'Tipo de contrato', 'lista', cat('claves')), prueba: 'ficha-tipo' }, k('fecha_alta', 'Fecha de alta', 'fecha'), k('fecha_fin_prevista', 'Fin previsto', 'fecha'),
  k('motivo_temporal', 'Motivo del temporal', 'lista', lista([['imprevisible', 'Imprevisible'], ['previsible', 'Previsible']])),
  k('periodo_prueba_dias', 'Periodo de prueba (días)', 'entero'), k('antiguedad_reconocida', 'La antigüedad cuenta desde', 'fecha'),
]
export const PUESTO: Campo[] = [
  c('puesto', 'Puesto'), c('location_id', 'Centro', 'lista', (l) => l.centros),
  c('jornada', 'Jornada', 'lista', lista([['completa', 'Completa'], ['parcial', 'Parcial']])), c('horas_semana', 'Horas a la semana', 'numero'), c('coef_parcial', 'Coeficiente de la parcial (0 a 1)', 'numero'),
  c('convenio_codigo', 'Convenio', 'lista', (l) => (l.catalogos?.convenios ?? []).map((x) => ({ valor: x.codigo, texto: x.nombre ?? x.codigo }))),
  { ...c('categoria', 'Categoría', 'lista', (l) => l.categorias), prueba: 'ficha-categoria', falta: 'Falta la categoría' },
  { ...c('grupo_cotizacion', 'Grupo de cotización', 'lista', cat('grupos')), prueba: 'ficha-grupo' }, c('cno', 'Ocupación (CNO)', 'lista', cat('ocupaciones')),
  c('pagas_anuales', 'Pagas al año', 'entero'), c('pagas_prorrateadas', 'Pagas repartidas en el mes', 'sino'),
]
export const CONTRATO: Campo[] = [...CONTRATO_DATOS, ...PUESTO]
export const COTIZACION: Campo[] = [
  c('cuenta_cotizacion', 'Cuenta de cotización'),
  c('ocupacion_at', 'Ocupación para accidentes (CNAE)', 'lista', lista([['a', 'a · Trabajos exclusivos de oficina'], ['b', 'b · Representantes de comercio'], ['d', 'd · Instalación, reparación y obra'], ['f', 'f · Conductor de camión de más de 3,5 t'], ['g', 'g · Personal de limpieza'], ['h', 'h · Vigilancia y seguridad']])),
  c('tipo_contratacion', 'Tipo de contratación', 'lista', lista([['normal', 'Normal'], ['interinidad', 'Interinidad'], ['relevo', 'Relevo'], ['otra', 'Otra']])),
  c('colectivo', 'Colectivo', 'lista', cat('colectivos')), c('pluriempleo', 'Pluriempleo', 'sino'), c('guarda_legal', 'Guarda legal', 'sino'),
  c('cotizacion_especial', 'Cotización especial', 'sino'), c('hijo_autonomo', 'Hijo de autónomo menor de 30', 'sino'),
]
export const SEPE: Campo[] = [
  k('oficina_empleo', 'Oficina de empleo'), k('sepe_emitido_el', 'Fecha de emisión', 'fecha'), k('sepe_presentado_el', 'Fecha de presentación', 'fecha'),
  k('sepe_identificador', 'Identificador del contrato'), k('funciones', 'Funciones'), k('descripcion', 'Descripción'),
]
export const ANTIGUEDAD: Campo[] = [
  k('antiguedad_tope', 'Fecha tope', 'fecha'), k('antiguedad_pct', 'Porcentaje fijo (%)', 'numero'), k('antiguedad_solo_trabajado', 'Contar solo lo trabajado', 'sino'),
]
export const MODELO_145: Campo[] = [
  m('situacion_familiar', 'Situación familiar', 'lista', cat('situaciones')), m('nif_conyuge', 'NIF del cónyuge'), m('discapacidad', 'Discapacidad', 'lista', () => DISC145),
  m('tipo_voluntario_pct', 'Tipo voluntario (%)', 'numero'), m('movilidad_geografica', 'Se ha mudado por el trabajo', 'sino'), m('prestamo_vivienda', 'Deducción por vivienda', 'sino'),
  m('pension_compensatoria', 'Pensión compensatoria (€)', 'numero'), m('anualidades_alimentos', 'Anualidades por alimentos (€)', 'numero'),
  m('ejercicio', 'Año del modelo', 'entero'), m('ceuta_melilla_palma', 'Ceuta, Melilla o La Palma', 'lista', lista([['ceuta', 'Ceuta'], ['melilla', 'Melilla'], ['la_palma', 'La Palma']])),
  m('rentas_irregulares', 'Rentas irregulares (€)', 'numero'), m('otros_gastos', 'Otros gastos deducibles (€)', 'numero'), m('prevision_retribucion', 'Previsión de salario del año (€)', 'numero'),
]
export const LIMITES: Campo[] = [c('irpf_min_pct', 'Mínimo (%)', 'numero'), c('irpf_max_pct', 'Máximo (%)', 'numero')]

export const TODOS: Campo[] = [...QUIEN_ES, ...DOMICILIO, ...DOCUMENTO, ...OTROS, ...CUENTAS, ...CONTRATO, ...COTIZACION, ...SEPE, ...ANTIGUEDAD, ...MODELO_145, ...LIMITES]

export const filaDe = (d: Datos, sec: Seccion): Fila => d[sec] ?? {}

/** El valor guardado, como texto de la casilla. */
export function casillaDe(campo: Campo, v: unknown): string {
  if (v === null || v === undefined || v === '') return ''
  if (campo.clase === 'sino') return v ? 'si' : 'no'
  if (campo.clase === 'fecha') return String(v).slice(0, 10)
  if (campo.clase === 'numero') return String(v).replace('.', ',')
  return String(v)
}

/** Lo que se manda por una casilla. Un número mal escrito va tal cual: la base lo dice. */
export function valorDe(campo: Campo, t: string): unknown {
  const s = t.trim()
  if (s === '') return null
  if (campo.clase === 'sino') return s === 'si'
  if (campo.clase === 'numero' || campo.clase === 'entero') return numeroDe(s) ?? s
  return s
}

/** Solo lo que ha cambiado respecto a lo guardado, por secciones. */
export function cambiosDe(campos: readonly Campo[], datos: Datos, casillas: Record<string, string>): Partial<Record<Seccion, Fila>> {
  const r: Partial<Record<Seccion, Fila>> = {}
  for (const campo of campos) {
    const t = casillas[`${campo.sec}.${campo.col}`]
    if (t === undefined || t.trim() === casillaDe(campo, filaDe(datos, campo.sec)[campo.col])) continue
    ;(r[campo.sec] ??= {})[campo.col] = valorDe(campo, t)
  }
  return r
}

const NOMBRES: Record<string, string> = {
  conceptos: 'Salario y conceptos', bonificaciones: 'Bonificaciones', horario: 'Horario', hijos: 'Hijos', ascendientes: 'Padres o abuelos', photo: 'Foto',
  iban: 'IBAN', alta: 'Alta', reingreso: 'Reingreso', codigo_cegid: 'Código de trabajador', company_id: 'Empresa', location_id: 'Centro',
}
/** El nombre de una columna, como sale en la pantalla. */
export function nombreDe(tabla: string, campo: string): string {
  const sec: Seccion = tabla === 'lab_contrato' ? 'contrato' : tabla === 'lab_contrato_condicion' ? 'condicion' : tabla === 'lab_modelo_145' ? 'modelo_145' : 'persona'
  return (TODOS.find((x) => x.col === campo && x.sec === sec) ?? TODOS.find((x) => x.col === campo))?.etiqueta ?? NOMBRES[campo] ?? campo
}

/** Lo que había o hay en una línea del historial, en palabras. */
export function enPalabras(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'nada'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (Array.isArray(v)) return v.length === 0 ? 'nada' : v.map((x: Fila) => (x && typeof x === 'object' ? [x.nombre ?? x.texto ?? x.nacimiento, x.importe].filter((y) => y !== undefined && y !== null).join(' ') : String(x))).join(' · ')
  if (typeof v === 'object') return 'ver detalle'
  const s = String(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('/') : s
}

/** Lo que se ve de un dato: la palabra de su lista, sí o no, la fecha escrita como se lee. */
export function textoDe(campo: Campo, v: unknown, l: Listas): string {
  const t = casillaDe(campo, v)
  if (!t) return ''
  if (campo.clase === 'sino') return t === 'si' ? 'Sí' : 'No'
  if (campo.clase === 'fecha') return t.split('-').reverse().join('/')
  return campo.opciones?.(l).find((o) => o.valor === t)?.texto ?? t
}

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export type Horario = Record<string, { m?: [string, string]; t?: [string, string] }>
export const semanaDe = (h: Horario | null | undefined): Dia[] => DIAS.map((_, i) => ({ md: h?.[i + 1]?.m?.[0] ?? '', mh: h?.[i + 1]?.m?.[1] ?? '', td: h?.[i + 1]?.t?.[0] ?? '', th: h?.[i + 1]?.t?.[1] ?? '' }))
