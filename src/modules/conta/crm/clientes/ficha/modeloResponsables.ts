// src/modules/conta/crm/clientes/ficha/modeloResponsables.ts
//
// FD10 · «Quién lo lleva» (definición §4.16 y F3): lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/fichaGestoriaFD10.test.ts). La base decide quién lleva al cliente en cada área
// (conta_crm_responsable_de: el del área, si no el general, si no el de sus fichas del CRM si todas dicen el mismo);
// aquí solo se ponen nombres y frases.

export type AreaResponsable = 'general' | 'fiscal' | 'contable' | 'laboral' | 'renta'
export type FuenteResponsable = 'area' | 'general' | 'fichas' | 'nadie'

/** Las áreas, en el orden de pintar. «General» es el responsable por defecto del cliente. */
export const AREAS: readonly { clave: AreaResponsable; nombre: string; ayuda: string }[] = [
  { clave: 'general', nombre: 'General', ayuda: 'Lleva al cliente y lo que no tiene responsable propio' },
  { clave: 'fiscal', nombre: 'Fiscal', ayuda: 'Impuestos y modelos' },
  { clave: 'contable', nombre: 'Contable', ayuda: 'Contabilidad y cuentas anuales' },
  { clave: 'laboral', nombre: 'Laboral', ayuda: 'Nóminas, altas y Seguridad Social' },
  { clave: 'renta', nombre: 'Renta', ayuda: 'Declaración de la renta' },
]

export const nombreArea = (a: string): string => AREAS.find((x) => x.clave === a)?.nombre ?? a

/** Una fila de conta_crm_cliente_responsables (una por área). */
export interface FilaResponsable {
  area: AreaResponsable
  /** El vigente del área (null si no tiene uno propio). */
  user_id: string | null
  origen: 'sumied' | 'bitrix' | null
  desde_at: string | null
  cambiado_por: string | null
  /** La propuesta de Bitrix24 pendiente (user_id null: la persona de Bitrix24 no tiene usuario en Sumied). */
  propuesta_user_id: string | null
  propuesta_bitrix: string | null
  propuesta_campo: string | null
  /** Quien lo lleva de verdad y por qué (la misma regla que usan las tareas automáticas). */
  lleva_user_id: string | null
  lleva_fuente: FuenteResponsable
  aviso: string | null
  puede_cambiar: boolean
  puede_mapa: boolean
}

/** Lo que devuelven poner y aceptar. */
export interface CambioResponsable { area: AreaResponsable; antes: string | null; despues: string | null; igual: boolean }

/** La línea tenue bajo el nombre: de dónde sale quien lo lleva cuando el área no tiene uno propio. */
export function textoFuente(f: FuenteResponsable, origen: FilaResponsable['origen'] = null): string | null {
  if (f === 'area') return origen === 'bitrix' ? 'Asignado · venía de Bitrix24' : null
  if (f === 'general') return 'Por el responsable general'
  if (f === 'fichas') return 'Por sus fichas de Nexo'
  return null
}

/**
 * La frase que confirma un cambio (regla 8: con contenido). Quitar el del área dice quién lo lleva ahora.
 * `ahora` es el nombre de quien lo lleva después (por el general o las fichas) cuando se ha quitado.
 */
export function fraseCambio(area: string, antes: string | null, despues: string | null, ahora?: string | null): string {
  const a = nombreArea(area)
  if (despues) return antes ? `${a}: ahora lo lleva ${despues} (antes ${antes}).` : `${a}: ahora lo lleva ${despues}.`
  if (area === 'general') return `General: sin responsable${antes ? ` (antes ${antes})` : ''}.`
  return `${a}: sin responsable propio${antes ? ` (antes ${antes})` : ''}; ${ahora ? `lo lleva ${ahora} por el general` : 'nadie lo lleva'}.`
}

/** La frase de una propuesta de Bitrix24 por revisar. */
export function frasePropuesta(nombre: string | null, conUsuario: boolean): string {
  const quien = nombre ?? 'una persona'
  return conUsuario ? `Bitrix24 propone a ${quien}` : `Bitrix24 propone a ${quien} (sin usuario en Sumied)`
}

/**
 * Las píldoras de la cabecera (§4.0: hasta 4): quien lleva cada área, sin repetir persona (se juntan las áreas:
 * «Ana Prueba · General, Fiscal»). Primero las áreas con responsable propio, en el orden de AREAS.
 */
export function pildorasCabecera(filas: readonly FilaResponsable[], max = 4): { userId: string; areas: string[] }[] {
  const orden = new Map(AREAS.map((a, i) => [a.clave, i]))
  const fuera: { userId: string; areas: string[] }[] = []
  const ordenadas = [...filas].filter((f) => f.lleva_user_id).sort((x, y) => (orden.get(x.area) ?? 9) - (orden.get(y.area) ?? 9))
  for (const f of ordenadas) {
    const ya = fuera.find((p) => p.userId === f.lleva_user_id)
    if (ya) ya.areas.push(nombreArea(f.area))
    else fuera.push({ userId: f.lleva_user_id!, areas: [nombreArea(f.area)] })
  }
  return fuera.slice(0, max)
}

/** Cuántas propuestas de Bitrix24 hay por revisar en la ficha. */
export const propuestasPendientes = (filas: readonly FilaResponsable[]): number =>
  filas.filter((f) => f.propuesta_user_id || f.propuesta_bitrix).length

/** Lo que devuelve rehacer las propuestas, en una frase (regla 8). */
export function fraseRehacer(r: { propuestas: number; sin_usuario: number; varios: number }): string {
  const partes = [`${r.propuestas} ${r.propuestas === 1 ? 'propuesta' : 'propuestas'} de Bitrix24 por revisar`]
  if (r.sin_usuario) partes.push(`${r.sin_usuario} sin usuario en Sumied`)
  if (r.varios) partes.push(`${r.varios} sin proponer porque sus empresas dicen personas distintas`)
  return partes.join(' · ') + '.'
}

/** Una fila del mapa de Bitrix24 → áreas. */
export interface CampoMapaArea { campo: string; area: AreaResponsable | null; etiqueta: string | null; estado: 'propuesto' | 'confirmado' | 'descartado' }
