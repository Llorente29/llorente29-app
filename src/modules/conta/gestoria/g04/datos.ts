// src/modules/conta/gestoria/g04/datos.ts
//
// G04 · Tarea 4 · Lo que leen y hacen las pantallas nuevas de Clientes, la
// ficha y «Tarifa y paquetes».
//
// Leer (Julio, nº 21, 08/11: toda pantalla abre en menos de 1 s, medido en el
// navegador con datos reales): UNA llamada por pantalla, ya agregada en la
// base, a las funciones de la 2308 (SECURITY DEFINER, el permiso de la cuenta
// comprobado una vez y cada tabla filtrada por la cuenta). Nada de leer los
// cobros o las suscripciones enteros en el navegador:
//   · conta_pantalla_clientes: todo lo que pinta Clientes (y «Tarifa y paquetes»);
//   · conta_pantalla_ficha: lo que solo hace falta al abrir un cliente;
//   · conta_pantalla_asignar: «Asignar a un cliente».
// Hacer, por las funciones de la 0930, que ensayan por defecto.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { ORIGEN_QBO } from '../decisionesQbo'
import { leerCuotas } from '@/modules/conta/crm/clientes/api'
import type { CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { leerAntes, type ReciboDeAntes } from '../../../../../supabase/functions/_shared/cobros/antesDeNoviembre.ts'

export type Fila = Record<string, unknown>

export interface DatosClientes {
  /** La lista (conta_lista_clientes), con los nombres de sus suscripciones activas (servicios_gc) y su último cargo. */
  clientes: Fila[]
  /** Por empresa: lo que cobra GoCardless al mes, y las altas y las bajas de este mes. */
  cuotasGc: Fila[]
  /** Por empresa y día: cuántos cobros y cuánto (el próximo cobro de cada suscripción activa). */
  proximos: Fila[]
  cargos: Fila[]
  queHacer: Fila[]
  asignaciones: Fila[]
  precios: Fila[]
  servicios: Fila[]
  niveles: Fila[]
  paquetes: Fila[]
  lineasDePaquete: Fila[]
  ajustes: Fila[]
  /** El CRM conectado (su nombre y su portal), para «Ver en …». */
  crm: Fila[]
  /**
   * R20 · conta_cifras_del_cobro: por empresa, el mes del próximo cobro de GoCardless (y su última lectura), y las
   * suscripciones que cobran en él, con su próximo importe y su ficha atada. Sale de aquí «GoCardless cobrará en …» y
   * el «Este mes» de cada fila (sustituye a conta_gocardless_del_mes, que contaba el mes de hoy).
   */
  delCobro?: Fila
  /** R20b · conta_cifras_del_banco: lo cruzado con el banco por el K14 (recibos de GoCardless que pagó el banco y el TPV sin asignar). */
  delBanco?: Fila
  /** CLI30 · Lo que debe cada uno, del motor de impagados (la cuenta de la lista de Clientes y de «Recibos y deudas»). Sin él no se pinta «Debe» del motor. */
  motor?: { empresaId: string; cuotas: CuotaClasificada[] }[]
  /** CLI30 · conta_clientes_antes_de_noviembre: lo de antes sin pago comprobado, aparte de «Debe». */
  antes?: ReciboDeAntes[]
  /** C0 · conta_fiscal_del_cobro: con tarifas sin IVA, la base, el IVA y la retención de la ficha (lo que se cobra). */
  fiscal?: Fila
  /** C5b (b) · Las notas de cargo emitidas (conta_recibo con número): cuentan como lo que GoCardless cobrará, con las suscripciones pausadas. */
  notas?: Fila[]
}

const filas = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])

/** Solo la tarifa y las cuotas de la cuenta, con su fiscal: sin las cifras del cobro ni las del banco, que son lo que más tarda en leerse. */
export async function leerTarifas(accountId: string): Promise<Pick<DatosClientes, 'clientes' | 'servicios' | 'precios' | 'asignaciones' | 'niveles' | 'paquetes' | 'lineasDePaquete' | 'ajustes' | 'fiscal'>> {
  const [pantalla, fiscal] = await Promise.all([rpc<Fila | null>('conta_pantalla_clientes', { p_cuenta: accountId }), rpc<Fila | null>('conta_fiscal_del_cobro', { p_cuenta: accountId })])
  const d = pantalla ?? {}
  return {
    clientes: filas(d.clientes), servicios: filas(d.servicios), precios: filas(d.precios), asignaciones: filas(d.asignaciones), niveles: filas(d.niveles), paquetes: filas(d.paquetes),
    lineasDePaquete: filas(d.lineas_de_paquete), ajustes: filas(d.ajustes), fiscal: fiscal ?? {},
  }
}

/** Todo lo de Clientes, el panel y la tarifa, de toda la cuenta (cada empresa lo filtra en la pantalla), y lo que GoCardless cobrará en el mes de su próximo cobro, a la vez. */
export async function leerClientes(accountId: string): Promise<DatosClientes> {
  const [pantalla, delCobro, delBanco, fiscal] = await Promise.all([
    rpc<Fila | null>('conta_pantalla_clientes', { p_cuenta: accountId }),
    rpc<Fila | null>('conta_cifras_del_cobro', { p_cuenta: accountId }),
    rpc<Fila | null>('conta_cifras_del_banco', { p_cuenta: accountId }),
    rpc<Fila | null>('conta_fiscal_del_cobro', { p_cuenta: accountId }),
  ])
  const d = pantalla ?? {}
  // C5b (b) · Columnas comprobadas contra conta_recibo (migración g05_cobro_base y 20261216T1530_3y2zd4_c1_nota_de_cargo).
  const nt = await tabla('conta_recibo').select('company_id, party_id, mes, numero, gc_cobro_id, cobrar_cent, total_cent, cargo_el, estado, anulada_motivo')
    .eq('account_id', accountId).not('numero', 'is', null).order('id').limit(5000)
  if (nt.error) throw new Error(mensaje('No se han podido leer las notas de cargo', nt.error as never))
  // CLI30 · «Debe», del motor y de las empresas que cobran (las de la lista de Clientes); lo de antes de noviembre, aparte.
  const cobradoras = [...new Set(filas(d.cuotas_gc).map((c) => String(c.empresa_id)))]
  const [motor, antes] = await Promise.all([leerCuotas(cobradoras), rpc<unknown>('conta_clientes_antes_de_noviembre', { p_cuenta: accountId })])
  return {
    motor, antes: leerAntes(antes),
    notas: filas(nt.data),
    clientes: filas(d.clientes), cuotasGc: filas(d.cuotas_gc), proximos: filas(d.proximos), cargos: filas(d.cargos), queHacer: filas(d.que_hacer),
    asignaciones: filas(d.asignaciones), precios: filas(d.precios), servicios: filas(d.servicios), niveles: filas(d.niveles), paquetes: filas(d.paquetes),
    lineasDePaquete: filas(d.lineas_de_paquete), ajustes: filas(d.ajustes), crm: filas(d.crm), delCobro: delCobro ?? {}, delBanco: delBanco ?? {}, fiscal: fiscal ?? {},
  }
}

/** Lo que solo hace falta al abrir un cliente: su ficha del CRM, sus mandatos, sus cobros (13 meses), sus suscripciones, lo pendiente y sus personas. */
export interface DatosFicha {
  ficha: Fila
  leidoAt: string | null
  mandatos: Fila[]
  cobros: Fila[]
  suscripciones: Fila[]
  pendientes: Fila[]
  personas: Fila[]
  /** nº 84 · La factura de cada cobro de GoCardless que salió de un recibo de Sumied (conta_ficha_facturas). */
  facturas: Fila[]
  /** R23f · La dirección de las facturas (conta_cliente_direccion), o por qué no se ha podido leer. */
  direccion?: { datos: Fila | null; error: string | null }
}

export async function leerFicha(accountId: string, cliente: string): Promise<DatosFicha> {
  const [ficha, facturas, direccion] = await Promise.all([
    rpc<Fila | null>('conta_pantalla_ficha', { p_cuenta: accountId, p_cliente: cliente }),
    rpc<Fila[] | null>('conta_ficha_facturas', { p_cuenta: accountId, p_cliente: cliente }),
    // R23f · Si no se puede leer, la ficha sale igual y el bloque dice por qué (no se esconde).
    leerDireccion(accountId, cliente),
  ])
  const d = ficha ?? {}
  return {
    ficha: d.ficha && typeof d.ficha === 'object' ? (d.ficha as Fila) : {}, leidoAt: typeof d.leido_at === 'string' ? d.leido_at : null,
    mandatos: filas(d.mandatos), cobros: filas(d.cobros), suscripciones: filas(d.suscripciones), pendientes: filas(d.pendientes), personas: filas(d.personas),
    facturas: filas(facturas),
    direccion,
  }
}

/** R23f · La dirección de las facturas de un cliente, con la ciudad propuesta si falta. */
export async function leerDireccion(accountId: string, cliente: string): Promise<{ datos: Fila | null; error: string | null }> {
  try { return { datos: await rpc<Fila | null>('conta_cliente_direccion', { p_cuenta: accountId, p_cliente: cliente }), error: null } }
  catch (e) { return { datos: null, error: e instanceof Error ? e.message : String(e) } }
}

/** «Asignar a un cliente»: las suscripciones activas de GoCardless y los clientes de GoCardless que las pagan. */
export async function leerAsignar(accountId: string): Promise<{ suscripciones: Fila[]; gcClientes: Fila[]; pendientesQbo: Fila[]; mandatos: Fila[]; meses: Fila[] }> {
  // Q08 · Lo que QBO dejó pendiente en su Excel (conta_gc_enlace: company_id, gc_cliente_id, estado, por, porque, quien_name; regla 40, comprobado el 25/11).
  const [d, pend] = await Promise.all([
    rpc<Fila | null>('conta_pantalla_asignar', { p_cuenta: accountId }),
    tabla('conta_gc_enlace').select('company_id, gc_cliente_id, porque').eq('account_id', accountId).eq('estado', 'propuesto').eq('por', 'persona').like('quien_name', `${ORIGEN_QBO}%`),
  ])
  if (pend.error) throw new Error(mensaje('No se ha podido leer lo que QBO dejó pendiente', pend.error))
  // Q08 · Los mandatos (conta_gc_mandato: company_id, gc_cliente_id, estado, referencia, cuenta_final, banco; regla 40, comprobado el 25/11), por páginas.
  const mandatos: Fila[] = []
  for (let a = 0; ; a += 1000) {
    const r = await tabla('conta_gc_mandato').select('company_id, gc_cliente_id, estado, referencia, cuenta_final, banco').eq('account_id', accountId).order('gc_id').range(a, a + 999)
    if (r.error) throw new Error(mensaje('No se han podido leer los mandatos de GoCardless', r.error))
    const f = (r.data ?? []) as Fila[]
    mandatos.push(...f)
    if (f.length < 1000) break
  }
  return { suscripciones: filas((d ?? {}).suscripciones), gcClientes: filas((d ?? {}).gc_clientes), pendientesQbo: (pend.data ?? []) as Fila[], mandatos, meses: filas((d ?? {}).meses) }
}

type Respuesta = { frase: string; id?: string; ensayo?: boolean }
const hacer = (nombre: string, args: Record<string, unknown>) => rpc<Respuesta>(nombre, args)

/** Las acciones (todas ensayan si no se dice lo contrario; escriben con ensayo = false). */
export const acciones = {
  cobradoPorOtraVia: (empresa: string, cobro: string, via: 'transferencia' | 'efectivo', fecha: string) =>
    hacer('conta_gc_cobro_otra_via', { p_company: empresa, p_gc_cobro: cobro, p_via: via, p_fecha: fecha }),
  quitarOtraVia: (empresa: string, cobro: string) => hacer('conta_gc_cobro_otra_via_quitar', { p_company: empresa, p_gc_cobro: cobro }),
  anadir: (empresa: string, cliente: string, o: { servicio?: string | null; nivel?: string | null; paquete?: string | null }, desde: string, precio: Record<string, unknown> | null, ensayo: boolean) =>
    hacer('conta_tarifa_servicio_anadir', { p_company: empresa, p_party: cliente, p_servicio: o.servicio ?? null, p_nivel: o.nivel ?? null, p_paquete: o.paquete ?? null, p_desde: desde, p_precio: precio, p_ensayo: ensayo }),
  cambiarNivel: (linea: string, nivel: string, desde: string, ensayo: boolean) =>
    hacer('conta_tarifa_nivel_cambiar', { p_linea: linea, p_nivel: nivel, p_desde: desde, p_ensayo: ensayo }),
  guardarPrecio: (empresa: string, o: { servicio?: string | null; nivel?: string | null; paquete?: string | null }, cliente: string | null,
    forma: string, periodo: string | null, importe: number | null, tramos: unknown[] | null, desde: string, ensayo: boolean) =>
    hacer('conta_tarifa_precio_guardar', { p_company: empresa, p_servicio: o.servicio ?? null, p_nivel: o.nivel ?? null, p_paquete: o.paquete ?? null, p_party: cliente,
      p_forma: forma, p_periodo: periodo, p_importe: importe, p_tramos: tramos, p_desde: desde, p_ensayo: ensayo }),
  /** El precio de una cuota en unos meses (hasta null: en adelante). Manda sobre el suyo y sobre la tarifa. */
  guardarPrecioDeMeses: (empresa: string, linea: string, desde: string, hasta: string | null, importe: number, motivo: string, ensayo: boolean) =>
    hacer('conta_linea_precio_guardar', { p_company: empresa, p_linea: linea, p_desde: desde, p_hasta: hasta, p_importe: importe, p_motivo: motivo, p_ensayo: ensayo }),
  quitarPrecioDeMeses: (empresa: string, id: string, ensayo: boolean) => hacer('conta_linea_precio_quitar', { p_company: empresa, p_id: id, p_ensayo: ensayo }),
  crearServicio: (empresa: string, nombre: string, forma: string, periodo: string | null, importe: number | null, tramos: unknown[] | null, desde: string | null, ensayo: boolean) =>
    hacer('conta_tarifa_servicio_crear', { p_company: empresa, p_nombre: nombre, p_forma: forma, p_periodo: periodo, p_importe: importe, p_tramos: tramos, p_desde: desde, p_ensayo: ensayo }),
  guardarNivel: (empresa: string, servicio: string, nivel: string | null, nombre: string, orden: number, incluye: string[], masElegido: boolean, ensayo: boolean) =>
    hacer('conta_tarifa_nivel_guardar', { p_company: empresa, p_servicio: servicio, p_nivel: nivel, p_nombre: nombre, p_orden: orden, p_incluye: incluye, p_mas_elegido: masElegido, p_ensayo: ensayo }),
  /** G05 · El «Qué incluye» de un servicio (vacío: el de siempre). */
  queIncluye: (empresa: string, servicio: string, texto: string, ensayo: boolean) =>
    hacer('conta_tarifa_servicio_incluye', { p_company: empresa, p_servicio: servicio, p_incluye: texto, p_ensayo: ensayo }),
  guardarPaquete: (empresa: string, paquete: string | null, nombre: string, descripcion: string | null, exceso: number | null,
    lineas: { servicio: string; nivel: string | null; limiteTrabajadores: number | null }[], ensayo: boolean) =>
    hacer('conta_tarifa_paquete_guardar', { p_company: empresa, p_paquete: paquete, p_nombre: nombre, p_descripcion: descripcion, p_exceso: exceso, p_lineas: lineas, p_ensayo: ensayo }),
  ensayarCambio: (empresa: string, operacion: unknown, resultado: unknown) => hacer('conta_tarifa_cambio_ensayar', { p_company: empresa, p_operacion: operacion, p_resultado: resultado }),
  aplicarCambio: (id: string) => hacer('conta_tarifa_cambio_aplicar', { p_cambio: id }),
  deshacerCambio: (id: string) => hacer('conta_tarifa_cambio_deshacer', { p_cambio: id }),
  enlazar: (empresa: string, gcCliente: string, cliente: string) => hacer('conta_gestoria_enlazar', { p_company: empresa, p_gc_cliente: gcCliente, p_party: cliente }),
  /** G06 · «Es esta»: lo confirma una persona y manda sobre lo automático (y sobre lo que dejó pendiente QBO). */
  confirmarEnlace: (empresa: string, gcCliente: string, cliente: string) => hacer('conta_gc_enlace_confirmar', { p_company: empresa, p_gc_cliente: gcCliente, p_party: cliente }),
  /** R23f · «Sí, es …» (ciudad null: la propuesta) o la ciudad escrita: pasa a ser la de sus facturas. */
  confirmarCiudad: (cuenta: string, cliente: string, ciudad: string | null) => hacer('conta_cliente_ciudad_confirmar', { p_cuenta: cuenta, p_cliente: cliente, p_ciudad: ciudad }),
  /** R19 · «No tiene ficha: apuntar para QBO» (G06, conta_gc_enlace_sin_ficha): queda en la lista que se da a QBO. */
  sinFicha: (empresa: string, gcCliente: string) => hacer('conta_gc_enlace_sin_ficha', { p_company: empresa, p_gc_cliente: gcCliente }),
}
