// src/modules/conta/recorrido/recorrido.ts
//
// REC1 · Lo que dice «Qué falta por llegar»: los números de cada paso, cada entrada y cada cliente. Puro. Lo que no se comprueba nunca sale como cero.
import { porqueDelAdjunto, porqueDelCorreo } from '@/modules/conta/automatizacion/porQueFalta'
import type { ClienteRecorrido, DocRecorrido, Falta, GrupoDoc, Paso, Recorrido } from '@/modules/conta/services/recorridoService'

export const PASOS: readonly { paso: Paso; titulo: string; corto: string }[] = [
  { paso: 1, titulo: 'Recibido y no está en Sumied', corto: 'No está en Sumied' },
  { paso: 2, titulo: 'En Sumied, sin validar', corto: 'Sin validar' },
  { paso: 3, titulo: 'Validado y no está en Cegid', corto: 'No está en Cegid' },
]
export const FUENTES: readonly { id: string; nombre: string; /** Solo sale si se usa. */ siHay?: true }[] = [
  { id: 'correo', nombre: 'Correo del despacho' }, { id: 'whatsapp', nombre: 'WhatsApp' }, { id: 'drive', nombre: 'Carpetas de Drive' }, { id: 'facturas', nombre: 'Correo de facturas' },
  { id: 'portal', nombre: 'Portal del cliente' }, { id: 'a_mano', nombre: 'Subido a mano' }, { id: 'pedidas', nombre: 'Respuestas a «pedir la factura»' }, { id: 'renta', nombre: 'Enlace de Renta' },
  { id: 'notificaciones', nombre: 'Notificaciones oficiales' }, { id: 'nominas', nombre: 'Correo de nóminas' }, { id: 'sumied', nombre: 'Hechas en Sumied' },
  { id: 'bitrix', nombre: 'Chats de Bitrix', siHay: true }, { id: 'personales', nombre: 'Buzones personales', siHay: true },
]
export const nombreFuente = (id: string) => FUENTES.find((f) => f.id === id)?.nombre ?? id

/** faltan: cuántos · sin: por qué no se comprueba (del todo) · al dia: comprobado y nada · no_toca: ese paso no es suyo. */
export type Celda = { faltan: number; curso: number; /** En su carpeta de Drive, que Sumied no lee. */ guardados: number; sin: string | null; noToca?: boolean }
/** REC2 · La regla de Julio (02/01): si está activo y paga cuota, tiene carpeta, Sumied y Cegid. El resto se va filtrando. */
export type Grupo = 'activos' | 'resto' | 'filtrados'
export const GRUPOS: readonly { id: Grupo; nombre: string }[] = [{ id: 'activos', nombre: 'Activos con cuota' }, { id: 'resto', nombre: 'El resto' }, { id: 'filtrados', nombre: 'Ya filtrados' }]
/** Lo que no tiene dueño va con los activos: puede ser de cualquiera de ellos, y nadie lo buscaría en el resto. */
export const grupoDelCliente = (c: ClienteRecorrido): Grupo => (c.falta || c.clave === 'sin' ? 'activos' : c.filtrado ? 'filtrados' : 'resto')
const LE_FALTA: Record<Falta, string> = { empresa: 'empresa en Sumied', carpeta: 'carpeta en lectura', cegid: 'Cegid' }
export const leFalta = (c: ClienteRecorrido): string | null => (c.falta?.length ? `Le falta: ${c.falta.map((x) => LE_FALTA[x] ?? x).join(', ')}` : null)
/** Cuántos activos hay, a cuántos les falta algo, y qué. */
export function regla(r: Recorrido): { activos: number; incompletos: number; por: Record<Falta, number> } {
  const a = r.clientes.filter((c) => c.falta)
  const n = (f: Falta) => a.filter((c) => c.falta!.includes(f)).length
  return { activos: a.length, incompletos: a.filter((c) => c.falta!.length).length, por: { empresa: n('empresa'), carpeta: n('carpeta'), cegid: n('cegid') } }
}

export type Filtro = { grupo?: Grupo; soloIncompletos?: boolean; paso: Paso | null; fuente: string | null; busca: string }
export interface FilaCliente { cliente: ClienteRecorrido; celdas: [Celda, Celda, Celda]; faltan: number }

const suma = (c: ClienteRecorrido, paso: Paso | null, fuente: string | null, grupo: GrupoDoc) =>
  c.docs.reduce((s, [p, f, g, n]) => s + (g === grupo && (paso === null || p === paso) && (fuente === null || f === fuente) ? n : 0), 0)

const SIN_CONTABILIDAD = 'No lleva la contabilidad en Sumied: lo que manda se guarda en su carpeta de Drive, y su carpeta no se lee.'
const EN_OTRA_CUENTA = 'Su contabilidad está en otra cuenta de Sumied. Ábrela allí para ver lo suyo.'

/** Por qué no se comprueba un paso de un cliente (o una sola entrada), o null si se comprueba. En el paso 1, lo que dice la base de cada empresa es su carpeta de Drive:
 *  no vale para las demás entradas, que tienen su propio porqué (`r.fuentes`). */
export function porqueNo(r: Pick<Recorrido, 'fuentes'>, c: ClienteRecorrido, paso: Paso, fuente: string | null): string | null {
  if (c.contabilidad === 'otra_cuenta') return EN_OTRA_CUENTA
  if (c.contabilidad === 'ninguna') return paso === 1 ? SIN_CONTABILIDAD : null
  const suyo = c.sin[String(paso) as '1' | '2' | '3'] ?? null
  if (paso !== 1 || fuente === null) return suyo
  return r.fuentes[fuente] ?? (fuente === 'drive' ? suyo : null)
}
/** Las entradas que no se comprueban para nadie: mientras haya alguna, ningún cliente está «Al día» en lo recibido. */
export const sinMirar = (r: Pick<Recorrido, 'fuentes'>) => entradas({ ...r, clientes: [], leido_at: '', sueltos: 0 }).filter((f) => f.sin)

export function celda(r: Pick<Recorrido, 'fuentes'>, c: ClienteRecorrido, paso: Paso, fuente: string | null): Celda {
  const faltan = suma(c, paso, fuente, 'falta')
  const noToca = paso > 1 && (c.contabilidad === 'ninguna' || c.contabilidad === 'nadie') && !faltan
  return { faltan, curso: suma(c, paso, fuente, 'curso'), guardados: suma(c, paso, fuente, 'guardado'), sin: noToca ? null : porqueNo(r, c, paso, fuente), ...(noToca ? { noToca } : {}) }
}

const llano = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Las filas: primero quien más tiene parado; ninguna se esconde si no se ha filtrado. */
export function filasDe(r: Recorrido, f: Filtro): FilaCliente[] {
  const b = llano(f.busca.trim())
  return r.clientes
    .map((cliente): FilaCliente => ({ cliente, celdas: [celda(r, cliente, 1, f.fuente), celda(r, cliente, 2, f.fuente), celda(r, cliente, 3, f.fuente)], faltan: suma(cliente, f.paso, f.fuente, 'falta') }))
    .filter(({ cliente, celdas }) => (!f.grupo || grupoDelCliente(cliente) === f.grupo) && (!f.soloIncompletos || !!cliente.falta?.length) && (!b || llano(`${cliente.nombre} ${cliente.nif ?? ''}`).includes(b))
      && (f.fuente === null || celdas.some((x) => x.faltan || x.curso || x.guardados))
      && (f.paso === null || celdas[f.paso - 1].faltan > 0 || celdas[f.paso - 1].curso > 0 || (f.fuente === null && !!celdas[f.paso - 1].sin)))
    .sort((x, y) => Number(y.cliente.clave === 'sin' && y.faltan > 0) - Number(x.cliente.clave === 'sin' && x.faltan > 0) || y.faltan - x.faltan || y.celdas[0].guardados - x.celdas[0].guardados || x.cliente.nombre.localeCompare(y.cliente.nombre, 'es'))
}

/** El número de arriba de un paso, y cuántos clientes no se comprueban en él. */
export function totalDelPaso(r: Recorrido, paso: Paso, fuente: string | null): { faltan: number; curso: number; sin: number } {
  return r.clientes.reduce((t, c) => {
    const x = celda(r, c, paso, fuente)
    return { faltan: t.faltan + x.faltan, curso: t.curso + x.curso, sin: t.sin + (x.sin ? 1 : 0) }
  }, { faltan: 0, curso: 0, sin: 0 })
}

/** Las entradas, con lo que tienen parado. `sin`: no se comprueba (o no del todo), y por qué. */
export function entradas(r: Recorrido): { id: string; nombre: string; faltan: number; curso: number; sin: string | null }[] {
  const conocidas = new Set(FUENTES.map((f) => f.id))
  const otras = [...new Set(r.clientes.flatMap((c) => c.docs.map((d) => d[1])))].filter((id) => !conocidas.has(id)).map((id) => ({ id, nombre: id }))
  return [...FUENTES, ...otras]
    .map((f) => ({ id: f.id, nombre: f.nombre, siHay: 'siHay' in f && f.siHay, faltan: r.clientes.reduce((s, c) => s + suma(c, null, f.id, 'falta'), 0), curso: r.clientes.reduce((s, c) => s + suma(c, null, f.id, 'curso'), 0), sin: r.fuentes[f.id] ?? null }))
    .filter((f) => !f.siHay || f.sin || f.faltan || f.curso)
    .map(({ id, nombre, faltan, curso, sin }) => ({ id, nombre, faltan, curso, sin }))
}

/** El porqué de un documento, en una frase. Los del correo vienen en clave, con las mismas frases que en Automatización. */
export function porqueDe(d: Pick<DocRecorrido, 'motivo' | 'grupo'>): string {
  const m = d.motivo ?? ''
  if (m.startsWith('adjunto:')) { const t = porqueDelAdjunto(m.slice(8)); return `${t[0].toUpperCase()}${t.slice(1)}.` }
  if (m.startsWith('correo:')) return d.grupo === 'curso' ? 'Se está copiando a su carpeta.' : porqueDelCorreo({ motivo: m.slice(7) || null })
  return m || 'Sin motivo apuntado.'
}

/** Una dirección de fuera solo se abre si es https: la de la bandeja viene escrita en un correo. */
export const enlaceSeguro = (x: string | null) => (x && /^https:\/\//i.test(x) ? x : null)

/** Cuántos documentos de un paso y un grupo no caben en la lista. Con cortes se dice: nada se calla. */
export function noCaben(docs: readonly DocRecorrido[]): number {
  return docs.length ? Math.max(0, docs[0].total - docs.length) : 0
}
