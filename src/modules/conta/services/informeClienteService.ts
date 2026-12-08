// src/modules/conta/services/informeClienteService.ts
//
// E6d · Lo que leen el «Informe para el cliente» y la pantalla «Análisis»: una sola llamada a conta_informe_cliente
// (migración 20261214T0300_e6d_informe_cliente; solo lee, con la RLS de quien lee).
// E6i · Y la imagen con que sale el informe (analisis/imagen.ts): la fila de la cuenta, si es asesoría, la empresa y el logotipo.

import { rpc, tabla } from '@/modules/conta/services/bd'
import { aInformeCliente, type InformeCliente, type Modelo } from '@/modules/conta/lib/informeCliente'
import { aInformePlataformas, type InformePlataformas } from '@/modules/conta/lib/informePlataformas'
import { aAnaliticaMeses, type AnaliticaMeses } from '@/modules/conta/lib/analiticaMeses'
import { hayDespacho, imagenDelInforme, type ImagenInforme, type OrigenLogoInforme } from '@/modules/conta/analisis/imagen'
import { logoDeBlob, logoParaPdf } from '@/modules/conta/services/ventasService'

/** «2026-10» o cualquier fecha del mes («2026-10-15») → el primer día del mes, que es lo que pide la base. */
export function primerDiaDelMes(mes: string): string {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(mes)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new Error(`El mes del informe tiene que ser «AAAA-MM» (llega «${mes}»).`)
  return `${m[1]}-${m[2]}-01`
}

/** Los datos del informe de una empresa y un mes, en el modelo oficial (abreviado si no se dice otro). */
export async function leerInformeCliente(companyId: string, mes: string, modelo: Modelo = 'abreviado'): Promise<InformeCliente> {
  const datos = await rpc<unknown>('conta_informe_cliente', { p_company: companyId, p_mes: primerDiaDelMes(mes), p_modelo: modelo })
  return aInformeCliente(datos)
}

type Fila = Record<string, unknown>
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** El logotipo, bajado para el PDF. Si no se puede (no está, no se lee), sin logotipo: el informe sale igual. */
async function bajarLogo(o: OrigenLogoInforme): Promise<ImagenInforme['logo']> {
  if (!o) return null
  try {
    if (o.tipo === 'ruta') return await logoParaPdf(o.ruta)
    const r = await fetch(o.url)
    return r.ok ? await logoDeBlob(await r.blob()) : null
  } catch { return null }
}

/**
 * E6i · La imagen del informe de una empresa: la del despacho si la cuenta lo es; si no, la de la empresa. La fila de la
 * cuenta y la de la empresa van con «*» (las columnas del despacho llegan con la 20261215T0100 y company.color con la 0460:
 * sin ellas, la imagen sale con lo de fábrica). Si la base no deja leer la cuenta, lanza con su porqué.
 */
export async function leerImagenInforme(cuenta: string, companyId: string): Promise<ImagenInforme> {
  const [fc, fe, soy] = await Promise.all([
    tabla('accounts').select('*').eq('id', cuenta).maybeSingle(),
    tabla('company').select('*').eq('account_id', cuenta).eq('id', companyId).maybeSingle(),
    rpc<{ asesoria?: boolean; clientes?: number } | null>('conta_despacho_soy', { p_account: cuenta }).catch(() => null),
  ])
  if (fc.error) throw new Error(`No se ha podido leer la imagen del despacho (${fc.error.message}).`)
  const c = (fc.data as Fila | null) ?? null
  const e = (fe.data as Fila | null) ?? {}
  const asesoria = soy?.asesoria === true || (soy?.clientes ?? 0) > 0
  let rutaDespacho: string | null = null
  if (hayDespacho(c, asesoria) && !txt(c?.logo_url) && txt(c?.despacho_empresa_id)) {
    const d = await tabla('company').select('logo_path').eq('account_id', cuenta).eq('id', String(c?.despacho_empresa_id)).maybeSingle()
    rutaDespacho = txt((d.data as Fila | null)?.logo_path)
  }
  const { imagen, logo } = imagenDelInforme({
    cuenta: c, asesoria, rutaLogoEmpresaDespacho: rutaDespacho,
    empresa: { nombre: txt(e.legal_name) ?? txt(e.trade_name) ?? '', correo: txt(e.email), telefono: txt(e.phone), color: txt(e.color), logoPath: txt(e.logo_path) },
  })
  return { ...imagen, logo: await bajarLogo(logo) }
}

/**
 * E6pdf · Lo que cuestan las plataformas y lo que vende cada marca en el mes (conta_informe_plataformas, migración
 * 20261215T0320; solo lee). null si la base aún no tiene la función (la tanda no está aplicada) o no contesta: el
 * informe sale igual, con las ventas por marca de conta_informe_cliente y sin la tabla de plataformas, y lo dice.
 */
export async function leerInformePlataformas(companyId: string, mes: string): Promise<InformePlataformas | null> {
  try {
    return aInformePlataformas(await rpc<unknown>('conta_informe_plataformas', { p_company: companyId, p_mes: primerDiaDelMes(mes) }))
  } catch {
    return null
  }
}

/**
 * E6an · La analítica por local y por marca de los 24 meses hasta el mes (conta_analitica_meses, migración
 * 20261216T0410; solo lee), para la pestaña «Analítica» de Análisis. Lanza con su porqué si la base no contesta.
 */
export async function leerAnaliticaMeses(companyId: string, mes: string): Promise<AnaliticaMeses> {
  return aAnaliticaMeses(await rpc<unknown>('conta_analitica_meses', { p_company: companyId, p_mes: primerDiaDelMes(mes) }))
}
