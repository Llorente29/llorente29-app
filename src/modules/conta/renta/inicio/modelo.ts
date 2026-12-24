// src/modules/conta/renta/inicio/modelo.ts
//
// REN5 · El inicio de Renta: en qué momento de la campaña estamos, qué toca ahora, cómo se reparte el trabajo y qué ha salido. Todo se calcula
// de lo que ya lee la mesa, sin red ni pantalla (tests/unit/modules/conta/renta/inicio.test.ts).
import type { ColumnaEmbudo, TarjetaEmbudo } from '@/modules/conta/crm/embudos/modelo'
import { comparar } from '@/modules/conta/crm/embudos/modelo'
import type { Candidato, RentaMesa } from '@/modules/conta/renta/mesa/modelo'

// ── La campaña ──
export interface FechasCampania { empieza: string; domiciliar: string; acaba: string }
/** Calendario del contribuyente de 2027 de la Agencia Tributaria (anunciado el 16/12/2026). Un ejercicio sin sus fechas aquí no enseña ninguna. */
export const FECHAS: Readonly<Record<number, FechasCampania>> = { 2026: { empieza: '2027-04-06', domiciliar: '2027-06-25', acaba: '2027-06-30' } }

const DIA = 86_400_000
export const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / DIA)
const enDias = (n: number) => (n === 1 ? '1 día' : `${n.toLocaleString('es-ES')} días`)

export type Momento = 'antes' | 'campania' | 'despues' | 'sin_fechas'
export interface Campania { momento: Momento; cifra: string | null; frase: string; hitos: { nombre: string; dia: string; pasado: boolean }[] }
/** `hoy`: AAAA-MM-DD en Madrid. */
export function campania(ejercicio: number, hoy: string): Campania {
  const f = FECHAS[ejercicio]
  if (!f) return { momento: 'sin_fechas', cifra: null, frase: hoy > `${ejercicio + 1}-06-30` ? 'Esta campaña ya acabó.' : 'Hacienda aún no ha dado las fechas de esta campaña.', hitos: [] }
  const hitos = [
    { nombre: 'Empieza', dia: f.empieza }, { nombre: 'Último día para domiciliar', dia: f.domiciliar }, { nombre: 'Acaba', dia: f.acaba },
  ].map((h) => ({ ...h, pasado: h.dia < hoy }))
  if (hoy < f.empieza) return { momento: 'antes', cifra: enDias(diasEntre(hoy, f.empieza)), frase: 'para que empiece la campaña', hitos }
  if (hoy <= f.acaba) { const n = diasEntre(hoy, f.acaba); return { momento: 'campania', cifra: n ? enDias(n) : 'Hoy', frase: n ? 'para que acabe la campaña' : 'acaba la campaña', hitos } }
  return { momento: 'despues', cifra: null, frase: 'La campaña ya ha acabado.', hitos }
}

// ── Qué toca ──
export type ClaveToca = 'abrir' | 'tareas' | 'paradas' | 'repartir' | 'presentar' | 'aprobar' | 'preparar' | 'por_pedir'
export interface Toca {
  clave: ClaveToca; n: number; titulo: string; porque: string; boton: string
  /** Lo que se le pide a la mesa en la dirección. */
  ver: Record<string, string>; urgente: boolean; quienes: { id: string; nombre: string }[]
}
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** Los clientes a los que se les suele hacer la renta y aún no la tienen abierta. */
export const sinAbrir = (cs: readonly Candidato[]) => cs.filter((c) => !c.abierta && c.activo && (c.el_ano_antes || c.solo_renta || c.renta_erp10))

/** Lo que hay que hacer, lo más urgente primero. Solo sale lo que tiene algo: el camino de arriba ya enseña todos los pasos con su cifra. */
export function loQueToca(cols: readonly ColumnaEmbudo[], candidatos: readonly Candidato[]): Toca[] {
  const vivas = cols.flatMap((c) => c.tarjetas).filter((t) => !t.paso.cierre).sort(comparar('urgente'))
  const pon = (clave: ClaveToca, ts: readonly TarjetaEmbudo[], uno: string, varios: string, porque: string, boton: string, ver: Record<string, string>, urgente = false): Toca[] =>
    (ts.length ? [{ clave, n: ts.length, titulo: plural(ts.length, uno, varios), porque, boton, ver, urgente, quienes: ts.slice(0, 3).map((t) => ({ id: t.id, nombre: t.nombre })) }] : [])
  const en = (clave: string) => vivas.filter((t) => t.paso.clave === clave)
  const faltan = sinAbrir(candidatos)
  return [
    ...pon('tareas', vivas.filter((t) => t.tarea?.plazo === 'vencidas' || t.tarea?.plazo === 'hoy'), 'renta con tarea para hoy', 'rentas con tarea para hoy', 'Tienen una tarea vencida o que vence hoy.', 'Ver', { tareas: '1' }, true),
    ...pon('paradas', vivas.filter((t) => t.parada), 'renta parada', 'rentas paradas', 'Llevan en su paso más días de lo normal.', 'Ver', { paradas: '1' }, true),
    ...pon('presentar', en('presentar'), 'lista para presentar', 'listas para presentar', 'El cliente ya ha dado el visto bueno.', 'Presentar', { paso: 'presentar' }),
    ...pon('repartir', vivas.filter((t) => !t.responsableId), 'renta sin responsable', 'rentas sin responsable', 'Nadie las lleva todavía.', 'Repartir', { persona: 'nadie' }),
    ...pon('aprobar', en('aprobar'), 'esperando al cliente', 'esperando al cliente', 'Hechas, falta que el cliente las apruebe.', 'Ver', { paso: 'aprobar' }),
    ...pon('preparar', en('preparar'), 'renta por hacer', 'rentas por hacer', 'Ya están los papeles.', 'Seguir', { paso: 'preparar' }),
    ...pon('por_pedir', en('por_pedir'), 'renta sin pedir los papeles', 'rentas sin pedir los papeles', 'Es el primer paso de cada renta.', 'Pedir', { paso: 'por_pedir' }),
    ...(faltan.length ? [{ clave: 'abrir' as const, n: faltan.length, titulo: plural(faltan.length, 'cliente sin renta abierta', 'clientes sin renta abierta'), porque: 'Se la hicisteis el año pasado, o están marcados para hacerla.', boton: 'Abrir rentas', ver: { abrir: '1' }, urgente: false, quienes: [] }] : []),
  ]
}

// ── El reparto ──
export interface Carga { userId: string | null; vivas: number; paradas: number; presentadas: number }
/** Quien más tiene por hacer, primero; lo que no lleva nadie, al final. */
export function reparto(cols: readonly ColumnaEmbudo[]): Carga[] {
  const m = new Map<string | null, Carga>()
  for (const t of cols.flatMap((c) => c.tarjetas)) {
    const c = m.get(t.responsableId) ?? { userId: t.responsableId, vivas: 0, paradas: 0, presentadas: 0 }
    if (t.paso.cierre) c.presentadas++
    else { c.vivas++; if (t.parada) c.paradas++ }
    m.set(t.responsableId, c)
  }
  return [...m.values()].sort((a, b) => Number(!a.userId) - Number(!b.userId) || b.vivas - a.vivas || b.presentadas - a.presentadas)
}

// ── Lo presentado ──
export interface Presentado { n: number; devolver: { n: number; cents: number }; ingresar: { n: number; cents: number } }
/** Solo lo ya presentado: las pre-rentas son aproximadas y no se suman. */
export function loPresentado(rentas: readonly Pick<RentaMesa, 'estado' | 'resultado_cents'>[]): Presentado {
  const p = rentas.filter((r) => r.estado === 'presentada' || r.estado === 'rectificada')
  const suma = (xs: typeof p) => ({ n: xs.length, cents: xs.reduce((s, r) => s + Math.abs(r.resultado_cents ?? 0), 0) })
  return { n: p.length, devolver: suma(p.filter((r) => (r.resultado_cents ?? 0) < 0)), ingresar: suma(p.filter((r) => (r.resultado_cents ?? 0) > 0)) }
}
/** Con decimales solo si no llega al 10 % y no es cero: 3 de 400 no es «0 %» ni «1 %». */
export const porCiento = (n: number, total: number) => { const x = total ? (n / total) * 100 : 0; return `${x.toLocaleString('es-ES', { maximumFractionDigits: x > 0 && x < 10 ? 1 : 0 })} %` }
