// src/modules/conta/services/bandejaService.ts
//
// Paso 3 de Sumied (20/12) · Lo que lee y hace la Bandeja única (bandeja/bandeja.ts). Nada nuevo en la base: las mismas
// lecturas y las mismas acciones que cada pantalla de siempre, empresa a empresa (regla 31, la misma vara):
//   · Facturas recibidas: conta_documentos_recibidos (leerDocumentos, la ventana de 12 meses de ventanaParaRevisar), su
//     veredicto (leerParaValidar) y, al aprobar, validarEnBloque (lo mismo que «Marcar las que están listas»).
//   · Asientos: propuesto|borrador menos lo de una recibida y lo que espera (conta_esperan); al aprobar, validar.
//   · Bancos: los «Para confirmar» (status 'propuesto'); al aprobar, lo mismo que Movimientos (confirmarPropuesta).
//
// 26/12 · Primero se pregunta de una vez en cuáles espera algo (hoyEmpresasService), y solo esas se leen. De cuatro en cuatro
// empresas, como Hoy. Una parte que falla en una empresa queda en null y la pantalla lo dice.

import { esEstimacion } from '@/modules/conta/estimacion/regimen'
import { leerRegimen } from '@/modules/conta/services/estimacionService'
import { ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import { leerParaValidar, validarEnBloque } from '@/modules/conta/documentos/paraValidarService'
import { leerDocumentos, leerExtrasFacturas } from '@/modules/conta/services/documentosService'
import { leerSinValidar, validar } from '@/modules/conta/services/diarioService'
import { leerEsperan } from '@/modules/conta/services/esperanService'
import { leerPorConfirmar } from '@/modules/conta/services/bancosPantallas'
import { bancos } from '@/modules/conta/services/bancosService'
import { confirmable, preseleccionado } from '@/modules/conta/lib/conciliarVista'
import { MOTOR_BANCOS, type Destino } from '@/modules/conta/lib/conciliacion'
import { PROPUESTA_RECALCULADA } from '@/modules/conta/lib/bancosVista'
import type { LoComun } from '@/modules/conta/services/propuestasLibroService'
import { NOMBRE_SERIE } from '@/modules/conta/lib/libro'
import { leerHoyEmpresas } from '@/modules/conta/services/hoyEmpresasService'
import { ayerEnMadrid } from '@/modules/conta/services/inicioService'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import {
  itemDeAsiento, itemDeFactura, itemDeMovimiento,
  type BandejaEmpresa, type ItemBandeja, type Resultado, type TipoBandeja,
} from '@/modules/conta/bandeja/bandeja'

const A_LA_VEZ = 4
const CADA_CUANTO = 1500

const motivo = (e: unknown): string => (e instanceof Error ? e.message : String(e))

async function leerRecibidas(accountId: string, e: { id: string; nombre: string }, hoy: string, loComun: LoComun): Promise<ItemBandeja[]> {
  const { desde, hasta } = ventanaParaRevisar(hoy)
  const d = await leerDocumentos(e.id, desde, hasta)
  const filas = d.filas.filter((f) => f.tipo === 'factura' && f.estado === 'para_mirar')
  if (filas.length === 0) return []
  // AUT2 · Un autónomo de libros no aprueba asientos: sus facturas se guardan en su libro, una a una o en bloque, en su pantalla.
  // Si no se puede leer el régimen, como siempre: apuntarFactura lo vuelve a mirar antes de hacer un asiento.
  if (await leerRegimen(accountId, e.id).then(esEstimacion).catch(() => false)) return filas.map((f) => itemDeFactura(e, f, null))
  const extras = await leerExtrasFacturas(accountId, filas.map((f) => f.id)).catch(() => new Map())
  // Sin veredicto, nada va a «Aprobar N»: se ve igual y se mira una a una.
  const veredictos = await leerParaValidar(accountId, e.id, filas, extras, desde, hasta, loComun).catch((x: unknown) => {
    console.error('[bandeja] no se ha podido comprobar si están listas', x); return new Map()
  })
  return filas.map((f) => itemDeFactura(e, f, veredictos.get(f.id) ?? null))
}

async function leerLibros(accountId: string, e: { id: string; nombre: string }): Promise<ItemBandeja[]> {
  const [asientos, esperan] = await Promise.all([leerSinValidar(accountId, e.id), leerEsperan(e.id)])
  return asientos.filter((a) => !esperan.has(a.id)).map((a) => itemDeAsiento(e, a))
}

async function leerBancos(accountId: string, e: { id: string; nombre: string }): Promise<ItemBandeja[]> {
  const ms = await leerPorConfirmar(accountId, e.id)
  return ms.map((m) => itemDeMovimiento(e, m, { confirmable: confirmable(m), preseleccionado: preseleccionado(m) }))
}

async function leerEmpresa(accountId: string, e: { id: string; nombre: string }, hoy: string, loComun: LoComun): Promise<BandejaEmpresa> {
  const fallos: BandejaEmpresa['fallos'] = {}
  const con = (tipo: TipoBandeja, p: Promise<ItemBandeja[]>) => p.catch((x: unknown) => {
    console.error(`[bandeja] no se ha podido leer ${tipo} de ${e.id}`, x); fallos[tipo] = motivo(x); return null
  })
  const [recibidas, libros, bancosConfirmar] = await Promise.all([
    con('recibidas', leerRecibidas(accountId, e, hoy, loComun)), con('libros', leerLibros(accountId, e)), con('bancosConfirmar', leerBancos(accountId, e)),
  ])
  return { id: e.id, nombre: e.nombre, items: { recibidas, libros, bancosConfirmar }, fallos }
}

/**
 * La bandeja de todas las empresas, en su orden. TIEMPOS (26/12) · `alAvanzar` recibe las ya leídas (en su orden) y cuántas faltan, como mucho cada
 * CADA_CUANTO: con muchos clientes, lo que hay se enseña sin esperar al último.
 */
export async function leerBandeja(accountId: string, empresas: readonly { id: string; nombre: string }[], hoy: string,
  alAvanzar?: (leidas: BandejaEmpresa[], faltan: number) => void): Promise<BandejaEmpresa[]> {
  const loComun: LoComun = new Map()
  let hechas = 0
  let avisado = Date.now()
  const fuera: BandejaEmpresa[] = new Array(empresas.length)
  const cuantas = await leerHoyEmpresas(accountId, empresas.map((e) => e.id), ayerEnMadrid(hoy), false).catch((x: unknown) => {
    console.error('[bandeja] no se ha podido saber en qué empresas espera algo: se leen todas', x); return null
  })
  // Solo se salta la que se sabe que no tiene nada: un null (no se ha podido contar) se lee.
  const vacia = (id: string) => {
    const p = cuantas?.get(id)?.pendientes
    return !!p && p.facturasParaMirar === 0 && p.asientosPorValidar === 0 && p.bancosConfirmar === 0
  }
  let siguiente = 0
  const obrero = async () => {
    while (siguiente < empresas.length) {
      const i = siguiente++
      fuera[i] = vacia(empresas[i].id)
        ? { ...empresas[i], items: { recibidas: [], libros: [], bancosConfirmar: [] }, fallos: {} }
        : await leerEmpresa(accountId, empresas[i], hoy, loComun)
      hechas++
      if (alAvanzar && hechas < empresas.length && Date.now() - avisado >= CADA_CUANTO) { avisado = Date.now(); alAvanzar(fuera.filter(Boolean), empresas.length - hechas) }
    }
  }
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, empresas.length) }, obrero))
  return fuera
}

// ── Aprobar ───────────────────────────────────────────────────────────────────────────────────────

export interface Quien { accountId: string; nombre: string | null; userId: string | null }

async function aprobarFacturas(xs: readonly ItemBandeja[], q: Quien): Promise<Resultado> {
  const porId = new Map(xs.map((x) => [x.id, x]))
  const r = await validarEnBloque(q.accountId, xs.map((x) => x.id), new Map(xs.map((x) => [x.id, `${x.titulo} (${x.empresaNombre})`])), q.nombre, q.userId)
  return {
    bien: r.bien.map((b) => ({ clave: porId.get(b.id)!.clave, texto: b.texto })),
    mal: r.mal.map((m) => ({ clave: porId.get(m.id)!.clave, nombre: m.nombre, porque: m.porque })),
  }
}

async function aprobarAsientos(xs: readonly ItemBandeja[], q: Quien): Promise<Resultado> {
  const r: Resultado = { bien: [], mal: [] }
  for (const x of xs) {
    try {
      const v = await validar(x.id, q.nombre)
      r.bien.push({ clave: x.clave, texto: `Validado «${x.titulo}» de ${x.empresaNombre}: ${NOMBRE_SERIE[v.serie as 1]} nº ${v.numero.toLocaleString('es-ES')}. Ya está en el Mayor.` })
    } catch (e) { r.mal.push({ clave: x.clave, nombre: `${x.titulo} (${x.empresaNombre})`, porque: motivo(e) }) }
  }
  return r
}

/** Lo mismo que confirmarPropuesta de Bancos › Movimientos, uno a uno y sin parar si uno falla. */
async function confirmarMovimientos(xs: readonly ItemBandeja[], q: Quien): Promise<Resultado> {
  const r: Resultado = { bien: [], mal: [] }
  // Cola 2 · Una propuesta calculada con otro motor no se acepta: se recalcula su empresa (una vez) y se dice.
  const recalcular = new Set<string>()
  for (const x of xs) {
    if (x.fuente.tipo !== 'bancosConfirmar') continue
    const m = x.fuente.movimiento
    const p = m.propuesta
    const nombre = `${x.titulo} (${x.empresaNombre})`
    if (!p?.destino) { r.mal.push({ clave: x.clave, nombre, porque: 'Ya no tiene propuesta' }); continue }
    if (p.motor !== MOTOR_BANCOS) { recalcular.add(x.empresaId); r.mal.push({ clave: x.clave, nombre, porque: PROPUESTA_RECALCULADA }); continue }
    try {
      await bancos.confirmar(m.id, m.porque ?? p.que ?? 'Confirmado', p.destino as unknown as Destino, (m.confianza ?? 'probable'), p.reglaId ?? null)
      r.bien.push({ clave: x.clave, texto: `Casado: ${p.que ?? 'el movimiento'} de ${x.empresaNombre}. Ya está contabilizado.` })
    } catch (e) { r.mal.push({ clave: x.clave, nombre, porque: motivo(e) }) }
  }
  for (const empresa of recalcular) {
    await bancos.conciliarPendientes(q.accountId, empresa, hoyEnMadrid()).catch((e: unknown) => console.warn('[bandeja] no se pudo recalcular', e))
  }
  return r
}

/** Aprueba los de un tipo. Lo que falla no para lo demás: se dice uno a uno. */
export function aprobar(tipo: TipoBandeja, xs: readonly ItemBandeja[], q: Quien): Promise<Resultado> {
  if (xs.length === 0) return Promise.resolve({ bien: [], mal: [] })
  if (tipo === 'recibidas') return aprobarFacturas(xs, q)
  if (tipo === 'libros') return aprobarAsientos(xs, q)
  return confirmarMovimientos(xs, q)
}
