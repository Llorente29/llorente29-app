// src/modules/conta/crm/clientes/ficha/modeloTramites.ts
//
// FD11 · Sección «Trámites» (definición §4.10), SOLO LECTURA. Los trámites del cliente son sus fichas de proceso copiadas de
// Bitrix24 (`conta_crm_registro.externo_id` = «t1032:123», FD6 las cuenta con /^t\d+$/ sobre `conta_crm_fuente.tipo`). Sin red
// ni pantalla: aquí solo se reconoce, se cuenta y se ordena. Lo que Bitrix no trae NO se inventa (regla 5): si el embudo no
// tiene límite de días por paso no se dice «parado»; si la ficha no tiene responsable, la pantalla lo dice. Fechas en Europe/Madrid (regla 4).
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { nombreDeTipo, type FilaRegistro } from '@/modules/conta/crm/clientes/ficha/modelo'

/** Un paso de un embudo (`conta_crm_paso`: nombre, orden, dias_max, cierre). */
export interface PasoEmbudo { id: string; embudo_id: string; nombre: string; orden: number; dias_max: number | null; cierre: 'ganado' | 'perdido' | null; archivado_at?: string | null }
/** Lo que `conta_crm_registro` trae además de lo que ya lee la ficha. */
export interface ExtraRegistro { id: string; embudo_id: string | null; paso_id: string | null; responsable_id: string | null }

export type EstadoTramite = 'abierto' | 'hecho' | 'perdido'
export interface Tramite {
  id: string
  /** «t1032» · tipo de proceso de Bitrix24. */
  tipo: string
  externoId: string
  titulo: string
  /** Nombre del embudo; si no lo hay, el nombre del tipo («Renta»). */
  embudo: string
  estado: EstadoTramite
  paso: string | null
  /** 1-based; null si el paso no está en el embudo leído. */
  pasoNum: number | null
  pasosTotal: number | null
  /** 0..1; null si no se puede calcular. */
  progreso: number | null
  desde: string | null
  /** Días en el paso actual (Madrid); solo para abiertos. */
  dias: number | null
  /** Parado: abierto y con más días que `dias_max` del paso. Sin `dias_max`, null (no se sabe). */
  parado: boolean | null
  diasMax: number | null
  responsableId: string | null
  url: string | null
  importe: number | null
  creado: string | null
  pasos: { nombre: string; num: number; actual: boolean; hecho: boolean; cierre: 'ganado' | 'perdido' | null; archivado: boolean }[]
}

const RE_TRAMITE = /^(t\d+):(.+)$/
/** ¿Es la ficha de un proceso de Bitrix24 («t1032:123») o un trámite propio de Sumied (BTAR)? */
export const esTramite = (r: Pick<FilaRegistro, 'externo_id' | 'objeto'>) => (r.externo_id ? RE_TRAMITE.test(r.externo_id) : r.objeto?.clave === 'tramite')

/** Días enteros entre dos instantes, contando por día de Madrid (regla 4). */
export function diasEntre(desde: string, hasta: Date): number {
  const a = new Date(hoyEnMadrid(new Date(desde))).getTime()
  const b = new Date(hoyEnMadrid(hasta)).getTime()
  return Math.max(0, Math.round((b - a) / 86_400_000))
}

/**
 * `movido` (V1, 19/12): el MOVED_TIME de la copia cruda de Bitrix24 por id de registro. Un trámite importado lleva parado
 * desde que se movió en Bitrix24, no desde que llegó la copia: la misma vara que conta_crm_hoy_fichas
 * (coalesce(MOVED_TIME, paso_desde), 20261213T0645_crm12_hoy.sql).
 */
export function tramitesDe(registros: readonly FilaRegistro[], extra: readonly ExtraRegistro[], pasos: readonly PasoEmbudo[], ahora: Date,
  movido: ReadonlyMap<string, string> = new Map()): Tramite[] {
  const ex = new Map(extra.map((e) => [e.id, e]))
  const porEmbudo = new Map<string, PasoEmbudo[]>()
  for (const p of pasos) porEmbudo.set(p.embudo_id, [...(porEmbudo.get(p.embudo_id) ?? []), p])
  for (const l of porEmbudo.values()) l.sort((a, b) => a.orden - b.orden)

  return registros.filter(esTramite).map((r) => {
    const [, tipo, externoId] = RE_TRAMITE.exec(r.externo_id ?? '') ?? ['', 'tramite', '']
    const e = ex.get(r.id)
    // Los pasos archivados del embudo no cuentan en la barra, salvo el paso en que está el trámite (se enseña marcado).
    const lista = ((e?.embudo_id && porEmbudo.get(e.embudo_id)) || []).filter((p) => !p.archivado_at || p.id === e?.paso_id)
    const idx = e?.paso_id ? lista.findIndex((p) => p.id === e.paso_id) : -1
    const actual = idx >= 0 ? lista[idx] : null
    const cierre = actual?.cierre ?? r.paso?.cierre ?? null
    const estado: EstadoTramite = r.archivado_at ? 'hecho' : cierre === 'ganado' ? 'hecho' : cierre === 'perdido' ? 'perdido' : 'abierto'
    const total = lista.length || null
    const num = actual ? idx + 1 : null
    const diasMax = actual?.dias_max ?? null
    const desde = movido.get(r.id) || r.paso_desde
    const dias = estado === 'abierto' && desde ? diasEntre(desde, ahora) : null
    return {
      id: r.id, tipo, externoId,
      titulo: r.titulo?.trim() || 'Sin título',
      embudo: r.embudo?.nombre?.trim() || nombreDeTipo(tipo),
      estado,
      paso: actual?.nombre ?? r.paso?.nombre ?? null,
      pasoNum: num, pasosTotal: total,
      progreso: num && total ? (estado === 'hecho' ? 1 : (num - 1) / Math.max(1, total - 1)) : null,
      desde, dias,
      parado: dias != null && diasMax != null ? dias > diasMax : null,
      diasMax,
      responsableId: e?.responsable_id ?? null,
      url: r.externo_url, importe: r.importe == null || r.importe === '' ? null : Number(r.importe), creado: r.creado_at,
      pasos: lista.map((p, i) => ({ nombre: p.nombre, num: i + 1, actual: i === idx, hecho: idx >= 0 && i < idx, cierre: p.cierre, archivado: !!p.archivado_at })),
    }
  }).sort(ordenTramites)
}

/** Abiertos primero (los parados antes), luego por fecha de entrada en el paso, el más reciente antes. */
export function ordenTramites(a: Tramite, b: Tramite): number {
  const rango = (t: Tramite) => (t.estado === 'abierto' ? (t.parado ? 0 : 1) : 2)
  return rango(a) - rango(b) || (b.desde ?? '').localeCompare(a.desde ?? '') || a.id.localeCompare(b.id)
}

export type FiltroTramite = 'abiertos' | 'hechos' | 'todos'
export function contarTramites(ts: readonly Tramite[]) {
  const abiertos = ts.filter((t) => t.estado === 'abierto').length
  const parados = ts.filter((t) => t.parado).length
  return { abiertos, hechos: ts.length - abiertos, parados, todos: ts.length }
}
export function filtrarTramites(ts: readonly Tramite[], f: FiltroTramite): Tramite[] {
  return f === 'todos' ? [...ts] : ts.filter((t) => (f === 'abiertos') === (t.estado === 'abierto'))
}
/** «2 abiertos · 3 hechos, 1 de ellos en 2026»: los hechos del año en curso (Madrid) por su última fecha de paso. */
export function fraseTramites(ts: readonly Tramite[], ahora: Date): string | null {
  if (!ts.length) return null
  const anio = hoyEnMadrid(ahora).slice(0, 4)
  const c = contarTramites(ts)
  const hechosAnio = ts.filter((t) => t.estado !== 'abierto' && t.desde && hoyEnMadrid(new Date(t.desde)).startsWith(anio)).length
  const a = `${c.abiertos} ${c.abiertos === 1 ? 'abierto' : 'abiertos'}`
  if (!c.hechos) return a
  const h = `${c.hechos} ${c.hechos === 1 ? 'hecho' : 'hechos'}`
  const de = hechosAnio === 0 ? `ninguno en ${anio}` : c.hechos === 1 ? `en ${anio}` : hechosAnio === c.hechos ? `todos en ${anio}` : `${hechosAnio} de ellos en ${anio}`
  return `${a} · ${h}, ${de}`
}
/** «Paso 2 de 8 · Preparar modelo»; si el embudo no se ha podido leer, solo el nombre del paso. */
export function lineaPaso(t: Pick<Tramite, 'paso' | 'pasoNum' | 'pasosTotal'>): string {
  if (!t.paso) return 'Sin paso en Bitrix24'
  return t.pasoNum && t.pasosTotal ? `Paso ${t.pasoNum} de ${t.pasosTotal} · ${t.paso}` : t.paso
}
/** «parado desde 14 ene 2026» solo si el paso tiene límite de días y se ha pasado; si no tiene límite, no se afirma nada. */
export function lineaParado(t: Pick<Tramite, 'parado' | 'dias' | 'diasMax' | 'estado'>): string | null {
  if (t.estado !== 'abierto' || t.dias == null) return null
  if (t.parado) return `Parado: ${t.dias} días en este paso (límite ${t.diasMax})`
  return t.diasMax == null ? `${t.dias} ${t.dias === 1 ? 'día' : 'días'} en este paso · sin límite definido` : `${t.dias} de ${t.diasMax} días en este paso`
}
