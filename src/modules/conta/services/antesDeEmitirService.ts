// src/modules/conta/services/antesDeEmitirService.ts
//
// F27 · Antes de emitir, Sumied vuelve a leer ERP10 (Julio, 10/12). Junta los dos caminos que ya existen, cada uno para lo suyo
// (decisión del 10/12): «Traer lo nuevo de ERP10» (A21e: conta-erp10-leer y conta_traer_lo_nuevo) trae lo hecho fuera con su
// asiento, y la facturación de ERP10 (conta-cegid-leer, «ultimas») da la numeración que la base exige leída hace menos de 30
// minutos. Si algo falla, lanza: quien llama no emite y lo dice (regla 8).
//
// Nombres de la base entre comillas (regla 40), comprobados en el esquema el 10/12: customer_invoice (series_code,
// fiscal_year, number, status, company_id, account_id); las funciones, las de sus servicios.

import { tabla, mensaje } from '@/modules/conta/services/bd'
import { leerUltimasCegidDatos } from '@/modules/conta/services/cegidService'
import { mirarNumeroErp10, traerPaginaErp10 } from '@/modules/conta/services/erp10ApiService'
import { leerConocidos, meterTrozo } from '@/modules/conta/services/loNuevoService'
import { leerEntre } from '@/modules/conta/erp10/leerLoNuevo'
import { loNuevo } from '@/modules/conta/lib/traer/loNuevo'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { numeroErp10, seriesALeer, seriesDeSumied, sinContabilizar, textoSinContabilizar, type LeidoAntesDeEmitir } from '@/modules/conta/erp10/antesDeEmitir'

/** Lo último que tiene Sumied de una serie de ERP10 en un ejercicio (lo emitido aquí y lo traído), o null. */
async function ultimoEnSumied(accountId: string, companyId: string, ejercicio: number, serie: string): Promise<number | null> {
  const { data, error } = await tabla('customer_invoice').select('number').eq('account_id', accountId).eq('company_id', companyId)
    .eq('fiscal_year', ejercicio).in('series_code', seriesDeSumied(ejercicio, serie)).neq('status', 'borrador').not('number', 'is', null)
    .order('number', { ascending: false }).limit(1)
  if (error) throw new Error(mensaje(`No se ha podido leer lo que tiene Sumied de la serie ${serie}`, error))
  const n = (data ?? [])[0] as { number?: unknown } | undefined
  return n?.number == null ? null : Number(n.number)
}

/**
 * Trae lo hecho fuera en ERP10 desde el día de inicio y lee la numeración de las series que se emiten (y la 2). `avance`
 * dice en palabras por dónde va.
 */
export async function leerErp10AntesDeEmitir(p: { accountId: string; companyId: string; series: readonly string[]; ejercicio: number; quien: string | null },
  avance?: (texto: string) => void): Promise<LeidoAntesDeEmitir> {
  const hasta = hoyEnMadrid()
  // 1 · Lo hecho fuera, con «Traer lo nuevo de ERP10»: desde el día de inicio de la empresa (sin él, no hay «lo nuevo»).
  avance?.('Entrando en ERP10…')
  const primero = await leerConocidos(p.companyId, `${p.ejercicio}-01-01`, hasta)
  const traidas: string[] = []
  let asientos = 0
  let noSe: string[] = []
  if (primero.inicio) {
    const desde = primero.inicio
    const [conocidos, leido] = await Promise.all([
      leerConocidos(p.companyId, desde, hasta),
      leerEntre((q) => traerPaginaErp10(p.companyId, q), desde, hasta, { avance }),
    ])
    const x = loNuevo(leido, conocidos, desde, hasta)
    noSe = x.noSe
    let hechos = 0
    for (const t of x.trozos) {
      avance?.(`Trayendo de ERP10 lo hecho fuera: ${hechos} de ${x.filas.length}…`)
      const r = await meterTrozo(p.companyId, desde, hasta, t, p.quien)
      asientos += r.asientos
      const claves = new Set(t.asientos.map((a) => `${a.clave}|${a.fecha}`))
      for (const f of x.filas) if (claves.has(f.clave) && f.que === 'emitida' && f.factura) traidas.push(f.factura)
      hechos += t.asientos.length
    }
  }
  // 2 · La numeración, leída ahora de la facturación de ERP10 (la base no emite con una lectura de más de 30 minutos).
  avance?.('Leyendo de ERP10 la última factura de cada serie…')
  const series = seriesALeer(p.series)
  const u = await leerUltimasCegidDatos(p.companyId, series, p.ejercicio)
  // 3 · Lo que ERP10 ya numeró y Sumied no tiene.
  const enSumied = new Map<string, number | null>()
  for (const s of series) enSumied.set(s, await ultimoEnSumied(p.accountId, p.companyId, p.ejercicio, s))
  return { leidoAt: u.leidoAt, traidas, asientos, noSe, sinContabilizar: textoSinContabilizar(p.ejercicio, sinContabilizar(u.leidas, enSumied)) }
}

/**
 * EMI2 (Julio, 30/12: «no entiendo cómo se puede tardar tantísimo en emitir una factura») · Lo mismo, para emitir UNA factura, en segundos.
 * leerErp10AntesDeEmitir relee toda la contabilidad de ERP10 desde el día de inicio (2 min 26 s en QBO, medido el 30/12); para numerar una
 * solo hace falta saber que nadie ha usado su número. Dos preguntas a la vez:
 *   · la última de la serie en la facturación de ERP10 (la que la base exige leída hace menos de 30 minutos);
 *   · si la contabilidad de ERP10 tiene ya el número que saldría (lo tecleado a mano que Sumied aún no ha traído).
 * Si alguna dice que ERP10 va por delante, o no se puede asegurar, se relee entero como siempre: así lo de ERP10 entra en Sumied y la base
 * numera detrás, con su fecha en orden. Si ERP10 no contesta, lanza y no se emite. «Facturar el mes» sigue con la lectura entera.
 */
export async function leerErp10ParaUna(p: { accountId: string; companyId: string; serie: string; ejercicio: number; quien: string | null },
  avance?: (texto: string) => void): Promise<LeidoAntesDeEmitir> {
  avance?.(`Comprobando en ERP10 el número de la serie ${p.serie}…`)
  const hoy = hoyEnMadrid()
  const [u, m] = await Promise.all([
    leerUltimasCegidDatos(p.companyId, [p.serie], p.ejercicio),
    // Sin día de inicio no hay «lo nuevo» y no se le pregunta nada a la contabilidad de ERP10 (igual que en la lectura entera).
    leerConocidos(p.companyId, hoy, hoy).then((c) => c.inicio ? mirarNumeroErp10(p.companyId, p.ejercicio, p.serie) : { seguro: true, yaEstan: [] as number[] }),
  ])
  const suyo = await ultimoEnSumied(p.accountId, p.companyId, p.ejercicio, p.serie)
  const delante = sinContabilizar(u.leidas, new Map([[p.serie, suyo]])).length > 0
  if (!delante && m.seguro && !m.yaEstan.length) return { leidoAt: u.leidoAt, traidas: [], asientos: 0, noSe: [], sinContabilizar: '' }
  if (delante || m.yaEstan.length) avance?.('ERP10 tiene facturas que Sumied no conoce: trayéndolas antes de numerar…')
  const r = await leerErp10AntesDeEmitir({ ...p, series: [p.serie] }, avance)
  // Lo que la contabilidad de ERP10 ya numeró tiene que estar ahora en Sumied o en la facturación de ERP10, que es de donde sigue la base:
  // si no, ese número se repetiría.
  const ultimo = Math.max(0, ...m.yaEstan)
  const deLaBase = Math.max(0, ...u.leidas.map((l) => l.ultimo ?? 0), await ultimoEnSumied(p.accountId, p.companyId, p.ejercicio, p.serie) ?? 0)
  if (ultimo > deLaBase) {
    throw new Error(`ERP10 ya tiene la ${numeroErp10(p.ejercicio, p.serie, ultimo)} y no ha entrado en Sumied${r.noSe.length ? `: ${r.noSe[0].replace(/\.$/, '')}` : ''}. Mírala en «Traer lo nuevo de ERP10»`)
  }
  return r
}
