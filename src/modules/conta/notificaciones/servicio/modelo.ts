// src/modules/conta/notificaciones/servicio/modelo.ts
//
// NOT5 · Lo que dicen las dos hojas que se le dan a un cliente: el informe del año (qué cartas tuvo y qué se hizo) y la radiografía (cómo está hoy
// si le llega una inspección). Solo dicen lo que consta en Sumied: si una carta se quedó sin contestar, el titular no presume.
import { diaMadrid, fecha } from '@/modules/conta/certificados/modelo'
import { comprobacion, COMPROBACIONES, cuanto, estadoDe, faltan, graves, GRUPOS, type Grupo, type Simulacro } from '@/modules/conta/prevenir/comprobaciones'
import { alasSeis, type Cuota } from '../comprobar/modelo'
import type { Notificacion } from '../modelo'

const plural = (n: number, una: string, varias: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? una : varias}`
const enMadrid = (iso: string) => diaMadrid(new Date(iso))
const anioDe = (iso: string) => Number(enMadrid(iso).slice(0, 4))
const dias = (desde: string, hasta: string) => Math.round((Date.parse(alasSeis(hasta)) - Date.parse(alasSeis(desde))) / 86_400_000)
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

type Carta = Pick<Notificacion, 'id' | 'party_id' | 'cliente' | 'organismo' | 'asunto' | 'puesta_at' | 'estado' | 'plazo_hasta' | 'contestada_at'>
export interface Hito { id: string; mes: string; asunto: string; texto: string }
export interface Informe {
  anio: number; cartas: number; contestadas: number; pendientes: number; sinRespuesta: number
  /** Contestadas después de su plazo, archivadas con un plazo puesto o caducadas sin abrir: con una sola, no se dice que no se pasó ninguna. */
  dudosas: { id: string; asunto: string; porque: string }[]
  titular: string; resumen: string; hitos: Hito[]
}

export const aniosCon = (filas: readonly Carta[], hoy: string): number[] =>
  [...new Set([Number(hoy.slice(0, 4)), ...filas.filter((f) => f.party_id).map((f) => anioDe(f.puesta_at))])].sort((a, b) => b - a)

/** Los clientes con cartas ese año, por nombre. */
export function clientesDelAnio(filas: readonly Carta[], anio: number): { id: string; nombre: string; n: number }[] {
  const m = new Map<string, { id: string; nombre: string; n: number }>()
  for (const f of filas) {
    if (!f.party_id || anioDe(f.puesta_at) !== anio) continue
    const x = m.get(f.party_id) ?? { id: f.party_id, nombre: f.cliente ?? 'Cliente sin nombre en su ficha', n: 0 }
    x.n += 1; m.set(f.party_id, x)
  }
  return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export function informeDe(filas: readonly Carta[], party: string, anio: number): Informe {
  const suyas = filas.filter((f) => f.party_id === party && anioDe(f.puesta_at) === anio).sort((a, b) => a.puesta_at.localeCompare(b.puesta_at))
  const contestadas = suyas.filter((f) => f.estado === 'contestada'), archivadas = suyas.filter((f) => f.estado === 'archivada')
  const pendientes = suyas.length - contestadas.length - archivadas.length
  const dudosas = suyas.flatMap((f) => {
    const porque = f.estado === 'contestada' ? (f.plazo_hasta && f.contestada_at && enMadrid(f.contestada_at) > f.plazo_hasta ? `consta contestada el ${fecha(f.contestada_at)}, y el plazo era el ${fecha(f.plazo_hasta)}` : '')
      : f.estado === 'archivada' ? (f.plazo_hasta ? `se archivó sin contestar y tenía plazo hasta el ${fecha(f.plazo_hasta)}` : '')
        : f.estado === 'caducada' ? 'pasaron los días para abrirla y sigue pendiente' : ''
    return porque ? [{ id: f.id, asunto: f.asunto, porque }] : []
  })
  const hitos = contestadas.map((f): Hito => {
    const el = f.contestada_at ? enMadrid(f.contestada_at) : null, antes = el && f.plazo_hasta ? dias(el, f.plazo_hasta) : null
    return { id: f.id, mes: MESES[Number(enMadrid(f.puesta_at).slice(5, 7)) - 1], asunto: f.asunto,
      texto: `${f.organismo}. Contestada${el ? ` el ${fecha(el)}` : ''}${antes === null || antes < 0 ? '' : antes === 0 ? ', dentro del plazo' : `, ${plural(antes, 'día', 'días')} antes de que acabara el plazo`}.` }
  })
  const n = suyas.length
  const titular = !n ? `En ${anio} no consta ninguna carta oficial.` : !dudosas.length && !pendientes ? `En ${anio} no se te ha pasado ninguna carta.`
    : contestadas.length ? `En ${anio} hemos contestado ${contestadas.length === n ? 'todas tus cartas oficiales' : `${contestadas.length} de tus ${plural(n, 'carta oficial', 'cartas oficiales')}`}.`
      : `En ${anio} has tenido ${plural(n, 'carta oficial', 'cartas oficiales')}.`
  const resumen = [contestadas.length ? plural(contestadas.length, 'contestada', 'contestadas') : '', archivadas.length ? plural(archivadas.length, 'revisada y guardada', 'revisadas y guardadas') : '', pendientes ? `${pendientes.toLocaleString('es-ES')} en marcha` : ''].filter(Boolean).join(' · ')
  return { anio, cartas: n, contestadas: contestadas.length, pendientes, sinRespuesta: archivadas.length, dudosas, titular, resumen, hitos }
}

/** Las cuotas aplazadas del cliente ese año. Solo cuenta como pagada la que se ha visto en el banco. */
export function cuotasDe(cuotas: readonly Cuota[], party: string, anio: number): { total: number; pagadas: number } {
  const l = cuotas.filter((c) => c.party_id === party && c.fecha.startsWith(String(anio)))
  return { total: l.length, pagadas: l.filter((c) => c.cargo).length }
}

export type Luz = 'arreglar' | 'mirar' | 'bien' | 'sin'
export const LUZ: Record<Luz, { nombre: string; tono: 'falta' | 'duda' | 'seguro' | 'neutro' }> = {
  arreglar: { nombre: 'Por arreglar', tono: 'falta' }, mirar: { nombre: 'Por mirar', tono: 'duda' }, bien: { nombre: 'Bien', tono: 'seguro' }, sin: { nombre: 'Sin mirar', tono: 'neutro' },
}
const BIEN: Record<Grupo, string> = {
  responder: 'El despacho puede contestar por ti.', modelos: 'Constan todos presentados.', facturas: 'Con su documento y sus datos.', dinero: 'Cada movimiento, explicado.', laboral: 'Contratos y nóminas en orden.',
}
/** Los títulos que hablan del cliente, dichos para él. */
const PARA_EL: Record<string, string> = { representacion: 'Nadie del despacho puede contestar por ti todavía', documentos: 'Documentos de la empresa que faltan', sin_modelos: 'No está apuntado qué modelos presentas' }
export interface Apartado { grupo: Grupo; nombre: string; luz: Luz; textos: string[] }
/** Los cinco apartados. Uno solo está «Bien» si se ha mirado todo lo suyo; si algo no se pudo mirar, se dice. */
export function radiografia(s: Simulacro, eur: (n: number) => string): Apartado[] {
  const malas = faltan(s)
  return (Object.keys(GRUPOS) as Grupo[]).map((grupo) => {
    const suyas = malas.filter((c) => c.grupo === grupo), todas = COMPROBACIONES.filter((c) => c.grupo === grupo)
    const sin = todas.filter((c) => estadoDe(s, c.clave) === 'sin_mirar').length
    const luz: Luz = suyas.some((c) => c.grave) ? 'arreglar' : suyas.length ? 'mirar' : sin === todas.length ? 'sin' : 'bien'
    const textos = suyas.length ? suyas.map((c) => { const q = cuanto(c, s.huecos[c.clave], eur); return `${PARA_EL[c.clave] ?? c.titulo}${q ? `: ${q}` : ''}.` })
      : luz === 'sin' ? ['Todavía no tenemos sus datos para mirarlo.'] : sin ? ['Bien en lo que se ha podido mirar. Falta información para lo demás.'] : [BIEN[grupo]]
    return { grupo, nombre: GRUPOS[grupo], luz, textos }
  })
}
export function titularRadiografia(l: readonly Apartado[], s: Simulacro): string {
  const n = graves(s), m = l.filter((a) => a.luz === 'mirar').length
  if (l.every((a) => a.luz === 'sin')) return 'Todavía no se ha podido mirar nada.'
  if (n) return `Si hoy te llamara un inspector, hay ${plural(n, 'cosa', 'cosas')} que arreglar antes.`
  return m ? 'Si hoy te llamara un inspector, estás casi listo.' : l.some((a) => a.luz === 'sin') ? 'Lo que hemos podido mirar está en orden.' : 'Si hoy te llamara un inspector, estás en orden.'
}

const ACCION: Record<string, string> = {
  representacion: 'Firmar el apoderamiento, para que el despacho pueda contestar por ti.', cartas_vencidas: 'Contestar las cartas que tienen el plazo pasado.', documentos: 'Reunir los documentos de la empresa que faltan.',
  sin_modelos: 'Dejar claro qué modelos te toca presentar.', modelos: 'Localizar los justificantes de los modelos, y presentar el que falte.', retenciones_sin_modelo: 'Revisar las retenciones y su modelo.',
  intracomunitarias_sin_349: 'Revisar las compras a otros países de la UE y su modelo 349.', recibidas_sin_pdf: 'Recuperar el documento de cada factura que falta.', recibidas_sin_datos: 'Pedir la factura completa a cada proveedor.',
  recibidas_repetidas: 'Revisar las facturas que parecen repetidas.', recibidas_sin_apuntar: 'Poner al día las facturas sin contabilizar.', numeracion: 'Explicar los números que faltan en tus facturas.', efectivo: 'Revisar los pagos en efectivo de 1.000 € o más.',
  banco_sin_explicar: 'Dejar explicado cada movimiento del banco.', nominas_sin_pdf: 'Guardar las nóminas que faltan.', contratos_vencidos: 'Revisar los contratos temporales que ya pasaron su fecha de fin.',
}
/** Lo que se haría el primer mes: primero lo grave. */
export const planDelMes = (s: Simulacro): string[] => faltan(s).map((c) => ACCION[c.clave] ?? comprobacion(c.clave)?.titulo ?? '').filter(Boolean)
