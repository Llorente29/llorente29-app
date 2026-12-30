// src/modules/conta/prevenir/subvenciones.ts
//
// SUB2 · Las convocatorias abiertas del Sistema Nacional de Publicidad de Subvenciones (BDNS) y a qué clientes encajan: los tipos de lo que
// devuelve la base (20261231T0020_ygm108_sub1_subvenciones) y lo que decide la pantalla. No lee nada.
import { diasHasta, fecha } from '@/modules/conta/certificados/modelo'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'
import { llano } from './comprobaciones'

export type Decision = 'interesa' | 'apartada' | null
export interface Convocatoria {
  numero: string; titulo: string; organo: string | null; administracion: string | null; situacion: 'abierta' | 'proxima' | 'sin_fecha'; recibida_el: string | null
  inicio: string | null; fin: string | null; texto_inicio: string | null; texto_fin: string | null; presupuesto: number | null; tipo: string | null
  finalidad: string | null; instrumentos: string[] | null; regiones: string[] | null; sectores: string[] | null; bases_url: string | null; sede_url: string | null
  decision: Decision; nota: string | null
}
export interface FilaDespacho extends Convocatoria { encajan: number; mirar: number; interesa_a: number }
export interface FilaDeCliente extends Convocatoria { dudas: string[] }
export type Fila = Convocatoria & Partial<Pick<FilaDespacho, 'encajan' | 'mirar' | 'interesa_a'>> & Partial<Pick<FilaDeCliente, 'dudas'>>
export interface SinDato { party_id: string; cliente: string }
export interface Lista { leida_at: string | null; por_leer: number; vivas: number; clientes: number; sin_cp: SinDato[]; sin_actividad: SinDato[]; filas: FilaDespacho[] }
export interface ClienteDe { party_id: string; cliente: string; nif: string | null; dudas: string[]; decision: Decision; nota: string | null; avisos: string[] }

export const DUDAS: Record<string, string> = {
  para_quien: 'la convocatoria no dice claro para quién es', codigo_postal: 'falta el código postal del cliente', territorio: 'no está claro si vale para su zona',
  municipio: 'es de un ayuntamiento: mira si pide estar en ese municipio', actividad: 'falta la actividad del cliente',
}
export const AVISOS: Record<string, string> = {
  modelos: 'Tiene modelos sin constar como presentados: para pedirla hay que estar al corriente.',
  deuda: 'Tiene un apremio o un embargo abierto: para pedirla hay que estar al corriente.',
}
export const enDuda = (d: readonly string[]): string => d.map((x) => DUDAS[x] ?? x).join(' · ')

export function plazo(c: Pick<Convocatoria, 'situacion' | 'inicio' | 'fin' | 'texto_inicio' | 'texto_fin'>, ahora: Date): { texto: string; detalle: string; prisa: 'falta' | 'duda' | 'normal' | 'nada' } {
  if (c.situacion === 'proxima') return { texto: `Abre el ${fecha(c.inicio)}`, detalle: c.fin ? `hasta el ${fecha(c.fin)}` : c.texto_fin ?? '', prisa: 'normal' }
  if (!c.fin) return { texto: 'Mira el plazo', detalle: c.texto_fin ?? c.texto_inicio ?? 'la convocatoria no lo dice', prisa: 'nada' }
  const q = diasHasta(c.fin, ahora)
  return { texto: q < 0 ? 'Cerrada' : q === 0 ? 'Acaba hoy' : q === 1 ? 'Acaba mañana' : `Quedan ${q} días`, detalle: `hasta el ${fecha(c.fin)}`, prisa: q < 0 ? 'nada' : q <= 5 ? 'falta' : q <= 15 ? 'duda' : 'normal' }
}

export type Pestana = 'abiertas' | 'proximas' | 'interesan' | 'apartadas'
const interesa = (f: Fila) => f.decision === 'interesa' || !!f.interesa_a
/** Toda convocatoria está en una de las tres; «Interesan» es un repaso de las que alguien ha marcado. */
export const enPestana = (f: Fila, p: Pestana): boolean =>
  p === 'apartadas' ? f.decision === 'apartada' : f.decision !== 'apartada' && (p === 'interesan' ? interesa(f) : p === 'proximas' ? f.situacion === 'proxima' : f.situacion !== 'proxima')
export const pestanaDe = (v: string | null): Pestana => (['proximas', 'interesan', 'apartadas'].includes(v ?? '') ? v as Pestana : 'abiertas')
export function pestanas(filas: readonly Fila[]): PestanaEstado[] {
  const n = (p: Pestana) => filas.filter((f) => enPestana(f, p)).length
  return [{ id: 'abiertas', etiqueta: 'Abiertas', n: n('abiertas'), siempre: true }, { id: 'proximas', etiqueta: 'Abren pronto', n: n('proximas'), siempre: true },
    { id: 'interesan', etiqueta: 'Interesan', n: n('interesan'), siempre: true }, { id: 'apartadas', etiqueta: 'Apartadas', n: n('apartadas'), siempre: true }]
}

/** Por el día en que acaban; las que no lo dicen, al final. */
export function salen(filas: readonly Fila[], p: Pestana, texto: string): Fila[] {
  const palabras = llano(texto).split(/\s+/).filter(Boolean)
  const dia = (f: Fila) => (p === 'proximas' ? f.inicio : f.fin) ?? '9999'
  return filas.filter((f) => enPestana(f, p) && palabras.every((w) => llano([f.titulo, f.organo, f.administracion, f.finalidad, f.numero, ...(f.sectores ?? []), ...(f.regiones ?? [])].filter(Boolean).join(' ')).includes(w)))
    .sort((a, b) => dia(a).localeCompare(dia(b)) || (b.encajan ?? 0) - (a.encajan ?? 0) || a.numero.localeCompare(b.numero))
}

/** «12 encajan · 3 por mirar». En la vista de un cliente, si encaja o qué hay que mirar. */
export function paraCuantos(f: Fila): { texto: string; detalle: string } {
  if (f.dudas) return f.dudas.length ? { texto: 'Hay que mirarlo', detalle: enDuda(f.dudas) } : { texto: 'Encaja', detalle: 'por su zona, su actividad y para quién es' }
  const e = f.encajan ?? 0, m = f.mirar ?? 0
  return { texto: e === 0 ? 'Ninguno seguro' : e === 1 ? '1 cliente' : `${e.toLocaleString('es-ES')} clientes`, detalle: m ? `y ${m.toLocaleString('es-ES')} por mirar` : '' }
}

/** La ficha de la convocatoria en el portal oficial. */
export const enlaceOficial = (numero: string): string => `https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/${encodeURIComponent(numero)}`
export const enlaceSeguro = (u: string | null): string | null => (u && /^https?:\/\/[^\s]+$/i.test(u) ? u : null)
