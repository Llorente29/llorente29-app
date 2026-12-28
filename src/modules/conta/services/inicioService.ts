// src/modules/conta/services/inicioService.ts
//
// C06 · Lo que lee el Inicio del producto vendido solo. Todo sale de lo que ya
// existe (encargo C06, 3: «las cifras que hoy se pueden calcular de verdad»):
//   · los saldos del libro a fin de cada mes (conta_saldos_cuentas), para las
//     tres tarjetas de saldo y sus barritas;
//   · el IVA del trimestre (movimientoIva, sin la liquidación);
//   · el próximo pago de las facturas de proveedor (calcularCifras);
//   · lo que hizo lo automático desde ayer (asientos y registro de la IA);
//   · el cierre del mes anterior (fuenteCierre + pasosCierre, como el Libro).
// Lo que falla en una pieza se dice en esa pieza; no tumba el Inicio.

import { leerParametrosEfectivos } from '@/modules/conta/services/parametrosEfectivosService'
import { tabla, mensaje } from '@/modules/conta/services/bd'
import { pasadasSolas } from '@/modules/conta/services/pasadaSolaService'
import { movimientoIva } from '@/modules/conta/services/librosService'
import { listarFacturasDeLaCuenta } from '@/modules/conta/services/proveedorService'
import { calcularCifras } from '@/modules/conta/lib/cifras'
import { esFirmaAutomatica } from '@/modules/conta/lib/autor'
import { trimestreDe } from '@/modules/conta/lib/inicio'
import type { PerfilFiscal } from '@/modules/conta/lib/plazosImpuestos'
import { filtrar, ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import { colaPorRevisar } from '@/modules/conta/documentos/recibidas'
import { leerDocumentos } from '@/modules/conta/services/documentosService'

type Fila = Record<string, unknown>

/** IVA del trimestre del mes: repercutido (477) − soportado (472), hasta hoy. */
export async function ivaDelTrimestre(accountId: string, companyId: string, mes: string, hoy: string) {
  const t = trimestreDe(mes)
  const hasta = t.hasta < hoy ? t.hasta : hoy
  const [repercutido, soportado] = await Promise.all([
    movimientoIva(accountId, companyId, 'issued', t.desde, hasta),
    movimientoIva(accountId, companyId, 'received', t.desde, hasta),
  ])
  return { trimestre: t.nombre, repercutido, soportado, aPagar: Math.round((repercutido - soportado) * 100) / 100 }
}

/** La fecha del próximo pago a proveedores (o la más vieja vencida), o null si no hay ninguno pendiente con fecha. */
export async function proximoPago(accountId: string, hoy: string): Promise<string | null> {
  const f = await listarFacturasDeLaCuenta(accountId)
  return calcularCifras(f, hoy).proximoPago?.fecha ?? null
}

export interface HechoDesdeAyer {
  asientosSolos: number; asientosParaRevisar: number; datosDeLaEmpresa: number
  /** E04 · Las facturas que he pasado solas a esta sociedad (iban a su nombre). Null si no se ha podido saber. */
  pasadasSolas: number | null
}

/** Lo que hizo lo automático desde ayer a las 00:00 de Madrid. */
export async function hechoDesdeAyer(companyId: string, desde: string): Promise<HechoDesdeAyer> {
  const [validados, propuestos, ia, solas] = await Promise.all([
    tabla('journal_entry').select('validated_by_name').eq('company_id', companyId).gte('validated_at', desde).eq('status', 'validado'),
    tabla('journal_entry').select('id', { count: 'exact', head: true }).eq('company_id', companyId).gte('created_at', desde).eq('status', 'propuesto').is('created_by', null),
    tabla('ai_action_log').select('id', { count: 'exact', head: true }).eq('company_id', companyId).gte('done_at', desde).is('undone_at', null),
    // E04 · Si no se puede saber, la línea no sale (no se pinta un 0 que no es).
    pasadasSolas(companyId, desde).then((r) => r.n).catch(() => null),
  ])
  for (const r of [validados, propuestos, ia]) if (r.error) throw new Error(mensaje('No se ha podido leer lo que he hecho', r.error))
  return {
    asientosSolos: ((validados.data ?? []) as Fila[]).filter((f) => esFirmaAutomatica(typeof f.validated_by_name === 'string' ? f.validated_by_name : null)).length,
    asientosParaRevisar: propuestos.count ?? 0,
    datosDeLaEmpresa: ia.count ?? 0,
    pasadasSolas: solas,
  }
}

/** Ayer a las 00:00 de Madrid, en ISO con su desfase (regla 4). */
export function ayerEnMadrid(hoy: string): string {
  const [y, m, d] = hoy.split('-').map(Number)
  const ayer = new Date(Date.UTC(y, m - 1, d - 1, 12))
  const dia = ayer.toISOString().slice(0, 10)
  // El desfase de Madrid ese día (+01:00 o +02:00), sacado del propio Intl.
  const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ayer))
  const desfase = hora - 12
  return `${dia}T00:00:00+0${desfase}:00`
}

// ── S01 (paso 4) · La bandeja ─────────────────────────────────────────────
// Nombres de la base entre comillas (regla 40), comprobados en producción el
// 17/10: company_tax_profile.vat_period, tax_forms (text[]) y sii.

/** Los modelos que presenta la empresa y cómo declara el IVA; null si aún no tiene perfil fiscal. */
export async function perfilFiscal(companyId: string): Promise<PerfilFiscal | null> {
  const [{ data, error }, ef] = await Promise.all([
    tabla('company_tax_profile').select('vat_period, tax_forms').eq('company_id', companyId).maybeSingle(),
    leerParametrosEfectivos(companyId),   // E5b2: el SII efectivo (el suyo o el del despacho)
  ])
  if (error) throw new Error(mensaje('No se han podido leer tus impuestos', error))
  if (!data) return null
  const f = data as { vat_period: string | null; tax_forms: string[] | null }
  return { modelos: f.tax_forms ?? [], periodoIva: f.vat_period === 'monthly' ? 'monthly' : f.vat_period === 'quarterly' ? 'quarterly' : null, sii: ef.sii }
}

/**
 * Lo mismo para muchas empresas, en una lectura por cada cien. El SII efectivo es el suyo; si no lo dice, el del despacho, que es
 * el mismo para todas: se pregunta una vez (leerParametrosEfectivos). Una empresa sin perfil no está en el mapa.
 */
export async function perfilesFiscales(ids: readonly string[]): Promise<Map<string, PerfilFiscal>> {
  const filas: { company_id: string; vat_period: string | null; tax_forms: string[] | null; sii: boolean | null }[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await tabla('company_tax_profile').select('company_id, vat_period, tax_forms, sii').in('company_id', ids.slice(i, i + 100))
    if (error) throw new Error(mensaje('No se han podido leer los impuestos de tus clientes', error))
    filas.push(...(data as unknown as typeof filas))
  }
  const heredera = filas.find((f) => f.sii === null)
  const delDespacho = heredera ? (await leerParametrosEfectivos(heredera.company_id)).sii : false
  return new Map(filas.map((f) => [f.company_id, {
    modelos: f.tax_forms ?? [], periodoIva: f.vat_period === 'monthly' ? 'monthly' : f.vat_period === 'quarterly' ? 'quarterly' : null, sii: f.sii ?? delDespacho,
  }]))
}

/**
 * S02 · PR 3: las facturas recibidas de los últimos 12 meses que esperan una
 * acción, de UNA lectura: para mirar («Por revisar») y por aclarar («Por
 * aclarar», que antes no contaba nadie). La cuenta de hoy de conta_pendientes.
 */
export async function recibidasPorEstado(companyId: string, hoy: string): Promise<{ paraMirar: number; porAclarar: number }> {
  const { desde, hasta } = ventanaParaRevisar(hoy)
  const d = await leerDocumentos(companyId, desde, hasta)
  const facturas = d.filas.filter((x) => x.tipo === 'factura')
  // D03 · punto 11: «para mirar» es la cola de la ficha (colaPorRevisar), la misma que cuenta su «1 de N».
  return { paraMirar: colaPorRevisar(d.filas).length, porAclarar: filtrar(facturas, 'por-aclarar').length }
}
