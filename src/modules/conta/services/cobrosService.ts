// src/modules/conta/services/cobrosService.ts
//
// PC01 · Entrega 3 · Ventas › Cobros: lo que se lee y se escribe, todo por las
// funciones conta_* de la 2142 (dueño único, N8). Cada escritura devuelve la
// frase de lo que ha pasado (regla 8), escrita en la base.

import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'
import {
  filaCobro, type AbonoCobro, type CobroRedsys, type CobroStripe, type EstadoMetodoPago, type EstadoRedsys, type EstadoRemesaCobros, type FilaCobro, type RecordatoriosFactura, type RemesaCobrosParaCasar,
  type ReciboDevolvible, type SinRecordatorio,
} from '@/modules/conta/lib/cobros'
import type { DatosRemesaRecibos } from '@/modules/conta/lib/sepa'
import { AJUSTES_DE_SERIE, RECARGO_SERIE_CENT } from '../../../../supabase/functions/_shared/cobros/recobro.ts'
import type { TextosAviso } from '../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import { plantillaDe, type Plantilla } from '../../../../supabase/functions/_shared/cobros/plantillaAviso.ts'
import { leerCatalogo, type FormaPago, type FormaPagoId } from '@/modules/conta/lib/formasPago'

type Fila = Record<string, unknown>
const num = (x: unknown) => (x === null || x === undefined || x === '' ? 0 : Number(x))
const str = (x: unknown) => (x === null || x === undefined || x === '' ? null : String(x))
const cent = (x: unknown) => Math.round(num(x) * 100)

export interface SinMandato { id: string; nombre: string; facturas: number; pendiente: number; correo: string | null; enviado: { at: string | null; a: string | null; ref: string } | null }
export interface DatosCobros { filas: FilaCobro[]; cobradoMes: number; cobradasMes: number; remesas: number; sinMandato: SinMandato[] }

export async function leerCobros(companyId: string, mes: string): Promise<DatosCobros> {
  const d = await rpc<Fila>('conta_cobros_lista', { p_company: companyId, p_mes: mes })
  return {
    filas: ((d?.filas as Fila[] | null) ?? []).map(filaCobro),
    cobradoMes: num(d?.cobrado_mes), cobradasMes: num(d?.cobradas_mes), remesas: num(d?.remesas),
    sinMandato: ((d?.sin_mandato as Fila[] | null) ?? []).map((s) => {
      const e = s.enviado as Fila | null
      return { id: String(s.id), nombre: String(s.nombre), facturas: num(s.facturas), pendiente: num(s.pendiente), correo: str(s.correo),
        enviado: e ? { at: str(e.at), a: str(e.a), ref: String(e.ref) } : null }
    }),
  }
}

interface Frase { frase: string }

export const crearRemesaCobros = (companyId: string, bancoId: string, fecha: string, facturas: readonly { id: string; importe?: number }[]) =>
  rpc<Frase & { remesa: string; codigo: string; recibos: number; primeros: number }>('conta_remesa_cobros_crear', { p_company: companyId, p_treasury: bancoId, p_fecha: fecha, p_facturas: facturas })
export const sacarRecibo = (lineaId: string) => rpc<Frase>('conta_remesa_cobros_linea_sacar', { p_linea: lineaId })
export const ficheroRecibosDescargado = (remesaId: string, sha256: string, recibos: number) =>
  rpc<Frase>('conta_remesa_cobros_descargada', { p_remesa: remesaId, p_sha256: sha256, p_recibos: recibos })
export const casarAbono = (movimientoId: string, remesaId: string, lineas: string[] | null) =>
  rpc<Frase & { casado: string; recibos: number; cobradas: number }>('conta_remesa_cobros_casar', { p_movement: movimientoId, p_remesa: remesaId, p_lineas: lineas })
export const reciboDevuelto = (lineaId: string, movimientoId: string, motivo: string) =>
  rpc<Frase & { casado: string; gastos: number }>('conta_recibo_devuelto', { p_linea: lineaId, p_movement: movimientoId, p_motivo: motivo })
export const prepararMandato = (companyId: string, clienteId: string, correo: string | null) =>
  rpc<Frase & { mandato: string; ref: string; token: string; enlace: string; correo: string | null; caduca: string }>('conta_mandato_preparar', { p_company: companyId, p_party: clienteId, p_correo: correo })

/** Los datos del fichero de recibos (lib/sepa.ts, ficheroRecibos). */
export async function datosFicheroRecibos(remesaId: string): Promise<DatosRemesaRecibos> {
  const d = await rpc<Fila>('conta_remesa_cobros_fichero_datos', { p_remesa: remesaId })
  const a = (d?.acreedor ?? {}) as Fila
  return {
    codigo: String(d?.codigo), fechaCargo: String(d?.fecha_cargo), creado: String(d?.creada),
    acreedor: { nombre: String(a.nombre ?? ''), nif: String(a.nif ?? ''), iban: String(a.iban ?? ''), bic: str(a.bic), sufijo: str(a.sufijo) },
    recibos: ((d?.recibos as Fila[] | null) ?? []).map((r) => ({
      id: String(r.id), importe: num(r.importe), iban: String(r.iban), bic: str(r.bic), nombre: String(r.nombre ?? ''),
      mandato: String(r.mandato), firmado: String(r.firmado), primero: r.primero === true, factura: str(r.factura), fechaFactura: str(r.fecha_factura),
    })),
  }
}

export interface ReciboRemesa {
  id: string
  facturaId: string
  numero: string | null
  fecha: string | null
  importe: number
  estado: 'pendiente' | 'cobrado' | 'devuelto' | 'sacada'
  cliente: string
  clienteId: string | null
  cuenta: string | null
  iban4: string | null
  ibanPais: string | null
  mandato: string
  firmado: string
  primero: boolean
  abonado: string | null
  devuelto: string | null
  motivo: string | null
  gastos: number | null
  pendiente: number
  mandatoFicha: { ref: string; firmado: string | null; firmante: string | null; token: string } | null
  ultimoCobro: { fecha: string | null; estado: string } | null
}
export interface RemesaCobros {
  id: string
  codigo: string
  cargo: string
  estado: EstadoRemesaCobros
  total: number
  cobrado: number
  porAbonar: number
  vivos: number
  cobrados: number
  devueltos: number
  abonadaEl: string | null
  plazoHasta: string | null
  ficheroAt: string | null
  ficheroPor: string | null
  creada: string
  creadaPor: string | null
  empresa: string | null
  acreedor: string | null
  banco: { id: string; nombre: string; iban4: string | null; cuenta: string | null }
  cuentaGastos: string | null
  recibos: ReciboRemesa[]
  historial: { at: string; por: string | null; texto: string }[]
}

export async function leerRemesaCobros(remesaId: string): Promise<RemesaCobros> {
  const r = await rpc<Fila>('conta_remesa_cobros_ficha', { p_remesa: remesaId })
  const b = (r?.banco ?? {}) as Fila
  return {
    id: String(r?.id), codigo: String(r?.codigo), cargo: String(r?.cargo), estado: String(r?.estado) as EstadoRemesaCobros,
    total: num(r?.total), cobrado: num(r?.cobrado), porAbonar: num(r?.por_abonar), vivos: num(r?.recibos_vivos), cobrados: num(r?.cobrados),
    devueltos: num(r?.devueltos), abonadaEl: str(r?.abonada_el), plazoHasta: str(r?.plazo_hasta), ficheroAt: str(r?.fichero_at), ficheroPor: str(r?.fichero_por),
    creada: String(r?.creada), creadaPor: str(r?.creada_por), empresa: str(r?.empresa), acreedor: str(r?.acreedor),
    banco: { id: String(b.id ?? ''), nombre: String(b.nombre ?? ''), iban4: str(b.iban4), cuenta: str(b.cuenta) },
    cuentaGastos: str(r?.cuenta_gastos),
    recibos: ((r?.recibos as Fila[] | null) ?? []).map((l) => {
      const m = l.mandato_ficha as Fila | null
      const u = l.ultimo_cobro as Fila | null
      return {
        id: String(l.id), facturaId: String(l.factura_id), numero: str(l.numero), fecha: str(l.fecha), importe: num(l.importe),
        estado: String(l.estado) as ReciboRemesa['estado'], cliente: String(l.cliente ?? 'Sin cliente'), clienteId: str(l.cliente_id), cuenta: str(l.cuenta),
        iban4: str(l.iban4), ibanPais: str(l.iban_pais), mandato: String(l.mandato), firmado: String(l.firmado), primero: l.primero === true,
        abonado: str(l.abonado), devuelto: str(l.devuelto), motivo: str(l.motivo), gastos: l.gastos === null || l.gastos === undefined ? null : num(l.gastos),
        pendiente: num(l.pendiente),
        mandatoFicha: m ? { ref: String(m.ref), firmado: str(m.firmado), firmante: str(m.firmante), token: String(m.token) } : null,
        ultimoCobro: u ? { fecha: str(u.fecha), estado: String(u.estado) } : null,
      }
    }),
    historial: ((r?.historial as Fila[] | null) ?? []).map((h) => ({ at: String(h.at), por: str(h.por), texto: String(h.texto) })),
  }
}

export interface RemesaCobrosResumen { id: string; codigo: string; cargo: string; estado: EstadoRemesaCobros; total: number; cobrado: number; recibos: number; cobrados: number; devueltos: number; plazoHasta: string | null; banco: string | null }
export async function leerRemesasCobros(companyId: string): Promise<RemesaCobrosResumen[]> {
  const d = await rpc<Fila[]>('conta_remesas_cobros_lista', { p_company: companyId })
  return (d ?? []).map((r) => ({
    id: String(r.id), codigo: String(r.codigo), cargo: String(r.cargo), estado: String(r.estado) as EstadoRemesaCobros, total: num(r.total), cobrado: num(r.cobrado),
    recibos: num(r.recibos), cobrados: num(r.cobrados), devueltos: num(r.devueltos), plazoHasta: str(r.plazo_hasta), banco: str(r.banco),
  }))
}

/** Lo que Bancos ofrece: las remesas que esperan su abono y los recibos que aún pueden volver devueltos. */
export async function cobrosParaCasar(companyId: string): Promise<{ abonos: RemesaCobrosParaCasar[]; devoluciones: ReciboDevolvible[] }> {
  const d = await rpc<Fila>('conta_cobros_para_casar', { p_company: companyId })
  return {
    abonos: ((d?.abonos as Fila[] | null) ?? []).map((r) => ({
      id: String(r.id), codigo: String(r.codigo), cargo: String(r.cargo), porAbonarCent: cent(r.por_abonar),
      recibos: ((r.recibos as Fila[] | null) ?? []).map((x) => ({ id: String(x.id), importeCent: cent(x.importe), cliente: String(x.cliente ?? ''), factura: str(x.factura) })),
    })),
    devoluciones: ((d?.devoluciones as Fila[] | null) ?? []).map((x) => ({
      id: String(x.id), remesa: String(x.remesa), importeCent: cent(x.importe), cliente: String(x.cliente ?? ''), factura: str(x.factura), abonado: str(x.abonado),
    })),
  }
}

// ── PC01 · Entrega 4 · Los recordatorios y el mandato que sale desde Sumied ──

export interface UltimoRecordatorio { at: string; factura: string; facturaId: string; cliente: string; para: string | null; enviado: boolean; motivo: string | null; dia: number }
export interface Recordatorios {
  activos: boolean
  dias: number[]
  cambiado: { at: string; por: string | null } | null
  clientesApagados: { id: string; nombre: string; por: string | null; at: string | null }[]
  facturas: Map<string, RecordatoriosFactura>
  ultimos: UltimoRecordatorio[]
  hoy: string
}

export async function leerRecordatorios(companyId: string): Promise<Recordatorios> {
  const d = await rpc<Fila>('conta_recordatorios_resumen', { p_company: companyId })
  const c = d?.cambiado as Fila | null
  return {
    activos: d?.activos !== false,
    dias: ((d?.dias as unknown[] | null) ?? [-3, 0, 7, 15]).map(num),
    cambiado: c ? { at: String(c.at), por: str(c.por) } : null,
    clientesApagados: ((d?.clientes_apagados as Fila[] | null) ?? []).map((x) => ({ id: String(x.id), nombre: String(x.nombre), por: str(x.por), at: str(x.at) })),
    facturas: new Map(((d?.facturas as Fila[] | null) ?? []).map((x) => {
      const n = x.no_salio as Fila | null
      return [String(x.id), { id: String(x.id), enviados: num(x.enviados), ultimo: str(x.ultimo), proximo: str(x.proximo), sin: str(x.sin) as SinRecordatorio | null,
        noSalio: n ? { toca: String(n.toca), motivo: str(n.motivo) } : null }]
    })),
    ultimos: ((d?.ultimos as Fila[] | null) ?? []).map((x) => ({
      at: String(x.at), factura: String(x.factura ?? ''), facturaId: String(x.factura_id), cliente: String(x.cliente ?? ''), para: str(x.para),
      enviado: x.enviado === true, motivo: str(x.motivo), dia: num(x.dia),
    })),
    hoy: String(d?.hoy ?? ''),
  }
}

export const guardarAjustesCobro = (companyId: string, activos: boolean, dias: readonly number[]) =>
  rpc<Frase>('conta_cobro_ajustes_guardar', { p_company: companyId, p_recordatorios: activos, p_dias: dias })
export const recordatoriosCliente = (companyId: string, clienteId: string, apagar: boolean) =>
  rpc<Frase>('conta_recordatorios_cliente', { p_company: companyId, p_party: clienteId, p_apagar: apagar })

export interface ResultadoCorreo { enviado: boolean; texto: string }

/** Llama a una función de correo de Sumied. Nunca lanza: dice qué ha pasado (regla 8). */
async function correoPorFuncion(funcion: string, body: Record<string, unknown>, que: string): Promise<ResultadoCorreo> {
  if (!supabase) return { enviado: false, texto: `No se ha mandado ${que}: no hay conexión con la base.` }
  const { data, error } = await supabase.functions.invoke(funcion, { body })
  if (!error && data && typeof data === 'object' && 'texto' in data) return { enviado: (data as Fila).enviado === true, texto: String((data as Fila).texto) }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const cuerpo = await ctx.clone().json().catch(() => null) as Fila | null
    if (cuerpo?.texto) return { enviado: false, texto: String(cuerpo.texto) }
    const motivo = str(cuerpo?.error) ?? (ctx.status === 404 ? 'el envío aún no está publicado en este entorno' : `la función ha contestado ${ctx.status}`)
    return { enviado: false, texto: `No se ha mandado ${que}: ${motivo}.` }
  }
  return { enviado: false, texto: `No se ha mandado ${que}: ${error ? `no se ha podido hablar con el envío (${error.message})` : 'el envío no ha contestado'}.` }
}

/** Manda desde Sumied el correo con el enlace para firmar el mandato. */
export const enviarMandato = (mandatoId: string, para: string) =>
  correoPorFuncion('conta-mandato-enviar', { mandato: mandatoId, para, origen: typeof window === 'undefined' ? null : window.location.origin }, 'el mandato')

/** Manda a un correo la prueba del recordatorio de una factura (no cuenta como recordatorio). */
export const probarRecordatorio = (facturaId: string, para: string) =>
  correoPorFuncion('conta-recordatorios', { factura: facturaId, para }, 'la prueba')

// ── PC01 · Entrega 4 · Cómo te pagan: tarjeta y Bizum, por Stripe ──────────

export async function leerCobroStripe(companyId: string): Promise<CobroStripe | null> {
  const d = await rpc<Fila | null>('conta_cobro_stripe_leer', { p_company: companyId })
  if (!d) return null
  return { tarjeta: String(d.tarjeta) as EstadoMetodoPago, bizum: String(d.bizum) as EstadoMetodoPago, bizumEncendido: d.bizum_encendido === true,
    pendiente: num(d.pendiente), modo: d.modo === 'real' ? 'real' : 'prueba' }
}

/** Los enlaces de pago abiertos de la empresa, por factura (la columna «Recordatorios»). */
export async function leerEnlacesPago(companyId: string): Promise<Map<string, { aperturas: number }>> {
  const d = await rpc<Fila[]>('conta_enlaces_pago_resumen', { p_company: companyId })
  return new Map((d ?? []).map((x) => [String(x.id), { aperturas: num(x.aperturas) }]))
}

export interface ResultadoStripe { ok: boolean; texto: string; url: string | null }

/** El alta en Stripe («alta»: el enlace a su formulario) o volver a mirar su estado («estado»). Nunca lanza. */
export async function cobroStripe(companyId: string, accion: 'alta' | 'estado'): Promise<ResultadoStripe> {
  const que = accion === 'alta' ? 'No se ha abierto el alta en Stripe' : 'No se ha leído tu alta en Stripe'
  if (!supabase) return { ok: false, texto: `${que}: no hay conexión con la base.`, url: null }
  const { data, error } = await supabase.functions.invoke('conta-stripe', { body: { empresa: companyId, accion, origen: typeof window === 'undefined' ? null : window.location.origin } })
  if (!error && data && typeof data === 'object' && 'texto' in data) {
    const d = data as Fila
    return { ok: d.ok === true, texto: String(d.texto), url: typeof d.url === 'string' ? d.url : null }
  }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const cuerpo = await ctx.clone().json().catch(() => null) as Fila | null
    if (cuerpo?.texto) return { ok: false, texto: String(cuerpo.texto), url: null }
    const motivo = str(cuerpo?.error) ?? (ctx.status === 404 ? 'aún no está publicado en este entorno' : `la función ha contestado ${ctx.status}`)
    return { ok: false, texto: `${que}: ${motivo}.`, url: null }
  }
  return { ok: false, texto: `${que}: ${error ? error.message : 'no ha contestado'}.`, url: null }
}


// ── S01 · El TPV del banco (Redsys) y el abono ──────────────────────────────

export async function leerCobroRedsys(companyId: string): Promise<CobroRedsys | null> {
  const d = await rpc<Fila | null>('conta_cobro_redsys_leer', { p_company: companyId })
  if (!d) return null
  const c = d.cambiado as Fila | null
  const prov = str(d.proveedor_enlace)
  return {
    estado: String(d.estado) as EstadoRedsys, comercio: str(d.comercio), terminal: String(d.terminal ?? '1'), conClave: d.con_clave === true,
    bizum: d.bizum === true, enEnlace: d.en_enlace !== false, modo: d.modo === 'real' ? 'real' : 'prueba', cobra: d.cobra === true,
    proveedorEnlace: prov === 'redsys' || prov === 'stripe' ? prov : null, cambiado: c ? { at: str(c.at), por: str(c.por) } : null,
  }
}

export interface DatosRedsys { comercio: string; terminal: string; clave: string; bizum: boolean; enEnlace: boolean }

/** Guarda el TPV por conta-redsys (la clave va a la caja fuerte). Nunca lanza: dice qué ha pasado (regla 8). */
export async function guardarRedsys(companyId: string, d: DatosRedsys, quien: string | null): Promise<{ ok: boolean; texto: string }> {
  const que = 'No se ha guardado el TPV'
  if (!supabase) return { ok: false, texto: `${que}: no hay conexión con la base.` }
  const { data, error } = await supabase.functions.invoke('conta-redsys', {
    body: { empresa: companyId, comercio: d.comercio, terminal: d.terminal, clave: d.clave.trim() || null, bizum: d.bizum, en_enlace: d.enEnlace, quien },
  })
  if (!error && data && typeof data === 'object' && 'texto' in data) return { ok: (data as Fila).ok === true, texto: String((data as Fila).texto) }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const cuerpo = await ctx.clone().json().catch(() => null) as Fila | null
    if (cuerpo?.texto) return { ok: false, texto: String(cuerpo.texto) }
    const motivo = str(cuerpo?.error) ?? (ctx.status === 404 ? 'aún no está publicado en este entorno' : `la función ha contestado ${ctx.status}`)
    return { ok: false, texto: `${que}: ${motivo}.` }
  }
  return { ok: false, texto: `${que}: ${error ? error.message : 'no ha contestado'}.` }
}

/** De cada factura cobrada por el enlace, con quién y si su abono ya llegó al banco. */
export async function leerAbonos(companyId: string): Promise<Map<string, AbonoCobro>> {
  const d = await rpc<Fila[]>('conta_cobros_abonos', { p_company: companyId })
  return new Map((d ?? []).map((x) => [String(x.id), { proveedor: x.proveedor === 'redsys' ? 'redsys' : 'stripe', cobrado: str(x.cobrado), abonado: str(x.abonado) }]))
}

// ── FP1 · Ajustes › Pagos y TPV: el catálogo de formas de pago ──────────────

/** El catálogo de formas de pago de la empresa, con su estado (conta_formas_pago). */
export async function leerFormasPago(companyId: string): Promise<FormaPago[]> {
  return leerCatalogo(await rpc<unknown>('conta_formas_pago', { p_company: companyId }))
}

/** Encender o apagar una forma, y si sale en el aviso de recobro. Devuelve la frase de la base (regla 8). */
export const guardarFormaPago = (companyId: string, forma: FormaPagoId, encendida: boolean, enAviso: boolean, orden: number | null, quien: string | null) =>
  rpc<{ ok: boolean; texto: string }>('conta_forma_pago_guardar', {
    p_company: companyId, p_forma: forma, p_encendida: encendida, p_en_aviso: enAviso, p_orden: orden, p_quien: quien,
  })

/** El prefijo del número de pedido del TPV del banco (vacío: sin prefijo). */
export const guardarPrefijoRedsys = (companyId: string, prefijo: string, quien: string | null) =>
  rpc<{ ok: boolean; texto: string }>('conta_cobro_redsys_prefijo_guardar', { p_company: companyId, p_prefijo: prefijo, p_quien: quien })

/** FP2c · Los textos propios del aviso de impagado de la empresa y cuántos avisos tiene (sin fila: de serie, 3). */
export async function leerTextosAviso(companyId: string): Promise<{ avisos: number; textos: TextosAviso }> {
  const d = await rpc<{ avisos: number; textos: unknown }>('conta_recobro_textos', { p_company: companyId })
  const t = d?.textos
  return { avisos: d?.avisos ?? AJUSTES_DE_SERIE.avisos, textos: t && typeof t === 'object' && !Array.isArray(t) ? (t as TextosAviso) : {} }
}

/** FP2d · Los avisos de impagado de la empresa: calendario, día de suspensión (null: sin ella) y textos propios. */
export interface AvisosImpagado { avisos: number; cadaDias: number; suspensionDia: number | null; reclamarSolo: boolean; textos: TextosAviso }

export async function leerAvisosImpagado(companyId: string): Promise<AvisosImpagado> {
  const d = await rpc<{ avisos: number; cada_dias: number; suspension_dia: number | null; reclamar_solo: boolean; textos: unknown }>('conta_recobro_avisos', { p_company: companyId })
  const t = d?.textos
  return {
    avisos: d?.avisos ?? AJUSTES_DE_SERIE.avisos, cadaDias: d?.cada_dias ?? AJUSTES_DE_SERIE.cadaDias, suspensionDia: d?.suspension_dia ?? null,
    reclamarSolo: !!d?.reclamar_solo, textos: t && typeof t === 'object' && !Array.isArray(t) ? (t as TextosAviso) : {},
  }
}

/** FP2d · Guardar el calendario y los textos de una vez. Devuelve la frase de la base (regla 8). */
export const guardarAvisosImpagado = (companyId: string, a: Omit<AvisosImpagado, 'reclamarSolo'>, quien: string | null) =>
  rpc<{ ok: boolean; texto: string }>('conta_recobro_avisos_guardar', {
    p_company: companyId, p_avisos: a.avisos, p_cada_dias: a.cadaDias, p_suspension_dia: a.suspensionDia, p_textos: a.textos, p_quien_nombre: quien,
  })

/** FP2g · Los avisos de la empresa con su plantilla (firma, días para pagar…), su color y la ruta de su logo. */
export interface ModeloAviso extends AvisosImpagado { /** SUS5 · Los avisos se reparten hasta la suspensión. */ repartir: boolean; plantilla: Plantilla; color: string | null; logoPath: string | null }

export async function leerModeloAviso(companyId: string): Promise<ModeloAviso> {
  const d = await rpc<{ avisos: number; cada_dias: number; suspension_dia: number | null; repartir?: boolean; reclamar_solo: boolean; textos: unknown; plantilla: unknown; color: string | null; logo_path: string | null }>('conta_recobro_modelo', { p_company: companyId })
  const t = d?.textos
  return {
    avisos: d?.avisos ?? AJUSTES_DE_SERIE.avisos, cadaDias: d?.cada_dias ?? AJUSTES_DE_SERIE.cadaDias, suspensionDia: d?.suspension_dia ?? null,
    reclamarSolo: !!d?.reclamar_solo, textos: t && typeof t === 'object' && !Array.isArray(t) ? (t as TextosAviso) : {},
    repartir: d?.repartir === true, plantilla: plantillaDe(d?.plantilla), color: d?.color ?? null, logoPath: d?.logo_path ?? null,
  }
}

/** FP2g · Guardar el calendario, los textos y la plantilla de una vez. Devuelve la frase de la base (regla 8). */
export const guardarModeloAviso = (companyId: string, a: Omit<AvisosImpagado, 'reclamarSolo'> & { plantilla: Plantilla }, quien: string | null) =>
  rpc<{ ok: boolean; texto: string }>('conta_recobro_modelo_guardar', {
    p_company: companyId, p_avisos: a.avisos, p_cada_dias: a.cadaDias, p_suspension_dia: a.suspensionDia, p_textos: a.textos, p_plantilla: a.plantilla, p_quien_nombre: quien,
  })

/** SUS5 · Los avisos, repartidos por igual hasta la suspensión (o cada N días). Devuelve la frase de la base. */
export const repartirAvisos = async (companyId: string, repartir: boolean, quien: string | null): Promise<string> =>
  (await rpc<{ texto: string }>('conta_recobro_repartir', { p_company: companyId, p_repartir: repartir, p_quien_nombre: quien })).texto

/** Guardar los textos propios (un objeto vacío: todos de serie). Devuelve la frase de la base (regla 8). */
export const guardarTextosAviso = (companyId: string, textos: TextosAviso, quien: string | null) =>
  rpc<{ ok: boolean; texto: string }>('conta_recobro_textos_guardar', { p_company: companyId, p_textos: textos, p_quien_nombre: quien })

/** FP2h · Los avisos automáticos de la empresa: si están encendidos y lo que hizo la última pasada de las 9:00. */
export interface LineaPasadaAuto { recibo: string; cliente: string; tipo?: 'aviso' | 'suspension'; n: number; enviado: boolean; texto: string }
export interface EstadoAvisosSolos {
  encendido: boolean; cambiadoAt: string | null; cambiadoPor: string | null
  /** C7b2 · Desde qué día sale solo el aviso 1 de un recibo devuelto (null: lo manda una persona). */
  primerAvisoDesde: string | null
  /** SUS5 · Desde qué día sale sola la suspensión (null: la confirma una persona) y el calendario de la empresa. */
  suspensionDesde: string | null
  suspensionDia: number | null
  ultima: { at: string; enviados: number; sinEnviar: number; detalle: LineaPasadaAuto[] } | null
}
export async function leerAvisosSolos(companyId: string): Promise<EstadoAvisosSolos> {
  const d = await rpc<{ encendido?: boolean; cambiado_at?: string | null; cambiado_por?: string | null; primer_aviso_desde?: string | null; suspension_sola_desde?: string | null; suspension_dia?: number | null
    ultima?: { at: string; enviados: number; sin_enviar: number; detalle: LineaPasadaAuto[] | null } | null }>('conta_recobro_auto_estado', { p_company: companyId })
  const u = d?.ultima
  return {
    encendido: !!d?.encendido, cambiadoAt: d?.cambiado_at ?? null, cambiadoPor: d?.cambiado_por ?? null, primerAvisoDesde: d?.primer_aviso_desde ?? null,
    suspensionDesde: d?.suspension_sola_desde ?? null, suspensionDia: d?.suspension_dia ?? null,
    ultima: u ? { at: u.at, enviados: Number(u.enviados ?? 0), sinEnviar: Number(u.sin_enviar ?? 0), detalle: Array.isArray(u.detalle) ? u.detalle : [] } : null,
  }
}
/** SUS5 · Encender o apagar el recobro automático, con la suspensión o solo los avisos (solo un administrador). Devuelve la frase de la base. */
export async function cambiarRecobroSolo(companyId: string, encendido: boolean, conSuspension: boolean, quien: string | null): Promise<string> {
  return (await rpc<{ frase: string }>('conta_recobro_solo', { p_company: companyId, p_encendido: encendido, p_con_suspension: conSuspension, p_quien_nombre: quien })).frase
}
/** SUS5 · Mañana, a quién le saldría algo solo y a quién no y por qué: cada cliente que debe, una vez. Es un ensayo: vale apagado. */
export interface PrevistoSolo { recibo: string; cliente: string; importe_cent: number; mes: string; tipo: 'aviso' | 'suspension'; n: number; motivo: string | null }
export const leerPrevisionSolo = (companyId: string) =>
  rpc<{ dia: string; clientes: PrevistoSolo[] }>('conta_recobro_auto_prevision', { p_company: companyId, p_dia: null })

/** RS1 · ¿Tiene la empresa encendido el camino del recobro según el motivo de la devolución? Apagado de serie. */
export async function leerCaminoMotivo(companyId: string): Promise<boolean> {
  const d = await rpc<{ encendido?: boolean }>('conta_recobro_camino_estado', { p_company: companyId })
  return !!d?.encendido
}
/** RS1 · Encender o apagar el camino según el motivo (solo un administrador). Devuelve la frase de la base. */
export async function cambiarCaminoMotivo(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const d = await rpc<{ frase?: string }>('conta_recobro_camino_motivo', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return d?.frase ?? (encendido ? 'Encendido.' : 'Apagado.')
}

/** RS3 · El semáforo antes de suspender: lo que puede estar en camino, una línea por cosa. */
export interface Semaforo { encendido: boolean; rojos: number; revisado: { clave: string; ok: boolean; texto: string }[] }
export async function leerSemaforoEncendido(companyId: string): Promise<boolean> {
  const d = await rpc<{ encendido?: boolean }>('conta_recobro_semaforo_estado', { p_company: companyId })
  return !!d?.encendido
}
export async function cambiarSemaforo(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const d = await rpc<{ frase?: string }>('conta_recobro_semaforo_ajuste', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return d?.frase ?? (encendido ? 'Encendido.' : 'Apagado.')
}
export async function leerSemaforo(reciboId: string): Promise<Semaforo> {
  return await rpc<Semaforo>('conta_recobro_semaforo', { p_recibo: reciboId })
}
/** RS3 · Apunta por qué se suspende con algo en rojo; la base lo exige en la hora siguiente. */
export async function saltarSemaforo(reciboId: string, motivo: string): Promise<void> {
  await rpc('conta_recobro_semaforo_saltar', { p_recibo: reciboId, p_motivo: motivo })
}
export interface SinRecorrido { recibo_id: string; cliente: string; devuelto_el: string; debe_cent: number }
export async function leerSinRecorrido(companyId: string): Promise<SinRecorrido[]> {
  return (await rpc<SinRecorrido[]>('conta_recobro_sin_recorrido', { p_company: companyId })) ?? []
}

/** RS4 · Pago a plazos: el último plan de cada cliente y los límites de la empresa. Apagado de serie. */
export interface PlanPlazos {
  id: string; recibo_id: string; party_id: string; estado: 'al_dia' | 'fallado' | 'pagado' | 'saldado' | 'cerrado'
  total_cent: number; cubierto_cent: number; plazos: { fecha: string; cent: number; cubierto: boolean }[]
  /** Lo apuntado a mano (lo único que cubre plazos) y el dinero suyo visto en banco, TPV o enlace desde que se dio. */
  pagos: { id: string; cent: number; fecha: string }[]; entradas: { fecha: string; cent: number; via: string }[]
  nota: string | null; creado_por: string | null; creado_el: string; cerrado_motivo: string | null
  /** La frase por la que no sale nada a este cliente, o null. */
  freno: string | null
}
export interface Plazos { encendido: boolean; max: number; min_cent: number; al_anio: number; planes: PlanPlazos[] }
export async function leerPlazos(companyId: string): Promise<Plazos> {
  return await rpc<Plazos>('conta_recobro_planes', { p_company: companyId })
}
export async function cambiarPlazos(companyId: string, encendido: boolean, limites: { max?: number; minCent?: number; alAnio?: number } = {}): Promise<string> {
  const d = await rpc<{ frase?: string }>('conta_recobro_plazos_ajuste', { p_company: companyId, p_encendido: encendido, p_max: limites.max ?? null, p_min_cent: limites.minCent ?? null, p_al_anio: limites.alAnio ?? null })
  return d?.frase ?? (encendido ? 'Encendido.' : 'Apagado.')
}
/** RS4 · Lo que debe el recibo según el servidor: los plazos tienen que sumar esto al céntimo. */
export async function leerTotalPlan(reciboId: string): Promise<number> {
  return Number(await rpc<number>('conta_recobro_plan_total', { p_recibo: reciboId }))
}
export async function crearPlan(reciboId: string, plazos: { fecha: string; cent: number }[], nota: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_recobro_plan_crear', { p_recibo: reciboId, p_plazos: plazos, p_nota: nota || null })).frase
}
export async function apuntarPagoPlan(planId: string, cent: number, fecha: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_recobro_plan_pago_apuntar', { p_plan: planId, p_cent: cent, p_fecha: fecha })).frase
}
export async function quitarPagoPlan(pagoId: string): Promise<string> {
  return (await rpc<{ frase: string }>('conta_recobro_plan_pago_quitar', { p_pago: pagoId })).frase
}
export async function cerrarPlan(planId: string, motivo: string, noEsDelPlan = false): Promise<string> {
  return (await rpc<{ frase: string }>('conta_recobro_plan_cerrar', { p_plan: planId, p_motivo: motivo, p_no_es_del_plan: noEsDelPlan })).frase
}

/** FP2e · «Enviar los avisos a clientes» («Reclamar solo») de la empresa: solo un administrador. Devuelve la frase de la base. */
export async function cambiarEnvioAvisos(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const d = await rpc<{ frase?: string }>('conta_recobro_reclamar_solo', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return d?.frase ?? (encendido ? 'Encendido.' : 'Apagado.')
}

/** REC1 · El recargo por devolución de la empresa, en céntimos con el IVA incluido (de serie 200 = 2,00 €). */
export async function leerRecargoDevolucion(companyId: string): Promise<number> {
  const d = await rpc<number | string | null>('conta_recargo_devuelto_cent', { p_company: companyId })
  const n = d == null || d === '' ? NaN : Number(d)
  return Number.isInteger(n) && n >= 0 ? n : RECARGO_SERIE_CENT
}
/** REC1 · Cambiar el recargo por devolución (solo un administrador). Devuelve la frase de la base (regla 8). */
export async function guardarRecargoDevolucion(companyId: string, cent: number, quien: string | null): Promise<string> {
  const d = await rpc<{ frase?: string }>('conta_recobro_recargo_guardar', { p_company: companyId, p_cent: cent, p_quien_nombre: quien })
  return d?.frase ?? 'Guardado.'
}
