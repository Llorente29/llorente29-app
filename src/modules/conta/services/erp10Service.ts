// src/modules/conta/services/erp10Service.ts
//
// X04 · La salida a ERP10, contra la base: el interruptor de la empresa, lo que
// sale de un mes, las recibidas (y, X05, las emitidas) con lo que necesita su
// fila, lo que salió y ha cambiado, los lotes ya apuntados, apuntar uno nuevo y
// bajar los PDF.
//
// Nombres dentro de cadenas (regla 40), comprobados contra la estructura de
// staging (estructura/staging 5c8707d5, con la X02) y la migración del X04:
//   · tablas: conta_erp10_salida_empresa (company_id, account_id, encendida,
//     codigo_erp10, largo_subcuenta, desde, carpeta_pdf, cambiado_por_nombre,
//     cambiado_en), conta_erp10_salida_lote (id, account_id, company_id, mes,
//     ficheros, recibidas, emitidas, asientos, cuentas_nuevas, creado_por_nombre,
//     creado_en);
//   · funciones: conta_erp10_salida_poner, conta_erp10_salida_carpeta,
//     conta_erp10_por_salir, conta_erp10_recibidas_por_salir,
//     conta_erp10_cambiadas, conta_erp10_lote_apuntar; y la del X05,
//     conta_erp10_emitidas_por_salir (migración 20261117T2231), con sus campos
//     (emitidas: entryId, fecha, factura, cliente, origen, rectificativa,
//     tipoFactura, operacion, recargo, retencion, lineas, tienePdf, pdf;
//     cuentas; yaSalidas; corregidas), cruzados con la e2e contra staging;
//   · el almacén: conta-documentos (el de los PDF de los asientos y de las facturas de venta).

import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { aCobrosAlDia, type CobrosAlDia } from '@/modules/conta/erp10/cobrosAlDia'
import {
  aAsientos, aDias, aEmitidas, aPorSalir, aRecibidas,
  type AsientosPorSalir, type DiasPorSalir, type EmitidasPorSalir, type PorSalir, type RecibidasPorSalir,
} from '../../../../supabase/functions/_shared/erp10Lectura.ts'

// X10c (19/11): lo puro (los tipos y cómo se lee lo que devuelve la base) vive en
// supabase/functions/_shared/erp10Lectura.ts, para que el servidor lo lea igual. Se vuelve a exportar.
export * from '../../../../supabase/functions/_shared/erp10Lectura.ts'
import type { Comprobar } from '@/modules/conta/erp10/comparar'
import { urlDelPdf } from '@/modules/conta/erp10/urlDocumento'
import { marcarIspInterior } from '../../../../supabase/functions/_shared/erp10IspInterior.ts'

const s = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const n = (v: unknown): number => (v === null || v === undefined || v === '' ? 0 : Number(v))

// ── El interruptor ───────────────────────────────────────────────────────────────

export interface SalidaEmpresa {
  encendida: boolean
  codigo: string | null
  largo: number | null
  desde: string | null
  carpeta: string | null
  cambiadoPor: string | null
  cambiadoEn: string | null
  /** Cuántas veces ha salido algo: con alguna, las cifras ya no se cambian (X38: el código sí, confirmándolo). */
  lotes: number
  /** X38 · El código es el de la empresa de pruebas del despacho (otro NIF). */
  pruebas?: boolean
  /** ESP1 · Cada factura emitida sale a ERP10 en cuanto tiene su PDF, sin esperar a que cuadren los cobros del mes. */
  facturasAlEmitir?: boolean
  /** ESP7 · Desde qué día sale cada cobro casado, sin esperar a que cuadre el mes. Null: apagado. */
  cobrosAlDiaDesde?: string | null
}

const SIN_SALIDA: SalidaEmpresa = { encendida: false, codigo: null, largo: null, desde: null, carpeta: null, cambiadoPor: null, cambiadoEn: null, lotes: 0, pruebas: false }
const noExiste = (e: { code?: string; message: string }) => e.code === '42P01' || e.code === '42703' || /does not exist|could not find/i.test(e.message)

/** La salida a ERP10 de la empresa. Sin fila (o en una base sin la X02), apagada. */
export async function leerSalidaEmpresa(accountId: string, companyId: string): Promise<SalidaEmpresa> {
  const [{ data, error }, lotes] = await Promise.all([
    tabla('conta_erp10_salida_empresa').select('encendida, codigo_erp10, largo_subcuenta, desde, carpeta_pdf, cambiado_por_nombre, cambiado_en')
      .eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    tabla('conta_erp10_salida_lote').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('company_id', companyId),
  ])
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return SIN_SALIDA
    throw new Error(mensaje('No se ha podido leer la salida a ERP10', error))
  }
  const f = data as Record<string, unknown> | null
  if (!f) return SIN_SALIDA
  // X38 · Aparte: una base sin la columna (staging antes de la tanda) no tumba la ficha.
  const [{ data: pr }, { data: fe }, { data: cd }] = await Promise.all([
    tabla('conta_erp10_salida_empresa').select('es_pruebas').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    // ESP1 · Aparte por lo mismo.
    tabla('conta_erp10_salida_empresa').select('facturas_al_emitir').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    // ESP7 · Y esto.
    tabla('conta_erp10_salida_empresa').select('cobros_al_dia, cobros_al_dia_desde').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
  ])
  return {
    facturasAlEmitir: (fe as Record<string, unknown> | null)?.facturas_al_emitir === true,
    cobrosAlDiaDesde: (cd as Record<string, unknown> | null)?.cobros_al_dia === true ? s((cd as Record<string, unknown>).cobros_al_dia_desde) : null,
    pruebas: (pr as Record<string, unknown> | null)?.es_pruebas === true,
    encendida: f.encendida === true, codigo: s(f.codigo_erp10), largo: f.largo_subcuenta == null ? null : Number(f.largo_subcuenta),
    desde: s(f.desde), carpeta: s(f.carpeta_pdf), cambiadoPor: s(f.cambiado_por_nombre), cambiadoEn: s(f.cambiado_en),
    lotes: lotes.error ? 0 : lotes.count ?? 0,
  }
}

/** X38 · Marca (o desmarca) que la salida va a la empresa de pruebas de ERP10. Devuelve la frase de la base. */
export async function ponerPruebas(companyId: string, pruebas: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_salida_pruebas', { p_company: companyId, p_pruebas: pruebas, p_quien_nombre: quien })
  return String(r.texto)
}

/** Enciende o apaga, con el código, las cifras y desde cuándo. Devuelve la frase de lo que ha quedado (regla 8). */
export async function ponerSalida(companyId: string, o: { encender: boolean; codigo?: string | null; largo?: number | null; desde?: string | null; quien: string | null }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_salida_poner', {
    p_company: companyId, p_encender: o.encender, p_codigo: o.codigo ?? null, p_largo: o.largo ?? null, p_desde: o.desde ?? null, p_quien_nombre: o.quien,
  })
  return String(r.texto)
}

/** Pone la carpeta de los PDF (vacía: la de siempre). Devuelve la frase de lo que ha quedado. */
export async function ponerCarpeta(companyId: string, carpeta: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_salida_carpeta', { p_company: companyId, p_carpeta: carpeta, p_quien_nombre: quien })
  return String(r.texto)
}

/** La carpeta que se usa: la de la ficha o, si no se dijo, C:\Sumied\<código>\. */
export const carpetaDeLaSalida = (salida: Pick<SalidaEmpresa, 'carpeta' | 'codigo'>): string =>
  salida.carpeta ?? `C:\\Sumied\\${salida.codigo ?? ''}\\`

// ── Lo que sale ───────────────────────────────────────────────────────────────────

export async function leerPorSalir(companyId: string, mes: string): Promise<PorSalir> {
  return aPorSalir(await rpc<Record<string, unknown>>('conta_erp10_por_salir', { p_company: companyId, p_mes: mes }))
}

// ── Las recibidas, con lo que necesita su fila ──────────────────────────────────────────────

export async function leerRecibidasPorSalir(companyId: string, mes: string): Promise<RecibidasPorSalir> {
  // A30 · Las ISP, marcadas si son de España (las que salen por la conexión), igual que en el servidor.
  const crudo = await rpc<Record<string, unknown>>('conta_erp10_recibidas_por_salir', { p_company: companyId, p_mes: mes })
  return aRecibidas(await marcarIspInterior(supabase, companyId, crudo))
}

// ── Las emitidas, con lo que necesita su fila (X05) ──────────────────────────────────────────

export async function leerEmitidasPorSalir(companyId: string, mes: string): Promise<EmitidasPorSalir> {
  return aEmitidas(await rpc<Record<string, unknown>>('conta_erp10_emitidas_por_salir', { p_company: companyId, p_mes: mes }))
}

// ── Lo que salió ─────────────────────────────────────────────────────────────────

export interface Cambiada { entryId: string; serie: number; numero: number | null; fecha: string; concepto: string; clase: string; importe: number; salioEn: string; anuladoEn: string | null; motivo: string | null; queHacer: string }

export async function leerCambiadas(companyId: string): Promise<Cambiada[]> {
  const r = await rpc<Record<string, unknown>[]>('conta_erp10_cambiadas', { p_company: companyId })
  return (r ?? []).map((x) => ({
    entryId: String(x.entry_id), serie: n(x.serie), numero: x.numero == null ? null : Number(x.numero), fecha: String(x.fecha), concepto: String(x.concepto ?? ''),
    clase: String(x.clase), importe: n(x.importe), salioEn: String(x.salio_en), anuladoEn: s(x.anulado_en), motivo: s(x.motivo), queHacer: String(x.que_hacer),
  }))
}

export interface LoteSalido { id: string; mes: string; recibidas: number; emitidas: number; asientos: number; cuentasNuevas: number; quien: string | null; cuando: string }

export async function leerLotes(accountId: string, companyId: string): Promise<LoteSalido[]> {
  const { data, error } = await tabla('conta_erp10_salida_lote')
    .select('id, mes, recibidas, emitidas, asientos, cuentas_nuevas, creado_por_nombre, creado_en')
    .eq('account_id', accountId).eq('company_id', companyId).order('creado_en', { ascending: false })
  if (error) throw new Error(mensaje('No se ha podido leer lo que ya salió', error))
  return ((data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), mes: String(x.mes), recibidas: n(x.recibidas), emitidas: n(x.emitidas), asientos: n(x.asientos), cuentasNuevas: n(x.cuentas_nuevas),
    quien: s(x.creado_por_nombre), cuando: String(x.creado_en),
  }))
}

/** Apunta lo que sale, en una transacción. Devuelve la frase de la base (cuántas de cada) y el id. */
export async function apuntarLote(companyId: string, mes: string, ficheros: { nombre: string; filas: number; huella: string }[],
  partidas: { entry_id: string; clase: 'recibida' | 'emitida' | 'asiento'; huella: string }[], quien: string | null): Promise<{ lote: string; texto: string }> {
  const r = await rpc<{ lote: string; texto: string }>('conta_erp10_lote_apuntar', { p_company: companyId, p_mes: mes, p_ficheros: ficheros, p_partidas: partidas, p_quien_nombre: quien })
  return { lote: String(r.lote), texto: String(r.texto) }
}

/**
 * X36b · La dirección del PDF («Url documento») de cada emitida que sale por Excel: las llaves las da la base
 * (conta_erp10_pdf_enlaces, solo de una factura emitida con su PDF) y la dirección es la de conta-pdf. Asiento → URL.
 */
export async function enlacesDePdf(companyId: string, entryIds: readonly string[]): Promise<Map<string, string>> {
  if (!entryIds.length) return new Map()
  const filas = await rpc<{ entry_id: string; llave: string }[] | null>('conta_erp10_pdf_enlaces', { p_company: companyId, p_entries: entryIds })
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? ''
  const m = new Map<string, string>()
  for (const f of filas ?? []) {
    const u = urlDelPdf(base, String(f.llave))
    if (u) m.set(String(f.entry_id), u)
  }
  return m
}

/** Un PDF del almacén, con la sesión de quien lo pide. */
export async function bajarPdf(ruta: string): Promise<Uint8Array> {
  hayBase()
  const { data, error } = await supabase!.storage.from('conta-documentos').download(ruta)
  if (error || !data) throw new Error(`No se ha podido bajar el PDF ${ruta.split('/').pop()}: ${error?.message ?? 'no ha contestado'}`)
  return new Uint8Array(await data.arrayBuffer())
}

// ── X06 · «Comprueba que queda igual» ───────────────────────────────────────────────
//
// Nombres dentro de cadenas (regla 40), de la migración 20261118T0515_x06_comprobar_salida
// y cruzados con la e2e contra staging: conta_erp10_comprobar (fecha, ejercicio, desde,
// codigo, largo, saldos, asientos, lotes, igualado), conta_erp10_a_mano_poner,
// conta_erp10_volver_a_sacar y conta_erp10_igualado_poner (texto).

export function aComprobar(r: Record<string, unknown>): Comprobar {
  const ej = (r.ejercicio ?? {}) as Record<string, unknown>
  const g = r.igualado as Record<string, unknown> | null
  return {
    fecha: String(r.fecha), ejercicio: { desde: String(ej.desde), hasta: String(ej.hasta) }, desde: String(r.desde), codigo: String(r.codigo), largo: Number(r.largo),
    saldos: ((r.saldos ?? []) as Record<string, unknown>[]).map((s) => ({
      codigo: String(s.codigo), plantilla: s.plantilla == null ? null : String(s.plantilla), nombre: String(s.nombre ?? ''), saldo: n(s.saldo), erp: s.erp == null ? null : String(s.erp),
    })),
    asientos: ((r.asientos ?? []) as Record<string, unknown>[]).map((a) => {
      const sa = a.salida as Record<string, unknown> | null
      const am = a.aMano as Record<string, unknown> | null
      return {
        entryId: String(a.entryId), serie: n(a.serie), numero: a.numero == null ? null : Number(a.numero), fecha: String(a.fecha), concepto: String(a.concepto ?? ''),
        origen: String(a.origen), estado: String(a.estado), deshace: s(a.deshace), factura: s(a.factura), tercero: s(a.tercero),
        salida: sa ? { lote: String(sa.lote), mes: String(sa.mes), salioEn: String(sa.salioEn), clase: String(sa.clase) } : null,
        aMano: am ? { quien: s(am.quien), cuando: String(am.cuando) } : null,
        lineas: ((a.lineas ?? []) as Record<string, unknown>[]).map((l) => ({ cuenta: String(l.cuenta), importe: n(l.importe) })),
      }
    }),
    lotes: ((r.lotes ?? []) as Record<string, unknown>[]).map((l) => ({ id: String(l.id), mes: String(l.mes), creadoEn: String(l.creadoEn), quien: s(l.quien) })),
    igualado: g ? { mes: String(g.mes), fichero: String(g.fichero), fechaSaldos: String(g.fechaSaldos), quien: s(g.quien), cuando: String(g.cuando) } : null,
  }
}

export async function leerComprobar(companyId: string, fecha: string): Promise<Comprobar> {
  return aComprobar(await rpc<Record<string, unknown>>('conta_erp10_comprobar', { p_company: companyId, p_fecha: fecha }))
}

/** «Ya la he metido a mano». Devuelve la frase de la base. */
export async function ponerAMano(companyId: string, entryId: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_a_mano_poner', { p_company: companyId, p_entry: entryId, p_quien_nombre: quien })
  return String(r.texto)
}

/** «Volver a sacar solo esa»: su partida pasa a retirada y vuelve a lo que sale. */
export async function volverASacar(companyId: string, entryId: string, quien: string | null): Promise<void> {
  await rpc('conta_erp10_volver_a_sacar', { p_company: companyId, p_entry: entryId, p_quien_nombre: quien })
}

/** «Darlo por igualado». Devuelve la frase de la base. */
export async function ponerIgualado(companyId: string, o: { mes: string; fichero: string; fecha: string; cuentas: number; conDiferencia: number; quien: string | null }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_igualado_poner', {
    p_company: companyId, p_mes: o.mes, p_fichero: o.fichero, p_fecha: o.fecha, p_cuentas: o.cuentas, p_con_diferencia: o.conDiferencia, p_quien_nombre: o.quien,
  })
  return String(r.texto)
}

// ── X07 · Los asientos, con cada apunte ───────────────────────────────────────────
//
// Nombre dentro de cadena (regla 40), de la migración 20261118T0746_x07_asientos_por_salir y
// cruzado con la e2e contra staging: conta_erp10_asientos_por_salir (asientos: entryId, serie,
// numero, fecha, concepto, origen, lineas [cuenta, plantilla, nombre, concepto, debe, haber];
// cuentas; yaSalidas).

export async function leerAsientosPorSalir(companyId: string, mes: string): Promise<AsientosPorSalir> {
  return aAsientos(await rpc<Record<string, unknown>>('conta_erp10_asientos_por_salir', { p_company: companyId, p_mes: mes }))
}

// ── X08 · Los días del TPV, con su rango y los apuntes de su asiento ──────────────────────
//
// Nombre dentro de cadena (regla 40), de la migración 20261119T0551_x08_dias_tpv_por_salir y
// cruzado con su prueba de staging: conta_erp10_dias_tpv_por_salir (dias: entryId, serie, numero,
// fecha, concepto, origen, local, localId, primero, ultimo, facturas, contadores, lineas [cuenta,
// plantilla, nombre, debe, haber, tipoIva, baseIva, libro]; contado [codigo, plantilla, nombre];
// cuentas; yaSalidas).

// R16 · Nombres dentro de cadena (regla 40), de la migración 20261122T0810_r16_erp10_dia_por_serie_anade y cruzados con su prueba
// de staging: conta_erp10_clientes_tpv (nif, nombre, codigo, nuevo) y conta_erp10_dias_tpv_libro (dias: {entryId: filas}; cuentas).
// Antes de leer los días, la salida da de alta en Sumied a los clientes con NIF que no tienen su 430 (y lo dice).
// R16c · De una en una por empresa: al cambiar de mes nada más abrir, los dos meses daban de alta al mismo cliente a la vez y
// una lectura caía por repetida («party_role_party_id_role_key»). La segunda espera y ya se lo encuentra.
const altasEnMarcha = new Map<string, Promise<unknown>>()
function altasDeUnaEnUna<T>(companyId: string, hacer: () => Promise<T>): Promise<T> {
  const r = (altasEnMarcha.get(companyId) ?? Promise.resolve()).catch(() => undefined).then(hacer)
  altasEnMarcha.set(companyId, r)
  return r
}

/** R16c · Los que ha dado de alta esta pantalla, por empresa: si los dio la lectura de otro mes (u otra vez), también se dicen. */
const altasDadas = new Map<string, Map<string, { nif: string; nombre: string; codigo: string }>>()

export async function leerDiasTpvPorSalir(companyId: string, mes: string, quien: string | null = null): Promise<DiasPorSalir> {
  const altas = await altasDeUnaEnUna(companyId, () => rpc<{ nif: string; nombre: string; codigo: string; nuevo: boolean }[] | null>('conta_erp10_clientes_tpv', { p_company: companyId, p_mes: mes, p_quien_nombre: quien }))
  const [dias, libro, ventas] = await Promise.all([
    rpc<Record<string, unknown>>('conta_erp10_dias_tpv_por_salir', { p_company: companyId, p_mes: mes }),
    rpc<Record<string, unknown>>('conta_erp10_dias_tpv_libro', { p_company: companyId, p_mes: mes }),
    // R16b · Cuánto vende cada factura en cada cuenta (de la 20261223T2100_8fw50o_dia_por_la_conexion).
    rpc<Record<string, unknown>>('conta_erp10_dias_tpv_ventas', { p_company: companyId, p_mes: mes }),
  ])
  const dadas = altasDadas.get(companyId) ?? new Map<string, { nif: string; nombre: string; codigo: string }>()
  altasDadas.set(companyId, dadas)
  for (const x of altas ?? []) if (x.nuevo) dadas.set(x.codigo, { nif: x.nif, nombre: x.nombre, codigo: x.codigo })
  // Solo las de este mes (las que devuelve la base para él).
  return { ...aDias(dias, libro, ventas), altas: (altas ?? []).flatMap((x) => dadas.get(x.codigo) ?? []) }
}

// ── X33 · QBO a ERP10: «Las facturas las emite Cegid» y los asientos de GoCardless ─────────────────────────────────
// Funciones (regla 40, de las migraciones 20261125T1205 y 1207): conta_erp10_facturas_fuera_del_mes,
// conta_erp10_facturas_fuera_poner, conta_gc_asientos_del_mes y conta_gc_asientos_preparar.

/** El ajuste de la empresa y cuántas facturas del mes no salen por él. */
export async function leerFacturasFuera(companyId: string, mes: string): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('conta_erp10_facturas_fuera_del_mes', { p_company: companyId, p_mes: mes })
}

/** Encender o apagar «Las facturas las emite Cegid» (un administrador). Devuelve la frase de la base. */
export async function ponerFacturasFuera(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_facturas_fuera_poner', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return String(r.texto)
}

/** ESP4 · Si las facturas de la empresa salen a ERP10 al emitirse, o esperan a que cuadren los cobros del mes (null: no tiene salida). */
export async function leerFacturasAlEmitir(accountId: string, companyId: string): Promise<boolean | null> {
  const { data, error } = await tabla('conta_erp10_salida_empresa').select('encendida, facturas_al_emitir').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer si las facturas salen al emitirse', error))
  const f = data as { encendida?: boolean; facturas_al_emitir?: boolean } | null
  return f?.encendida === true ? f.facturas_al_emitir === true : null
}

/** ESP4 · Encender o apagar «Las facturas salen a ERP10 al emitirse» (un administrador). Devuelve la frase de la base. */
export async function ponerFacturasAlEmitir(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_facturas_al_emitir_poner', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return String(r.texto)
}

/** ESP7 · Si los cobros de la empresa salen a ERP10 cada día, y cómo fue la última pasada (null: no tiene salida). */
export async function leerCobrosAlDia(accountId: string, companyId: string): Promise<CobrosAlDia | null> {
  const { data, error } = await tabla('conta_erp10_salida_empresa').select('encendida, cobros_al_dia, cobros_al_dia_desde, cobros_al_dia_visto_en, cobros_al_dia_resultado')
    .eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer si los cobros salen cada día', error))
  return aCobrosAlDia(data as Record<string, unknown> | null)
}

/** ESP7 · Encender o apagar «Los cobros salen a ERP10 cada día» (un administrador). Devuelve la frase de la base. */
export async function ponerCobrosAlDia(companyId: string, encendido: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_cobros_al_dia_poner', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })
  return String(r.texto)
}

/** Los asientos de GoCardless preparados del mes, y cuántos quedan por preparar. */
export async function leerAsientosGc(companyId: string, mes: string): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('conta_gc_asientos_del_mes', { p_company: companyId, p_mes: mes })
}

/** Preparar (por revisar, sin subir) los asientos de GoCardless del mes. Devuelve lo que ha hecho, en números. */
export async function prepararAsientosGc(companyId: string, mes: string, quien: string | null): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('conta_gc_asientos_preparar', { p_company: companyId, p_mes: mes, p_quien_nombre: quien })
}

// ── A21 · Validar de una vez los cobros preparados del mes (conta_x36_cobros_validar, de la 20261209T2000) ──────────
export type QueCobros = 'gocardless' | 'banco'
/** Los valida por tandas hasta que no queda ninguno (o una tanda no avanza). Lanza si la base dice que no. */
export async function validarCobrosX36(companyId: string, mes: string, que: QueCobros, quien: string | null,
  alPaso: (hechos: number, quedan: number) => void = () => {}): Promise<{ validados: number; noPudo: { concepto: string | null; porque: string }[] }> {
  let validados = 0
  const noPudo = new Map<string, { concepto: string | null; porque: string }>()
  for (let i = 0; i < 200; i++) {
    const r = await rpc<{ validados: number; quedan: number; no_pudo: { entry_id: string; concepto: string | null; porque: string }[] }>(
      'conta_x36_cobros_validar', { p_company: companyId, p_mes: mes, p_que: que, p_quien_nombre: quien })
    validados += Number(r.validados ?? 0)
    for (const x of r.no_pudo ?? []) noPudo.set(x.entry_id, { concepto: x.concepto, porque: x.porque })
    alPaso(validados, Number(r.quedan ?? 0))
    if (!Number(r.quedan) || !Number(r.validados)) break
  }
  return { validados, noPudo: [...noPudo.values()] }
}

// ── X36 · La contabilidad de noviembre de QBO, de Sumied a ERP10 ────────────────────────────────────────────────────
// Funciones (regla 40, de la migración 20261129T1955): conta_x36_del_mes y conta_x36_cobros_preparar.

/** Lo que sube del mes, si cuadra con la relación de cobros y facturas, y los cobros que no son de GoCardless. */
export async function leerDelMesX36(companyId: string, mes: string): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('conta_x36_del_mes', { p_company: companyId, p_mes: mes })
}

/** Preparar (por revisar, sin subir) los cobros del mes por el banco y con tarjeta. Devuelve lo que ha hecho, en números. */
export async function prepararCobrosX36(companyId: string, mes: string, quien: string | null): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('conta_x36_cobros_preparar', { p_company: companyId, p_mes: mes, p_quien_nombre: quien })
}
