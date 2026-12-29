// src/modules/conta/facturacion/recibos/datos.ts
//
// E9b · Lo que lee «Recibos y cobros», en tres llamadas a la vez (toda pantalla abre en menos de 1 s con los datos reales):
//   · conta_recibos_cobros (la 20261210T0625; E9e, la 1318): los recibos del mes, los pagadores sin ficha, lo leído, la
//     hora del cruce del banco (banco_cruzado_at) y lo que podría pagar cada recibo (propuestas);
//   · conta_impagados (la 20261210T0010 y la 0533): las cuotas devueltas con su pago atado, los avisos y las paradas;
//   · conta_recobro_parada (la tabla del R24r, solo lectura): quién paró cada recobro y cuándo (paso 2: «dice que ha
//     pagado» cuenta sus 5 días desde ahí).
// Y lo que escriben las operaciones sin envío (paso 2), con las funciones del R24r tal cual: conta_recobro_parar y
// conta_recobro_incobrable. Nada manda nada a ningún cliente.
// Nombres dentro de cadena (regla 40): conta_recibos_cobros, conta_impagados, conta_recobro_parada (recibo_id, parada,
// por, at), conta_recobro_parar(p_recibo, p_parada, p_quien_nombre) y conta_recobro_incobrable(p_recibo, p_quien_nombre),
// comprobados contra el esquema de producción el 10/12.
// Paso 3 · «Cobrado por otra vía» (decisión de Julio, 10/12): casa el recibo con un movimiento del banco y nada más.
//   · Lee los movimientos que K14 no ha casado (conta_banco_cobro «por confirmar» o «sin cliente», sin decidir), con su
//     concepto y su banco (bank_movement y treasury_account, por sus claves ajenas).
//   · Escribe con lo que ya hay: conta_banco_cobro_decidir (el movimiento es de este cliente) y, en ese momento, el cruce
//     K14 de la empresa con el mismo motor que el de cada noche (casarCobrosDelBanco, _shared/cobro/porBancoBd.ts).
//     Después lee lo que quedó (conta_banco_cobro y conta_banco_cobro_recibo) para decirlo en pantalla. No emite.
// Nombres dentro de cadena (regla 40), comprobados contra el esquema de producción el 10/12: conta_banco_cobro
// (movement_id, fecha, importe, via, estado, ordenante, porque, party_id, recargo, cobro, decidido_en, company_id),
// bank_movement (bank_concept, treasury_account_id) por conta_banco_cobro_movement_id_fkey, treasury_account (name,
// short_name) por bank_movement_treasury_account_id_fkey, conta_banco_cobro_recibo (movement_id, gc_id) y
// conta_banco_cobro_decidir(p_movement, p_party, p_ninguno, p_quien_nombre).
// E9b · paso 3 · Al guardar, el recibo queda bien del todo en ese momento (Julio, 10/12, 16:47). E9f (11/12): ya no lo
// pide la pantalla: lo hace la base sola al confirmar cada escritura de lo pagado (los disparadores e9f_recibos_al_dia de
// la 20261211T1045: el movimiento decidido y el cruce K14 rehacen los recibos de los meses tocados con
// conta_recibos_control_igualar tal cual). Así lo hacen también K14 del servidor, Bancos, la otra vía y cualquier
// corrección, sin un camino que se quede fuera. Y la pantalla lee, con los recibos,
// lo que dejó K14 en cada entrada del banco casada del mes (conta_banco_cobro: movement_id, recargo, cobro, mes, estado):
// con eso separa en la línea del banco lo que paga lo devuelto (y su recargo) de lo que es cobro del mes. Comprobados
// contra el esquema de producción el 10/12 (la función, en la tanda de esta rama).
// 5hctz5 (Julio, 17/12) · Los movimientos sin casar de las OTRAS empresas de la cuenta entran también en la lista, con su
// empresa (conta_banco_cobro.company_id). Elegido uno de otra empresa (B): el movimiento es de este cliente en B
// (conta_banco_cobro_decidir), K14 de B (B lo factura como cobro suyo) y conta_cobro_otra_empresa(p_company, p_movement,
// p_party, p_gc_ids) da por pagadas aquí las cuotas elegidas. Comprobados contra el esquema el 17/12 (la función, en la
// tanda de esta rama).
// E9b · paso 5 · El nombre del despacho, para «Lo decide …» (nada de «QBO» a mano): company (account_id) y accounts
// (name) por company_account_id_fkey, comprobados contra el esquema de producción el 10/12 (la política accounts_read_own
// deja leer la cuenta propia).

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { nombreDelDespacho } from '@/modules/conta/lib/nombreDespacho'
import type { CobroBancoBd, ImpagadosBd, PromesaCrmBd, RecibosBd, SinFichaBd } from './modelo'
import { claseImpagado } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { MES_DESDE } from './teDeben'
import type { Cruzado, Movimiento } from './otraVia'
import { casarCobrosDelBanco } from '../../../../../supabase/functions/_shared/cobro/porBancoBd.ts'
import type { TextosAviso } from '../../../../../supabase/functions/_shared/cobros/textosAviso.ts'
import { plantillaDe, type Plantilla } from '../../../../../supabase/functions/_shared/cobros/plantillaAviso.ts'
import { supabase } from '@/lib/supabase'
import { leerExtrasDesglose, type ExtrasDesglose, type LectorBd } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'

export interface DatosRecibos { recibos: RecibosBd; impagados: ImpagadosBd; ms: number
  /** E9b · paso 5 · El nombre del despacho de la cuenta («Lo decide …»), o «el despacho». */
  despacho: string
  /** E9d · Las cuotas de pagadores sin ficha de meses anteriores (solo en el mes de hoy y solo si hacen falta). */
  sinFichaAntes: SinFichaBd[]
  /** FP2e · Los textos propios de los avisos de la empresa (Ajustes › Pagos y TPV); vacío: los de serie. */
  textos?: TextosAviso
  /** FP2g · La plantilla del aviso de la empresa (firma, días para pagar…) y su color. */
  plantilla?: Plantilla
  colorEmpresa?: string | null
  /** FP2e · Los recibos con el servicio suspendido (la suspensión confirmada y enviada). */
  suspendidos?: string[]
  /** FP2e · El correo de los clientes sin correo en su ficha: el de GoCardless o el de Bitrix24 (Julio, 14/12), o ninguno. */
  correosOtros?: Map<string, { correo: string | null; de: 'gocardless' | 'bitrix' | null }> }

type Parada = { recibo_id: string; parada: string; por: string | null; at: string }

async function leerParadas(empresa: string): Promise<Parada[]> {
  const { data, error } = await tabla('conta_recobro_parada').select('recibo_id, parada, por, at').eq('company_id', empresa)
  if (error) throw new Error(mensaje('No se han podido leer los avisos parados', error))
  return (data ?? []) as unknown as Parada[]
}

/**
 * E9b · paso 5 · El nombre del despacho de la cuenta de la empresa (accounts.name, por company_account_id_fkey). Si no se
 * puede leer, «el despacho»: la pantalla no se cae por un nombre.
 */
async function leerDespacho(empresa: string): Promise<string> {
  try {
    const { data, error } = await tabla('company').select('id, cuenta:accounts!company_account_id_fkey(name)').eq('id', empresa).maybeSingle()
    if (error) return nombreDelDespacho(null)
    const cuenta = (data as { cuenta?: { name?: unknown } | null } | null)?.cuenta
    return nombreDelDespacho(cuenta?.name)
  } catch {
    return nombreDelDespacho(null)
  }
}

type FilaBanco = { movement_id: string; recargo: number | string | null; cobro: number | string | null; paga_facturas?: string[] | null }

/** Paso 3 · Las entradas del banco casadas del mes, con lo que dejó K14: el recargo y lo que es cobro del mes. */
async function leerCobrosBanco(empresa: string, mes: string): Promise<CobroBancoBd[]> {
  // K14f · Y las facturas ya hechas que paga cada una (paga_facturas, la 20261210T2329).
  const { data, error } = await tabla('conta_banco_cobro').select('movement_id, recargo, cobro, paga_facturas')
    .eq('company_id', empresa).eq('mes', `${mes}-01`).eq('estado', 'casado')
  if (error) throw new Error(mensaje('No se han podido leer los cobros del banco', error))
  return ((data ?? []) as unknown as FilaBanco[]).map((b) => ({
    movementId: b.movement_id, recargoCent: Math.round(Number(b.recargo ?? 0) * 100), cobroCent: Math.round(Number(b.cobro ?? 0) * 100),
    ...(b.paga_facturas?.length ? { facturas: b.paga_facturas } : {}),
  }))
}

/** «2026-12» → «2026-11». */
const mesAnterior = (mes: string) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}` }

/**
 * E9d · En el mes de hoy, lo devuelto de pagadores sin ficha de MESES ANTERIORES que aún se debe (está en el resumen de
 * conta_impagados y no en los recibos del mes). Solo se lee si el resumen no cuadra con lo del mes: lo normal es que no
 * haga falta ninguna llamada más. Las mismas cuotas que lee el informe (situacionDescarga.leerSinFicha).
 */
async function leerSinFichaAntes(empresa: string, mes: string, delMes: readonly SinFichaBd[], resumen: { cuotas?: number; cent?: number } | null | undefined): Promise<SinFichaBd[]> {
  const cuotasMes = delMes.flatMap((p) => (p.cuotas ?? []).filter((c) => claseImpagado(c.estado_gc)))
  const cent = cuotasMes.reduce((t, c) => t + Number(c.cent), 0)
  if (!resumen || (Number(resumen.cuotas ?? 0) === cuotasMes.length && Number(resumen.cent ?? 0) === cent)) return []
  const meses: string[] = []
  for (let m = mesAnterior(mes); m >= MES_DESDE; m = mesAnterior(m)) meses.push(m)
  const leidos = await Promise.all(meses.map((m) => rpc<{ sin_ficha?: SinFichaBd[] | null }>('conta_recibos_cobros', { p_company: empresa, p_mes: m })))
  return leidos.flatMap((r) => r?.sin_ficha ?? [])
}

export async function leerRecibos(empresa: string, mes: string): Promise<DatosRecibos> {
  const t0 = performance.now()
  const [recibos, impagados, paradas, banco, despacho, avisosAj, suspendidos, otros, promesasCrm] = await Promise.all([
    rpc<RecibosBd>('conta_recibos_cobros', { p_company: empresa, p_mes: mes }),
    rpc<ImpagadosBd>('conta_impagados', { p_company: empresa, p_hoy: null }),
    leerParadas(empresa),
    leerCobrosBanco(empresa, mes),
    leerDespacho(empresa),
    // FP2d · El día de suspensión del servicio (null: sin ella). Si no se puede leer, el calendario sigue sin suspensión.
    // FP2g · Con la plantilla y el color de la empresa (conta_recobro_modelo).
    rpc<{ suspension_dia?: number | null; repartir?: boolean; avisos_solos?: boolean; suspension_sola?: boolean; textos?: unknown; plantilla?: unknown; color?: string | null }>('conta_recobro_modelo', { p_company: empresa }).then((d) => d, () => null),
    // FP2e · Los recibos con el servicio suspendido. Si la función aún no está en este entorno, ninguno.
    rpc<{ recibo_id: string }[]>('conta_recobro_suspensiones', { p_company: empresa }).then((d) => (Array.isArray(d) ? d.map((x) => x.recibo_id) : []), () => []),
    // FP2e · Los correos de GoCardless o Bitrix24 de los clientes sin correo en su ficha. Si no se puede leer, ninguno.
    rpc<{ party_id: string; correo: string | null; de: 'gocardless' | 'bitrix' | 'ficha' | null }[]>('conta_recobro_correos', { p_company: empresa }).then((d) => d ?? [], () => []),
    // PROM1 · Lo que el CRM sabe del cobro de cada cliente (promesa vigente, responsable, última gestión). Si no se puede leer, nada.
    rpc<PromesaCrmBd[]>('conta_recobro_promesas', { p_company: empresa }).then((d) => (Array.isArray(d) ? d : []), () => []),
  ])
  const correosOtros = new Map((Array.isArray(otros) ? otros : []).map((x) => [x.party_id, { correo: x.correo, de: x.de === 'gocardless' || x.de === 'bitrix' ? x.de : null }] as const))
  const suspension = avisosAj?.suspension_dia ?? null
  const t = avisosAj?.textos
  const textos = t && typeof t === 'object' && !Array.isArray(t) ? (t as TextosAviso) : {}
  const hoy = impagados?.hoy ?? new Date().toISOString().slice(0, 10)
  const sinFichaAntes = mes === hoy.slice(0, 7) ? await leerSinFichaAntes(empresa, mes, recibos?.sin_ficha ?? [], impagados?.sin_ficha) : []
  return {
    recibos: { mes, recibos: recibos?.recibos ?? [], sin_ficha: recibos?.sin_ficha ?? [], gocardless_leido_at: recibos?.gocardless_leido_at ?? null, bancos: recibos?.bancos ?? [],
      banco_cruzado_at: recibos?.banco_cruzado_at ?? null, cobros_banco: banco },
    impagados: {
      hoy, empresa: impagados?.empresa ?? 'la empresa', cuotas: impagados?.cuotas ?? [],
      cobros_sin_cuota: impagados?.cobros_sin_cuota ?? [], ajustes: { ...(impagados?.ajustes ?? { cada_dias: 3, avisos: 3, reclamar_solo: false }), suspension_dia: suspension, repartir: avisosAj?.repartir === true, solos: { avisos: avisosAj?.avisos_solos === true, suspension: avisosAj?.suspension_sola === true } },
      tpv: !!impagados?.tpv, iban: impagados?.iban ?? null, avisos: impagados?.avisos ?? [], paradas: impagados?.paradas ?? [],
      recibos_cerrados: impagados?.recibos_cerrados ?? [], paradas_detalle: paradas, sin_ficha: impagados?.sin_ficha ?? null, promesas_crm: promesasCrm,
    },
    sinFichaAntes,
    ms: Math.round(performance.now() - t0),
    despacho,
    textos,
    plantilla: plantillaDe(avisosAj?.plantilla),
    colorEmpresa: avisosAj?.color ?? null,
    suspendidos,
    correosOtros,
  }
}

/** Lo que dice la base cuando para, sin el nombre de la función delante: en pantalla, ni códigos ni jerga. */
async function sinNombre<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(nombre, args)
  } catch (e) {
    throw new Error((e instanceof Error ? e.message : String(e)).replace(`${nombre}: `, ''), { cause: e })
  }
}

/** «Dice que ha pagado» o «Pausar los avisos» (con null, «Seguir con los avisos»). Devuelve la frase de la base. */
export async function pararRecobro(recibo: string, parada: 'dice_que_ha_pagado' | 'pausado' | null, quien: string | null): Promise<string> {
  const r = await sinNombre<{ frase: string }>('conta_recobro_parar', { p_recibo: recibo, p_parada: parada, p_quien_nombre: quien })
  return r?.frase ?? ''
}

/**
 * REC2 · Perdonar el recargo por devolución de una cuota (gcId) o de todas las del cliente (gcId null), con el motivo.
 * Nombres dentro de cadena (regla 40): conta_recargo_perdonar(p_company, p_party, p_gc_id, p_motivo, p_quien_nombre).
 */
export async function perdonarRecargo(company: string, party: string, gcId: string | null, motivo: string): Promise<string> {
  const r = await sinNombre<{ frase: string }>('conta_recargo_perdonar', { p_company: company, p_party: party, p_gc_id: gcId, p_motivo: motivo, p_quien_nombre: null })
  return r?.frase ?? ''
}

/** REC2 · Volver a cobrar un recargo perdonado: conta_recargo_restaurar(p_company, p_party, p_gc_id, p_quien_nombre). */
export async function restaurarRecargo(company: string, party: string, gcId: string | null): Promise<string> {
  const r = await sinNombre<{ frase: string }>('conta_recargo_restaurar', { p_company: company, p_party: party, p_gc_id: gcId, p_quien_nombre: null })
  return r?.frase ?? ''
}

/** «Incobrable o baja»: cada recibo de lo que debe. Devuelve la frase de la base. */
export async function darIncobrable(recibos: readonly string[], quien: string | null): Promise<string> {
  let frase = ''
  for (const id of recibos) frase = (await sinNombre<{ frase: string }>('conta_recobro_incobrable', { p_recibo: id, p_quien_nombre: quien }))?.frase ?? frase
  return frase
}

type FilaMov = {
  movement_id: string; company_id: string; fecha: string; importe: number | string; via: string; estado: string; ordenante: string | null; porque: string | null; party_id: string | null
  bank_movement: { bank_concept: string | null; treasury_account: { name: string | null; short_name: string | null } | null } | null
}

/**
 * Paso 3 · Los movimientos del banco que K14 no ha casado y nadie ha decidido, desde el día de la primera cuota que debe:
 * entre ellos están las propuestas y los demás que se pueden elegir.
 */
export async function leerMovimientos(empresa: string, desde: string, otras: readonly { id: string; nombre: string }[] = []): Promise<Movimiento[]> {
  // 5hctz5 · Y los de las otras empresas de la cuenta, con su nombre.
  const nombres = new Map(otras.filter((o) => o.id !== empresa).map((o) => [o.id, o.nombre]))
  const { data, error } = await tabla('conta_banco_cobro')
    .select('movement_id, company_id, fecha, importe, via, estado, ordenante, porque, party_id, bank_movement(bank_concept, treasury_account(name, short_name))')
    .in('company_id', [empresa, ...nombres.keys()]).in('estado', ['por_confirmar', 'sin_cliente']).is('decidido_en', null).gte('fecha', desde)
    .order('fecha', { ascending: false }).limit(500)
  if (error) throw new Error(mensaje('No se han podido leer los movimientos del banco', error))
  return ((data ?? []) as unknown as FilaMov[]).map((m) => {
    const t = m.bank_movement?.treasury_account
    return {
      id: m.movement_id, fecha: m.fecha, cent: Math.round(Number(m.importe) * 100), via: m.via, ordenante: m.ordenante,
      concepto: m.bank_movement?.bank_concept ?? null, banco: (t?.short_name || t?.name) ?? null, por: null, porque: null,
      otraEmpresa: m.company_id !== empresa ? { id: m.company_id, nombre: nombres.get(m.company_id) ?? 'otra empresa' } : null,
    }
  })
}

/**
 * Paso 3 · «Guardar»: el movimiento es de este cliente (conta_banco_cobro_decidir) y el cruce K14 de la empresa (el mismo
 * motor). E9f · Los recibos de los meses tocados se rehacen solos al confirmar cada una de las dos escrituras (los
 * disparadores de la 20261211T1045), en ese momento. Devuelve lo que quedó en la base para ese movimiento.
 */
export async function cobradoPorOtraVia(empresa: string, movimiento: string, cliente: string): Promise<Cruzado> {
  await sinNombre<string>('conta_banco_cobro_decidir', { p_movement: movimiento, p_party: cliente, p_ninguno: false, p_quien_nombre: null })
  const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^conta_[a-z_]+: /, '')
  try {
    await casarCobrosDelBanco(rpc, empresa)
  } catch (e) {
    throw new Error(`Se ha apuntado que el movimiento es de este cliente, pero el cruce con el banco ha fallado: ${motivo(e)}. Pulsa «Actualizar»: se vuelve a cruzar en la siguiente lectura del banco.`, { cause: e })
  }
  const [{ data: b, error: e1 }, { data: rs, error: e2 }] = await Promise.all([
    tabla('conta_banco_cobro').select('estado, fecha, importe, via, recargo, cobro').eq('movement_id', movimiento).maybeSingle(),
    tabla('conta_banco_cobro_recibo').select('gc_id').eq('movement_id', movimiento),
  ])
  if (e1 || e2) throw new Error(mensaje('Se ha guardado, pero no se ha podido leer cómo ha quedado', (e1 ?? e2)!))
  const x = (b ?? {}) as { estado?: string; fecha?: string; importe?: number | string; via?: string; recargo?: number | string; cobro?: number | string }
  return {
    estado: x.estado ?? 'desconocido', fecha: x.fecha ?? '', cent: Math.round(Number(x.importe ?? 0) * 100), via: x.via ?? 'otra',
    recargoCent: Math.round(Number(x.recargo ?? 0) * 100), cobroCent: Math.round(Number(x.cobro ?? 0) * 100),
    cuotas: ((rs ?? []) as { gc_id: string }[]).map((r) => r.gc_id),
  }
}

/**
 * 5hctz5 · «Guardar» con un movimiento del banco de OTRA empresa de la cuenta: el movimiento es de este cliente en esa
 * empresa y su K14 lo casa como cobro suyo (ella lo factura); después, aquí, las cuotas elegidas quedan pagadas «por otra
 * vía» con ese movimiento (conta_cobro_otra_empresa, que comprueba que caben). Devuelve la frase de la base.
 */
export async function cobradoEnOtraEmpresa(empresa: string, otra: string, movimiento: string, cliente: string, cuotas: readonly string[]): Promise<string> {
  await sinNombre<string>('conta_banco_cobro_decidir', { p_movement: movimiento, p_party: cliente, p_ninguno: false, p_quien_nombre: null })
  const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^conta_[a-z_]+: /, '')
  try {
    await casarCobrosDelBanco(rpc, otra)
  } catch (e) {
    throw new Error(`Se ha apuntado que el movimiento es de este cliente, pero el cruce con el banco de la otra empresa ha fallado: ${motivo(e)}. Vuelve a guardar en un momento.`, { cause: e })
  }
  try {
    const r = await sinNombre<{ frase?: string }>('conta_cobro_otra_empresa', { p_company: empresa, p_movement: movimiento, p_party: cliente, p_gc_ids: [...cuotas] })
    return typeof r?.frase === 'string' ? r.frase : 'Guardado.'
  } catch (e) {
    // Si aquí no se puede (no cabe, ya pagada…), el movimiento vuelve a estar sin decidir en la otra empresa: nada a medias.
    const vuelta = await sinNombre<string>('conta_banco_cobro_decidir', { p_movement: movimiento, p_party: null, p_ninguno: false, p_quien_nombre: null })
      .then(() => casarCobrosDelBanco(rpc, otra)).then(() => true, () => false)
    throw new Error(`${motivo(e)}${vuelta ? ' El movimiento sigue sin casar en la otra empresa.' : ' Ojo: el movimiento ha quedado como de este cliente en la otra empresa; deshazlo en Bancos.'}`, { cause: e })
  }
}

/** FP2e · Lo que contesta el envío de un aviso (conta-recobro-enviar), siempre en palabras. */
export interface ResultadoAviso { enviado: boolean; texto: string; prueba?: boolean; para?: string; limite?: boolean; reconectar?: boolean }

/**
 * FP2e · Manda UN aviso (o la suspensión) por el Gmail de la empresa, o una prueba al correo de quien pulsa. La puerta es
 * la base (conta_recobro_envio_empezar): a un cliente, solo con «Reclamar solo» encendido y la empresa abierta por Julio.
 * Nunca lanza: dice qué ha pasado.
 */
export async function enviarAviso(p: { recibo: string; tipo: 'aviso' | 'suspension'; prueba: boolean; aMano: boolean; importeCent: number; referencia: string | null; quien: string | null; situacion?: boolean }): Promise<ResultadoAviso> {
  if (!supabase) return { enviado: false, texto: 'No ha salido: no hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-recobro-enviar', {
    body: { recibo: p.recibo, tipo: p.tipo, prueba: p.prueba, a_mano: p.aMano, importe_cent: p.importeCent, referencia: p.referencia, quien: p.quien, situacion: p.situacion === true },
  })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as ResultadoAviso
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const b = await ctx.clone().json().catch(() => null) as Record<string, unknown> | null
    if (b?.texto) return { enviado: false, texto: String(b.texto) }
    if (b?.error) return { enviado: false, texto: `No ha salido: ${String(b.error)}` }
    if (ctx.status === 404) return { enviado: false, texto: 'No ha salido: el envío de avisos aún no está publicado en este entorno.' }
  }
  return { enviado: false, texto: `No ha salido: ${error?.message ?? 'el envío no ha contestado'}.` }
}

/**
 * CS1 · Lo que la carta necesita además de conta_impagados (los conceptos de sus recibos y cómo pagó lo de «otra vía»),
 * leído con la sesión de quien mira: lo mismo que lee el servidor al enviar (leerExtrasDesglose).
 */
export async function leerExtrasDeCarta(empresa: string, partyId: string, pagadasOtraVia: readonly string[]): Promise<ExtrasDesglose> {
  if (!supabase) throw new Error('no hay conexión con la base de datos')
  return leerExtrasDesglose(supabase as unknown as LectorBd, empresa, partyId, pagadasOtraVia)
}

/** FP2e · Una línea de lo enviado (conta_recobro_envios). */
export interface Envio { que: string; prueba: boolean; recibo_id: string; mes: string; cliente: string | null; para: string; estado: 'enviando' | 'enviado' | 'fallo'; motivo: string | null; asunto: string | null; quien: string | null; at: string }
/** FP2e · Lo enviado de la empresa: avisos, suspensiones y pruebas, lo último primero. */
export async function leerEnvios(empresa: string): Promise<Envio[]> {
  const d = await rpc<Envio[]>('conta_recobro_envios', { p_company: empresa })
  return Array.isArray(d) ? d : []
}
