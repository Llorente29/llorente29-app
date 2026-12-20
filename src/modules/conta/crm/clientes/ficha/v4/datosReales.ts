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
import { mensaje, rpcFilas, tabla } from '@/modules/conta/services/bd'
import { FORMA } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import type { PersonaContacto } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { TIPOS_CERTIFICADO } from '@/modules/conta/certificados/modelo'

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
  const [f, c, ce, g, dz] = await Promise.all([
    tabla('customer_fiscal').select('payment_method, equivalence_surcharge, retencion:withholding_rate_id(rate, name)').eq('account_id', cuenta).eq('party_id', partyId).maybeSingle(),
    tabla('conta_cobro_cliente').select('forma_cobro').eq('account_id', cuenta).eq('party_id', partyId).limit(20),
    tabla('conta_cyn_certificado').select('tipo, caduca_el').eq('account_id', cuenta).eq('party_id', partyId).is('baja', null).order('caduca_el', { ascending: false }).limit(10),
    tabla('conta_gc_cliente').select('nombre, correo').eq('account_id', cuenta).eq('party_id', partyId).limit(10),
    // V4 · El NIF se casa en la base (conta_nif_normal), como las facturas y la medición.
    n.length >= 8 ? rpcFilas('conta_cegid_clientes_por_nif', { p_cuenta: cuenta, p_nif: n }).select('nombre_comercial, email, telefonos').limit(10) : Promise.resolve({ data: [], error: null }),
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

/** Un dato de la columna con su fuente aparte (va en el title, no en el texto: D2). */
export interface DatoConFuente { valor: string; fuente: string | null }
export interface DatosFiscalesLado { iva: DatoConFuente | null; retencion: DatoConFuente | null; formaCobro: DatoConFuente | null; certificado: DatoConFuente | null; certificadoCaducado: boolean }

/**
 * IVA, retención, forma de cobro y certificado: lo de Sumied (customer_fiscal) manda; si no lo tiene, lo de su última factura
 * de DiezREC. La fuente va aparte (el title). Lo que no está, null (se enseña con «Mostrar vacíos»: no se inventa).
 */
export function datosFiscalesLado(r: DatosReales | null, cegid: { iva: string | null; retencionPct: number | null; fecha: string | null } | null, hoy: string): DatosFiscalesLado {
  const tasa = r?.fiscal?.retencion?.rate
  const retSumied = tasa != null && Number.isFinite(Number(tasa)) ? `${pct(Number(tasa))}${r?.fiscal?.retencion?.name ? ` · ${r.fiscal.retencion.name}` : ''}` : null
  const deDiezrec = `Última factura de DiezREC${cegid?.fecha ? ` (${diaMesAnio(cegid.fecha)})` : ''}`
  const recargo = !!r?.fiscal?.equivalence_surcharge
  const formas = [...(r?.formasCobro ?? []).map((f) => FORMA[f] ?? f), ...(r?.fiscal?.payment_method ? [PAGO[r.fiscal.payment_method] ?? r.fiscal.payment_method] : [])]
  const vivo = (r?.certificados ?? []).find((c) => !!c.caduca_el) ?? null
  const caducado = !!vivo?.caduca_el && vivo.caduca_el.slice(0, 10) < hoy
  const tipo = vivo?.tipo ? TIPOS_CERTIFICADO[vivo.tipo] ?? vivo.tipo : null
  return {
    iva: cegid?.iva ? { valor: `${cegid.iva}${recargo ? ' · con recargo de equivalencia' : ''}`, fuente: deDiezrec }
      : recargo ? { valor: 'Con recargo de equivalencia', fuente: 'Ficha fiscal de Sumied' } : null,
    retencion: retSumied ? { valor: retSumied, fuente: 'Ficha fiscal de Sumied' }
      : cegid?.retencionPct != null ? { valor: pct(cegid.retencionPct), fuente: deDiezrec } : null,
    formaCobro: formas.length ? { valor: [...new Set(formas)].join(' · '), fuente: 'Cobros y ficha fiscal de Sumied' } : null,
    certificado: vivo?.caduca_el ? { valor: `${tipo ? `${tipo} · ` : ''}${caducado ? 'caducó' : 'caduca'} el ${diaMesAnio(vivo.caduca_el)}`, fuente: 'Certificados del despacho' } : null,
    certificadoCaducado: caducado,
  }
}

/** El nombre sin acentos, signos ni forma societaria final («Talleres García, S.L.» → «talleres garcia»). */
const nombreNormal = (x: string) => x.trim().replace(FORMA_FINAL, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[^a-z0-9]+/).filter(Boolean).join(' ')
const FORMA_FINAL = /(^|[\s,])(s\.?\s?l\.?(\s?u\.?)?|s\.?\s?a\.?(\s?u\.?)?|s\.?\s?c\.?(\s?p\.?)?|s\.?\s?coop\.?|c\.?\s?b\.?|s\.?\s?l\.?\s?l\.?\s?p\.?)\s*$/i

/**
 * Revisión 2 (20/12) · ¿Es el nombre de la propia empresa y no el de una persona? Si lleva forma societaria («…, S.L.»), o si
 * TODO su nombre, palabra a palabra, está en el del cliente sin ella («Talleres García» o «Talleres Levante» frente a
 * «Talleres Ejemplo del Levante, S.L.»). Antes bastaba UNA palabra en común, y «María García» (una persona que paga) se
 * tomaba por «Talleres García, S.L.».
 */
export function esLaEmpresa(nombre: string, cliente: string): boolean {
  if (FORMA_FINAL.test(nombre.trim())) return true
  const n = nombreNormal(nombre).split(' ').filter(Boolean)
  const c = new Set(nombreNormal(cliente).split(' '))
  return n.length > 0 && n.every((w) => c.has(w))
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
  // D5 · El cliente de GoCardless suele ser la propia empresa («Talleres Levante»): eso no es una persona de contacto.
  r.gc.forEach((g, i) => {
    const correo = g.correo?.trim() || null
    if (!g.nombre?.trim() || esLaEmpresa(g.nombre, nombreCliente)) return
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

/**
 * V1 (19/12) · Desde cuándo está cada trámite importado en su paso: el MOVED_TIME de la copia cruda de Bitrix24
 * (conta_crm_bitrix_crudo, clave «tipo:bitrix_id» = externo_id), la misma vara que conta_crm_hoy_fichas. Por id de registro.
 */
export async function leerMovidosBitrix(cuenta: string, registros: readonly { id: string; externo_id: string | null }[]): Promise<Map<string, string>> {
  // Solo los trámites copiados de Bitrix24 (externo_id «t<número>:<id>», como RE_TRAMITE).
  const de = registros.filter((r) => /^t\d+:/.test(r.externo_id ?? ''))
  if (!de.length) return new Map()
  const ids = [...new Set(de.map((r) => r.externo_id!.slice(r.externo_id!.indexOf(':') + 1)))]
  const r = await tabla('conta_crm_bitrix_crudo').select('tipo, bitrix_id, movido:datos->>MOVED_TIME, movido2:datos->>movedTime').eq('account_id', cuenta).in('bitrix_id', ids).limit(1000)
  const filasC = filas<{ tipo: string; bitrix_id: string; movido: string | null; movido2: string | null }>(r, 'cuándo se movieron sus trámites en Bitrix24')
  const porClave = new Map(filasC.map((c) => [`${c.tipo}:${c.bitrix_id}`, c.movido || c.movido2 || null]))
  const out = new Map<string, string>()
  for (const x of de) { const m = porClave.get(x.externo_id!); if (m && !Number.isNaN(Date.parse(m))) out.set(x.id, m) }
  return out
}

export function useMovidosBitrix(cuenta: string | null, registros: readonly { id: string; externo_id: string | null }[] | null) {
  const claves = (registros ?? []).map((r) => r.id).sort().join(',')
  return useQuery({ queryKey: ['crm', cuenta, 'ficha-movidos-bitrix', claves], enabled: !!cuenta && !!registros, staleTime: 60_000, retry: false,
    queryFn: () => leerMovidosBitrix(cuenta!, registros ?? []) })
}
