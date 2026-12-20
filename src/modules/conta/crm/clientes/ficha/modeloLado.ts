// src/modules/conta/crm/clientes/ficha/modeloLado.ts
//
// FD6 · Lo que pinta la columna derecha de la ficha (definición §4.16), sin red ni pantalla: tareas abiertas, «Sugeridas por lo
// que pasa en la ficha» (de lo que la ficha YA calcula: estado a revisar, recibos devueltos, sin cobro, próximo cobro,
// relaciones por resolver; sin tabla nueva) y el resumen de Bitrix24. Las fechas, en Europe/Madrid (regla 4).
import { diaCorto, type ResumenCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { FilaDuplicado, FilaFuente, FilaTarea } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { periodoCorto } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'

export const estaAbierta = (t: Pick<FilaTarea, 'hecha_at' | 'estado'>) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada'

/** Las tareas abiertas, la que vence antes primero (sin fecha, al final). */
export function tareasAbiertas(tareas: readonly FilaTarea[], max = 5): FilaTarea[] {
  return tareas.filter(estaAbierta).sort((a, b) => (a.vence_at ?? '9999') < (b.vence_at ?? '9999') ? -1 : (a.vence_at ?? '9999') > (b.vence_at ?? '9999') ? 1 : a.titulo.localeCompare(b.titulo, 'es')).slice(0, max)
}

/** «20 ene» de un instante, en hora de Madrid. */
export function diaMadrid(iso: string): string {
  return diaCorto(hoyEnMadrid(new Date(iso)))
}
/** Vencida: su día (en Madrid) es anterior a hoy (en Madrid). */
export const vencida = (iso: string, ahora: Date) => hoyEnMadrid(new Date(iso)) < hoyEnMadrid(ahora)

export interface Sugerida { clave: string; titulo: string; porque: string; vence: string | null }
export interface EntradaSugeridas {
  revisarPorque: string | null | undefined
  revisar: boolean
  devueltos: number | null
  activas: number | null
  proximo: ResumenCobros['proximo']
  relaciones: number
  abiertas: readonly string[]
  hoy: string
  /** Datos reales (19/12) · Los plazos de Obligaciones (los que vencen en 4–30 días: los de 3 o menos ya son aviso). */
  plazos?: readonly Pick<FilaVence, 'form_code' | 'cadence' | 'periodo' | 'ejercicio' | 'presentacion' | 'dias' | 'estado' | 'atrasada'>[]
  /** Y los trámites abiertos sin tarea: su siguiente paso como tarea (un aviso que pasa a tarea sale de «Necesita atención»). */
  tramites?: readonly { id: string; titulo: string; paso: string | null }[]
}

const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** Hasta 3, por urgencia: lo del cobro, lo de Sumied, los plazos de Obligaciones y los trámites abiertos sin tarea. Una que ya está como tarea abierta (mismo título) no se vuelve a proponer. */
export function sugeridas(e: EntradaSugeridas): Sugerida[] {
  const r: Sugerida[] = []
  if (e.devueltos) r.push({ clave: 'devueltos', titulo: `Reclamar ${e.devueltos === 1 ? 'el recibo devuelto' : `${e.devueltos} recibos devueltos`}`, porque: 'Tiene recibos devueltos', vence: null })
  if (e.revisar) r.push({ clave: 'revisar', titulo: 'Revisar el estado del cliente', porque: e.revisarPorque?.trim() || 'Sumied lo marca por revisar', vence: null })
  if (e.activas === 0) r.push({ clave: 'sin-cobro', titulo: 'Comprobar el cobro: no tiene suscripción activa', porque: 'Sin cobro activo en GoCardless', vence: null })
  if (e.proximo && dias(e.hoy, e.proximo.fecha) >= 0 && dias(e.hoy, e.proximo.fecha) <= 7) {
    r.push({ clave: 'proximo-cobro', titulo: `Revisar el cobro del ${diaCorto(e.proximo.fecha)}`, porque: `Se cobra en ${dias(e.hoy, e.proximo.fecha)} días`, vence: e.proximo.fecha })
  }
  if (e.relaciones) r.push({ clave: 'relaciones', titulo: `Resolver ${e.relaciones === 1 ? 'una relación' : `${e.relaciones} relaciones`} con otras fichas`, porque: 'Posibles duplicados sin resolver', vence: null })
  const plazos = (e.plazos ?? []).filter((f) => (f.estado === 'pendiente' || f.estado === 'preparada') && !f.atrasada && f.presentacion && f.dias != null && f.dias > 3 && f.dias <= 30)
    .sort((a, b) => (a.presentacion ?? '').localeCompare(b.presentacion ?? ''))
  for (const f of plazos) {
    r.push({ clave: `plazo:${f.form_code}:${f.ejercicio}:${f.periodo}`, titulo: `Preparar el ${f.form_code} ${periodoCorto(f)}`, porque: `Vence el ${diaCorto(f.presentacion!.slice(0, 10))} · calendario de Obligaciones`, vence: f.presentacion!.slice(0, 10) })
  }
  for (const t of e.tramites ?? []) {
    r.push({ clave: `tramite:${t.id}`, titulo: t.titulo.slice(0, 200), // Revisión 2 (20/12): el título limpio, como la maqueta (sin «Avanzar «…»»).
      porque: `Trámite abierto${t.paso ? ` en «${t.paso}»` : ''} · sin tarea`, vence: null })
  }
  const tienen = new Set(e.abiertas.map((t) => t.trim().toLocaleLowerCase('es')))
  return r.filter((s) => !tienen.has(s.titulo.toLocaleLowerCase('es'))).slice(0, 3)
}

/** Relaciones abiertas que hay que decidir (las «relacion» ya resueltas como parentesco no cuentan). */
export const relacionesPorResolver = (d: readonly Pick<FilaDuplicado, 'clase'>[]) => d.filter((x) => x.clase === 'confirmar' || x.clase === 'revisar').length

export interface ResumenBitrix { empresa: string | null; tramites: number; negociaciones: number; hay: boolean }
/** «Empresa 412 · 6 trámites · 1 negociación»: lo vivo en Bitrix24 (las borradas allí no cuentan). */
export function resumenBitrix(fuentes: readonly Pick<FilaFuente, 'tipo' | 'externo_id' | 'borrado_externo_at'>[]): ResumenBitrix {
  const vivas = fuentes.filter((f) => !f.borrado_externo_at)
  return {
    empresa: vivas.find((f) => f.tipo === 'company')?.externo_id ?? null,
    tramites: vivas.filter((f) => /^t\d+$/.test(f.tipo)).length,
    negociaciones: vivas.filter((f) => f.tipo === 'deal').length,
    hay: vivas.length > 0,
  }
}
const pl = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
export function fraseBitrix(r: ResumenBitrix): string {
  return [r.empresa ? `Empresa ${r.empresa}` : null, pl(r.tramites, 'trámite', 'trámites'), pl(r.negociaciones, 'negociación', 'negociaciones')].filter(Boolean).join(' · ')
}

/**
 * Ficha v4 · PR 2 · Una sugerida nunca repite un aviso de «Necesita atención» (regla (a)): reclamar lo devuelto ya es el
 * aviso de la deuda o del recibo devuelto, y resolver relaciones, el de la ficha duplicada. Como mucho, tres.
 */
export function sinRepetirAvisos(sug: readonly Sugerida[], avisos: ReadonlySet<string>): Sugerida[] {
  // D3 (19/12) · `avisos` lleva el avisoId y la LLAVE viva de cada fila de atención (x.llave). Un trámite que ya está en
  // «Necesita atención» (llave «tramite:<id>», la misma clave que su sugerida) no se propone otra vez: la propia clave tapa.
  const tapa: Record<string, string[]> = { devueltos: ['deuda', 'devuelto'], relaciones: ['duplicado'] }
  const tapada = (s: Sugerida) => avisos.has(s.clave) || (tapa[s.clave] ?? []).some((a) => avisos.has(a))
  return sug.filter((s) => !tapada(s)).slice(0, 3)
}
