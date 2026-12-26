// src/modules/conta/services/propuestasLibroService.ts
//
// C04 · Los asientos que se hacen solos, de verdad: lee lo que Folvy ya sabe
// (pedidos del día, facturas aprobadas, liquidaciones, nóminas), lo pasa por
// el núcleo puro (lib/asientosPropuestos.ts) y deja cada propuesta en el libro
// como «propuesto» con journal_entry_proponer (una vez por documento; lo
// descartado no vuelve). Nada se valida aquí.
//
// Todo filtrado por cuenta y empresa (regla 9). Desde el primer día abierto
// (después de lo traído y de los meses cerrados): lo de antes es del programa
// anterior o ya está cerrado.

import { leerProrrataEmpresa } from '@/modules/conta/services/prorrataService'
import { cuentaDeLaRetencion } from '@/modules/conta/lib/cuentaDeLaRetencion'
import { hojaDelProveedor, siguienteLibre } from '@/modules/conta/lib/planEmpresa'
import { leerNoDeducibles, type IvaNoDeducible } from '@/modules/conta/services/ivaNoDeducibleService'
import { ivaDudosoDe } from '@/modules/conta/services/esperaFacturaService'
import { porQueNoDeducible } from '@/modules/conta/lib/ivaNoDeducible'
import { pctDeducibleDeLaFactura } from '@/modules/conta/lib/ivaDeducible'
import { deSeisEnSeis } from '@/modules/conta/lib/deSeisEnSeis'
import { laQueVale, pctDeducibleConPredefinida, razonDeLaPredefinida, serieDelAsiento, type Predefinida } from '@/modules/conta/lib/predefinidas'
import { predefinidaPorDefecto } from '@/modules/conta/services/predefinidasService'
import { aplicarAsientoAMano, aplicarDatosDeLineas, aplicarReparto, conSuplidos, cuentaDelReparto, lineasYCuotas, type LineaConCanal } from '@/modules/conta/lib/recibidaGuardada'
import { supabase } from '@/lib/supabase'
import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import {
  unidadesDelDia, type UnidadVentas, devolucionSinCobrar, facturaProveedor, deLaFacturaDeLote,
  type Correccion, type SerieTesoreria, comoAbono, plantillaDevolucion,
} from '@/modules/conta/lib/asientosPropuestos'
import { avisoPeriodoCerrado, diaAbierto, fechaPropuesta, peor, type CalendarioEmpresa, type LineaAsiento, type Propuesta, type Razon } from '@/modules/conta/lib/libro'
import { claseIva, nombrePais, tipoDeLaClase, type ClaseIva, type FichaIva } from '@/modules/conta/lib/ivaProveedor'
import { claseParaElAsiento, esOperacion, textoDeOperacion } from '@/modules/conta/nucleo/recibida/cabecera'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))

async function leer(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(`No se ha podido leer ${que}`, error))
  return (data ?? []) as Fila[]
}

/**
 * TIEMPOS (26/12) · Lo que es de la cuenta entera y no de una empresa (los tipos, los canales, los contactos…), leído una vez y compartido. Lo pasa
 * Revisar, que recorre muchas empresas seguidas; sin él, cada empresa lee lo suyo, como siempre. La que falla no se queda: se vuelve a leer.
 */
export type LoComun = Map<string, Promise<Fila[]>>
function comun(c: LoComun | undefined, clave: string, lee: () => Promise<Fila[]>): Promise<Fila[]> {
  if (!c) return lee()
  const ya = c.get(clave)
  if (ya) return ya
  const p = lee()
  c.set(clave, p)
  p.catch(() => c.delete(clave))
  return p
}

/**
 * S01 (inventario §11): de estos orígenes, los que ya tienen asiento VIVO en la
 * empresa (propuesto, borrador o validado), por journal_entry.source_type +
 * source_id —el enlace que escribe la base, con su índice único—. Sustituye a
 * `.is('journal_entry_id', null)`, que no filtraba nada: esa columna no la
 * escribe nadie y se quitará en otra tanda.
 */
/** El % de prorrata EFECTIVO de la empresa (E5b2: el suyo o el del despacho, de conta_parametros_efectivos); null sin prorrata. */
async function prorrataDeLaEmpresa(accountId: string, companyId: string): Promise<number | null> {
  return leerProrrataEmpresa(accountId, companyId)
}

async function conAsientoVivo(companyId: string, tipo: 'supplier_invoice' | 'channel_settlement' | 'licensed_settlement', ids: readonly string[]): Promise<Set<string>> {
  const vivos = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100)
    const filas = await leer(tabla('journal_entry').select('source_id').eq('company_id', companyId).eq('source_type', tipo)
      .in('source_id', trozo).in('status', ['propuesto', 'borrador', 'validado']), 'los asientos que ya hay')
    for (const f of filas) vivos.add(String(f.source_id))
  }
  return vivos
}

/** Quita los que ya tienen asiento vivo y los cuenta como «ya estaban», que es lo que diría la base al proponerlos. */
async function sinAsientoVivo(companyId: string, tipo: Parameters<typeof conAsientoVivo>[1], filas: Fila[], r: ResultadoProponer): Promise<Fila[]> {
  const vivos = await conAsientoVivo(companyId, tipo, filas.map((f) => String(f.id)))
  r.yaEstaban += vivos.size
  return filas.filter((f) => !vivos.has(String(f.id)))
}

/** Lo que hace falta para poner cuentas a una propuesta. */
export interface ContextoLibro {
  comun?: LoComun
  calendario: CalendarioEmpresa
  /** Hoja del plan (template_code) → cuenta de apunte de serie. */
  hoja: (template: string) => string | null
  enlace: (entity: string, entityId: string, role: string) => string | null
  /** D07b · Los códigos de cuenta de la empresa (para la siguiente libre de un rango). */
  codigos?: ReadonlySet<string>
  tipos: { id: string; code: string; rate: number }[]
  tipoVentas: { id: string; porcentaje: number } | null
  canales: Map<string, { nombre: string; partyId: string | null; supplierId: string | null }>
  marcas: Map<string, { nombre: string; propia: boolean }>
  locales: Map<string, string>
  bancoDeLocal: (localId: string | null) => string | null
  correcciones: Correccion[]
  validarSegurosDeVentas: boolean
  /**
   * D01 · «Apuntar solo lo seguro» (company_purchase_setting.post_safe_invoices):
   * Folvy valida por sí mismo el asiento de una factura aprobada cuya lectura
   * llegó «seguro» y cuya propuesta es segura y sin avisos. Lo demás espera a
   * una persona. No aprueba facturas en Compras (eso aplica costes).
   */
  apuntarSoloLoSeguro?: boolean
  /** D01: las facturas cuya lectura llegó «seguro» (supplier_invoice.reading_confidence). */
  lecturasSeguras?: Set<string>
  /** B01 (P3): la serie de tesorería de la empresa (bank_settings; 3 si no hay ajuste). */
  serieTesoreria: SerieTesoreria
  /**
   * E5d · La predefinida por defecto de las recibidas (Parámetros › Facturas predefinidas). Sin la tabla, o sin poderla
   * leer: null, y la recibida se hace como siempre (serie 2, sin subcuenta ni % de la predefinida).
   */
  predefinidaRecibidas?: Predefinida | null
  /** C04b R5: la regla de ventas por plataforma de la empresa (conta_ventas_canal). Null = la regla de antes, un asiento por día y local. */
  ventasPorPlataforma: { porMarca: Set<string>; ventasPorMarca: Record<string, string>; devolucionesPorMarca: Record<string, string>
    /** C06b (16/10): la subcuenta de promociones y la de envíos cobrados de cada canal (conta_ventas_canal_cuenta). */
    promocionesPorCanal: Record<string, string>; enviosPorCanal: Record<string, string> } | null
}

export async function cargarContexto(accountId: string, companyId: string, loComun?: LoComun): Promise<ContextoLibro> {
  const [cuentas, enlaces, tipos, perfil, ejercicios, cerrados, canales, roles, marcas, locales, bancos, correcciones, reglaCanal, reglaMarca, ajustesBanco] = await Promise.all([
    // A25: el plan y los enlaces, enteros (más de 1.000 filas en una empresa grande).
    leerTodas((a, b) => tabla('company_account').select('id, code, template_code, kind, status').eq('account_id', accountId).eq('company_id', companyId).order('id').range(a, b), 'las cuentas'),
    leerTodas((a, b) => tabla('company_account_link').select('company_account_id, entity, entity_id, role').eq('account_id', accountId).eq('company_id', companyId).order('id').range(a, b), 'los enlaces'),
    comun(loComun, 'tax_rate', () => leer(tabla('tax_rate').select('id, code, rate, tax_system, treatment, valid_to').or(`is_system.eq.true,account_id.eq.${accountId}`), 'los tipos de IVA')),
    leer(tabla('company_tax_profile').select('sales_tax_rate_code, journal_autovalidate_sales_day').eq('account_id', accountId).eq('company_id', companyId), 'el perfil fiscal'),
    leer(tabla('fiscal_year').select('code, starts_on, ends_on, status, imported_until').eq('account_id', accountId).eq('company_id', companyId), 'los ejercicios'),
    leer(tabla('fiscal_period_lock').select('month').eq('account_id', accountId).eq('company_id', companyId).is('reopened_at', null), 'los meses cerrados'),
    comun(loComun, 'sales_channel', () => leer(tabla('sales_channel').select('id, name').eq('account_id', accountId), 'los canales')),
    comun(loComun, 'party_role', () => leerTodas((a, b) => tabla('party_role').select('party_id, role, channel_id, supplier_id').eq('account_id', accountId).order('id').range(a, b), 'lo que es cada contacto')),
    comun(loComun, 'brand', () => leer(tabla('brand').select('id, name, ownership_type').eq('account_id', accountId), 'las marcas')),
    comun(loComun, 'locations', () => leer(tabla('locations').select('id, name').eq('account_id', accountId), 'los locales')),
    leer(tabla('treasury_account').select('id, location_id, kind, is_active').eq('account_id', accountId).eq('company_id', companyId), 'los bancos'),
    leerTodas((a, b) => tabla('journal_correction').select('origin_key, proposed_code, chosen_code, created_by_name, created_at').eq('account_id', accountId).eq('company_id', companyId).order('id').range(a, b), 'lo aprendido'),
    // C04b R5 (20261020T0100): la regla de ventas por plataforma.
    leer(tabla('conta_ventas_canal').select('channel_id, por_marca').eq('account_id', accountId).eq('company_id', companyId), 'la regla de ventas por canal'),
    leer(tabla('conta_ventas_marca').select('brand_id, papel, company_account_id').eq('account_id', accountId).eq('company_id', companyId), 'las subcuentas de cada marca'),
    leer(tabla('bank_settings').select('treasury_series').eq('account_id', accountId).eq('company_id', companyId), 'los ajustes del banco'),
  ])
  // D01: el ajuste de compras de la empresa (0200). Sin fila —o sin la tabla, si
  // el front llegara antes que la base—, no apunta nada solo: lo prudente. Es el
  // único ajuste que se lee así: por él no se deja de cargar el Libro entero.
  const compras = await leer(tabla('company_purchase_setting').select('post_safe_invoices').eq('company_id', companyId), 'los ajustes de compras').catch(() => [] as Fila[])
  // C06b (16/10): las subcuentas de promociones y envíos de cada canal (0100).
  // Sin la tabla —el front antes que la base—, como hasta hoy: sin ellas.
  // E5d · La predefinida por defecto de las recibidas: sin la tabla (el front antes que la base), null: lo de siempre.
  const predefinidaRecibidas = await predefinidaPorDefecto(accountId, companyId, 'recibidas').catch(() => null)
  const reglaCuenta = await leer(tabla('conta_ventas_canal_cuenta').select('channel_id, papel, company_account_id').eq('account_id', accountId).eq('company_id', companyId), 'las subcuentas de promociones y envíos').catch(() => [] as Fila[])
  const porId = new Map(cuentas.map((c) => [String(c.id), c]))
  const hojas = new Map<string, string>()
  for (const c of cuentas) if (c.kind === 'template' && c.status !== 'cerrada' && !hojas.has(String(c.template_code))) hojas.set(String(c.template_code), String(c.code))
  const mapaEnlaces = new Map<string, string>()
  for (const l of enlaces) {
    const c = porId.get(String(l.company_account_id))
    if (c) mapaEnlaces.set(`${l.entity}:${l.entity_id}:${l.role}`, String(c.code))
  }
  const enlace = (e: string, id: string, r: string) => mapaEnlaces.get(`${e}:${id}:${r}`) ?? null
  const iva = tipos.filter((t) => t.tax_system === 'iva' && !t.valid_to).map((t) => ({ id: String(t.id), code: String(t.code), rate: n(t.rate) }))
  const codigoVentas = s(perfil[0]?.sales_tax_rate_code)
  const tv = codigoVentas ? iva.find((t) => t.code === codigoVentas) ?? null : null
  const proveedorDe = new Map<string, string>()
  for (const r of roles) if (r.role === 'supplier' && r.supplier_id) proveedorDe.set(String(r.party_id), String(r.supplier_id))
  const canalMap = new Map<string, { nombre: string; partyId: string | null; supplierId: string | null }>()
  for (const c of canales) {
    const r = roles.find((x) => x.role === 'platform' && String(x.channel_id) === String(c.id))
    const partyId = r ? String(r.party_id) : null
    canalMap.set(String(c.id), { nombre: String(c.name), partyId, supplierId: partyId ? proveedorDe.get(partyId) ?? null : null })
  }
  const bancoDeLocal = (localId: string | null) => {
    const b = bancos.find((x) => x.is_active !== false && x.kind === 'bank' && s(x.location_id) === localId)
      ?? bancos.find((x) => x.is_active !== false && x.kind === 'bank' && !x.location_id)
    return b ? enlace('bank_account', String(b.id), 'principal') : null
  }
  return {
    comun: loComun,
    calendario: {
      ejercicios: ejercicios.map((e) => ({ code: String(e.code), inicio: String(e.starts_on), fin: String(e.ends_on), abierto: e.status === 'open', traidoHasta: s(e.imported_until) })),
      mesesCerrados: cerrados.map((m) => String(m.month).slice(0, 7)),
    },
    hoja: (t) => hojas.get(t) ?? null,
    enlace,
    codigos: new Set(cuentas.map((c) => String(c.code))),
    tipos: iva,
    tipoVentas: tv ? { id: tv.id, porcentaje: tv.rate } : null,
    canales: canalMap,
    marcas: new Map(marcas.map((m) => [String(m.id), { nombre: String(m.name), propia: m.ownership_type !== 'licensed' }])),
    locales: new Map(locales.map((l) => [String(l.id), String(l.name)])),
    bancoDeLocal,
    correcciones: correcciones.map((c) => ({ clave: String(c.origin_key), propuesta: String(c.proposed_code), elegida: String(c.chosen_code), quien: s(c.created_by_name), cuando: String(c.created_at) })),
    validarSegurosDeVentas: perfil[0]?.journal_autovalidate_sales_day === true,
    apuntarSoloLoSeguro: compras[0]?.post_safe_invoices === true,
    serieTesoreria: Number(ajustesBanco[0]?.treasury_series) === 4 ? 4 : 3,
    predefinidaRecibidas,
    ventasPorPlataforma: reglaCanal.length === 0 ? null : {
      porMarca: new Set(reglaCanal.filter((r) => r.por_marca === true).map((r) => String(r.channel_id))),
      ventasPorMarca: Object.fromEntries(reglaMarca.filter((m) => m.papel === 'ventas' && porId.get(String(m.company_account_id))?.status !== 'cerrada')
        .flatMap((m) => { const c = porId.get(String(m.company_account_id)); return c ? [[String(m.brand_id), String(c.code)]] : [] })),
      devolucionesPorMarca: Object.fromEntries(reglaMarca.filter((m) => m.papel === 'devoluciones' && porId.get(String(m.company_account_id))?.status !== 'cerrada')
        .flatMap((m) => { const c = porId.get(String(m.company_account_id)); return c ? [[String(m.brand_id), String(c.code)]] : [] })),
      promocionesPorCanal: Object.fromEntries(reglaCuenta.filter((m) => m.papel === 'promociones' && porId.get(String(m.company_account_id))?.status !== 'cerrada')
        .flatMap((m) => { const c = porId.get(String(m.company_account_id)); return c ? [[String(m.channel_id), String(c.code)]] : [] })),
      enviosPorCanal: Object.fromEntries(reglaCuenta.filter((m) => m.papel === 'envios' && porId.get(String(m.company_account_id))?.status !== 'cerrada')
        .flatMap((m) => { const c = porId.get(String(m.company_account_id)); return c ? [[String(m.channel_id), String(c.code)]] : [] })),
    },
  }
}

/**
 * N2 · Lo que deja el cierre del día: la devolución de un pedido cerrado sin
 * confirmar que su liquidación no cobra (C11b). Su día si está abierto; si no,
 * el primer día abierto (y se avisa). La unidad, como el asiento de su día
 * (por plataforma; Glovo, por marca). Lo devuelve en palabras (regla 8).
 */
export async function proponerDevolucionSinCobrar(accountId: string, companyId: string, x: {
  saleId: string; locationId: string; dia: string; liquidacion: { ref: string | null; fecha: string | null }
}, quien: string | null): Promise<string> {
  const ctx = await cargarContexto(accountId, companyId)
  const ventas = ctx.hoja('700'); const devoluciones = ctx.hoja('708') ?? ventas
  const iva477 = ctx.tipoVentas ? ctx.enlace('tax_rate', ctx.tipoVentas.id, 'repercutido') : null
  if (!ctx.tipoVentas || !iva477 || !ventas) throw new Error('Falta el IVA de tus ventas (Tu empresa) o su 477, o la 700 en el plan.')
  const { fecha, aviso } = fechaPropuesta(x.dia, ctx.calendario)
  if (!fecha) throw new Error(aviso ?? 'No hay ningún día abierto donde apuntarla.')
  const delDia = ((await rpc('conta_pedidos_del_dia', { p_company: companyId, p_location: x.locationId, p_dia: x.dia })) as Fila[] | null) ?? []
  const p = delDia.find((f) => String(f.id) === x.saleId)
  if (!p) throw new Error('No encuentro el pedido en su día: puede que ya no esté cerrado.')
  const cobroPorCanal: Record<string, string> = {}
  for (const [id, c] of ctx.canales) { const cta = c.partyId ? ctx.enlace('customer', c.partyId, 'principal') : null; if (cta) cobroPorCanal[id] = cta }
  const regla = ctx.ventasPorPlataforma
  const canalId = s(p.canal_id); const marcaId = s(p.marca_id)
  const unidad: UnidadVentas | undefined = regla ? unidadesDelDia([], [{ pedidoId: x.saleId, codigo: s(p.codigo), canalId, marcaId, marcaPropia: true, importe: n(p.total), conFactura: false }],
    (c) => !!c && regla.porMarca.has(c))[0] : undefined
  const res = devolucionSinCobrar({ pedido: { id: x.saleId, codigo: s(p.codigo), canalId, marcaId, total: n(p.total) }, dia: x.dia, fecha, liquidacion: x.liquidacion }, {
    localId: x.locationId, tipo: ctx.tipoVentas, porMarca: true, nombreLocal: ctx.locales.get(x.locationId) ?? 'local', unidad,
    nombreCanal: (id) => (id ? ctx.canales.get(id)?.nombre ?? 'un canal' : 'sin canal'), nombreMarca: (id) => (id ? ctx.marcas.get(id)?.nombre ?? 'una marca' : 'sin marca'),
    cuentas: { cobroPorCanal, ventas, devoluciones: devoluciones!, ivaRepercutido: iva477, ventasPorMarca: regla?.ventasPorMarca, devolucionesPorMarca: regla?.devolucionesPorMarca,
      promocionesPorCanal: regla?.promocionesPorCanal, enviosPorCanal: regla?.enviosPorCanal },
  })
  if (!res.propuesta) throw new Error(res.sinPropuesta ?? 'No se ha podido preparar la devolución.')
  if (aviso) res.propuesta.avisos.push(aviso)
  const r: ResultadoProponer = { propuestas: 0, yaEstaban: 0, descartadas: 0, sinPropuesta: [], validadasSolas: 0, mesVentas: null, quedanDias: 0 }
  await proponer(companyId, res.propuesta, null, r, ctx, quien)
  const dd = fecha.split('-').reverse().join('/')
  if (r.descartadas) return 'Esa devolución ya se descartó antes: no la vuelvo a proponer.'
  if (r.yaEstaban) return `Su devolución ya estaba en el libro (del ${dd}): valídala allí.`
  return `Devolución propuesta en el libro, del ${dd}: valídala en Libros › Libro diario.${aviso ? ` ${aviso}` : ''}`
}

/** La propuesta, tal como la espera journal_entry_proponer. */
function aJson(p: Propuesta) {
  return {
    entrada: {
      series: p.serie, fecha: p.fecha, concepto: p.concepto, source_type: p.origen.tipo, source_id: p.origen.id,
      confianza: p.confianza, porque: p.porque, razones: [...p.razones, ...p.avisos.map((a) => ({ decision: 'Mira esto', porque: a }))],
      party_id: p.terceroId ?? null, documento: p.documento ?? null,
    },
    lineas: p.lineas.map((l: LineaAsiento) => ({
      cuenta: l.cuenta, debe: l.debe, haber: l.haber, concepto: l.concepto ?? null, local_id: l.localId, comun: !!l.comun,
      marca_id: l.marcaId ?? null, tercero_id: l.terceroId ?? null, documento: l.documento ?? null,
      // K11a · La plataforma de la línea (0840: _journal_entry_proponer la escribe en journal_line.channel_id).
      ...((l as LineaConCanal).canalId ? { canal_id: (l as LineaConCanal).canalId } : {}),
      iva: l.iva ? { tipo_id: l.iva.tipoId, base: l.iva.base, libro: l.iva.libro, deducible: l.iva.deducible ?? null, facturas: l.iva.facturas ?? 1 } : null,
      // S01d: la que nace lleva tipo, base y modelo; el pago de un modelo, su modelo y su periodo.
      retencion: !l.retencion ? null : l.retencion.periodo !== undefined ? { modelo: l.retencion.modelo, periodo: l.retencion.periodo }
        : { tipo_id: l.retencion.tipoId, base: l.retencion.base, modelo: l.retencion.modelo },
    })),
  }
}

/** Un pedido del que habla un «no lo he propuesto», para «Ver los N pedidos». */
export interface PedidoParaVer { codigo: string | null; canal: string; marca: string; total: number; estado: string }

export interface ResultadoProponer {
  propuestas: number
  yaEstaban: number
  descartadas: number
  /** Lo que no se ha propuesto, con por qué (se enseña: regla 8, nada callado). */
  /** D06: `id`, el de lo que no se propone (las facturas de proveedor), para decirlo en su fila. */
  sinPropuesta: { id?: string; que: string; porque: string; pedidos?: PedidoParaVer[] }[]
  validadasSolas: number
  /** El mes de ventas repasado esta vez (del más reciente hacia atrás). */
  mesVentas: string | null
  /** Días con ventas sin asiento que quedan para la siguiente vez. */
  quedanDias: number
}

async function proponer(companyId: string, p: Propuesta, resumen: Fila | null, r: ResultadoProponer, ctx: ContextoLibro, quien: string | null) {
  const j = aJson(p)
  const res = (await rpc('journal_entry_proponer', { p_company: companyId, p_entry: j.entrada, p_lines: j.lineas, p_summary: resumen, p_quien_nombre: quien })) as Fila
  if (res.descartada) { r.descartadas += 1; return }
  if (res.existente) { r.yaEstaban += 1; return }
  r.propuestas += 1
  if (ctx.validarSegurosDeVentas && p.origen.tipo === 'sales_day' && p.confianza === 'seguro' && p.avisos.length === 0) {
    await rpc('journal_entry_validar', { p_entry: res.id, p_quien_nombre: 'Folvy (validación automática de ventas)' })
    r.validadasSolas += 1
  }
  // D01 · «Apuntar solo lo seguro»: la factura leída «seguro», con su propuesta segura y sin avisos.
  if (ctx.apuntarSoloLoSeguro && p.origen.tipo === 'supplier_invoice' && p.origen.id && ctx.lecturasSeguras?.has(p.origen.id) && p.confianza === 'seguro' && p.avisos.length === 0) {
    await rpc('journal_entry_validar', { p_entry: res.id, p_quien_nombre: 'Folvy (apunta solo lo seguro)' })
    r.validadasSolas += 1
  }
}


// S01 · PR 3 (entrega 5): «Proponer lo pendiente» ya no existe. Las ventas del
// día las propone el cierre de cada hora (SQL); las facturas recibidas, Compras al
// validarlas (proponerFactura, abajo); y los cinco orígenes de la entrega 5
// (nóminas, lo recibido sin factura, el pagado después, el socio y la
// plataforma), la base al pasar lo que los origina y en la pasada de las 03:40.

/**
 * Regla 11 · lo aprendido (S01 · PR 3): vive en SQL, una sola copia
 * (_conta_aprendizaje). Aquí solo se mira si hay algo aprendido de este origen;
 * si lo hay, la base dice qué cuentas cambian y por qué.
 */
async function aprender(companyId: string, p: Propuesta, clave: string, ctx: ContextoLibro): Promise<Propuesta> {
  if (!ctx.correcciones.some((x) => x.clave === clave)) return p
  const x = (await rpc('conta_aprendizaje', { p_company: companyId, p_clave: clave, p_cuentas: p.lineas.map((l) => l.cuenta) })) as { cuentas: string[]; razon: Razon | null } | null
  if (!x?.razon) return p
  return { ...p, lineas: p.lineas.map((l, i) => ({ ...l, cuenta: x.cuentas[i] ?? l.cuenta })), razones: [...p.razones, x.razon] }
}

/** Una corrección hecha a una propuesta: la siguiente del mismo origen lo hará igual (regla 11). */
export async function apuntarCorreccion(accountId: string, companyId: string, clave: string, propuesta: string, elegida: string, entryId: string | null, quien: string | null): Promise<void> {
  const { error } = await tabla('journal_correction').insert({
    account_id: accountId, company_id: companyId, origin_key: clave, proposed_code: propuesta, chosen_code: elegida, entry_id: entryId, created_by_name: quien,
  })
  if (error) throw new Error(mensaje('No se ha podido guardar lo aprendido', error))
}

/**
 * Facturas de proveedor aprobadas y sin asiento, entre dos fechas; con
 * soloFactura, solo esa (N23 «Está bien · apuntar»). Es el mismo bloque de
 * proponerPendientes, sacado para que una factura se apunte igual que en la tanda.
 */
/** S01p·18.2 · La fecha con la que se apunta una recibida, según la base (conta_recibida_fecha, 0913). */
interface FechaDeLaBase { fecha: string | null; aviso: string | null }
function fechaDeLaBase(data: unknown): FechaDeLaBase {
  const x = (data ?? {}) as { fecha?: string | null; aviso?: string | null }
  return { fecha: x.fecha ? String(x.fecha).slice(0, 10) : null, aviso: x.aviso ?? null }
}
async function fechaEnLaBase(companyId: string, fecha: string, cache: Map<string, Promise<FechaDeLaBase | null>>): Promise<FechaDeLaBase | null> {
  if (!cache.has(fecha)) {
    const cliente = supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> }
    cache.set(fecha, Promise.resolve(cliente.rpc('conta_recibida_fecha', { p_company: companyId, p_fecha: fecha })).then(({ data, error }) => {
      // Sin la 0913 aplicada (la función no existe): null, y se sigue con la regla de antes.
      if (error && (error.code === 'PGRST202' || error.code === '42883')) return null
      if (error) throw new Error(`No he podido saber con qué fecha se apunta la factura del ${fecha.split('-').reverse().join('/')}: ${error.message}`)
      return fechaDeLaBase(data)
    }))
  }
  return cache.get(fecha)!
}

/** Facturas por llamada: ninguna se acerca al límite de tiempo de la base. */
const DE_UNA_VEZ = 40

/** TIEMPOS (26/12) · La fecha, lo aprendido y lo propuesto de muchas facturas en una llamada, a las mismas cachés de las que lee el bucle. */
async function deUnaVez(companyId: string, fechas: readonly string[], facturas: readonly { id: string; proveedor: string }[],
  fechasBase: Map<string, Promise<FechaDeLaBase | null>>, aprendido: Map<string, Fila | null>, propuestos: Map<string, Fila | null>): Promise<void> {
  const cuales = [...new Set(fechas)]
  const trozos = Array.from({ length: Math.max(Math.ceil(cuales.length / DE_UNA_VEZ), Math.ceil(facturas.length / DE_UNA_VEZ)) }, (_, i) => i * DE_UNA_VEZ)
  let cortada = false
  await deSeisEnSeis(trozos.map((i) => async () => {
    const pedir = () => rpc<{ fechas: Record<string, Fila>; aprendido: Record<string, Fila | null>; propuesto: Record<string, Fila | null> }>('conta_recibidas_de_una_vez',
      { p_company: companyId, p_fechas: cuales.slice(i, i + DE_UNA_VEZ), p_facturas: facturas.slice(i, i + DE_UNA_VEZ) })
    // El corte por tiempo se reintenta una vez. Si sigue cortando, NO se cae a preguntar factura a factura (eran ~1.800 llamadas a la vez, justo
    // cuando la base va cargada, y empeoraban el corte): se para y se dice. Otros errores (p. ej. la función aún no existe en staging) siguen como antes.
    const r = await pedir().catch(async (e: unknown) => {
      if (!/tardando más de lo normal/.test(e instanceof Error ? e.message : '')) throw e
      await new Promise((ok) => setTimeout(ok, 1200))
      return pedir().catch((e2: unknown) => { if (/tardando más de lo normal/.test(e2 instanceof Error ? e2.message : '')) cortada = true; throw e2 })
    })
    for (const [fecha, x] of Object.entries(r?.fechas ?? {})) fechasBase.set(fecha, Promise.resolve(fechaDeLaBase(x)))
    for (const [sup, x] of Object.entries(r?.aprendido ?? {})) aprendido.set(sup, x)
    for (const [id, x] of Object.entries(r?.propuesto ?? {})) propuestos.set(id, x)
  }))
  if (cortada) throw new Error('Está tardando más de lo normal. Vuelve a intentarlo en un momento.')
}

async function facturasDeProveedor(accountId: string, companyId: string, desde: string, hasta: string, ctx: ContextoLibro, r: ResultadoProponer,
  quien: string | null, abierto: (f: string) => boolean, soloFactura?: string, ver?: (p: Propuesta) => void, localPropuesto?: string | null,
  sobre?: (f: Fila) => Fila, soloEstas?: ReadonlySet<string>) {
  // ── Facturas de proveedor aprobadas, sin asiento (regla 8) ──
  // D03 · 0790: lo que guarda la ficha (el gasto repartido y el asiento a mano). Mientras
  // la base no lo tenga (staging antes de aplicarla), se lee lo de siempre.
  const SELECT = 'id, supplier_id, location_id, brand_id, source, doc_kind, corrects_invoice_id, issuer_name, issuer_tax_id, invoice_number, invoice_date, created_at, grand_total, withholding_rate_id, withholding_amount, vat_non_deductible, reading_confidence, supplier(name, tax_id, expense_category_id, country_code, tax_id_type, tax_id_check_status, vat_regime, default_location_id, default_common), reading, supplier_invoice_line(line_amount, vat_pct, expense_account_code), supplier_invoice_tax(vat_pct, base, vat_amount)'
  // D07b · 'pagada' también: una factura pagada en el banco antes de validarla (COHELDI T0626/657,
  // EUROPASTRY 2403975) está aprobada y sin asiento; sin ella aquí, su ficha decía «Estoy
  // comprobando la cuenta y el IVA» para siempre y no se podía validar.
  const consulta = (sel: string) => tabla('supplier_invoice').select(sel)
    .eq('account_id', accountId).in('status', ver ? ['en_revision', 'aprobada', 'pagada'] : ['aprobada', 'pagada']).or(`company_id.is.null,company_id.eq.${companyId}`)
    .gte('invoice_date', desde).lte('invoice_date', hasta).match(soloFactura ? { id: soloFactura } : {}).order('invoice_date', { ascending: false })
  const conLaFicha = async (): Promise<Fila[]> => {
    const falta = (e: { message: string } | null) => !!e && /does not exist|could not find|relationship/i.test(e.message)
    const ficha = `${SELECT}, entry_overrides, supplier_invoice_expense(position, account_code, location_id, is_common, amount)`
    // K10b · 2150: el tipo de operación, el trimestre y el concepto de la factura. Sin ellos (antes de aplicarla), lo de antes.
    // K11a · 0839: el % de IVA deducible y los datos de cada línea (concepto, marca y plataforma).
    // K11f1 · 0921: la fecha contable (la del asiento).
    // K13r · 0950: la casilla «Prorrata I.V.A.».
    const k13r = await consulta(`${ficha}, vat_operation, deduct_from, accounting_date, entry_concept, vat_deductible_pct, vat_prorrata, supplier_invoice_expense_dato(position, concept, brand_id, channel_id)`)
    if (!falta(k13r.error)) return leer(Promise.resolve(k13r), 'las facturas')
    const k11f = await consulta(`${ficha}, vat_operation, deduct_from, accounting_date, entry_concept, vat_deductible_pct, supplier_invoice_expense_dato(position, concept, brand_id, channel_id)`)
    if (!falta(k11f.error)) return leer(Promise.resolve(k11f), 'las facturas')
    const k11a = await consulta(`${ficha}, vat_operation, deduct_from, entry_concept, vat_deductible_pct, supplier_invoice_expense_dato(position, concept, brand_id, channel_id)`)
    if (!falta(k11a.error)) return leer(Promise.resolve(k11a), 'las facturas')
    const k10b = await consulta(`${ficha}, vat_operation, deduct_from, entry_concept`)
    if (!falta(k10b.error)) return leer(Promise.resolve(k10b), 'las facturas')
    const x = await consulta(ficha)
    if (falta(x.error)) return leer(consulta(SELECT), 'las facturas')
    return leer(Promise.resolve(x), 'las facturas')
  }
  const [leidas, socios] = await Promise.all([
    // Compras (10/10): las de esta empresa, y las de antes que no dicen de cuál.
    // X40 · «Modificar» una contabilizada: la factura leída con lo escrito en la ficha encima (sobre), sin guardarlo.
    conLaFicha().then((fs) => (sobre ? fs.map(sobre) : fs)),
    comun(ctx.comun, 'party_role', () => leerTodas((a, b) => tabla('party_role').select('party_id, supplier_id, role').eq('account_id', accountId).order('id').range(a, b), 'los socios')),
  ])
  // K13r · 0950: el % de prorrata de la empresa (vacío: sin prorrata). Sin la columna (antes de aplicarla), sin prorrata.
  const prorrataEmpresa = await prorrataDeLaEmpresa(accountId, companyId)
  // «Cómo se apunta» (ver) enseña la propuesta aunque ya tenga asiento; al proponer, las que lo tienen ya estaban.
  // TIEMPOS (26/12) · En bloque, solo las que se piden (soloEstas): las ya contabilizadas del periodo no se miran para tirarlas luego.
  const facturas = ver ? leidas.filter((f) => !soloEstas || soloEstas.has(String(f.id))) : await sinAsientoVivo(companyId, 'supplier_invoice', leidas, r)
  const socioPorProveedor = new Set<string>()
  const partyPorProveedor = new Map<string, string>()
  for (const x of socios) if (x.role === 'supplier' && x.supplier_id) partyPorProveedor.set(String(x.supplier_id), String(x.party_id))
  const esSocio = new Set(socios.filter((x) => x.role === 'brand_partner').map((x) => String(x.party_id)))
  for (const [sup, party] of partyPorProveedor) if (esSocio.has(party)) socioPorProveedor.add(sup)
  const ret = await comun(ctx.comun, 'withholding_rate', () => leer(tabla('withholding_rate').select('id, rate, filed_in, pgc_hint'), 'las retenciones'))
  // Compras (10/10): la factura de una liquidación mensual la propone su liquidación, no aquí.
  const deLiquidacion = new Set((await comun(ctx.comun, 'licensed_settlement', () => leer(tabla('licensed_settlement').select('received_invoice_id').eq('account_id', accountId)
    .not('received_invoice_id', 'is', null), 'las facturas de las liquidaciones'))).map((x) => String(x.received_invoice_id)))
  ctx.lecturasSeguras = new Set(facturas.filter((f) => f.reading_confidence === 'seguro').map((f) => String(f.id)))
  // D07 · El porqué de cada IVA no deducible (0850), para decirlo en su asiento.
  const idsNd = facturas.filter((f) => f.vat_non_deductible === true).map((f) => String(f.id))
  const noDeducibles = idsNd.length ? await leerNoDeducibles(accountId, idsNd).catch(() => new Map<string, IvaNoDeducible>()) : new Map<string, IvaNoDeducible>()
  // IVA1 · Las que parecen un regalo, un restaurante… y nadie ha dicho si su IVA se deduce: con aviso, para que ni el lote ni nada las valide solo.
  const ivaDudoso = await ivaDudosoDe(companyId, facturas.filter((f) => f.vat_non_deductible !== true).map((f) => String(f.id)))
  const aprendido = new Map<string, Fila | null>()
  const fechasBase = new Map<string, Promise<FechaDeLaBase | null>>()
  const propuestos = new Map<string, Fila | null>()
  // Lo que da por cuenta de gasto la ficha del proveedor, la propia factura o la predefinida, sin preguntar a la base.
  const pred = laQueVale(ctx.predefinidaRecibidas ? [ctx.predefinidaRecibidas] : null, 'recibidas')
  const gastoDeFicha = (f: Fila): string | null => {
    const tipo = (f.supplier as Fila | null)?.expense_category_id
    return (ctx.enlace('supplier', String(f.supplier_id), 'gasto') ?? (tipo ? ctx.enlace('expense_category', String(tipo), 'principal') : null))
      // S01b · Un proveedor recién dado de alta desde la factura no tiene tipo de gasto ni historia:
      // la cuenta elegida y guardada en la propia factura (su reparto, 0790) es su gasto. Sin esto se
      // quedaba en «le falta el tipo de gasto» aunque la ficha de la factura ya lo dijera.
      || cuentaDelReparto((f.supplier_invoice_expense ?? []) as Fila[])
  }
  const leerAprendido = async (sup: string) => {
    if (!aprendido.has(sup)) aprendido.set(sup, await rpc<Fila>('conta_gasto_aprendido', { p_company: companyId, p_supplier: sup }).catch(() => null))
    return aprendido.get(sup) ?? null
  }
  const leerPropuesto = async (sup: string, id: string) => {
    if (!propuestos.has(id)) propuestos.set(id, await rpc<Fila>('conta_gasto_propuesto', { p_company: companyId, p_supplier: sup, p_invoice: id }).catch(() => null))
    return propuestos.get(id) ?? null
  }
  // TIEMPOS (26/12) · Lo que hay que preguntar a la base se pregunta antes y a la vez, de seis en seis. El bucle de abajo lo hacía factura a
  // factura: con 50 pendientes, Facturas recibidas y Revisar pasaban de 25 s. Aquí no se decide nada: si una lectura falla, el bucle lo dice.
  if (!soloFactura) {
    const deAqui = facturas.filter((f) => !deLiquidacion.has(String(f.id)))
    const sinGasto = deAqui.filter((f) => f.supplier_id && !(gastoDeFicha(f) || pred.subcuenta) && (ver || ctx.enlace('supplier', String(f.supplier_id), 'principal')))
    // Primero, todo de una vez (conta_recibidas_de_una_vez). Lo que no venga, o todo si la base aún no la tiene, se pregunta como antes.
    if (ver) await deUnaVez(companyId, deAqui.filter((f) => !s(f.deduct_from)).map((f) => s(f.accounting_date) ?? String(f.invoice_date)),
      sinGasto.map((f) => ({ id: String(f.id), proveedor: String(f.supplier_id) })), fechasBase, aprendido, propuestos)
    await deSeisEnSeis([
      ...new Set(deAqui.filter((f) => !s(f.deduct_from)).map((f) => s(f.accounting_date) ?? String(f.invoice_date))),
    ].map((fecha) => () => fechaEnLaBase(companyId, fecha, fechasBase)))
    await deSeisEnSeis([...new Set(sinGasto.map((f) => String(f.supplier_id)))].map((sup) => () => leerAprendido(sup)))
    if (ver) await deSeisEnSeis(sinGasto.filter((f) => !aprendido.get(String(f.supplier_id))?.cuenta).map((f) => () => leerPropuesto(String(f.supplier_id), String(f.id))))
  }
  for (const f of facturas) {
    if (deLiquidacion.has(String(f.id))) continue
    const sup = String(f.supplier_id); const prov = (f.supplier ?? {}) as Fila
    const fechaFactura = String(f.invoice_date)
    // S01p·18.2 (Julio, 04/11 y 13/11): va con la fecha de la factura, salvo que su
    // trimestre tenga el IVA presentado (o su día no esté abierto: el corte con Diez,
    // un ejercicio cerrado). Lo decide la base (conta_recibida_fecha, la misma regla
    // que aplica al proponer): ni el día en que entró (la V04 del 27/10) ni un mes
    // cerrado por una persona (se marca «entró después del cierre», no se mueve).
    // K11f1 (Julio, 22/11: «las dos fechas, como ERP10»): el asiento va en la fecha CONTABLE (la elegida en la factura,
    // o la de la factura); la FISCAL (deduct_from) decide el periodo del IVA: el libro, el 303 y el candado la leen (0922).
    const contable = s(f.accounting_date) ?? fechaFactura
    const fiscal = s(f.deduct_from)
    let fecha = contable
    let avisoFecha: string | null = null
    // Con fecha fiscal, la contable solo se mueve si su día no está abierto en el libro (el IVA lo decide la fiscal).
    const enLaBase = fiscal ? null : await fechaEnLaBase(companyId, contable, fechasBase)
    if (fiscal) {
      if (!abierto(fecha)) {
        const fp = soloFactura || ver ? fechaPropuesta(fecha, ctx.calendario) : { fecha: null, aviso: null }
        if (!fp.fecha) {
          if (soloFactura || ver) r.sinPropuesta.push({ id: String(f.id), que: `Factura${f.invoice_number ? ` ${String(f.invoice_number)}` : ''}`, porque: fp.aviso ?? 'Su fecha contable cae en un día que no está abierto en el libro.' })
          continue
        }
        avisoFecha = fp.aviso; fecha = fp.fecha
      }
    } else if (enLaBase) {
      if (!enLaBase.fecha) {
        if (soloFactura || ver) r.sinPropuesta.push({ id: String(f.id), que: `Factura${f.invoice_number ? ` ${String(f.invoice_number)}` : ''}`, porque: enLaBase.aviso ?? 'No hay ningún día abierto para apuntarla.' })
        continue
      }
      if (enLaBase.fecha !== contable) {
        // Como siempre, la tanda de pendientes no arrastra la de un periodo presentado:
        // se apunta al mirarla o validarla una a una (o en bloque), con su aviso.
        if (!(soloFactura || ver)) continue
        fecha = enLaBase.fecha
        avisoFecha = enLaBase.aviso ?? avisoPeriodoCerrado(contable, enLaBase.fecha)
      }
    } else if (!abierto(fecha)) {
      // Sin conta_recibida_fecha (la 0913 sin aplicar): lo de antes, el primer día abierto (D07b).
      const fp = soloFactura || ver ? fechaPropuesta(fecha, ctx.calendario) : { fecha: null, aviso: null }
      if (!fp.fecha) {
        if (soloFactura || ver) r.sinPropuesta.push({ id: String(f.id), que: `Factura${f.invoice_number ? ` ${String(f.invoice_number)}` : ''}`, porque: fp.aviso ?? 'Su fecha cae en un periodo cerrado o antes del primer día abierto: no se apunta ahí.' })
        continue
      }
      avisoFecha = avisoPeriodoCerrado(contable, fp.fecha)
      fecha = fp.fecha
    }
    let cuentaProv = ctx.enlace('supplier', sup, 'principal')
    let gasto = gastoDeFicha(f)
    // E5d · REGLA DE JULIO (08/12): manda la ficha del proveedor; si no tiene subcuenta de gasto, la de la predefinida
    // (la por defecto de las recibidas). Sembrada sin subcuenta: hasta que alguien la ponga, nada cambia.
    let gastoDeLaPredefinida = false
    if (!gasto && pred.subcuenta) { gasto = pred.subcuenta; gastoDeLaPredefinida = true }
    // D07b (Julio, 23/10): sin cuenta contable, al validarla se le crea la
    // siguiente libre de su rango y se guarda en su ficha (company_account_add,
    // que la enlaza); al mirarla, se dice cuál será. La tanda de pendientes no
    // crea cuentas: lo dice, como siempre.
    let cuentaNueva: { hoja: string; codigo: string } | null = null
    if (!cuentaProv && (soloFactura || ver)) {
      const hoja = hojaDelProveedor(gasto ?? (((f.supplier_invoice_line ?? []) as Fila[]).map((l) => s(l.expense_account_code)).find(Boolean) ?? null))
      const digitos = [...(ctx.codigos ?? [])].find((c) => /^\d+$/.test(c))?.length ?? 8
      const libre = siguienteLibre(hoja, digitos, ctx.codigos ?? new Set())
      if (libre && soloFactura && !ver) {
        const nombre = `${hoja === '4000' ? 'Proveedores' : 'Acreedores'} · ${s(prov.name) ?? 'proveedor'}`
        const nueva = await rpc<{ id: string; code: string }>('company_account_add', {
          p_company: companyId, p_hoja: hoja, p_nombre: nombre, p_plain_name: null, p_entity: 'supplier', p_entity_id: sup, p_quien_nombre: quien, p_source: 'manual',
        })
        cuentaProv = nueva.code
        cuentaNueva = { hoja, codigo: nueva.code }
      } else if (libre) {
        cuentaProv = libre
        cuentaNueva = { hoja, codigo: libre }
      }
    }
    // D01 · Sin «Sus facturas se apuntan en»: lo aprendido de sus facturas anteriores
    // (Diez o Folvy), con su porqué. Probable si fueron a varias cuentas.
    let deLoAprendido: Fila | null = null
    // K11b · Sin proveedor (el emisor que no se conoce) no se pregunta: sup sería «null» y la base contesta 400.
    if (!gasto && cuentaProv && f.supplier_id) {
      deLoAprendido = await leerAprendido(sup)
      if (deLoAprendido?.cuenta) gasto = String(deLoAprendido.cuenta)
    }
    // R14 · Sin historia en esta empresa: la cuenta propuesta desde la primera factura (la de la
    // plataforma, la de sus facturas en otra sociedad o la de lo que vende), en ámbar con su porqué.
    let propuestoR14: Fila | null = null
    if (!gasto && cuentaProv && f.supplier_id && (soloFactura || ver)) {
      propuestoR14 = await leerPropuesto(sup, String(f.id))
      if (propuestoR14?.cuenta) gasto = String(propuestoR14.cuenta)
    }
    const que = `Factura ${s(prov.name) ?? 'de proveedor'}${f.invoice_number ? ` · ${f.invoice_number}` : ''}`
    if (!cuentaProv) { r.sinPropuesta.push({ id: String(f.id), que, porque: 'El proveedor no tiene su cuenta (Contabilidad de su ficha).' }); continue }
    const rr = ret.find((x) => String(x.id) === s(f.withholding_rate_id))
    // I01d · La ficha dice cómo va su IVA: si lo declaras tú, la factura se autoliquida.
    const ficha: FichaIva = {
      pais: s(prov.country_code), tipoNif: s(prov.tax_id_type) as FichaIva['tipoNif'], nif: s(prov.tax_id),
      vies: s(prov.tax_id_check_status) as FichaIva['vies'], regimen: s(prov.vat_regime) as FichaIva['regimen'],
    }
    // K10b · El tipo de operación de la factura, si se cambió en ella; si no, el de su ficha (lo de siempre).
    const operacion = esOperacion(f.vat_operation) ? f.vat_operation : null
    const clase = claseParaElAsiento(operacion, claseIva(ficha))
    const nombreProv = s(prov.name) ?? 'El proveedor'
    if (clase === 'ue_sin_nif_iva' && f.vat_non_deductible !== true) {
      r.sinPropuesta.push({ id: String(f.id), que, porque: `${nombreProv} es de ${nombrePais(ficha.pais)} y no tiene un NIF-IVA europeo válido: sin él su compra no es intracomunitaria. Ponlo en su ficha (se comprueba en VIES) y la factura se propone.` })
      continue
    }
    const tipoAuto = tipoDeLaClase(clase)
    // E05 · La factura de un lote (riders y flotas de Catcher): su emisor, su NIF,
    // su gasto por tipo y su reparto salen de la factura (lib: deLaFacturaDeLote).
    const tipoDe = (pct: number) => ctx.tipos.find((x) => x.rate === pct && x.code.startsWith('iva_')) ?? null
    const lote = f.source === 'lote' ? deLaFacturaDeLote(f, gasto, tipoDe, (id) => ctx.locales.get(id) ?? null) : null
    // D03 · 0790: el IVA por tipo de supplier_invoice_tax manda siempre que tenga filas (lo corregido en la ficha).
    // S01h · Un abono se arma como su factura, con los importes en positivo, y se le da la vuelta
    // abajo (comoAbono). Así no hay apuntes en negativo (journal_line_debe_o_haber).
    const abono = s(f.doc_kind) === 'credit_note' || n(f.grand_total) < 0
    const imp = (x: number) => (abono ? Math.abs(x) : x)
    const deLineas = ((f.supplier_invoice_line ?? []) as Fila[]).map((l) => {
      const t = tipoDe(n(l.vat_pct))
      return { base: imp(n(l.line_amount)), tipo: t ? { id: t.id, porcentaje: t.rate } : null, cuentaGasto: s(l.expense_account_code) ?? gasto }
    })
    const impuestos = ((f.supplier_invoice_tax ?? []) as Fila[]).map((x) => ({ porcentaje: n(x.vat_pct), base: imp(n(x.base)), cuota: imp(n(x.vat_amount)) }))
    const lc = lineasYCuotas(deLineas, impuestos, gasto, tipoDe, ((f.supplier_invoice_line ?? []) as Fila[]).some((l) => !!s(l.expense_account_code)))
    const dedPred = pctDeducibleConPredefinida(pctDeducibleDeLaFactura({ propio: f.vat_deductible_pct === null || f.vat_deductible_pct === undefined ? null : n(f.vat_deductible_pct), prorrata: f.vat_prorrata === true, prorrataEmpresa }), pred)
    const res = facturaProveedor({
      id: String(f.id), numero: s(f.invoice_number), fecha, proveedor: lote?.proveedor ?? s(prov.name) ?? 'Proveedor', terceroId: partyPorProveedor.get(sup) ?? null,
      // Ficha completa (tablero 3b): una sola factura sin local guardado lleva el de su
      // recepción, el que la ficha enseña como PROPUESTO («el local sale de la recepción»).
      esSocio: socioPorProveedor.has(sup), tieneNif: lote?.tieneNif || !!s(prov.tax_id), localId: s(f.location_id) ?? ((soloFactura && localPropuesto) ? localPropuesto : s(prov.default_location_id)), total: imp(n(f.grand_total)),
      // S01o·3 · Común a todos los locales por su ficha: queda común porque lo dice la ficha, no por no saberlo.
      comunPorFicha: prov.default_common === true,
      // D01 · Una línea puede llevar su propia cuenta (la factura de comisión de una liquidación: comisión y anuncios).
      // X27c · La base no sujeta, a la «Subcuenta suplidos» de su ficha (si la tiene).
      lineas: lote?.lineas ?? (f.source === 'liquidacion' ? deLineas : conSuplidos(lc.lineas, ctx.enlace('supplier', sup, 'suplidos'))),
      ...(lote ? { cuotas: lote.cuotas, reparto: lote.reparto } : lc.cuotas ? { cuotas: lc.cuotas } : {}),
      // K10b · La marca de la factura va a sus apuntes, como el local (antes, solo la de una liquidación).
      marcaId: s(f.brand_id),
      ...(f.source === 'liquidacion' ? {
        cuotas: impuestos,
        faltaNumero: !s(f.invoice_number),
        porAclarar: (((f.reading as Fila | null)?.requisitos ?? []) as Fila[]).filter((x) => (x.id === 'solape' || x.id === 'cuadre') && x.ok === false).map((x) => String(x.texto)),
      } : {}),
      retencion: rr && f.withholding_amount !== null ? { tipoId: String(rr.id), porcentaje: n(rr.rate), base: 0, importe: imp(n(f.withholding_amount)), modelo: (String(rr.filed_in) as '111' | '115' | '123') } : null,
      ivaNoDeducible: f.vat_non_deductible === true,
      // E5d · Lo que diga la factura (su % o la prorrata); si no dice nada, el de la predefinida si tiene la casilla.
      ivaDeduciblePct: dedPred.pct,
      // E5d · La serie de la predefinida (sembrada con la 2 de siempre).
      serie: serieDelAsiento(pred),
      motivoNoDeducible: porQueNoDeducible(noDeducibles.get(String(f.id))?.motivo, noDeducibles.get(String(f.id))?.texto),
      autoliquidacion: tipoAuto && f.vat_non_deductible !== true ? { tipo: tipoAuto, porque: `${nombreProv} ${porqueAutoliquida(clase, ficha.pais)}.` } : null,
    }, {
      proveedor: cuentaProv,
      // A26 · La de su tipo de retención (como en ERP10); si no tiene, la primera 4751.
      retencion: cuentaDeLaRetencion({ tipo: rr ? { id: String(rr.id), pgcHint: s(rr.pgc_hint) } : null, enlace: ctx.enlace, codigos: ctx.codigos, hoja4751: ctx.hoja('4751') }),
      ivaSoportado: (pct) => { const t = ctx.tipos.find((x) => x.rate === pct && x.code.startsWith('iva_')); const c = t ? ctx.enlace('tax_rate', t.id, 'soportado') : null; return c && t ? { cuenta: c, tipoId: t.id } : null },
      // La 472 y la 477 del tipo autoliquidado; si la empresa no las tiene propias, las del IVA al mismo %.
      autoliquidada: (codigo) => {
        const t = ctx.tipos.find((x) => x.code === codigo)
        if (!t) return null
        const igual = ctx.tipos.find((x) => x.rate === t.rate && x.code.startsWith('iva_'))
        const cuenta = (rol: 'soportado' | 'repercutido') => ctx.enlace('tax_rate', t.id, rol) ?? (igual ? ctx.enlace('tax_rate', igual.id, rol) : null)
        const sop = cuenta('soportado'), rep = cuenta('repercutido')
        return sop && rep ? { tipoId: t.id, porcentaje: t.rate, soportado: sop, repercutido: rep } : null
      },
    })
    if (!res.propuesta) { r.sinPropuesta.push({ id: String(f.id), que, porque: res.sinPropuesta ?? '' }); continue }
    if (abono) {
      const anula = s(f.corrects_invoice_id) ? `la ${s(((f.reading as Fila | null)?.factura as Fila | undefined)?.rectificaA) ?? 'factura que rectifica'}` : null
      res.propuesta = comoAbono(res.propuesta, (c) => { const h = plantillaDevolucion(c); return h ? ctx.hoja(h) : null }, anula)
    }
    if (cuentaNueva) {
      res.propuesta.razones.push({ decision: `Cuenta del proveedor: ${cuentaNueva.codigo} (nueva)`,
        porque: `${nombreProv} no tenía cuenta contable: ${ver ? 'al validar, le creo' : 'le he creado'} la siguiente libre de la ${cuentaNueva.hoja} (${cuentaNueva.hoja === '4000' ? 'proveedores' : 'acreedores'}) y queda en su ficha` })
    }
    const dudaIva = ivaDudoso.get(String(f.id))
    if (dudaIva) { res.propuesta.avisos.push(dudaIva); res.propuesta.confianza = peor(res.propuesta.confianza, 'probable') }
    if (avisoFecha) { res.propuesta.avisos.push(avisoFecha); res.propuesta.confianza = peor(res.propuesta.confianza, 'probable') }
    res.propuesta.razones.push(fecha === fechaFactura
      ? { decision: `Fecha: ${fechaFactura.split('-').reverse().join('/')}, la de la factura`,
          porque: 'Una factura recibida se apunta con su fecha de factura mientras su trimestre no tenga el IVA presentado' }
      : fecha === contable
        ? { decision: `Fecha: ${fecha.split('-').reverse().join('/')}, la fecha contable`, porque: 'Se eligió en la factura (Otros datos): el asiento va en ella. Su fecha de factura no cambia' }
        : { decision: `Fecha: ${fecha.split('-').reverse().join('/')}, no la de la factura (${fechaFactura.split('-').reverse().join('/')})`,
          porque: avisoFecha ?? 'Su día no está abierto en el libro' })
    if (fiscal) res.propuesta.razones.push({ decision: `Fecha fiscal: ${fiscal.split('-').reverse().join('/')}`, porque: 'Se eligió en la factura: decide el periodo del IVA (el libro de IVA y el 303); el asiento va en la fecha contable' })
    if (operacion) res.propuesta.razones.push({ decision: `Tipo de operación: ${textoDeOperacion(operacion)}`, porque: 'Se cambió en esta factura; su ficha no cambia' })
    if (clase === 'intracomunitaria' && ficha.vies !== 'valid') {
      res.propuesta.avisos.push(`El NIF-IVA de ${nombreProv} está sin comprobar en VIES: ábrelo en su ficha y se vuelve a preguntar.`)
      res.propuesta.confianza = peor(res.propuesta.confianza, 'probable')
    }
    const conRetencion = res.propuesta.lineas.find((x) => x.retencion && x.retencion.periodo === undefined)
    if (conRetencion?.retencion && conRetencion.retencion.periodo === undefined) {
      conRetencion.retencion = { ...conRetencion.retencion, base: res.propuesta.lineas.filter((x) => x.cuenta[0] === '6').reduce((t, x) => t + (abono ? x.haber : x.debe), 0) }
    }
    // E5d · Lo que sale de la predefinida se dice (regla 8), con su nombre.
    if (gastoDeLaPredefinida && pred.subcuenta) res.propuesta.razones.push(razonDeLaPredefinida(pred, `Gasto: ${pred.subcuentaNombre ?? 'la subcuenta'} · ${pred.subcuenta}`))
    if (dedPred.de === 'predefinida') res.propuesta.razones.push(razonDeLaPredefinida(pred, `IVA deducible al ${dedPred.pct} %`))
    if (serieDelAsiento(pred) !== 2) res.propuesta.razones.push(razonDeLaPredefinida(pred, `Serie ${serieDelAsiento(pred)}`))
    if (deLoAprendido?.cuenta) {
      res.propuesta.razones.push({ decision: `Gasto: ${s(deLoAprendido.nombre) ?? 'la cuenta'} · ${deLoAprendido.cuenta}`, porque: `${s(deLoAprendido.porque) ?? ''} (${s(deLoAprendido.origen) ?? 'aprendido'})` })
      if (deLoAprendido.confianza !== 'seguro') res.propuesta.confianza = peor(res.propuesta.confianza, 'probable')
    }
    if (propuestoR14?.cuenta) {
      res.propuesta.razones.push({ decision: `Gasto: ${s(propuestoR14.nombre) ?? 'la cuenta'} · ${propuestoR14.cuenta}`, porque: s(propuestoR14.porque) ?? 'Propuesta' })
      res.propuesta.confianza = peor(res.propuesta.confianza, 'probable')
    }
    // D03 · 0790: el gasto repartido y el asiento a mano de la ficha mandan sobre lo aprendido.
    const reparto = ((f.supplier_invoice_expense ?? []) as Fila[]).sort((a, b) => n(a.position) - n(b.position))
      .map((x) => ({ cuenta: String(x.account_code), local: s(x.location_id), comun: x.is_common === true, importe: n(x.amount) }))
    const aprendida = await aprender(companyId, res.propuesta, `supplier_invoice:${sup}`, ctx)
    const conAMano = aplicarAsientoAMano(f.vat_non_deductible === true ? aprendida : aplicarReparto(aprendida, reparto), f.entry_overrides ?? null)
    // K10b · El concepto del asiento escrito en la ficha manda sobre el propuesto.
    // K11a · El concepto, la marca y la plataforma de cada línea de gasto.
    const datosLineas = ((f.supplier_invoice_expense_dato ?? []) as Fila[])
      .map((d) => ({ posicion: n(d.position), concepto: s(d.concept), marcaId: s(d.brand_id), canalId: s(d.channel_id) }))
    const conDatos = aplicarDatosDeLineas(conAMano, datosLineas)
    const final = s(f.entry_concept) ? { ...conDatos, concepto: String(f.entry_concept).trim() } : conDatos
    // N23 «Cómo se apunta»: la misma propuesta, sin escribirla.
    if (ver) ver(final)
    else await proponer(companyId, final, null, r, ctx, quien)
  }
  return { socios, ret, partyPorProveedor }
}

/** D01 · N23: propone la factura recibida (ya aprobada) como en la tanda. Lo que no se propone, dice por qué. */
export async function proponerFactura(accountId: string, companyId: string, invoiceId: string, fecha: string, quien: string | null, localPropuesto?: string | null): Promise<ResultadoProponer> {
  const ctx = await cargarContexto(accountId, companyId)
  const r: ResultadoProponer = { propuestas: 0, yaEstaban: 0, descartadas: 0, sinPropuesta: [], validadasSolas: 0, mesVentas: null, quedanDias: 0 }
  await facturasDeProveedor(accountId, companyId, fecha, fecha, ctx, r, quien, (f) => diaAbierto(f, ctx.calendario), invoiceId, undefined, localPropuesto)
  return r
}

/**
 * D01 · N23 «Cómo se apunta»: la propuesta que saldría para esta factura (aún
 * en revisión o ya aprobada), con el nombre de cada cuenta. No escribe nada.
 * Si no sale, dice por qué.
 */
export async function verPropuestaFactura(accountId: string, companyId: string, invoiceId: string, fecha: string, localPropuesto?: string | null): Promise<
  { propuesta: Propuesta; nombres: Map<string, string> } | { propuesta: null; porque: string }> {
  const ctx = await cargarContexto(accountId, companyId)
  const r: ResultadoProponer = { propuestas: 0, yaEstaban: 0, descartadas: 0, sinPropuesta: [], validadasSolas: 0, mesVentas: null, quedanDias: 0 }
  let vista: Propuesta | null = null
  await facturasDeProveedor(accountId, companyId, fecha, fecha, ctx, r, null, (f) => diaAbierto(f, ctx.calendario), invoiceId, (p) => { vista = p }, localPropuesto)
  const p = vista as Propuesta | null
  if (!p) return { propuesta: null, porque: r.sinPropuesta[0]?.porque ?? 'Esta factura no tiene propuesta todavía.' }
  const codigos = [...new Set(p.lineas.map((l) => l.cuenta))]
  const filas = await leer(tabla('company_account').select('code, name').eq('company_id', companyId).in('code', codigos), 'los nombres de las cuentas')
  return { propuesta: p, nombres: new Map(filas.map((x) => [String(x.code), String(x.name)])) }
}

/**
 * X40 · El asiento de una recibida contabilizada que se está modificando: la MISMA propuesta que al validarla
 * (facturasDeProveedor, en «ver»), con la factura leída y lo escrito en la ficha encima (`sobre`), sin escribir nada.
 * `fechaLeida`: la fecha de la factura guardada (con ella se encuentra). Devuelve lo que espera la base
 * (conta_recibida_modificar_entera: la entrada y las líneas de journal_entry_proponer), o por qué no sale.
 */
export async function asientoDeLaModificada(accountId: string, companyId: string, invoiceId: string, fechaLeida: string, sobre: (f: Fila) => Fila,
  localPropuesto?: string | null): Promise<{ asiento: ReturnType<typeof aJson> } | { porque: string }> {
  const ctx = await cargarContexto(accountId, companyId)
  const r: ResultadoProponer = { propuestas: 0, yaEstaban: 0, descartadas: 0, sinPropuesta: [], validadasSolas: 0, mesVentas: null, quedanDias: 0 }
  let vista: Propuesta | null = null
  await facturasDeProveedor(accountId, companyId, fechaLeida, fechaLeida, ctx, r, null, (f) => diaAbierto(f, ctx.calendario), invoiceId, (p) => { vista = p }, localPropuesto, sobre)
  const p = vista as Propuesta | null
  if (!p) return { porque: r.sinPropuesta[0]?.porque ?? 'No sale el asiento de esta factura con lo escrito.' }
  return { asiento: aJson(p) }
}

/**
 * D06 · La propuesta de cada factura recibida de un periodo (en revisión o aprobada), sin escribir nada:
 * la misma que enseña su ficha («El asiento que se crea»), para todas de una vez (validar en bloque).
 * Las que no tienen propuesta, con su porqué. Solo las de `ids`.
 */
export async function verPropuestasFacturas(accountId: string, companyId: string, desde: string, hasta: string, ids: readonly string[], loComun?: LoComun): Promise<{
  propuestas: Map<string, Propuesta>; sinPropuesta: Map<string, string>; nombres: Map<string, string> }> {
  const ctx = await cargarContexto(accountId, companyId, loComun)
  const r: ResultadoProponer = { propuestas: 0, yaEstaban: 0, descartadas: 0, sinPropuesta: [], validadasSolas: 0, mesVentas: null, quedanDias: 0 }
  const propuestas = new Map<string, Propuesta>()
  await facturasDeProveedor(accountId, companyId, desde, hasta, ctx, r, null, (f) => diaAbierto(f, ctx.calendario), undefined, (p) => { if (p.origen.id) propuestas.set(p.origen.id, p) },
    undefined, undefined, new Set(ids))
  const sinPropuesta = new Map(r.sinPropuesta.filter((x) => x.id).map((x) => [x.id!, x.porque]))
  const codigos = [...new Set([...propuestas.values()].flatMap((p) => p.lineas.map((l) => l.cuenta)))]
  const filas = codigos.length ? await leer(tabla('company_account').select('code, name').eq('company_id', companyId).in('code', codigos), 'los nombres de las cuentas') : []
  return { propuestas, sinPropuesta, nombres: new Map(filas.map((x) => [String(x.code), String(x.name)])) }
}

/** I01d · Por qué su IVA lo declaras tú, para la propuesta: «es de Francia y tiene NIF-IVA europeo…». */
function porqueAutoliquida(c: ClaseIva, pais: string | null): string {
  if (c === 'intracomunitaria') return `es de ${nombrePais(pais)} y tiene NIF-IVA europeo: su compra es intracomunitaria`
  if (c === 'isp_extranjero') return `es de fuera de la UE (${nombrePais(pais)}): su compra va con inversión del sujeto pasivo`
  return 'está marcado con inversión del sujeto pasivo en su ficha'
}
