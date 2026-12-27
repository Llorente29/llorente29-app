// src/modules/conta/laboral/vencimientos/vencimientos.ts
//
// LAB9a · Los vencimientos de contratos (lógica pura): los textos de cada clase, el recuento que suma, los filtros y el Excel.
// Las filas las calcula la base (lab_vencimientos).

import type { ListaExcel } from '@/modules/conta/crm/listas/excel'
import type { Parte } from '@/modules/conta/laboral/piezas/piezas'
import { fechaLarga } from '@/modules/conta/lib/formato'

export type Clase = 'terminado' | 'fin_contrato' | 'duracion_maxima' | 'encadenado' | 'prueba' | 'alta_incompleta'

export interface Vencimiento {
  clave: string
  clase: Clase
  fecha: string
  /** Fin de un contrato de más de un año: último día para avisar. */
  limite: string | null
  /** La fecha por la que se ordena: el último día para avisar mientras no haya pasado; si no, la fecha. */
  orden: string
  employee_id: string
  persona: string
  company_id: string | null
  empresa: string | null
  numero: string
  centro_id: string | null
  centro: string | null
  contrato_clave: string | null
  responsable_id: string | null
  responsable: string | null
  /** Usa un plazo de lab_regla que aún no se ha leído en el BOE. */
  sin_contrastar: boolean
  detalle: { es_maximo?: boolean; maximo?: string; max_meses?: number; max_dias?: number; baja_prevista?: string; fin_previsto?: string; dias_prueba?: number; falta?: { nombre: string }[] }
  visto: { nota: string | null; por: string | null; en: string } | null
}
export interface Lista {
  hoy: string
  hasta: string
  filas: Vencimiento[]
  contratos: number
  temporales: number
  temporales_sin_fin: number
  empresas: number
  puede_marcar: boolean
}

/** Días de calendario de `desde` a `hasta` (negativo: ya pasó). */
export const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`) - Date.parse(`${desde.slice(0, 10)}T00:00:00Z`)) / 86_400_000)

export function enCuanto(hoy: string, fecha: string): string {
  const d = diasEntre(hoy, fecha)
  if (d === 0) return 'Hoy'
  if (d === 1) return 'Mañana'
  if (d === -1) return 'Ayer'
  return d > 0 ? `Faltan ${d} días` : `Hace ${-d} días`
}

/** Qué hacer con cada uno. */
export function queHacer(v: Vencimiento, hoy: string): string {
  const baja = v.detalle.baja_prevista ? ` Su ficha ya tiene baja el ${fechaLarga(v.detalle.baja_prevista)}: falta cerrarla en el contrato.` : ''
  return `${queToca(v, hoy)}${baja}`
}

function queToca(v: Vencimiento, hoy: string): string {
  switch (v.clase) {
    case 'terminado':
      return 'Dar de baja, o pasarlo a indefinido si sigue trabajando.'
    case 'fin_contrato': {
      const tope = v.detalle.es_maximo ? ' Es el máximo: no admite prórroga.' : v.detalle.maximo ? ` Se puede prorrogar hasta el ${fechaLarga(v.detalle.maximo)}.` : ''
      const aviso = !v.limite ? '' : v.limite >= hoy ? `Avisar por escrito antes del ${fechaLarga(v.limite)}. ` : `El plazo para avisar pasó el ${fechaLarga(v.limite)}. `
      return `${aviso}Decidir: baja, prórroga o indefinido.${tope}`
    }
    case 'duracion_maxima': {
      const max = v.detalle.max_meses ? `El máximo son ${v.detalle.max_meses} meses` : v.detalle.max_dias ? `El máximo son ${v.detalle.max_dias} días al año (contado solo este contrato)` : 'Llega al máximo'
      const convenio = v.detalle.max_meses === 6 ? ' (hasta 12 si el convenio del sector lo dice)' : ''
      return `${max}${convenio}. ${v.fecha < hoy ? 'Ya pasado: pasarlo a indefinido.' : 'Acabarlo ese día o pasarlo a indefinido.'}`
    }
    case 'encadenado':
      return `${v.fecha < hoy ? 'Ya pasa' : 'Desde ese día pasa'} de 18 meses en 24 con contratos por producción: pasa a ser indefinido.`
    case 'prueba':
      return `Decidir antes de ese día si sigue (${v.detalle.dias_prueba ?? '—'} días de prueba).`
    case 'alta_incompleta':
      return `Completar: ${(v.detalle.falta ?? []).map((f) => f.nombre.toLowerCase()).join(', ')}.`
  }
}

export const trozos = (n: number, uno: string, varios: string): string => `${n.toLocaleString('es-ES', { useGrouping: 'always' })} ${n === 1 ? uno : varios}`
export const personas = (filas: readonly Vencimiento[]): number => new Set(filas.map((f) => f.employee_id)).size

/** La clase como se enseña: un fin de contrato con el plazo de avisar abierto es «Último día para avisar». */
export type ClaseVista = Clase | 'avisar'
export const claseVista = (v: Vencimiento, hoy: string): ClaseVista => (v.clase === 'fin_contrato' && v.limite && v.limite >= hoy ? 'avisar' : v.clase)

const PARTES: readonly { id: ClaseVista; texto: string; tono: Parte['tono'] }[] = [
  { id: 'terminado', texto: 'Terminó y sigue de alta', tono: 'falta' },
  { id: 'avisar', texto: 'Último día para avisar', tono: 'sol' },
  { id: 'fin_contrato', texto: 'Fin de contrato', tono: 'ok' },
  { id: 'prueba', texto: 'Fin de la prueba', tono: 'azul' },
  { id: 'duracion_maxima', texto: 'Duración máxima', tono: 'gris' },
  { id: 'encadenado', texto: 'Encadenados', tono: 'gris' },
  { id: 'alta_incompleta', texto: 'Faltan datos del alta', tono: 'gris' },
]
export const textoDeClase = (c: ClaseVista): string => PARTES.find((p) => p.id === c)?.texto ?? c

/** La barra partida: cada fila cuenta una vez, así que las partes suman la cifra grande. */
export const partes = (filas: readonly Vencimiento[], hoy: string): Parte[] =>
  PARTES.map((p) => ({ ...p, cantidad: filas.filter((f) => claseVista(f, hoy) === p.id).length })).filter((p) => p.cantidad > 0)

/** Lo que interrumpe (el número del menú): sin ver, pasado o en 7 días. */
export const urgentes = (l: Pick<Lista, 'hoy' | 'filas'>): number => l.filas.filter((f) => !f.visto && diasEntre(l.hoy, f.orden) <= 7).length

export interface Filtros { empresa: string; clase: string; quien: string; centro: string; desde: string; hasta: string }
export const SIN_FILTROS: Filtros = { empresa: '', clase: '', quien: '', centro: '', desde: '', hasta: '' }
export const MIOS = 'mios'
export const SIN_ASIGNAR = 'nadie'

export function filtrar(filas: readonly Vencimiento[], f: Filtros, yo: string | null, hoy: string): Vencimiento[] {
  return filas.filter((v) =>
    (!f.empresa || v.company_id === f.empresa) &&
    (!f.centro || v.centro_id === f.centro) &&
    (!f.clase || claseVista(v, hoy) === f.clase) &&
    (!f.desde || v.orden >= f.desde) &&
    (!f.hasta || v.orden <= f.hasta) &&
    (!f.quien || (f.quien === MIOS ? v.responsable_id === yo : f.quien === SIN_ASIGNAR ? !v.responsable_id : v.responsable_id === f.quien)))
}

export type Orden = 'fecha' | 'persona'
export type Agrupar = 'fecha' | 'empresa' | 'quien'
export interface Columna { titulo: string; filas: Vencimiento[] }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mas = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)

/** Las columnas. Por fecha: «Ahora» (pasado o a 7 días), las dos quincenas del mes que sigue y lo de después. Lo visto, abajo. */
export function columnas(filas: readonly Vencimiento[], hoy: string, agrupar: Agrupar, orden: Orden): Columna[] {
  const ordenadas = [...filas].sort((a, b) => Number(!!a.visto) - Number(!!b.visto) ||
    (orden === 'persona' ? a.persona.localeCompare(b.persona, 'es') : a.orden.localeCompare(b.orden)) || a.persona.localeCompare(b.persona, 'es'))
  if (agrupar !== 'fecha') {
    const nombre = (v: Vencimiento) => (agrupar === 'empresa' ? v.empresa ?? 'Sin empresa' : v.responsable ?? 'Sin asignar')
    return [...new Set(ordenadas.map(nombre))].sort((a, b) => a.localeCompare(b, 'es')).map((titulo) => ({ titulo, filas: ordenadas.filter((v) => nombre(v) === titulo) }))
  }
  const [ahora, desde] = [mas(hoy, 7), mas(hoy, 8)]
  const mes = desde.slice(0, 7)
  const n = Number(mes.slice(5, 7))
  const siguiente = MESES[n % 12]
  const col = (titulo: string, va: (o: string) => boolean): Columna => ({ titulo, filas: ordenadas.filter((v) => va(v.orden)) })
  return [
    col('Ahora', (o) => o <= ahora),
    col(`Primeros de ${MESES[n - 1]}`, (o) => o > ahora && o.startsWith(mes) && Number(o.slice(8)) <= 15),
    col(`Finales de ${MESES[n - 1]}`, (o) => o > ahora && o.startsWith(mes) && Number(o.slice(8)) > 15),
    col(`Desde ${siguiente}`, (o) => o > ahora && o.slice(0, 7) > mes),
  ]
}

/** Vacía, dice por qué con lo que hay. */
export function vacia(l: Pick<Lista, 'contratos' | 'temporales' | 'temporales_sin_fin'>): { titulo: string; porque: string; faltaFecha: boolean } {
  if (l.contratos === 0) return { titulo: 'Aún no hay contratos en Sumied', porque: 'En cuanto des de alta a alguien o traigas los contratos de Cegid, sus fechas saldrán aquí.', faltaFecha: false }
  const hay = `Hay ${trozos(l.contratos, 'contrato', 'contratos')} en Sumied`
  if (l.temporales - l.temporales_sin_fin <= 0) {
    const tambien = l.temporales_sin_fin > 0 ? ` ${trozos(l.temporales_sin_fin, 'consta como temporal y le falta la fecha', 'constan como temporales y les falta la fecha')}.` : ''
    return { titulo: 'Todavía no hay fechas que vigilar', porque: `${hay} y ninguno tiene fecha de fin.${tambien} Sin esa fecha no se puede saber cuándo vence.`, faltaFecha: true }
  }
  const sin = l.temporales_sin_fin > 0 ? ` Ojo: a ${trozos(l.temporales_sin_fin, 'temporal le', 'temporales les')} falta la fecha de fin.` : ''
  return { titulo: 'Nada vence en los próximos 60 días', porque: `${hay}, ${trozos(l.temporales, 'temporal', 'temporales')}.${sin}`, faltaFecha: false }
}

export function excelDeVencimientos(filas: readonly Vencimiento[], hoy: string, conEmpresa: boolean): ListaExcel {
  const cabecera = ['Fecha', 'Días que faltan', 'Último día para avisar', 'Persona', ...(conEmpresa ? ['Empresa'] : []), 'Centro', 'Qué vence', 'Qué hacer', 'Quién lo lleva', 'Visto', 'Nota']
  return {
    nombre: 'Vencimientos de contratos',
    columnas: cabecera,
    filas: filas.map((v) => [
      { dia: v.fecha }, diasEntre(hoy, v.fecha), v.limite ? { dia: v.limite } : null, v.persona, ...(conEmpresa ? [v.empresa ?? ''] : []), v.centro ?? '',
      textoDeClase(claseVista(v, hoy)), queHacer(v, hoy), v.responsable ?? 'Sin asignar', v.visto ? (v.visto.por ?? 'Sí') : '', v.visto?.nota ?? '',
    ]),
  }
}
