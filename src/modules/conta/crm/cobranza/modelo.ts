// src/modules/conta/crm/cobranza/modelo.ts
//
// CBV1 · Cobranza viva · La lista de una tarea de cobranza, a partir de lo que da conta_crm_cobranza_lista
// (20261218T0030). La deuda se clasifica con EL motor de impagados y se cuenta con la misma vara que «Te deben» de
// Recibos y cobros (debeDe), para que las dos pantallas digan lo mismo (regla 31). Aquí no se escribe nada.
import { clasificar, claseImpagado, euros, type CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { cuotasDeLaBase } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'
import { cuentaParaTeDeben, debeDe, MES_DESDE } from '@/modules/conta/facturacion/recibos/teDeben'

/** De dónde sale la deuda: se dice en pantalla para que nadie crea que están todas las facturas. */
export const ORIGEN_DEUDA = 'Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada. Las facturas que nunca se cargaron no están aquí.'

export interface EmpresaBase {
  company_id: string
  empresa: string | null
  hoy: string
  cuotas: Record<string, unknown>[]
  cobros_sin_cuota: Record<string, unknown>[]
}

export interface ClienteBase {
  party_id: string
  nombre: string
  aviso: { n: number; de: number; at: string } | null
  suspendido_desde: string | null
  gestion: { tipo: 'nota' | 'llamada'; texto: string; at: string } | null
}

export interface ListaBase {
  tarea_id: string
  mes: string
  responsable: string | null
  /** CRMCSR · La tarea «Sin responsable»: los clientes con deuda que no están en la cartera de nadie. */
  sin_responsable?: boolean
  abierta_el: string
  hoy: string
  cartera: number
  empresas: EmpresaBase[]
  clientes: ClienteBase[]
}

/** CBV2 · Una gestión apuntada por quien lleva la cartera (conta_crm_cobranza_gestion). Solo marcas del CRM: no apuntan cobros. */
/** CBV3 · «carta»: el aviso de impagado que salió desde la fila (conta-recobro-enviar), con lo que contestó el envío. */
export type TipoGestion = 'promesa' | 'justificante' | 'confirmado' | 'llamada' | 'carta'

export interface GestionBase {
  id: string
  party_id: string
  tipo: TipoGestion
  fecha_promesa: string | null
  /** CBV4 · Lo que prometió pagar, en céntimos. Vacío: lo que debía al apuntarla. */
  importe_prometido_cent?: number | null
  /** CBV4 · La tarea «Promesa incumplida» que se creó sola al día siguiente (la marca de que ya se avisó). */
  tarea_incumplida_id?: string | null
  nota: string | null
  at: string
  autor: string | null
  archivo: { id: string; nombre: string; ruta: string } | null
}

/**
 * CBV2 · El estado se DERIVA, no se guarda. De más a menos fuerte:
 * cobrado > a suspensión > baja/moroso > justificante recibido > prometido > por reclamar.
 */
export type EstadoCobranza = 'cobrado' | 'a_suspension' | 'baja_moroso' | 'justificante' | 'prometido' | 'por_reclamar'

export const ESTADO_EN_PALABRAS: Readonly<Record<EstadoCobranza, string>> = {
  cobrado: 'Cobrado',
  a_suspension: 'A suspensión',
  baja_moroso: 'Baja/moroso',
  justificante: 'Justificante recibido',
  prometido: 'Prometido',
  por_reclamar: 'Por reclamar',
}

/** El orden en que se cuentan y se pintan los estados. */
export const ESTADOS_EN_ORDEN: readonly EstadoCobranza[] = ['cobrado', 'a_suspension', 'baja_moroso', 'justificante', 'prometido', 'por_reclamar']

export const GESTION_EN_PALABRAS: Readonly<Record<TipoGestion, string>> = {
  promesa: 'Promesa de pago',
  llamada: 'Llamada o gestión',
  justificante: 'Justificante subido',
  confirmado: 'Cobro confirmado',
  carta: 'Carta de impagado',
}

export interface FilaCobranza {
  partyId: string
  nombre: string
  /** Lo que debe hoy, en céntimos (la vara de «Te deben»). */
  debeCent: number
  /** Lo cobrado desde que se abrió la tarea, en céntimos. */
  cobradoCent: number
  cobradoEl: string | null
  /** Días desde la devolución más antigua que sigue sin pagar. */
  dias: number
  cuotas: number
  carta: string
  estado: EstadoCobranza
  gestion: string | null
  /** CBV2 · «promesa incumplida dd/mm»: la promesa venció sin cobro, y la fila vuelve a reclamarse. */
  promesaIncumplida: string | null
  /** CBV2 · La fecha de la promesa que sigue en pie (dd/mm), si el estado es «prometido». */
  promesaPara: string | null
  /** CBV2 · «Cobro confirmado» marcado a mano en el CRM (dd/mm). Es una marca: el cobro lo da conta_impagados. */
  confirmadoEl: string | null
  /** CBV2 · El historial de gestiones de este cliente en esta tarea, la más reciente primero. */
  historial: GestionBase[]
  /** CBV2 · La empresa que le cobra (para abrir su ficha de cobros). */
  empresaId: string | null
  /** CBV3 · El último aviso enviado (conta_recobro_aviso), para decir en «Reclamar» cuál sale ahora. */
  aviso: ClienteBase['aviso']
  /** CBV3 · «A suspensión»: desde qué día (dd/mm, Madrid) se propone, el del último aviso del calendario. */
  propuestaSuspensionDesde: string | null
  /** CBV4 · La última promesa del cliente y si se cumple (null si no hay ninguna). */
  promesa: PromesaEstado | null
  /** CBV4 · El estado de cada promesa del historial, por id de gestión. */
  promesas: Record<string, PromesaEstado>
}

export type Orden = 'importe' | 'antiguedad'

export interface Resumen {
  clientes: number
  debeCent: number
  cobrados: number
  bajas: number
  /** CBV4 · Clientes cuya última promesa sigue pendiente, cumplida en parte o incumplida. */
  promesasPendientes: number
  promesasEnParte: number
  promesasIncumplidas: number
  frase: string
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Las cuotas clasificadas de todas las empresas de la lista, cada una con el «hoy» de su empresa. */
export function cuotasDeLista(l: ListaBase): CuotaClasificada[] {
  return l.empresas.flatMap((e) => {
    const { cuotas, sinCuota } = cuotasDeLaBase(e.cuotas, e.cobros_sin_cuota)
    return clasificar(cuotas, sinCuota, e.hoy || l.hoy)
  })
}

function textoCarta(a: ClienteBase['aviso']): string {
  if (!a) return 'Sin carta'
  return `Aviso ${a.n} de ${a.de} · ${ddmm(a.at.slice(0, 10))}`
}

function textoGestion(g: ClienteBase['gestion']): string | null {
  if (!g) return null
  return `${g.tipo === 'llamada' ? 'Llamada' : 'Nota'} del ${ddmm(g.at.slice(0, 10))}: ${g.texto}`
}

/** Cuándo (día de Madrid) es un instante UTC: la fecha de una gestión se dice en hora de Madrid (regla 4). */
export const diaDeMadrid = (iso: string): string => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}


// ── CBV4 · Seguimiento de las promesas de pago ───────────────────────────────────────────────────────────────────────
// El estado de una promesa se DERIVA (nada se guarda): lo que dice conta_impagados que se ha cobrado del cliente entre el día
// en que se apuntó (Madrid) y la fecha prometida + 2 días. La base (_conta_crm_cobranza_pagos, 20261218T1901) aplica LA MISMA
// regla para crear la tarea «Promesa incumplida»: regla 31, la prueba SQL compara las dos.

export type EstadoDePromesa = 'pendiente' | 'cumplida' | 'parcial' | 'incumplida'

export interface PromesaEstado {
  estado: EstadoDePromesa
  /** dd/mm de la fecha prometida. */
  para: string
  /** Lo que prometió (o, vacío, todo lo que debía), en céntimos. */
  importeCent: number
  /** Lo cobrado desde que se apuntó hasta fecha + 2 días. */
  cobradoCent: number
  /** Lo que falta de lo prometido (0 si está cumplida). */
  faltaCent: number
  /** En una línea, para la fila y el historial. */
  texto: string
}

/** Los días de gracia tras la fecha prometida en los que un cobro aún vale como cumplida. */
export const DIAS_DE_GRACIA = 2

/** Suma días a un día AAAA-MM-DD (calendario, sin horas: no hay saltos de hora). */
export function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Lo COBRADO y lo que DEBE de un cliente, de las cuotas que da conta_impagados: la misma regla que
 * _conta_crm_cobranza_pagos. Cobrado: cuotas devueltas desde noviembre, pagadas con certeza y atadas a su cuota, con su día de
 * pago entre `desde` y `hasta`. Debe: las que siguen sin pago. Cada cuota, una vez.
 */
export function pagosDe(cuotas: readonly CuotaClasificada[], partyId: string, desde: string, hasta: string): { cobradoCent: number; debeCent: number } {
  const vistas = new Set<string>()
  let cobradoCent = 0
  let debeCent = 0
  for (const c of cuotas) {
    if (c.partyId !== partyId || c.mes < MES_DESDE || claseImpagado(c.estadoGc) === null || vistas.has(c.gcId)) continue
    vistas.add(c.gcId)
    if (!c.pagadoPor) debeCent += c.cent
    else if (c.pagadoEl && c.pagadoEl >= desde && c.pagadoEl <= hasta) cobradoCent += c.cent
  }
  return { cobradoCent, debeCent }
}

/** Cumplida (cobró lo prometido), pendiente (aún no llega su fecha), cumplida en parte (con lo que falta) o incumplida. */
export function estadoDePromesa(g: GestionBase, pagos: { cobradoCent: number; debeCent: number }, hoy: string): PromesaEstado | null {
  if (g.tipo !== 'promesa' || !g.fecha_promesa) return null
  const para = ddmm(g.fecha_promesa)
  const importeCent = g.importe_prometido_cent ?? pagos.debeCent + pagos.cobradoCent
  const { cobradoCent } = pagos
  const faltaCent = Math.max(0, importeCent - cobradoCent)
  const base = { para, importeCent, cobradoCent, faltaCent }
  if (faltaCent === 0) return { ...base, estado: 'cumplida', texto: `Promesa cumplida: cobrado ${euros(cobradoCent)}` }
  if (hoy <= g.fecha_promesa) return { ...base, estado: 'pendiente', texto: `Pagará ${euros(importeCent)} el ${para}` }
  if (cobradoCent > 0) return { ...base, estado: 'parcial', texto: `Promesa cumplida en parte: faltan ${euros(faltaCent)}` }
  return { ...base, estado: 'incumplida', texto: `Promesa incumplida ${para}` }
}

/** El estado de una promesa a partir de las cuotas de la lista (el día de apuntarla, en Madrid, hasta fecha + 2). */
export function estadoDePromesaEnCuotas(g: GestionBase, cuotas: readonly CuotaClasificada[], hoy: string): PromesaEstado | null {
  if (g.tipo !== 'promesa' || !g.fecha_promesa) return null
  return estadoDePromesa(g, pagosDe(cuotas, g.party_id, diaDeMadrid(g.at), sumarDias(g.fecha_promesa, DIAS_DE_GRACIA)), hoy)
}

/** La gestión en una línea: «Promesa de pago del 08/01 · para el 15/01: Dice que paga». */
export function textoDeGestionApuntada(g: GestionBase): string {
  const base = `${GESTION_EN_PALABRAS[g.tipo]} del ${ddmm(diaDeMadrid(g.at))}`
  const importe = g.tipo === 'promesa' && g.importe_prometido_cent ? ` · ${euros(g.importe_prometido_cent)}` : ''
  const para = g.tipo === 'promesa' && g.fecha_promesa ? `${importe} · para el ${ddmm(g.fecha_promesa)}` : ''
  const nota = g.nota ? `: ${g.nota}` : g.archivo ? `: ${g.archivo.nombre}` : ''
  return `${base}${para}${nota}`
}

/** La última gestión de la fila: la apuntada aquí o la nota/llamada de la ficha, la que sea más nueva. */
function ultimaGestion(ficha: ClienteBase['gestion'], historial: readonly GestionBase[]): string | null {
  const g = historial[0]
  if (g && (!ficha || new Date(g.at).getTime() >= new Date(ficha.at).getTime())) return textoDeGestionApuntada(g)
  return textoGestion(ficha)
}

/**
 * CBV2 · El estado de una fila que debe, derivado (nada se guarda). Cobrado lo decide conta_impagados (debe 0).
 * «A suspensión»: ya salió el último aviso del calendario y el servicio aún no está suspendido (lo siguiente es la
 * suspensión, como en Recibos y cobros). Una promesa vencida sin cobro no cuenta: vuelve a «por reclamar» con su marca.
 */
export function estadoDe(
  debeCent: number, cli: ClienteBase | undefined, historial: readonly GestionBase[], hoy: string,
): { estado: EstadoCobranza; promesaIncumplida: string | null; promesaPara: string | null } {
  const promesa = historial.find((g) => g.tipo === 'promesa' && g.fecha_promesa)
  const vigente = !!promesa && promesa.fecha_promesa! >= hoy
  const incumplida = promesa && !vigente && debeCent > 0 ? ddmm(promesa.fecha_promesa!) : null
  const promesaPara = vigente ? ddmm(promesa!.fecha_promesa!) : null
  if (debeCent <= 0) return { estado: 'cobrado', promesaIncumplida: null, promesaPara: null }
  if (!cli?.suspendido_desde && cli?.aviso && cli.aviso.n >= cli.aviso.de) return { estado: 'a_suspension', promesaIncumplida: incumplida, promesaPara }
  if (cli?.suspendido_desde) return { estado: 'baja_moroso', promesaIncumplida: incumplida, promesaPara }
  if (historial.some((g) => g.tipo === 'justificante')) return { estado: 'justificante', promesaIncumplida: incumplida, promesaPara }
  if (vigente) return { estado: 'prometido', promesaIncumplida: null, promesaPara }
  return { estado: 'por_reclamar', promesaIncumplida: incumplida, promesaPara: null }
}

/**
 * Una fila por cliente: los que deben hoy y los que han pagado desde que se abrió la tarea (tachados). Quien ya había
 * pagado antes de abrirla no sale: no hay nada que hacer con él este mes.
 */
export function filasDeLista(l: ListaBase, gestiones: readonly GestionBase[] = []): FilaCobranza[] {
  const porCliente = new Map<string, CuotaClasificada[]>()
  const todas = cuotasDeLista(l)
  for (const c of todas) porCliente.set(c.partyId, [...(porCliente.get(c.partyId) ?? []), c])
  const datos = new Map(l.clientes.map((c) => [c.party_id, c]))
  const empresaDe = new Map<string, string>()
  for (const e of l.empresas) for (const q of e.cuotas) if (!empresaDe.has(String(q.party_id))) empresaDe.set(String(q.party_id), e.company_id)
  const filas: FilaCobranza[] = []
  for (const [partyId, cs] of porCliente) {
    const vistas = new Set<string>()
    let debeCent = 0
    let cobradoCent = 0
    let cobradoEl: string | null = null
    let dias = 0
    let cuotas = 0
    for (const c of cs) {
      if (vistas.has(c.gcId)) continue
      vistas.add(c.gcId)
      const d = debeDe(c)
      if (d > 0) {
        debeCent += d
        cuotas += 1
        dias = Math.max(dias, c.dias)
      } else if (cuentaParaTeDeben(c) && c.situacion === 'pagado' && c.pagadoEl && c.pagadoEl >= l.abierta_el) {
        cobradoCent += c.cent
        if (!cobradoEl || c.pagadoEl > cobradoEl) cobradoEl = c.pagadoEl
      }
    }
    if (debeCent <= 0 && cobradoCent <= 0) continue
    const cli = datos.get(partyId)
    const historial = gestiones.filter((g) => g.party_id === partyId).sort((a, b) => b.at.localeCompare(a.at))
    const { estado, promesaIncumplida: incumplidaAntes, promesaPara } = estadoDe(debeCent, cli, historial, l.hoy)
    const promesas: Record<string, PromesaEstado> = {}
    for (const g of historial) {
      const e = estadoDePromesaEnCuotas(g, todas, l.hoy)
      if (e) promesas[g.id] = e
    }
    const ultima = historial.find((g) => g.tipo === 'promesa' && g.fecha_promesa)
    const promesa = ultima ? promesas[ultima.id] ?? null : null
    // Una promesa cumplida en parte se dice «en parte», no «incumplida»; una cumplida ya no avisa de nada.
    const promesaIncumplida = promesa && promesa.estado !== 'incumplida' ? null : incumplidaAntes
    const confirmado = historial.find((g) => g.tipo === 'confirmado')
    filas.push({
      partyId,
      nombre: cli?.nombre ?? cs[0]?.cliente ?? 'Cliente sin nombre',
      debeCent, cobradoCent, cobradoEl, dias, cuotas,
      carta: textoCarta(cli?.aviso ?? null),
      estado,
      gestion: ultimaGestion(cli?.gestion ?? null, historial),
      promesaIncumplida, promesaPara,
      confirmadoEl: confirmado ? ddmm(diaDeMadrid(confirmado.at)) : null,
      historial,
      empresaId: empresaDe.get(partyId) ?? null,
      aviso: cli?.aviso ?? null,
      propuestaSuspensionDesde: estado === 'a_suspension' && cli?.aviso ? ddmm(diaDeMadrid(cli.aviso.at)) : null,
      promesa, promesas,
    })
  }
  return filas
}

/** El orden: lo que se debe primero (por importe o por antigüedad) y lo cobrado al final, tachado. Nada se esconde (regla 7). */
export function ordenar(filas: readonly FilaCobranza[], orden: Orden): FilaCobranza[] {
  const peso = (f: FilaCobranza) => (f.estado === 'cobrado' ? 1 : 0)
  return [...filas].sort((a, b) =>
    peso(a) - peso(b)
    || (orden === 'importe' ? b.debeCent - a.debeCent || b.dias - a.dias : b.dias - a.dias || b.debeCent - a.debeCent)
    || a.nombre.localeCompare(b.nombre, 'es'))
}

/** «11 clientes · 2.929,70 € · 3 cobrados desde el 31/12 · 2 baja/moroso». */
export function resumenDe(filas: readonly FilaCobranza[], abiertaEl: string): Resumen {
  const deben = filas.filter((f) => f.debeCent > 0)
  const debeCent = deben.reduce((s, f) => s + f.debeCent, 0)
  const cobrados = filas.filter((f) => f.estado === 'cobrado').length
  const bajas = filas.filter((f) => f.estado === 'baja_moroso').length
  const suspensiones = filas.filter((f) => f.estado === 'a_suspension').length
  const conPromesa = (e: EstadoDePromesa) => filas.filter((f) => f.estado !== 'cobrado' && f.promesa?.estado === e).length
  const promesasPendientes = conPromesa('pendiente')
  const promesasEnParte = conPromesa('parcial')
  const promesasIncumplidas = conPromesa('incumplida')
  const partes = [
    `${deben.length} ${deben.length === 1 ? 'cliente' : 'clientes'}`,
    euros(debeCent),
    `${cobrados} ${cobrados === 1 ? 'cobrado' : 'cobrados'} desde el ${ddmm(abiertaEl)}`,
  ]
  if (suspensiones > 0) partes.push(`${suspensiones} a suspensión`)
  if (bajas > 0) partes.push(`${bajas} baja/moroso`)
  // CBV4 · «2 promesas pendientes · 1 incumplida».
  if (promesasPendientes > 0) partes.push(`${promesasPendientes} ${promesasPendientes === 1 ? 'promesa pendiente' : 'promesas pendientes'}`)
  if (promesasEnParte > 0) partes.push(`${promesasEnParte} cumplida${promesasEnParte === 1 ? '' : 's'} en parte`)
  if (promesasIncumplidas > 0) partes.push(`${promesasIncumplidas} ${promesasIncumplidas === 1 ? 'incumplida' : 'incumplidas'}`)
  return { clientes: deben.length, debeCent, cobrados, bajas, promesasPendientes, promesasEnParte, promesasIncumplidas, frase: partes.join(' · ') }
}

export function cuentaPorEstado(filas: readonly FilaCobranza[]): Record<EstadoCobranza, number> {
  const n: Record<EstadoCobranza, number> = { cobrado: 0, a_suspension: 0, baja_moroso: 0, justificante: 0, prometido: 0, por_reclamar: 0 }
  for (const f of filas) n[f.estado] += 1
  return n
}

/** CBV4 · 12345 → «123,45» (para el campo del importe prometido). */
export const textoDeCent = (cent: number): string => `${Math.floor(cent / 100)},${String(cent % 100).padStart(2, '0')}`

/**
 * CBV4 · «1.234,56», «1234,5» o «1234.56» → céntimos. null si va vacío o no es un importe mayor que cero.
 * Con coma, el punto es de miles; sin coma, un punto con dos cifras detrás es decimal.
 */
export function centDeTexto(t: string): number | null {
  const x = t.replace(/[€\s]/g, '')
  if (!x) return null
  const n = x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^\d+\.\d{1,2}$/.test(x) ? x : x.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(n)) return null
  const cent = Math.round(Number(n) * 100)
  return cent > 0 ? cent : null
}

export const antiguedad = (dias: number) => (dias === 1 ? '1 día' : `${dias} días`)
export { euros }
