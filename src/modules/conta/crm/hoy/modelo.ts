// src/modules/conta/crm/hoy/modelo.ts
//
// CRM12 · «Hoy» (mapa del CRM, módulo 1, PR 2; maqueta «Definitiva ronda 2»): todo lo que hay que hacer hoy en UNA sola
// cola, por urgencia, con lo que ya existe:
//   1. tareas vencidas (lo que ya llega tarde),
//   2. mensajes sin contestar, del que más espera al que menos,
//   3. tareas de hoy,
//   4. fichas paradas sin siguiente paso (también las copiadas de Bitrix24), de la que menos lleva parada a la que más:
//      la que aún se puede salvar, arriba.
// Nunca se esconde una fila (regla 7): lo que no cabe en la primera página se ve con «Ver más», con su cifra.
//
// Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/crm/hoy.test.ts).
import { espera, seLlevaFuera } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { diaMadrid, estaAbierta, instanteMadrid, plazo, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

export type Quien = 'yo' | 'todos'
export type Clase = 'tarea' | 'mensaje' | 'parado'

/** Una ficha parada, tal como la devuelve conta_crm_hoy_fichas (20261213T0645). */
export interface FichaParada {
  id: string; titulo: string; importe: number | null; responsable_id: string | null; responsable_bitrix: string | null
  externo_crm: string | null; externo_url: string | null; paso: string | null; parada_desde: string
  objeto: string | null; embudo: string | null
}
export interface FichasHoy { abiertas: number; importe: number; parados: number; filas: FichaParada[] }

/** Una fila de la cola. `meta` es lo que se lee a la derecha («Vencida», «Espera 2 h», «9 días parada»). */
export interface FilaHoy {
  clave: string
  clase: Clase
  id: string
  titulo: string
  /** La línea de debajo: la ficha, el paso, el canal… */
  detalle: string | null
  importe: number | null
  meta: string
  urgente: boolean
  /** Quién la lleva: usuario de Sumied o, en lo copiado de Bitrix24, su usuario de allí. */
  responsableId: string | null
  responsableBitrix: string | null
  /** Para la cara de la izquierda: el nombre de la ficha o del contacto. */
  nombre: string
  tarea?: TareaFila
  conversacion?: FilaBandeja
  ficha?: FichaParada
}

const DIA = 86_400_000

/** «Mañana» en Madrid (lo que usa la cifra de debajo de «Hechas hoy»). */
export function diaSiguiente(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  return new Date(d.getTime() + DIA).toISOString().slice(0, 10)
}

/** «1 día», «9 días». */
export function dias(n: number): string { return `${n} ${n === 1 ? 'día' : 'días'}` }

/** Días enteros desde un instante. */
export function diasDesde(iso: string, ahora: Date = new Date()): number {
  return Math.max(0, Math.floor((ahora.getTime() - Date.parse(iso)) / DIA))
}

/** ¿Es de esta persona? Las tareas por su responsable; los mensajes por el de la conversación o, si no, el de su ficha. */
export function esMia(f: Pick<FilaHoy, 'clase' | 'tarea' | 'conversacion' | 'ficha'>, yo: string | null): boolean {
  if (!yo) return false
  if (f.clase === 'tarea') return f.tarea?.responsable_id === yo
  if (f.clase === 'mensaje') return (f.conversacion?.responsable ?? f.conversacion?.ficha_responsable) === yo
  return f.ficha?.responsable_id === yo
}

/** Las tareas que entran en Hoy: abiertas, vencidas o de hoy (las de «esperando» también: llegan tarde igual). */
export function tareasDeHoy(tareas: readonly TareaFila[], ahora: Date = new Date()): { vencidas: TareaFila[]; hoy: TareaFila[] } {
  const vencidas: TareaFila[] = []
  const hoy: TareaFila[] = []
  for (const t of tareas) {
    if (!estaAbierta(t.estado)) continue
    const p = plazo(t, ahora)
    if (p === 'vencidas') vencidas.push(t)
    else if (p === 'hoy') hoy.push(t)
  }
  const porVence = (a: TareaFila, b: TareaFila) => Date.parse(a.vence_at ?? '') - Date.parse(b.vence_at ?? '') || b.prioridad - a.prioridad
  return { vencidas: vencidas.sort(porVence), hoy: hoy.sort(porVence) }
}

/** Los mensajes que esperan respuesta EN SUMIED (lo que se lleva en Bitrix24 se contesta allí: no cuenta). */
export function mensajesSinContestar(lista: readonly FilaBandeja[], ahora: Date = new Date()): FilaBandeja[] {
  return lista
    .filter((c) => c.estado === 'sin_contestar' && !seLlevaFuera(c) && espera(c, ahora))
    .sort((a, b) => Date.parse(a.ultima_entrada_at ?? '') - Date.parse(b.ultima_entrada_at ?? ''))
}

const nombreConversacion = (c: FilaBandeja) => c.ficha_titulo ?? c.nombre ?? c.cliente_nombre ?? c.contacto

/** Quita «Prospecto - » y parecidos que pone Bitrix24 delante del nombre. */
export function nombreLimpio(titulo: string): string {
  return titulo.replace(/^\s*(prospecto|negociaci[oó]n|lead|deal)\s*[-–:·]\s*/i, '').trim() || titulo
}

/** La cola entera, en orden. `fichas` ya viene ordenada por la base (la que menos lleva parada, arriba). */
export function cola(entrada: { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[]; fichas: readonly FichaParada[] }, ahora: Date = new Date()): FilaHoy[] {
  const { vencidas, hoy } = tareasDeHoy(entrada.tareas, ahora)
  const filaTarea = (t: TareaFila, vencida: boolean): FilaHoy => {
    const d = t.vence_at ? diasDesde(t.vence_at, ahora) : 0
    return {
      clave: `t:${t.id}`, clase: 'tarea', id: t.id, titulo: t.titulo, detalle: t.registro_titulo, importe: null,
      meta: vencida ? (d >= 1 ? `Vencida hace ${dias(d)}` : 'Vencida') : 'Hoy', urgente: vencida,
      responsableId: t.responsable_id, responsableBitrix: null, nombre: t.registro_titulo ?? t.titulo, tarea: t,
    }
  }
  const filas: FilaHoy[] = vencidas.map((t) => filaTarea(t, true))
  for (const c of mensajesSinContestar(entrada.mensajes, ahora)) {
    const e = espera(c, ahora)!
    filas.push({
      clave: `c:${c.id}`, clase: 'mensaje', id: c.id, titulo: `Contestar a ${nombreLimpio(nombreConversacion(c))}`,
      detalle: [c.canal === 'whatsapp' ? 'WhatsApp' : 'Correo', c.ficha_paso].filter(Boolean).join(' · '),
      importe: c.ficha_importe, meta: `Espera ${e.texto}`, urgente: e.urgente,
      responsableId: c.responsable ?? c.ficha_responsable, responsableBitrix: null, nombre: nombreConversacion(c), conversacion: c,
    })
  }
  filas.push(...hoy.map((t) => filaTarea(t, false)))
  for (const f of entrada.fichas) {
    const d = diasDesde(f.parada_desde, ahora)
    const nombre = nombreLimpio(f.titulo)
    filas.push({
      clave: `f:${f.id}`, clase: 'parado', id: f.id, titulo: `Poner siguiente paso a ${nombre}`,
      detalle: [f.embudo, f.paso].filter(Boolean).join(' · ') || f.objeto, importe: f.importe,
      meta: `${dias(d)} parada`, urgente: d > 7, responsableId: f.responsable_id, responsableBitrix: f.responsable_bitrix,
      nombre, ficha: f,
    })
  }
  return filas
}

/** 26/12 · La cola con un filtro: de una clase y con todas las palabras escritas. */
export function filtrarCola(filas: readonly FilaHoy[], clase: Clase | null, texto: string): FilaHoy[] {
  const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const palabras = llano(texto).split(/\s+/).filter(Boolean)
  return filas.filter((f) => (clase === null || f.clase === clase) && palabras.every((w) => llano(`${f.titulo} ${f.nombre} ${f.detalle ?? ''}`).includes(w)))
}

/** Las cifras de arriba. `parados` es el total de la base (no solo las filas cargadas). */
export function totales(entrada: { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[]; fichas: FichasHoy | null }, ahora: Date = new Date()) {
  const { vencidas, hoy } = tareasDeHoy(entrada.tareas, ahora)
  const mensajes = mensajesSinContestar(entrada.mensajes, ahora)
  const hoyDia = diaMadrid(ahora)
  const manana = diaSiguiente(hoyDia)
  const parados = entrada.fichas?.parados ?? 0
  const urgentes = vencidas.length + mensajes.filter((c) => espera(c, ahora)?.urgente).length
    + (entrada.fichas?.filas.filter((f) => diasDesde(f.parada_desde, ahora) > 7).length ?? 0)
  return {
    paraHoy: vencidas.length + mensajes.length + hoy.length + parados,
    urgentes,
    mensajes: mensajes.length,
    porCanal: { whatsapp: mensajes.filter((c) => c.canal === 'whatsapp').length, correo: mensajes.filter((c) => c.canal === 'correo').length },
    hechasHoy: entrada.tareas.filter((t) => t.estado === 'hecha' && t.hecha_at && diaMadrid(new Date(t.hecha_at)) === hoyDia).length,
    manana: entrada.tareas.filter((t) => estaAbierta(t.estado) && t.vence_at && diaMadrid(new Date(t.vence_at)) === manana).length,
    enJuego: entrada.fichas?.importe ?? 0,
    abiertas: entrada.fichas?.abiertas ?? 0,
  }
}

/** «Buenos días», «Buenas tardes» o «Buenas noches», con la hora de Madrid. */
export function saludo(ahora: Date = new Date()): string {
  const h = Number(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ahora))
  return h >= 6 && h < 14 ? 'Buenos días' : h >= 14 && h < 21 ? 'Buenas tardes' : 'Buenas noches'
}

/** El nombre de pila para el saludo («Julio Gómez» → «Julio»; un correo, su parte de delante). */
export function nombreDePila(nombre: string | null | undefined): string | null {
  const t = (nombre ?? '').trim()
  if (!t) return null
  const p = t.includes('@') && !t.includes(' ') ? t.split('@')[0].split(/[._-]/)[0] : t.split(/\s+/)[0]
  return p ? p.charAt(0).toLocaleUpperCase('es-ES') + p.slice(1) : null
}

/** Euros a la española: «1.465,85 €». */
export function euros(n: number | null | undefined): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: n != null && Number.isInteger(n) ? 0 : 2, useGrouping: 'always' }).format(n ?? 0)
}

/** La frase de debajo del saludo. */
export function frase(total: number): string {
  if (total === 0) return 'No te queda nada para hoy.'
  return `Te ${total === 1 ? 'queda 1 cosa' : `quedan ${total.toLocaleString('es-ES')} cosas`} para hoy, en orden de urgencia. Empieza por arriba.`
}

/** «Mañana a las 9:00» en Madrid, para la tarea del siguiente paso (como en la maqueta: «se crea para mañana»). */
export function mananaALasNueve(ahora: Date = new Date()): string {
  return instanteMadrid(diaSiguiente(diaMadrid(ahora)), '09:00')
}
