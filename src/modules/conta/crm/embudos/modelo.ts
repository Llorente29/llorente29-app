// src/modules/conta/crm/embudos/modelo.ts
//
// EMB1 · La pantalla «Embudos» (maqueta «Tareas y embudos», aprobada por Julio el 23/12): una pestaña por embudo y las
// mismas piezas para todos. Cada embudo sigue teniendo su modelo (constituciones/modelo.ts, cobros/modelo.ts); aquí se
// pasan los dos a una misma tarjeta y se hacen las cuentas comunes. Núcleo puro: se prueba sin base ni navegador
// (tests/unit/modules/conta/crm/embudos/modelo.test.ts).
import { puntosDe, hechosDe, nombreDe, type Columna as ColumnaCons } from '@/modules/conta/crm/constituciones/modelo'
import { clienteDe, diaMes, euros, proximas, RECOBRO, type Columna as ColumnaCobro, type TareaDeTarjeta } from '@/modules/conta/crm/cobros/modelo'
import { plazo, type Plazo } from '@/modules/conta/crm/tareas/modelo'

export type ClaveEmbudo = 'clientes' | 'constituciones' | 'cobros'
export const EMBUDOS: readonly { clave: ClaveEmbudo; nombre: string }[] = [
  { clave: 'clientes', nombre: 'Clientes nuevos' },
  { clave: 'constituciones', nombre: 'Constituciones' },
  { clave: 'cobros', nombre: 'Impagos' },
]
export const esEmbudo = (v: unknown): v is ClaveEmbudo => EMBUDOS.some((e) => e.clave === v)

/** Un dato que pide un paso (EMB3, conta_crm_paso.exige). «obligatorio» no deja pasar sin él; «avisar» deja y lo recuerda. */
export interface Exige { campo: string; modo: 'obligatorio' | 'avisar' }
export interface PasoEmbudo { id: string; clave: string; nombre: string; orden: number; dias_max: number | null; cierre: 'ganado' | 'perdido' | null; exige?: Exige[] }
export interface PuntoTarjeta { clave: string; texto: string; hecho: boolean }
export interface TarjetaEmbudo {
  id: string; nombre: string; paso: PasoEmbudo; pasoDesde: string; dias: number; parada: boolean
  responsableId: string | null; partyId: string | null; puntos: PuntoTarjeta[]
  /** Lo que se lee debajo del nombre: en Cobros, el importe y el número de la nota. */
  importe: string | null; importeCent: number; apoyo: string | null
  /** Su próxima tarea abierta; null si no tiene ninguna; sin definir mientras no se sabe. */
  tarea?: TareaProxima | null
  /** Hay que avisar si no tiene ninguna tarea: en lo que mueve una persona, no en lo que se mueve solo. */
  pideTarea: boolean
}
export interface TareaProxima { id?: string; titulo: string; responsableId: string | null; vence: string | null; plazo: Plazo }
export interface ColumnaEmbudo { paso: PasoEmbudo; tarjetas: TarjetaEmbudo[]; total: string | null }

/** Primero los pasos vivos y al final los que cierran, cada grupo en el orden de la base. */
const cerradosAlFinal = <T extends { paso: PasoEmbudo }>(cols: readonly T[]): T[] => [...cols.filter((c) => !c.paso.cierre), ...cols.filter((c) => c.paso.cierre)]

export const tareaProxima = (t: TareaDeTarjeta | null | undefined, ahora: Date): TareaProxima | null =>
  (t ? { id: t.id, titulo: t.titulo, responsableId: t.responsable_id, vence: t.vence_at, plazo: plazo({ estado: 'pendiente', vence_at: t.vence_at }, ahora) } : null)

/** `tareas` sin definir: aún no se han leído, y la tarjeta no dice nada de ellas. */
export function deConstituciones(cols: readonly ColumnaCons[], tareas: readonly TareaDeTarjeta[] | undefined, ahora: Date): ColumnaEmbudo[] {
  const suya = tareas && proximas(tareas)
  return cerradosAlFinal(cols).map(({ paso, tarjetas }) => ({
    paso, total: null,
    tarjetas: tarjetas.map((t) => {
      const h = new Set(hechosDe(t.datos))
      return {
        id: t.id, nombre: nombreDe(t.titulo), paso, pasoDesde: t.paso_desde, dias: t.dias, parada: t.parada, responsableId: t.responsable_id, partyId: t.party_id,
        puntos: puntosDe(paso.clave).map((p) => ({ clave: p.clave, texto: p.texto, hecho: h.has(p.clave) })), importe: null, importeCent: 0, apoyo: null,
        tarea: suya && tareaProxima(suya.get(t.id), ahora), pideTarea: !paso.cierre,
      }
    }),
  }))
}

export function deCobros(cols: readonly ColumnaCobro[], ahora: Date): ColumnaEmbudo[] {
  return cerradosAlFinal(cols).map(({ paso, tarjetas, totalCent }) => ({
    paso, total: tarjetas.length ? euros(totalCent) : null,
    tarjetas: tarjetas.map((t) => {
      const carga = paso.clave === 'por_cargar' ? diaMes(t.datos.cargo_el) : null
      const motivo = (RECOBRO as readonly string[]).includes(paso.clave) ? t.datos.motivo : null
      return {
        id: t.id, nombre: clienteDe(t), paso, pasoDesde: t.paso_desde, dias: t.dias, parada: t.parada && !paso.cierre, responsableId: t.responsable_id, partyId: t.party_id, puntos: [],
        importe: euros(Math.round((t.importe ?? 0) * 100)), importeCent: Math.round((t.importe ?? 0) * 100), apoyo: [t.datos.numero, carga ? `se carga el ${carga}` : null, motivo].filter(Boolean).join(' · ') || null,
        tarea: tareaProxima(t.tarea, ahora), pideTarea: false,
      }
    }),
  }))
}

/** Lo primero que falta para salir del paso; null si está todo (o si el paso no tiene puntos). */
export const loQueFalta = (t: Pick<TarjetaEmbudo, 'puntos'>): string | null => t.puntos.find((p) => !p.hecho)?.texto ?? null

/** El paso que sigue entre los vivos y, tras el último, el que cierra ganando. Un paso cerrado no tiene siguiente. */
export function siguientePaso(pasos: readonly PasoEmbudo[], paso: PasoEmbudo): PasoEmbudo | null {
  if (paso.cierre) return null
  return [...pasos].sort((a, b) => a.orden - b.orden).find((p) => p.orden > paso.orden && p.cierre !== 'perdido') ?? null
}

/** Lo que se dice al mover: adónde va y, si avanza, cuántos puntos quedaban (avisa, no bloquea). */
export function fraseDeMover(t: Pick<TarjetaEmbudo, 'nombre' | 'paso' | 'puntos'>, a: PasoEmbudo): string {
  const sin = a.orden > t.paso.orden && a.cierre !== 'perdido' ? t.puntos.filter((p) => !p.hecho).length : 0
  return `${t.nombre} está ahora en «${a.nombre}».${sin ? ` ${sin === 1 ? 'Queda 1 punto' : `Quedan ${sin} puntos`} sin marcar en «${t.paso.nombre}».` : ''}`
}

export interface FiltroEmbudo { texto: string; persona: string; paradas: boolean }
export const SIN_FILTRO: FiltroEmbudo = { texto: '', persona: '', paradas: false }
/** El valor de «Sin responsable» en el desplegable de personas. */
export const NADIE = 'nadie'
export const filtrando = (f: FiltroEmbudo) => !!(f.texto.trim() || f.persona || f.paradas)

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function filtrar(cols: readonly ColumnaEmbudo[], f: FiltroEmbudo): ColumnaEmbudo[] {
  if (!filtrando(f)) return [...cols]
  const q = llano(f.texto.trim())
  return cols.map((c) => ({
    ...c, total: null,
    tarjetas: c.tarjetas.filter((t) => (!q || llano(`${t.nombre} ${t.apoyo ?? ''}`).includes(q)) && (!f.paradas || t.parada)
      && (!f.persona || (f.persona === NADIE ? !t.responsableId : t.responsableId === f.persona))),
  }))
}

export const todas = (cols: readonly ColumnaEmbudo[]): TarjetaEmbudo[] => cols.flatMap((c) => c.tarjetas)

export type Orden = 'urgente' | 'tiempo' | 'nombre' | 'importe'
export const ORDENES: readonly { clave: Orden; nombre: string }[] = [
  { clave: 'urgente', nombre: 'Lo más urgente' }, { clave: 'tiempo', nombre: 'Más tiempo en el paso' }, { clave: 'nombre', nombre: 'Nombre' }, { clave: 'importe', nombre: 'Mayor importe' },
]
export const esOrden = (v: unknown): v is Orden => ORDENES.some((o) => o.clave === v)

/** Lo que corre más prisa, de menos a más: tarea vencida, parada, tarea de hoy, sin ninguna tarea, y el resto. */
const prisa = (t: TarjetaEmbudo): number =>
  t.tarea?.plazo === 'vencidas' ? 0 : t.parada ? 1 : t.tarea?.plazo === 'hoy' ? 2 : t.pideTarea && t.tarea === null ? 3 : 4

/** Lo vivo en el orden elegido; lo cerrado, siempre detrás y (salvo por nombre o importe) lo último que cerró, antes. */
export function comparar(orden: Orden) {
  return (a: TarjetaEmbudo, b: TarjetaEmbudo): number => {
    const cierra = Number(!!a.paso.cierre) - Number(!!b.paso.cierre)
    const nombre = a.nombre.localeCompare(b.nombre, 'es')
    if (cierra) return cierra
    if (orden === 'nombre') return nombre
    if (orden === 'importe') return b.importeCent - a.importeCent || nombre
    if (a.paso.cierre) return a.dias - b.dias || nombre
    return (orden === 'urgente' ? prisa(a) - prisa(b) : 0) || b.dias - a.dias || nombre
  }
}
export const ordenar = (cols: readonly ColumnaEmbudo[], orden: Orden): ColumnaEmbudo[] => cols.map((c) => ({ ...c, tarjetas: [...c.tarjetas].sort(comparar(orden)) }))
export const enLista = (cols: readonly ColumnaEmbudo[], orden: Orden): TarjetaEmbudo[] => todas(cols).sort(comparar(orden))

/** Lo de cada pestaña: cuántas siguen vivas y cuántas están paradas. */
export function cuenta(cols: readonly ColumnaEmbudo[]): { vivas: number; paradas: number } {
  const vivas = todas(cols).filter((t) => !t.paso.cierre)
  return { vivas: vivas.length, paradas: vivas.filter((t) => t.parada).length }
}

const enDias = (n: number) => (n === 1 ? '1 día' : `${n} días`)
export const tiempoAqui = (t: Pick<TarjetaEmbudo, 'dias' | 'parada'>) => (t.parada ? `Parada ${enDias(t.dias)}` : t.dias ? `${enDias(t.dias)} aquí` : 'Entró hoy')
