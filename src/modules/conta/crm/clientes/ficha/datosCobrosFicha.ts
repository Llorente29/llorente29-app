// src/modules/conta/crm/clientes/ficha/datosCobrosFicha.ts
//
// FD5 · Las lecturas EXTRA de «Contratado» y «Cobros y facturas». SOLO `select`: nada escribe, ninguna función de cobros
// (`.rpc`) y nada de emisión. Todo con RLS y SIEMPRE con account_id (regla 9: la plantilla `Folvy Interno`
// 00000000-0000-0000-0000-000000000001 comparte tablas). Lo que ya lee la ficha (suscripciones, cobros, mandato, Debe)
// no se vuelve a leer: viene de `useLoQuePaga` / `leerCobrosCliente`.
//
// Tablas y columnas, comprobadas contra las migraciones del repositorio (regla 40; la lista está pegada en el PR):
//   conta_cobro_cliente   (company_id, party_id, account_id, forma_cobro, gc_cliente_id, codigo_cliente)
//   conta_gc_mandato      (company_id, gc_id, account_id, gc_cliente_id, estado, referencia, banco, cuenta_pais, cuenta_final)
//   conta_gc_suscripcion  (company_id, gc_id, account_id, gc_cliente_id, intervalo, cada)
//   conta_cegid_factura   (company_id, account_id, ejercicio, serie, codigo, cliente, nif, fecha_cegid, base, iva,
//                          porcentaje_retencion, total, lineas, leido_at)
//   party                 (account_id, id, tax_id) · solo se lee
//   customer_invoice      (id, account_id, company_id, status, doc_type, number_text, issue_date, party_id, total)
//   conta_linea           (id, account_id, party_id, servicio_id, tipo, detalle, importe_propio, desde)
//   conta_servicio        (id, account_id, nombre)
import { useQuery } from '@tanstack/react-query'
import { mensaje, rpcFilas, tabla } from '@/modules/conta/services/bd'
import { fechaDeCegid, type FacturaCegidBruta, type FacturaSumiedBruta, type LineaSueltaBruta, type MandatoBruto, type PeriodoSuscripcion } from '@/modules/conta/crm/clientes/ficha/modeloContratado'

export interface FilaCobroCliente { company_id: string; forma_cobro: string | null; gc_cliente_id: string | null; codigo_cliente: number | null }
export interface FilaMandato extends MandatoBruto { company_id: string; gc_id: string; gc_cliente_id: string | null }
export interface FilaPeriodo { gc_id: string; intervalo: string | null; cada: number | null }

export interface DatosCobrosFicha {
  cobroCliente: FilaCobroCliente[]
  mandatos: FilaMandato[]
  periodos: PeriodoSuscripcion[]
  facturasCegid: FacturaCegidBruta[]
  facturasSumied: FacturaSumiedBruta[]
  sueltas: LineaSueltaBruta[]
  /** nombre de servicio por id (para los trabajos sueltos). */
  servicios: Map<string, string>
  /** Datos reales (19/12) · La primera factura (DiezREC o Sumied, AAAA-MM-DD): «Cliente desde» de verdad, no la importación. */
  primeraFactura: string | null
  /** El IVA y la retención de su última factura de DiezREC (null si no tiene): los datos fiscales de la columna izquierda. */
  fiscalCegid: { iva: string | null; retencionPct: number | null; fecha: string | null } | null
}

/** «B12345678», «b-12.345.678» → «B12345678». Para casar el NIF de la ficha con el de DiezREC. */
export const nifLimpio = (x: string | null | undefined): string => (x ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()

/** El IVA (%) de una factura: iva / base, redondeado a entero (21, 10, 4, 0); null si no se puede saber. */
export function ivaPctDe(base: number | string | null, iva: number | string | null): number | null {
  const b = Number(base), i = Number(iva)
  if (base == null || iva == null || !Number.isFinite(b) || !Number.isFinite(i) || b <= 0) return null
  return Math.round((i / b) * 100)
}

/**
 * V3 (19/12) · El IVA de una factura de DiezREC: los tipos DISTINTOS de sus líneas (porcentajeIva), «21 %» o «21 % y exento».
 * El cociente iva/base solo si no hay líneas con tipo (con dos tipos, el cociente da un 17 % que no existe).
 */
export function ivaDeFactura(lineas: unknown, base: number | string | null, iva: number | string | null): string | null {
  const tipos = [...new Set((Array.isArray(lineas) ? lineas : [])
    .map((l) => (l && typeof l === 'object' ? (l as { porcentajeIva?: unknown }).porcentajeIva : null))
    .filter((x) => x != null && x !== '' && Number.isFinite(Number(x))).map(Number))].sort((a, b) => b - a)
  const texto = (n: number) => (n === 0 ? 'exento' : `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`)
  if (tipos.length) { const t = tipos.map(texto); return t.length === 1 ? (t[0] === 'exento' ? 'Exento' : t[0]) : `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` }
  const p = ivaPctDe(base, iva)
  return p == null ? null : p === 0 ? 'Exento' : `${p} %`
}

const ok = <T,>(r: { data: unknown; error: { message: string } | null }, que: string): T[] => {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error))
  return (r.data ?? []) as T[]
}

/** AAAAMMDD de hace `meses` meses (para acotar fecha_cegid, que es un entero). */
const corteCegid = (hoy: string, meses: number): number => {
  const t = Number(hoy.slice(0, 4)) * 12 + (Number(hoy.slice(5, 7)) - 1) - meses
  return (Math.floor(t / 12) * 10000) + (((t % 12) + 1) * 100) + 1
}
const corteIso = (hoy: string, meses: number): string => {
  const c = String(corteCegid(hoy, meses))
  return `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}`
}

export async function leerCobrosFicha(cuenta: string, partyId: string, hoy: string): Promise<DatosCobrosFicha> {
  const anio = Number(hoy.slice(0, 4))
  const [cobroR, sueltasR, sumiedR, partyR, primeraSumiedR] = await Promise.all([
    tabla('conta_cobro_cliente').select('company_id, forma_cobro, gc_cliente_id, codigo_cliente').eq('account_id', cuenta).eq('party_id', partyId).limit(50),
    tabla('conta_linea').select('id, servicio_id, detalle, importe_propio, desde').eq('account_id', cuenta).eq('party_id', partyId).eq('tipo', 'suelto').gte('desde', `${anio}-01-01`).limit(500),
    tabla('customer_invoice').select('id, number_text, issue_date, total, doc_type').eq('account_id', cuenta).eq('party_id', partyId).eq('status', 'emitida').gte('issue_date', corteIso(hoy, 12)).order('issue_date', { ascending: false }).limit(500),
    // Datos reales · El NIF de la ficha (solo se lee): un cliente recién importado no tiene aún su código de DiezREC atado.
    tabla('party').select('tax_id').eq('account_id', cuenta).eq('id', partyId).limit(1),
    tabla('customer_invoice').select('issue_date').eq('account_id', cuenta).eq('party_id', partyId).eq('status', 'emitida').order('issue_date', { ascending: true }).limit(1),
  ])
  const taxId = ok<{ tax_id: string | null }>(partyR, 'su NIF')[0]?.tax_id ?? null
  const nif = nifLimpio(taxId)
  const cobroCliente = ok<FilaCobroCliente>(cobroR, 'cómo paga')
  const sueltas = ok<LineaSueltaBruta>(sueltasR, 'sus trabajos sueltos')
  const sids = [...new Set(sueltas.map((x) => x.servicio_id).filter((x): x is string => !!x))]
  const gcs = [...new Set(cobroCliente.map((x) => x.gc_cliente_id).filter((x): x is string => !!x))]
  const empresas = [...new Set(cobroCliente.filter((x) => x.codigo_cliente !== null).map((x) => x.company_id))]
  const codigos = [...new Set(cobroCliente.map((x) => x.codigo_cliente).filter((x): x is number => x !== null))]
  const [ma, pe, fs, fc, fn, pc] = await Promise.all([
    gcs.length ? tabla('conta_gc_mandato').select('company_id, gc_id, gc_cliente_id, estado, referencia, banco, cuenta_pais, cuenta_final').eq('account_id', cuenta).in('gc_cliente_id', gcs).limit(100) : Promise.resolve({ data: [], error: null }),
    gcs.length ? tabla('conta_gc_suscripcion').select('gc_id, intervalo, cada').eq('account_id', cuenta).in('gc_cliente_id', gcs).limit(500) : Promise.resolve({ data: [], error: null }),
    sids.length ? tabla('conta_servicio').select('id, nombre').eq('account_id', cuenta).in('id', sids).limit(500) : Promise.resolve({ data: [], error: null }),
    codigos.length ? tabla('conta_cegid_factura').select('company_id, ejercicio, serie, codigo, cliente, nif, fecha_cegid, base, iva, porcentaje_retencion, total, lineas, leido_at').eq('account_id', cuenta).in('company_id', empresas).in('cliente', codigos).gte('fecha_cegid', corteCegid(hoy, 12)).limit(1000) : Promise.resolve({ data: [], error: null }),
    // Y por NIF (DiezREC lo guarda en cada factura), los 12 meses y la primera de todas.
    // V4 (19/12) · El NIF se casa EN LA BASE (conta_nif_normal, la misma vara que medir_ficha.sql): «B-12.345.678» entra.
    nif.length >= 8 ? rpcFilas('conta_cegid_facturas_por_nif', { p_cuenta: cuenta, p_nif: nif }).select('company_id, ejercicio, serie, codigo, cliente, nif, fecha_cegid, base, iva, porcentaje_retencion, total, lineas, leido_at').gte('fecha_cegid', corteCegid(hoy, 12)).limit(1000) : Promise.resolve({ data: [], error: null }),
    nif.length >= 8 ? rpcFilas('conta_cegid_facturas_por_nif', { p_cuenta: cuenta, p_nif: nif }).select('fecha_cegid').gt('fecha_cegid', 19000101).order('fecha_cegid', { ascending: true }).limit(1) : Promise.resolve({ data: [], error: null }),
  ])
  // Una factura de Cegid es de este cliente solo si su (empresa, código de cliente) es uno de los atados a la ficha.
  const parejas = new Set(cobroCliente.filter((x) => x.codigo_cliente !== null).map((x) => `${x.company_id}|${x.codigo_cliente}`))
  type Cegid = FacturaCegidBruta & { cliente: number | null; nif: string | null; base: number | string | null; iva: number | string | null; porcentaje_retencion: number | string | null }
  const porCodigo = ok<Cegid>(fc, 'sus facturas de Cegid').filter((f) => parejas.has(`${f.company_id}|${f.cliente}`))
  const porNif = ok<Cegid>(fn, 'sus facturas de Cegid por NIF')
  const unicas = new Map<string, Cegid>()
  for (const f of [...porCodigo, ...porNif]) unicas.set(`${f.company_id}|${f.ejercicio}|${f.serie}|${f.codigo}`, f)
  const facturasCegid = [...unicas.values()]
  const ultima = [...facturasCegid].sort((a, b) => (b.fecha_cegid ?? 0) - (a.fecha_cegid ?? 0))[0] ?? null
  const fechas = [
    fechaDeCegid(ok<{ fecha_cegid: number | null }>(pc, 'su primera factura de Cegid')[0]?.fecha_cegid ?? null),
    ok<{ issue_date: string }>(primeraSumiedR, 'su primera factura de Sumied')[0]?.issue_date?.slice(0, 10) ?? null,
    ...facturasCegid.map((f) => fechaDeCegid(f.fecha_cegid)),
  ].filter((x): x is string => !!x).sort()
  return {
    primeraFactura: fechas[0] ?? null,
    fiscalCegid: ultima ? {
      iva: ivaDeFactura(ultima.lineas, ultima.base, ultima.iva),
      retencionPct: ultima.porcentaje_retencion == null || !Number.isFinite(Number(ultima.porcentaje_retencion)) ? null : Number(ultima.porcentaje_retencion),
      fecha: fechaDeCegid(ultima.fecha_cegid),
    } : null,
    cobroCliente,
    mandatos: ok<FilaMandato>(ma, 'su mandato'),
    periodos: ok<FilaPeriodo>(pe, 'el periodo de sus cuotas').map((p) => ({ gcId: p.gc_id, intervalo: p.intervalo, cada: p.cada })),
    facturasCegid,
    facturasSumied: ok<FacturaSumiedBruta>(sumiedR, 'sus facturas de Sumied'),
    sueltas,
    servicios: new Map(ok<{ id: string; nombre: string }>(fs, 'los servicios').map((x) => [x.id, x.nombre])),
  }
}

export const claveCobrosFicha = (cuenta: string | null, partyId: string) => ['crm', cuenta, 'ficha360-cobros-fd5', partyId] as const

export function useCobrosFicha(cuenta: string | null, partyId: string, hoy: string) {
  return useQuery({
    queryKey: claveCobrosFicha(cuenta, partyId),
    enabled: !!cuenta && !!partyId,
    staleTime: 60_000,
    retry: false,
    queryFn: () => leerCobrosFicha(cuenta!, partyId, hoy),
  })
}
