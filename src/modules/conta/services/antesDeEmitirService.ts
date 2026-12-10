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
import { traerPaginaErp10 } from '@/modules/conta/services/erp10ApiService'
import { leerConocidos, meterTrozo } from '@/modules/conta/services/loNuevoService'
import { leerEntre } from '@/modules/conta/erp10/leerLoNuevo'
import { loNuevo } from '@/modules/conta/lib/traer/loNuevo'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { seriesALeer, seriesDeSumied, sinContabilizar, textoSinContabilizar, type LeidoAntesDeEmitir } from '@/modules/conta/erp10/antesDeEmitir'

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
