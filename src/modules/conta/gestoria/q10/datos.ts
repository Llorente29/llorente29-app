// src/modules/conta/gestoria/q10/datos.ts
//
// Q10 · Lo que lee «Las facturas de noviembre». SOLO LEE: nada se emite, se
// guarda ni se envía desde aquí (eso es el PR siguiente, con el sí de Julio).
//   · De Sumied, de la empresa (regla 9: todo por company_id, y las fichas por
//     account_id): los cobros del mes de GoCardless, sus suscripciones y
//     mandatos, los enlaces de cada cliente de GoCardless y las fichas atadas.
//     Columnas comprobadas contra producción el 25/11 (regla 40).
//   · De ERP10, por la conexión (conta-erp10-leer, «traer», solo GET): las
//     facturas emitidas de los meses de antes, para la retención de cada
//     cliente (su última factura) y el último número de la serie.

import { tabla, mensaje, rpc } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { traerPaginaErp10 } from '@/modules/conta/services/erp10ApiService'
import type { NotaDelCobro } from '../../../../../supabase/functions/_shared/factura/cobrosDeNota'
import type { CobroQ10, EnlaceQ10, FacturaErp10Q10, FichaQ10, MandatoQ10, SuscripcionQ10 } from './facturasDelMes'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
/** R23f · El país de la dirección, en palabras (los más habituales; los demás, con su código ISO). */
const PAISES: Record<string, string> = { VE: 'Venezuela', PT: 'Portugal', FR: 'Francia', AD: 'Andorra', CO: 'Colombia', AR: 'Argentina', MX: 'México', IT: 'Italia', DE: 'Alemania', GB: 'Reino Unido' }

/** Todas las filas, de 1000 en 1000 (PostgREST corta en 1000): la lectura común (A25, lib/leerTodas). */
const todas = (que: string, pedir: Parameters<typeof leerTodas>[0]): Promise<Fila[]> => leerTodas<Fila>(pedir, que)

export interface DatosQ10 {
  empresa: Fila
  cobros: (CobroQ10 & { descripcion: string | null })[]
  /** Respuesta 4 · El concepto de Cegid que eligió una persona, por cobro suelto («cobro:PM…») o suscripción («suscripcion:SB…»). */
  elegidos: Map<string, string>
  suscripciones: SuscripcionQ10[]
  /** R22c · Con el país de la cuenta (cuenta_pais, comprobada el 28/11): el IBAN oculto de la factura. */
  mandatos: (MandatoQ10 & { final: string | null; pais: string | null })[]
  enlaces: EnlaceQ10[]
  fichas: FichaQ10[]
  /** La 430 de cada ficha en Sumied (company_account_link «customer», principal): el código de su cliente en Cegid. */
  cuentas: Map<string, string>
  /** Q10 (26/11) · El atado de «Clientes y cuotas»: cada ficha con su cliente de GoCardless (conta_cobro_cliente). */
  cobroCliente: { gcClienteId: string; partyId: string }[]
  /** Q10 · respuesta 4 · El código de cliente de cada ficha (conta_cobro_cliente.codigo_cliente): el de Cegid en QBO. */
  codigoCliente: Map<string, number>
  /** Respuesta 4 · Los correos de GoCardless de cada ficha (para proponer su cliente de Cegid por correo). */
  correos: Map<string, string[]>
  /** R21c · El nombre de cada cliente de GoCardless (gc_id → nombre), para el cobro que no tiene ficha. */
  nombresGc: Map<string, string>
  /** NC5a · Los cargos que son de una nota de cargo (gc_id → su número y si ya tiene factura): los factura la nota. */
  notas: Map<string, NotaDelCobro>
}

const finDeMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}

export async function leerFacturasDelMes(cuenta: string, empresa: string, mes: string): Promise<DatosQ10> {
  const [emp, cobros, suscripciones, mandatos, enlaces, cobroCliente, gcClientes] = await Promise.all([
    tabla('company').select('id, legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone')
      .eq('account_id', cuenta).eq('id', empresa).maybeSingle(),
    // A31 · Con el día en que se devolvió (devuelto_el, columna de la 20261210T0300): el mes se cuenta con cómo estaba al cerrarse.
    todas('los cobros de GoCardless', (a, b) => tabla('conta_gc_cobro').select('gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, motivo_es, descripcion, devuelto_el')
      .eq('company_id', empresa).gte('fecha', `${mes}-01`).lte('fecha', finDeMes(mes)).order('gc_id').range(a, b)),
    todas('las suscripciones de GoCardless', (a, b) => tabla('conta_gc_suscripcion').select('gc_id, nombre, gc_cliente_id').eq('company_id', empresa).order('gc_id').range(a, b)),
    todas('los mandatos de GoCardless', (a, b) => tabla('conta_gc_mandato').select('gc_id, gc_cliente_id, cuenta_final, cuenta_pais').eq('company_id', empresa).order('gc_id').range(a, b)),
    todas('los enlaces de GoCardless', (a, b) => tabla('conta_gc_enlace').select('gc_cliente_id, party_id, estado').eq('company_id', empresa).order('gc_cliente_id').range(a, b)),
    // El atado que usa «Clientes y cuotas» (columnas comprobadas el 26/11, regla 40).
    todas('los clientes de GoCardless de cada ficha', (a, b) => tabla('conta_cobro_cliente').select('party_id, gc_cliente_id, codigo_cliente').eq('company_id', empresa).not('gc_cliente_id', 'is', null).order('party_id').range(a, b)),
    // Respuesta 4 · El correo de cada cliente de GoCardless, para proponer su cliente de Cegid (columnas comprobadas el 26/11).
    todas('los correos de GoCardless', (a, b) => tabla('conta_gc_cliente').select('gc_id, correo').eq('company_id', empresa).not('correo', 'is', null).order('gc_id').range(a, b)),
  ])
  // A05 (Julio, 02/12) · Lo cobrado en el mes lleva factura del mes: también los cobros de antes que GoCardless paga en una
  // remesa de este mes y no tienen factura (conta_gc_cobros_de_antes). Van con su mes de factura (mesFactura).
  const deAntes = await rpc<Fila[] | null>('conta_gc_cobros_de_antes', { p_company: empresa, p_mes: `${mes}-01` })
  const idsDeAntes = [...new Set((deAntes ?? []).map((x) => String(x.gc_id)))]
  if (idsDeAntes.length) {
    const r = await tabla('conta_gc_cobro').select('gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, motivo_es, descripcion, devuelto_el').eq('company_id', empresa).in('gc_id', idsDeAntes)
    if (r.error) throw new Error(mensaje('No se han podido leer los cobros de antes pagados este mes', r.error as never))
    for (const x of (r.data ?? []) as Fila[]) cobros.push({ ...x, mes_factura: mes })
  }
  // NC5a · Los cargos de una nota de cargo (conta_recibo.numero y gc_cobro_id, columnas comprobadas el 17/12, regla 40).
  const notas = new Map<string, NotaDelCobro>()
  const idsCobros = [...new Set(cobros.map((c) => String(c.gc_id)))]
  for (let i = 0; i < idsCobros.length; i += 200) {
    const r = await tabla('conta_recibo').select('gc_cobro_id, numero, invoice_id').eq('company_id', empresa).not('numero', 'is', null).in('gc_cobro_id', idsCobros.slice(i, i + 200))
    if (r.error) throw new Error(mensaje('No se han podido leer las notas de cargo de los cobros', r.error as never))
    for (const x of (r.data ?? []) as Fila[]) notas.set(String(x.gc_cobro_id), { numero: String(x.numero), facturada: x.invoice_id != null })
  }
  // R21c · El nombre de cada cliente de GoCardless (conta_gc_cliente.nombre, columnas comprobadas el 27/11, regla 40).
  // Sin él, la página sigue: el cobro sin ficha sale sin nombre.
  const ng = await tabla('conta_gc_cliente').select('gc_id, nombre').eq('company_id', empresa).not('nombre', 'is', null).limit(5000)
  const nombresGc = new Map(ng.error ? [] : ((ng.data ?? []) as Fila[]).map((x) => [String(x.gc_id), String(x.nombre)]))
  // Respuesta 4 · Lo elegido (la 0653): sin la tabla, nada elegido, y la página sigue.
  const el = await tabla('conta_cegid_concepto_elegido').select('que, gc_id, concepto').eq('company_id', empresa)
  const elegidos = new Map(el.error ? [] : ((el.data ?? []) as Fila[]).map((x) => [`${x.que}:${x.gc_id}`, String(x.concepto)]))
  if (emp.error) throw new Error(mensaje('No se ha podido leer la empresa', emp.error as never))
  if (!emp.data) throw new Error('Esa empresa no es de esta cuenta.')
  const partes = [...new Set([...enlaces, ...cobroCliente].map((e) => s(e.party_id)).filter((x): x is string => !!x))]
  const fichas: FichaQ10[] = []
  for (let i = 0; i < partes.length; i += 200) {
    const ids = partes.slice(i, i + 200)
    const [p, f] = await Promise.all([
      tabla('party').select('id, name, tax_id').eq('account_id', cuenta).in('id', ids),
      tabla('customer_fiscal').select('party_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, country_code').eq('account_id', cuenta).in('party_id', ids),
    ])
    if (p.error) throw new Error(mensaje('No se han podido leer las fichas', p.error as never))
    if (f.error) throw new Error(mensaje('No se han podido leer los datos fiscales de las fichas', f.error as never))
    const fis = new Map(((f.data ?? []) as Fila[]).map((x) => [String(x.party_id), x]))
    for (const x of (p.data ?? []) as Fila[]) {
      const d = fis.get(String(x.id))
      const ciudad = s(d?.fiscal_city), prov = s(d?.fiscal_province)
      // R23f · Cada parte en su sitio: la calle; el código postal, la ciudad y la provincia; y el país si no es España.
      const pais = s(d?.country_code)
      const direccion = [s(d?.fiscal_street), [s(d?.fiscal_postal_code), ciudad].filter(Boolean).join(' ') + (prov && prov !== ciudad ? ` (${prov})` : ''),
        pais && pais !== 'ES' ? (PAISES[pais] ?? pais) : null]
        .filter(Boolean).join(' · ') || null
      fichas.push({ partyId: String(x.id), nombre: s(d?.legal_name) ?? s(x.name) ?? 'Sin nombre', nif: s(x.tax_id), direccion })
    }
  }
  // La 430 de cada ficha atada (company_account_link + company_account; columnas y clave ajena comprobadas el 25/11, regla 40).
  const cuentas = new Map<string, string>()
  for (let i = 0; i < partes.length; i += 200) {
    const l = await tabla('company_account_link').select('entity_id, company_account(code)').eq('company_id', empresa).eq('entity', 'customer').eq('role', 'principal')
      .in('entity_id', partes.slice(i, i + 200))
    if (l.error) throw new Error(mensaje('No se han podido leer las subcuentas de los clientes', l.error as never))
    for (const x of (l.data ?? []) as Fila[]) { const c = s((x.company_account as Fila | null)?.code); if (c) cuentas.set(String(x.entity_id), c) }
  }
  return {
    cuentas,
    notas,
    elegidos,
    nombresGc,
    correos: (() => {
      const de = new Map(gcClientes.map((g) => [String(g.gc_id), String(g.correo)]))
      const r = new Map<string, string[]>()
      for (const x of cobroCliente) { const c = de.get(String(x.gc_cliente_id ?? '')); if (c && s(x.party_id)) r.set(String(x.party_id), [...(r.get(String(x.party_id)) ?? []), c]) }
      return r
    })(),
    codigoCliente: new Map(cobroCliente.filter((x) => s(x.party_id) && x.codigo_cliente != null).map((x) => [String(x.party_id), Number(x.codigo_cliente)])),
    cobroCliente: cobroCliente.filter((x) => s(x.party_id) && s(x.gc_cliente_id)).map((x) => ({ gcClienteId: String(x.gc_cliente_id), partyId: String(x.party_id) })),
    empresa: emp.data as Fila,
    cobros: cobros.map((c) => ({ gcId: String(c.gc_id), estado: String(c.estado), fecha: String(c.fecha), importe: Number(c.importe), suscripcionId: s(c.suscripcion_gc_id), mandatoId: s(c.mandato_gc_id), motivo: s(c.motivo_es), descripcion: s(c.descripcion),
      ...(s(c.mes_factura) ? { mesFactura: s(c.mes_factura) } : {}), ...(s(c.devuelto_el) ? { devueltoEl: s(c.devuelto_el) } : {}) })),
    suscripciones: suscripciones.map((x) => ({ gcId: String(x.gc_id), nombre: s(x.nombre), gcClienteId: s(x.gc_cliente_id) })),
    mandatos: mandatos.map((x) => ({ gcId: String(x.gc_id), gcClienteId: s(x.gc_cliente_id), final: s(x.cuenta_final), pais: s(x.cuenta_pais) })),
    enlaces: enlaces.map((x) => ({ gcClienteId: String(x.gc_cliente_id), partyId: s(x.party_id), estado: String(x.estado) })),
    fichas,
  }
}

/** Los meses de antes de `mes`, del más nuevo al más viejo, dentro del mismo año: «2026-11» → 2026-11, 2026-10… 2026-01. */
export const mesesHaciaAtras = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return Array.from({ length: m }, (_, i) => `${a}-${String(m - i).padStart(2, '0')}`)
}

/**
 * Las facturas emitidas de ERP10 de un mes, todas sus páginas. Solo GET, por
 * la conexión de la sociedad; si ERP10 tarda (504), vuelve a pedir esa misma
 * página una vez.
 */
export async function facturasErp10DelMes(empresa: string, mes: string): Promise<FacturaErp10Q10[]> {
  const r: FacturaErp10Q10[] = []
  for (let pagina = 0; pagina < 50; pagina++) {
    const pedir = () => traerPaginaErp10(empresa, { que: 'facturas', ejercicio: mes.slice(0, 4), mes, pagina })
    const pag = await pedir().catch((e: Error & { noReintentar?: boolean }) => { if (e.noReintentar) throw e; return pedir() })
    for (const f of pag.filas as unknown as Fila[]) {
      const ret = f.retencion as { tipo: number | null; importe: number } | null
      r.push({ cuenta: String(f.cuenta ?? ''), nif: String(f.nif ?? ''), numero: String(f.numero ?? ''), fecha: Number(f.fechaFactura ?? f.fecha ?? 0), retencion: ret ?? null })
    }
    if (pag.ultima) break
  }
  return r.filter((f) => f.cuenta.startsWith('43'))
}
