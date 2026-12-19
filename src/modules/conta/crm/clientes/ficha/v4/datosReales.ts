// src/modules/conta/crm/clientes/ficha/v4/datosReales.ts
//
// Ficha v4 con datos reales (19/12) · Lo que la maqueta enseña y la ficha no leía, de las fuentes que ya están en la base.
// SOLO `select`, con RLS y SIEMPRE con account_id (regla 9). Nada escribe; party, customer_fiscal, conta_cobro_cliente y
// los de GoCardless y DiezREC solo se leen.
//
// Regla 40 · Tablas y columnas, comprobadas en el esquema de staging (estructura/staging, 19/12; la lista está en el PR):
//   customer_fiscal       (account_id, party_id, payment_method, equivalence_surcharge, withholding_rate_id → withholding_rate)
//   withholding_rate      (id, rate, name) · por la clave customer_fiscal_withholding_rate_id_fkey
//   conta_cobro_cliente   (account_id, party_id, forma_cobro)
//   conta_cyn_certificado (account_id, party_id, tipo, caduca_el, baja)
//   conta_gc_cliente      (account_id, party_id, nombre, correo)
//   conta_cegid_cliente   (account_id, nif, nombre_comercial, email, telefonos)
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { FORMA } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import type { PersonaContacto } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export interface FilaFiscalExtra { payment_method: string | null; equivalence_surcharge: boolean | null; retencion: { rate: number | string | null; name: string | null } | null }
export interface FilaCertificado { tipo: string | null; caduca_el: string | null }
export interface FilaGcCliente { nombre: string | null; correo: string | null }
export interface FilaCegidCliente { nombre_comercial: string | null; email: string | null; telefonos: string | null }

export interface DatosReales {
  fiscal: FilaFiscalExtra | null
  formasCobro: string[]
  certificados: FilaCertificado[]
  gc: FilaGcCliente[]
  cegid: FilaCegidCliente[]
}

const nifLimpio = (x: string | null | undefined): string => (x ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()

function filas<T>(r: { data: unknown; error: { message: string } | null }, que: string): T[] {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error))
  return (Array.isArray(r.data) ? r.data : r.data ? [r.data] : []) as T[]
}

export async function leerDatosReales(cuenta: string, partyId: string, nif: string | null): Promise<DatosReales> {
  const n = nifLimpio(nif)
  const nifs = [...new Set([n, (nif ?? '').trim()].filter((x) => x.length >= 8))]
  const [f, c, ce, g, dz] = await Promise.all([
    tabla('customer_fiscal').select('payment_method, equivalence_surcharge, retencion:withholding_rate_id(rate, name)').eq('account_id', cuenta).eq('party_id', partyId).maybeSingle(),
    tabla('conta_cobro_cliente').select('forma_cobro').eq('account_id', cuenta).eq('party_id', partyId).limit(20),
    tabla('conta_cyn_certificado').select('tipo, caduca_el').eq('account_id', cuenta).eq('party_id', partyId).is('baja', null).order('caduca_el', { ascending: false }).limit(10),
    tabla('conta_gc_cliente').select('nombre, correo').eq('account_id', cuenta).eq('party_id', partyId).limit(10),
    nifs.length ? tabla('conta_cegid_cliente').select('nombre_comercial, email, telefonos').eq('account_id', cuenta).in('nif', nifs).limit(10) : Promise.resolve({ data: [], error: null }),
  ])
  return {
    fiscal: filas<FilaFiscalExtra>(f, 'sus datos fiscales')[0] ?? null,
    formasCobro: [...new Set(filas<{ forma_cobro: string | null }>(c, 'cómo paga').map((x) => x.forma_cobro).filter((x): x is string => !!x))],
    certificados: filas<FilaCertificado>(ce, 'sus certificados'),
    gc: filas<FilaGcCliente>(g, 'su cliente de GoCardless'),
    cegid: filas<FilaCegidCliente>(dz, 'su ficha de DiezREC'),
  }
}

export function useDatosReales(cuenta: string | null, partyId: string, nif: string | null, listo: boolean) {
  return useQuery({ queryKey: ['crm', cuenta, 'ficha-datos-reales', partyId, nif ?? ''], enabled: !!cuenta && !!partyId && listo, staleTime: 60_000, retry: false,
    queryFn: () => leerDatosReales(cuenta!, partyId, nif) })
}

// ── Lo puro (tests/unit/modules/conta/crm/fichaV4DatosReales.test.ts) ─────────────────────────────────────────────────

const PAGO: Record<string, string> = { transfer: 'Transferencia', direct_debit: 'Domiciliación', card: 'Tarjeta', cash: 'Efectivo', prepaid: 'Pago adelantado' }
const pct = (n: number) => `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`
const diaMesAnio = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }

export interface DatosFiscalesLado { iva: string | null; retencion: string | null; formaCobro: string | null; certificado: string | null; certificadoCaducado: boolean }

/**
 * IVA, retención, forma de cobro y certificado, con su fuente cuando no es Sumied: lo de Sumied (customer_fiscal) manda; si no
 * lo tiene, lo de su última factura de DiezREC, dicho («21 % · última factura de DiezREC»). Lo que no está, null (se enseña
 * con «Mostrar vacíos»: no se inventa).
 */
export function datosFiscalesLado(r: DatosReales | null, cegid: { ivaPct: number | null; retencionPct: number | null; fecha: string | null } | null, hoy: string): DatosFiscalesLado {
  const tasa = r?.fiscal?.retencion?.rate
  const retSumied = tasa != null && Number.isFinite(Number(tasa)) ? `${pct(Number(tasa))}${r?.fiscal?.retencion?.name ? ` · ${r.fiscal.retencion.name}` : ''}` : null
  const deCegid = (n: number | null) => (n == null ? null : `${pct(n)} · última factura de DiezREC`)
  const iva = cegid?.ivaPct != null ? deCegid(cegid.ivaPct) : null
  const formas = [...(r?.formasCobro ?? []).map((f) => FORMA[f] ?? f), ...(r?.fiscal?.payment_method ? [PAGO[r.fiscal.payment_method] ?? r.fiscal.payment_method] : [])]
  const vivo = (r?.certificados ?? []).find((c) => !!c.caduca_el) ?? null
  const caducado = !!vivo?.caduca_el && vivo.caduca_el.slice(0, 10) < hoy
  return {
    iva: iva ? `${iva}${r?.fiscal?.equivalence_surcharge ? ' · con recargo de equivalencia' : ''}` : r?.fiscal?.equivalence_surcharge ? 'Con recargo de equivalencia' : null,
    retencion: retSumied ?? deCegid(cegid?.retencionPct ?? null),
    formaCobro: formas.length ? [...new Set(formas)].join(' · ') : null,
    certificado: vivo?.caduca_el ? `${vivo.tipo ? `${vivo.tipo} · ` : ''}${caducado ? 'caducó' : 'caduca'} el ${diaMesAnio(vivo.caduca_el)}` : null,
    certificadoCaducado: caducado,
  }
}

/**
 * Las personas de contacto que no están en Bitrix24: quien paga en GoCardless (su nombre y su correo) y el correo y los
 * teléfonos de su ficha de DiezREC. Con su fuente en el papel. Sin repetir un correo o un teléfono que ya esté.
 */
export function personasDeOtrasFuentes(r: DatosReales | null, yaEstan: readonly PersonaContacto[], nombreCliente: string): PersonaContacto[] {
  if (!r) return []
  const vistos = new Set(yaEstan.flatMap((p) => [p.correo?.toLowerCase(), p.telefono?.replace(/\D/g, '')]).filter((x): x is string => !!x))
  const out: PersonaContacto[] = []
  const nuevo = (x: string | null) => { const k = x?.includes('@') ? x.toLowerCase() : x?.replace(/\D/g, ''); if (!k || vistos.has(k)) return false; vistos.add(k); return true }
  r.gc.forEach((g, i) => {
    const correo = g.correo?.trim() || null
    if (!correo || !nuevo(correo)) return
    out.push({ clave: `gc:${i}`, nombre: g.nombre?.trim() || nombreCliente, papel: 'Paga los recibos · GoCardless', canal: 'correo', dato: correo, telefono: null, correo })
  })
  r.cegid.forEach((c, i) => {
    const correo = c.email?.trim() || null
    const telefono = (c.telefonos ?? '').split(/[;,/]| - /).map((t) => t.trim()).find((t) => t.replace(/\D/g, '').length >= 9) ?? null
    const conCorreo = correo && nuevo(correo) ? correo : null
    const conTel = telefono && nuevo(telefono) ? telefono : null
    if (!conCorreo && !conTel) return
    out.push({ clave: `cegid:${i}`, nombre: c.nombre_comercial?.trim() || nombreCliente, papel: 'Ficha de DiezREC', canal: conTel ? 'telefono' : 'correo', dato: conTel ?? conCorreo, telefono: conTel, correo: conCorreo })
  })
  return out
}
