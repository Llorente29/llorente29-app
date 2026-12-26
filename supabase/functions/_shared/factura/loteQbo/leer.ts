// deno-lint-ignore-file no-explicit-any
// supabase/functions/_shared/factura/loteQbo/leer.ts
//
// QF2a · Las lecturas con que se arma el lote de QBO (la revisión de «Facturar el mes»), con el cliente de la base INYECTADO:
// la pantalla les pasa el suyo (el del navegador, con sus permisos) y el servidor el de servicio. Antes vivían en el navegador
// (q10/datos.ts, services/cegidService.ts, services/emitirQboService.ts y r22/datos.ts, que ahora las llaman con su cliente).
// Mismas consultas, mismas columnas, mismos textos de error: lo único que cambia es quién da el cliente. Solo leen.
//
// El texto de un error de la base lo pone `db.texto` (la pantalla traduce los técnicos: lib/errorBase); sin él, el de la base.

import type { NotaDelCobro } from '../cobrosDeNota.ts'
import type { CorreccionGuardada, CorreccionServicio, NoSeFactura } from './correcciones.ts'
import type { SuplidoGuardado } from './suplidos.ts'
import type { CobroQ10, EnlaceQ10, FichaQ10, MandatoQ10, SuscripcionQ10 } from './tiposQ10.ts'

/** El cliente de la base que necesitan las lecturas (supabase-js, el del navegador o el de servicio). */
export interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (tabla: string) => any
  rpc: (nombre: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorDb | null }>
  /** Cómo se dice un error de la base (prefijo, error, frase de reserva); sin esto, su `message`. */
  texto?: (prefijo: string, error: ErrorDb, reserva: string) => string
}
export interface ErrorDb { message: string; code?: string; details?: string | null; hint?: string | null }

type Fila = Record<string, unknown>
const POR_PAGINA = 1000
const fraseDeError = (db: Db, prefijo: string, e: ErrorDb, reserva = e.message) => (db.texto ? db.texto(prefijo, e, reserva) : reserva)
/** «<prefijo>: <el error de la base>» (la `mensaje` del navegador). */
const mensaje = (db: Db, prefijo: string, e: ErrorDb | null) => (e ? `${prefijo}: ${fraseDeError(db, prefijo, e)}` : prefijo)
async function rpc<T>(db: Db, nombre: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(nombre, args)
  if (error) throw new Error(fraseDeError(db, nombre, error, `${nombre}: ${error.message}`))
  return data as T
}
/** Todas las filas, de 1000 en 1000 (PostgREST corta en 1000): la lectura común (A25). */
async function todas(db: Db, que: string, pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: ErrorDb | null }>): Promise<Fila[]> {
  const r: Fila[] = []
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await pedir(desde, desde + POR_PAGINA - 1)
    if (error) { const prefijo = `No se ha podido leer ${que}`; throw new Error(`${prefijo}: ${fraseDeError(db, prefijo, error)}`) }
    const filas = (data ?? []) as Fila[]
    r.push(...filas)
    if (filas.length < POR_PAGINA) return r
  }
}
const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)

// ── q10/datos.ts · lo de GoCardless del mes y las fichas ───────────────────────────────────────
const s = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
/** R23f · El país de la dirección, en palabras (los más habituales; los demás, con su código ISO). */
const PAISES: Record<string, string> = { VE: 'Venezuela', PT: 'Portugal', FR: 'Francia', AD: 'Andorra', CO: 'Colombia', AR: 'Argentina', MX: 'México', IT: 'Italia', DE: 'Alemania', GB: 'Reino Unido' }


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

export async function leerFacturasDelMes(db: Db, cuenta: string, empresa: string, mes: string, deServidor = false): Promise<DatosQ10> {
  const [emp, cobros, suscripciones, mandatos, enlaces, cobroCliente, gcClientes] = await Promise.all([
    db.from('company').select('id, legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone')
      .eq('account_id', cuenta).eq('id', empresa).maybeSingle(),
    // A31 · Con el día en que se devolvió (devuelto_el, columna de la 20261210T0300): el mes se cuenta con cómo estaba al cerrarse.
    todas(db, 'los cobros de GoCardless', (a, b) => db.from('conta_gc_cobro').select('gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, motivo_es, descripcion, devuelto_el')
      .eq('company_id', empresa).gte('fecha', `${mes}-01`).lte('fecha', finDeMes(mes)).order('gc_id').range(a, b)),
    todas(db, 'las suscripciones de GoCardless', (a, b) => db.from('conta_gc_suscripcion').select('gc_id, nombre, gc_cliente_id').eq('company_id', empresa).order('gc_id').range(a, b)),
    todas(db, 'los mandatos de GoCardless', (a, b) => db.from('conta_gc_mandato').select('gc_id, gc_cliente_id, cuenta_final, cuenta_pais').eq('company_id', empresa).order('gc_id').range(a, b)),
    todas(db, 'los enlaces de GoCardless', (a, b) => db.from('conta_gc_enlace').select('gc_cliente_id, party_id, estado').eq('company_id', empresa).order('gc_cliente_id').range(a, b)),
    // El atado que usa «Clientes y cuotas» (columnas comprobadas el 26/11, regla 40).
    todas(db, 'los clientes de GoCardless de cada ficha', (a, b) => db.from('conta_cobro_cliente').select('party_id, gc_cliente_id, codigo_cliente').eq('company_id', empresa).not('gc_cliente_id', 'is', null).order('party_id').range(a, b)),
    // Respuesta 4 · El correo de cada cliente de GoCardless, para proponer su cliente de Cegid (columnas comprobadas el 26/11).
    todas(db, 'los correos de GoCardless', (a, b) => db.from('conta_gc_cliente').select('gc_id, correo').eq('company_id', empresa).not('correo', 'is', null).order('gc_id').range(a, b)),
  ])
  // A05 (Julio, 02/12) · Lo cobrado en el mes lleva factura del mes: también los cobros de antes que GoCardless paga en una
  // remesa de este mes y no tienen factura (conta_gc_cobros_de_antes; con la clave de servicio, sin sesión: la interna _conta_gc_cobros_de_antes). Van con su mes de factura (mesFactura).
  const deAntes = await rpc<Fila[] | null>(db, deServidor ? '_conta_gc_cobros_de_antes' : 'conta_gc_cobros_de_antes', { p_company: empresa, p_mes: `${mes}-01` })
  const idsDeAntes = [...new Set((deAntes ?? []).map((x) => String(x.gc_id)))]
  if (idsDeAntes.length) {
    const r = await db.from('conta_gc_cobro').select('gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, motivo_es, descripcion, devuelto_el').eq('company_id', empresa).in('gc_id', idsDeAntes)
    if (r.error) throw new Error(mensaje(db, 'No se han podido leer los cobros de antes pagados este mes', r.error))
    for (const x of (r.data ?? []) as Fila[]) cobros.push({ ...x, mes_factura: mes })
  }
  // NC5a · Los cargos de una nota de cargo (conta_recibo.numero y gc_cobro_id, columnas comprobadas el 17/12, regla 40).
  const notas = new Map<string, NotaDelCobro>()
  const idsCobros = [...new Set(cobros.map((c) => String(c.gc_id)))]
  for (let i = 0; i < idsCobros.length; i += 200) {
    const r = await db.from('conta_recibo').select('gc_cobro_id, numero, invoice_id').eq('company_id', empresa).not('numero', 'is', null).in('gc_cobro_id', idsCobros.slice(i, i + 200))
    if (r.error) throw new Error(mensaje(db, 'No se han podido leer las notas de cargo de los cobros', r.error))
    for (const x of (r.data ?? []) as Fila[]) notas.set(String(x.gc_cobro_id), { numero: String(x.numero), facturada: x.invoice_id != null })
  }
  // R21c · El nombre de cada cliente de GoCardless (conta_gc_cliente.nombre, columnas comprobadas el 27/11, regla 40).
  // Sin él, la página sigue: el cobro sin ficha sale sin nombre.
  const ng = await db.from('conta_gc_cliente').select('gc_id, nombre').eq('company_id', empresa).not('nombre', 'is', null).limit(5000)
  const nombresGc = new Map(ng.error ? [] : ((ng.data ?? []) as Fila[]).map((x) => [String(x.gc_id), String(x.nombre)]))
  // Respuesta 4 · Lo elegido (la 0653): sin la tabla, nada elegido, y la página sigue.
  const el = await db.from('conta_cegid_concepto_elegido').select('que, gc_id, concepto').eq('company_id', empresa)
  const elegidos = new Map(el.error ? [] : ((el.data ?? []) as Fila[]).map((x) => [`${x.que}:${x.gc_id}`, String(x.concepto)]))
  if (emp.error) throw new Error(mensaje(db, 'No se ha podido leer la empresa', emp.error))
  if (!emp.data) throw new Error('Esa empresa no es de esta cuenta.')
  const partes = [...new Set([...enlaces, ...cobroCliente].map((e) => s(e.party_id)).filter((x): x is string => !!x))]
  const fichas: FichaQ10[] = []
  for (let i = 0; i < partes.length; i += 200) {
    const ids = partes.slice(i, i + 200)
    const [p, f] = await Promise.all([
      db.from('party').select('id, name, tax_id').eq('account_id', cuenta).in('id', ids),
      db.from('customer_fiscal').select('party_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, country_code').eq('account_id', cuenta).in('party_id', ids),
    ])
    if (p.error) throw new Error(mensaje(db, 'No se han podido leer las fichas', p.error))
    if (f.error) throw new Error(mensaje(db, 'No se han podido leer los datos fiscales de las fichas', f.error))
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
    const l = await db.from('company_account_link').select('entity_id, company_account(code)').eq('company_id', empresa).eq('entity', 'customer').eq('role', 'principal')
      .in('entity_id', partes.slice(i, i + 200))
    if (l.error) throw new Error(mensaje(db, 'No se han podido leer las subcuentas de los clientes', l.error))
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


// ── cegidService.ts · lo leído de Cegid ───────────────────────────────────────
export interface LeidoCegid {
  clientes: { codigo: number; nombre: string | null; nif: string | null; email?: string | null; conceptos: { codigoConcepto: string | null; descripcion: string | null; totalLinea: number | null; cantidad: number | null; importe: number | null }[] | null }[]
  conceptos: { codigo: string; descripcion: string | null; porIva: number | null; conRetencion: boolean | null; ivaIncluido: boolean | null }[]
  facturas: { ejercicio: number; serie: string; codigo: number; cliente: number | null; nif: string | null; fecha: number | null; total: number | null; retencion: number; porcentajeRetencion: number | null; lineas: Fila[] }[]
  leidoAt: string | null
  /** Respuesta 6 · Los clientes de Cegid con cuotas fijas que ya llevan «Facturar hasta» (conta_cegid_cuota_revisada). */
  revisados: number[]
}

/** Cómo se llama en pantalla lo que guarda cada tabla (regla 8: el error lo entiende una persona, sin nombres de tabla). */
const QUE_ES: Record<string, string> = {
  conta_cegid_cliente: 'los clientes de Cegid', conta_cegid_concepto: 'los conceptos de Cegid',
  conta_cegid_factura: 'las facturas de Cegid', conta_cegid_cuota_revisada: 'las cuotas revisadas de Cegid',
}

/**
 * Lo leído de Cegid de una tabla, de 1000 en 1000. `orden` tiene que ser ÚNICO en lo que se pide (la clave de la tabla): con uno que
 * se repite, dos páginas pueden traer la misma fila y saltarse otra. Con `ejercicio`, solo ese año.
 */
async function todasCegid(db: Db, nombre: string, columnas: string, companyId: string, orden: readonly string[], ejercicio?: number): Promise<Fila[]> {
  return await todas(db, QUE_ES[nombre] ?? 'lo leído de Cegid', (desde, hasta) => {
    let q = db.from(nombre).select(columnas).eq('company_id', companyId)
    if (ejercicio !== undefined) q = q.eq('ejercicio', ejercicio)
    for (const c of orden) q = q.order(c)
    return q.range(desde, hasta)
  })
}

export async function leerGuardadoCegid(db: Db, companyId: string, ejercicio: number): Promise<LeidoCegid> {
  const [cl, co, fa, rv] = await Promise.all([
    todasCegid(db, 'conta_cegid_cliente', 'codigo, nombre_comercial, nombre_fiscal, nif, email, conceptos, leido_at', companyId, ['codigo']),
    todasCegid(db, 'conta_cegid_concepto', 'codigo, descripcion, por_iva, con_retencion, iva_incluido', companyId, ['codigo']),
    // Solo las del año, por la clave de la tabla: leer todos los años, con sus líneas, para quedarse con uno pasaba del límite de tiempo de la base.
    todasCegid(db, 'conta_cegid_factura', 'ejercicio, serie, codigo, cliente, nif, fecha_cegid, total, retencion, porcentaje_retencion, lineas', companyId, ['ejercicio', 'serie', 'codigo'], ejercicio),
    // Sin la tabla (antes de la 2200), ninguno: a nadie con cuotas fijas se le manda nada.
    todasCegid(db, 'conta_cegid_cuota_revisada', 'cliente', companyId, ['cliente']).catch(() => [] as Fila[]),
  ])
  return {
    clientes: cl.map((x) => ({ codigo: Number(x.codigo), nombre: str(x.nombre_fiscal) ?? str(x.nombre_comercial), nif: str(x.nif), email: str(x.email), conceptos: (x.conceptos as LeidoCegid['clientes'][number]['conceptos']) ?? null })),
    conceptos: co.map((x) => ({ codigo: String(x.codigo), descripcion: str(x.descripcion), porIva: x.por_iva == null ? null : Number(x.por_iva), conRetencion: (x.con_retencion as boolean | null) ?? null, ivaIncluido: (x.iva_incluido as boolean | null) ?? null })),
    facturas: fa.sort((a, b) => Number(a.codigo) - Number(b.codigo)).map((x) => ({ ejercicio: Number(x.ejercicio), serie: String(x.serie), codigo: Number(x.codigo), cliente: x.cliente == null ? null : Number(x.cliente),
      nif: str(x.nif), fecha: x.fecha_cegid == null ? null : Number(x.fecha_cegid), total: x.total == null ? null : Number(x.total), retencion: Number(x.retencion ?? 0), porcentajeRetencion: x.porcentaje_retencion == null ? null : Number(x.porcentaje_retencion), lineas: (x.lineas as Fila[]) ?? [] })),
    leidoAt: cl.reduce<string | null>((m, x) => { const t = str(x.leido_at); return t && (!m || t > m) ? t : m }, null),
    revisados: rv.map((x) => Number(x.cliente)),
  }
}


// ── cegidService.ts · lo mandado ───────────────────────────────────────
export interface IncidenciaMandada { gcCobroId: string; cliente: number; incidencia: number | null; estado: string; total: number; serie: string; serieFactura: string | null
  /** R23 · Retirada de Cegid porque el mes lo emite Sumied (sigue «mandada»: es la misma línea). */
  retiradaAt?: string | null
  /** Respuesta 7 · El cobro del banco o con tarjeta del que sale (null: de GoCardless). */
  origen?: string | null
  /** R22a · El concepto de Cegid, el texto (el de GoCardless) y la base, para enseñar la factura antes de generarla. */
  concepto?: string | null
  texto?: string | null
  /** R21t · El «Texto en la factura» elegido con el concepto (lo que ve el cliente); sin él, el nombre del concepto. */
  textoFactura?: string | null
  base?: number | null
  /** A09 · Una línea partida como Cegid: su cantidad, su precio (hasta 4 decimales) y su retención en céntimos. */
  cantidad?: number | null
  precio?: number | null
  retencionCent?: number | null }
/** Lo mandado a Cegid de un mes (conta_cegid_incidencia, la 2336).
 *  R23 · respuesta 2 · Si no se puede leer, FALLA con su porqué: nunca devuelve una lista vacía en silencio (el 28/11, una
 *  lectura a medias contó 272 de 276 mandadas). Sin lo mandado no se deja retirar, volver a mandar ni emitir.
 *  R21j · Por páginas de 1000: con cada «Deshacer» el mes guarda las filas deshechas, y al pasar de 1000 filas
 *  la lectura de una sola vez cortaba lo mandado (28/11: 825 deshechas + 276 mandadas → «Mandar 97 cobros»). */
export async function leerMandadoCegid(db: Db, companyId: string, mes: string): Promise<IncidenciaMandada[]> {
  const filas: Fila[] = []
  // A09 · Con la cantidad, el precio y la retención de una línea partida como Cegid (la 20261202T1700); antes de esa tanda, sin ellos.
  // R21t · Y el «Texto en la factura» elegido con el concepto (la 20261212T0506); antes de esa tanda, sin él.
  let columnas = 'gc_cobro_id, cliente, incidencia, estado, total, serie, serie_factura, origen_clave, concepto, texto, base, retirada_at, cantidad, precio, retencion_cent, texto_factura'
  for (let i = 0; ; i += 1000) {
    let { data, error } = await db.from('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999)
    if (error && i === 0 && String((error as { code?: string }).code) === '42703' && columnas.endsWith(', texto_factura')) {
      columnas = columnas.replace(', texto_factura', '')
      ;({ data, error } = await db.from('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999))
    }
    if (error && i === 0 && String((error as { code?: string }).code) === '42703') {
      columnas = 'gc_cobro_id, cliente, incidencia, estado, total, serie, serie_factura, origen_clave, concepto, texto, base, retirada_at'
      ;({ data, error } = await db.from('conta_cegid_incidencia').select(columnas).eq('company_id', companyId).eq('mes', mes).order('id').range(i, i + 999))
    }
    if (error) throw new Error(`No se ha podido leer lo mandado a Cegid de ${mes}: ${error.message}. Sin eso no se retira, no se vuelve a mandar ni se emite.`)
    const xs = (data ?? []) as Fila[]
    filas.push(...xs)
    if (xs.length < 1000) break
  }
  return filas.map((x) => ({ gcCobroId: String(x.gc_cobro_id), cliente: Number(x.cliente), incidencia: x.incidencia == null ? null : Number(x.incidencia), estado: String(x.estado), total: Number(x.total),
    serie: String(x.serie ?? '1'), serieFactura: str(x.serie_factura), origen: str(x.origen_clave),
    concepto: str(x.concepto), texto: x.texto == null ? null : String(x.texto), base: x.base == null ? null : Number(x.base), retiradaAt: str(x.retirada_at),
    ...(str(x.texto_factura) ? { textoFactura: str(x.texto_factura) } : {}),
    ...(x.precio != null ? { cantidad: Number(x.cantidad ?? 1), precio: Number(x.precio), retencionCent: Number(x.retencion_cent ?? 0) } : {}) }))
}


// ── emitirQboService.ts · lo ya facturado ───────────────────────────────────────
/**
 * A32 · De estos cobros (las líneas del mes), los que ya están en una factura emitida (conta_gc_cobro_factura). Desde diciembre de
 * 2026, lo ya facturado no se vuelve a revisar ni a emitir: «Emitir lo nuevo» es lo demás. Por tandas de 100 (la dirección de la
 * consulta no puede crecer sin fin); si una falla, falla entera: nunca una lista a medias.
 */
export async function leerCobrosFacturados(db: Db, companyId: string, claves: readonly string[]): Promise<Set<string>> {
  const hay = new Set<string>()
  const todas = [...new Set(claves)]
  for (let i = 0; i < todas.length; i += 100) {
    const { data, error } = await db.from('conta_gc_cobro_factura').select('gc_id').eq('company_id', companyId).in('gc_id', todas.slice(i, i + 100))
    if (error) throw new Error(`No se ha podido leer qué cobros ya tienen factura: ${error.message}. Sin eso no se emite.`)
    for (const x of (data ?? []) as Fila[]) hay.add(String(x.gc_id))
  }
  return hay
}


// ── r22/datos.ts · «Qué incluye», suplidos, correcciones y retenciones ───────────────────────────────────────
/** R22c · El «Qué incluye» de los servicios de la empresa (por su clave), solo los que lo tienen escrito. */
export async function leerIncluye(db: Db, empresa: string): Promise<Map<string, string>> {
  const r = await db.from('conta_servicio').select('clave, incluye').eq('company_id', empresa).not('incluye', 'is', null).limit(1000)
  if (r.error) throw new Error(mensaje(db, 'No se ha podido leer «Tarifa y paquetes»', r.error))
  return new Map(((r.data ?? []) as Fila[]).filter((x) => typeof x.incluye === 'string' && x.incluye.trim() && x.clave != null).map((x) => [String(x.clave), String(x.incluye).trim()]))
}

/** R22e · Los suplidos de un mes y una serie, vivos y deshechos (los deshechos dicen cuándo cambió la factura). */
export async function leerSuplidos(db: Db, empresa: string, mes: string, serie = '1'): Promise<SuplidoGuardado[]> {
  const r = await db.from('conta_factura_suplido').select('cliente, serie, clave, importe, frase, quien, at, deshecho_at')
    .eq('company_id', empresa).eq('mes', `${mes}-01`).eq('serie', serie).order('at', { ascending: true }).limit(5000)
  if (r.error) throw new Error(mensaje(db, 'No se han podido leer los suplidos', r.error))
  return ((r.data ?? []) as Fila[]).map((x) => ({
    cliente: Number(x.cliente), serie: String(x.serie), clave: String(x.clave), cent: cent(x.importe), frase: String(x.frase ?? ''),
    quien: x.quien == null ? null : String(x.quien), at: String(x.at), deshechoAt: x.deshecho_at == null ? null : String(x.deshecho_at),
  }))
}

/** R22f · Las correcciones de un mes y una serie, vivas y deshechas (las deshechas dicen cuándo cambió la factura). */
export async function leerCorrecciones(db: Db, empresa: string, mes: string, serie = '1'): Promise<CorreccionGuardada[]> {
  const r = await db.from('conta_factura_correccion').select('cliente, serie, clave, tipo, datos, quien, at, deshecho_at')
    .eq('company_id', empresa).eq('mes', `${mes}-01`).eq('serie', serie).in('tipo', ['servicio', 'no_se_factura']).order('at', { ascending: true }).limit(5000)
  if (r.error) throw new Error(mensaje(db, 'No se han podido leer las correcciones', r.error))
  return ((r.data ?? []) as Fila[]).map((x) => {
    const comun = { cliente: Number(x.cliente), serie: String(x.serie), clave: String(x.clave), quien: x.quien == null ? null : String(x.quien), at: String(x.at), deshechoAt: x.deshecho_at == null ? null : String(x.deshecho_at) }
    const d = (x.datos ?? {}) as Record<string, unknown>
    if (x.tipo === 'no_se_factura') {
      const datos: NoSeFactura = d.motivo === 'ya_facturado' ? { motivo: 'ya_facturado', factura: String(d.factura ?? '') }
        : d.motivo === 'suplido_recibido' ? { motivo: 'suplido_recibido', titular: String(d.titular ?? ''), cuenta_id: d.cuenta_id == null ? null : String(d.cuenta_id), cuenta: d.cuenta == null ? null : String(d.cuenta) }
        : { motivo: 'no_es_cliente', frase: String(d.frase ?? '') }
      return { ...comun, tipo: 'no_se_factura' as const, datos }
    }
    const datos: CorreccionServicio = {}
    if (typeof d.concepto === 'string') datos.concepto = d.concepto
    if (typeof d.mes === 'string') datos.mes = d.mes
    if (Array.isArray(d.trabajadores)) datos.trabajadores = (d.trabajadores as Fila[]).map((t) => ({ nombre: String(t.nombre ?? ''), cent: cent(t.importe) }))
    // R22g · «Añadir un texto»: lo que sale en la factura detrás del mes.
    if (typeof d.texto === 'string' && d.texto.trim()) datos.texto = d.texto
    // A05 · «En lugar del nombre»: la línea dice el texto, no el nombre del servicio.
    if (datos.texto && d.en_lugar_del_nombre === true) datos.enLugarDelNombre = true
    return { ...comun, tipo: 'servicio' as const, datos }
  })
}

/**
 * RET1 (Julio, 16/12) · Los clientes de la empresa (su código de Cegid, conta_cobro_cliente.codigo_cliente) que en su ficha
 * llevan la retención de profesionales (customer_fiscal.withholding_rate_id → withholding_rate.code = 'profesional'). La ficha
 * es de la cuenta: se cruza con los clientes de ESTA empresa. Columnas comprobadas contra la base el 16/12.
 */
export async function leerClientesQueRetienen(db: Db, cuenta: string, empresa: string): Promise<Set<number>> {
  const [c, f] = await Promise.all([
    db.from('conta_cobro_cliente').select('codigo_cliente, party_id').eq('company_id', empresa).not('codigo_cliente', 'is', null).limit(20000),
    db.from('customer_fiscal').select('party_id, withholding_rate(code)').eq('account_id', cuenta).not('withholding_rate_id', 'is', null).limit(20000),
  ])
  if (c.error) throw new Error(mensaje(db, 'No se han podido leer los códigos de los clientes', c.error))
  if (f.error) throw new Error(mensaje(db, 'No se ha podido leer la retención de los clientes', f.error))
  const retienen = new Set<string>()
  for (const x of (f.data ?? []) as Fila[]) {
    const w = x.withholding_rate as { code?: unknown } | { code?: unknown }[] | null
    const code = Array.isArray(w) ? w[0]?.code : w?.code
    if (code === 'profesional') retienen.add(String(x.party_id))
  }
  return new Set(((c.data ?? []) as Fila[]).filter((x) => retienen.has(String(x.party_id))).map((x) => Number(x.codigo_cliente)))
}
