// supabase/functions/_shared/cobro/filasNota.ts
//
// BS1 · Las LECTURAS de la nota de cargo y del próximo cobro de un cliente, en un solo sitio para los dos que las usan: la
// ficha de Sumied (navegador, con RLS) y la pestaña «Sumied» de Bitrix24 (conta-bitrix-pestana, con la clave del servidor,
// después de comprobar quién mira). Así los dos montan el próximo cobro con las mismas filas y sale la misma cifra.
// SOLO LECTURA y SIEMPRE con account_id (regla 9). Quien llama pone `tabla` (de dónde se lee) y cómo se dice un fallo.
// Salió de datosNota.ts sin cambiar ninguna consulta; las tablas y columnas están comprobadas en su cabecera.

import { mesSiguiente } from './recibo.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Tabla = (nombre: string) => any
export type Fila = Record<string, unknown>
type Respuesta = { data: unknown; error: { message: string } | null }
type Comprobar = <T>(r: Respuesta, que: string) => T[]

/** Una nota de cargo tal como viene de conta_recibo (los céntimos, sin convertir). */
export type NotaLeida = Fila & { company_id: string; mes: string; estado: string; gc_cobro_id: string | null; total_cent: number | string; cobrar_cent: number | string | null }
export type SubLeida = Fila & { company_id: string; gc_cliente_id: string | null; gc_id: string; estado: string }

const COLUMNAS_NOTA = 'company_id, mes, numero, estado, lineas, total_cent, cobrar_cent, anterior_cent, anterior_de_gocardless, factura, cambios, pide_clic, parado, cargo_el, motivo_devolucion, invoice_id, gc_cobro_id, preparado_at, emitida_at, decision'

/** Lo que se ha leído de un cliente. */
export interface FilasNota {
  notas: NotaLeida[]
  dias: { company_id: string; dia: number }[]
  ajustes: Fila[]
  meses: { company_id: string; mes: string; aviso_el: string | null; cargo_el: string | null }[]
  /** Las suscripciones activas y las que Sumied tiene en pausa. */
  subs: SubLeida[]
  pausadas: SubLeida[]
  sueltos: string[]
  fuera: { company_id: string; mes: string; motivo: string }[]
  otraVia: { company_id: string; gc_id: string }[]
  conexion: { company_id: string; cobro_real: boolean | null }[]
  cargos: Fila[]
  /** Cargos sueltos que son de la nota de otra ficha. */
  deOtras: string[]
}

export interface DeQuien { cuenta: string; partyId: string; hoy: string
  /** Las filas de este cliente en la pantalla de Clientes (conta_pantalla_clientes): su empresa y su cliente de GoCardless. */
  deLaPantalla: readonly Fila[] }

export async function leerFilasNota(tabla: Tabla, fallo: (que: string, error: { message: string }) => Error, e: DeQuien): Promise<FilasNota> {
  const { cuenta, partyId, hoy, deLaPantalla } = e
  const ok = <T,>(r: Respuesta, que: string): T[] => {
    if (r.error) throw fallo(`No se ha podido leer ${que}`, r.error)
    return (r.data ?? []) as T[]
  }
  const [notasR, diaR, ccR, sueltosR, gcR, fueraR] = await Promise.all([
    tabla('conta_recibo').select(COLUMNAS_NOTA).eq('account_id', cuenta).eq('party_id', partyId).order('mes', { ascending: false }).limit(60),
    tabla('conta_cobro_dia_cargo').select('company_id, dia').eq('account_id', cuenta).eq('party_id', partyId).limit(20),
    tabla('conta_cobro_cliente').select('company_id, gc_cliente_id').eq('account_id', cuenta).eq('party_id', partyId).limit(50),
    tabla('conta_linea').select('id').eq('account_id', cuenta).eq('party_id', partyId).eq('tipo', 'suelto').limit(500),
    tabla('conta_gc_cliente').select('company_id, gc_id').eq('account_id', cuenta).eq('party_id', partyId).limit(50),
    tabla('conta_cobro_fuera_mes').select('company_id, mes, motivo').eq('account_id', cuenta).eq('party_id', partyId).is('vuelto_at', null).limit(100),
  ])
  const notas = ok<NotaLeida>(notasR, 'sus notas de cargo')
  const dias = ok<{ company_id: string; dia: number }>(diaR, 'su día de cargo')
  const cc = ok<{ company_id: string; gc_cliente_id: string | null }>(ccR, 'cómo paga')
  const sueltos = ok<{ id: string }>(sueltosR, 'sus trabajos sueltos').map((x) => x.id)
  // Las empresas que le cobran: las de la pantalla de Clientes (lo que usa el servidor) y las de sus notas.
  const empresas = [...new Set([...deLaPantalla.map((c) => String(c.empresa_id)), ...notas.map((n) => n.company_id)])]
  const fueraDe = ok<{ company_id: string; mes: string; motivo: string }>(fueraR, 'los meses en que no se le cobra')
  // PCF1 · TODOS sus clientes de GoCardless (una ficha puede tener varios), y ninguno que esté atado a otra ficha.
  const suyos = ok<{ company_id: string; gc_id: string }>(gcR, 'sus clientes de GoCardless').map((x) => x.gc_id)
  const porEnlace = [...new Set([...cc.map((x) => x.gc_cliente_id), ...deLaPantalla.map((c) => (c.cliente_en_gocardless ? String(c.cliente_en_gocardless) : null))].filter((x): x is string => !!x && !suyos.includes(x)))]
  const ajenos = porEnlace.length ? new Set(ok<{ gc_id: string }>(await tabla('conta_gc_cliente').select('gc_id').eq('account_id', cuenta).in('gc_id', porEnlace).not('party_id', 'is', null).neq('party_id', partyId).limit(50), 'de quién es cada cliente de GoCardless').map((x) => x.gc_id)) : new Set<string>()
  const gcs = [...new Set([...suyos, ...porEnlace.filter((x) => !ajenos.has(x))])]
  const hoyMes = hoy.slice(0, 7)
  // Las devueltas que se cobraron después por otra vía (transferencia o efectivo) ya no están sin cobrar.
  const cobrosDevueltos = [...new Set(notas.filter((n) => (n.estado === 'devuelto' || n.estado === 'retrocedido') && n.gc_cobro_id).map((n) => n.gc_cobro_id as string))]
  const [ajR, mesR, subR, ovR, conR, manR] = await Promise.all([
    empresas.length ? tabla('conta_gestoria_ajustes').select('company_id, precios_con_iva, iva_pct, retencion_pct, dia_aviso, dia_cargo').eq('account_id', cuenta).in('company_id', empresas).limit(50) : Promise.resolve({ data: [], error: null }),
    empresas.length ? tabla('conta_cobro_mes').select('company_id, mes, aviso_el, cargo_el').eq('account_id', cuenta).in('company_id', empresas).in('mes', [hoyMes, mesSiguiente(hoyMes)]).limit(50) : Promise.resolve({ data: [], error: null }),
    gcs.length ? tabla('conta_gc_suscripcion').select('company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado, inicio, proximo_cobro_fecha, proximo_cobro_importe, fin').eq('account_id', cuenta).in('gc_cliente_id', gcs).eq('estado', 'active').limit(200) : Promise.resolve({ data: [], error: null }),
    cobrosDevueltos.length ? tabla('conta_gc_cobro_otra_via').select('company_id, gc_id').eq('account_id', cuenta).in('gc_id', cobrosDevueltos).limit(200) : Promise.resolve({ data: [], error: null }),
    empresas.length ? tabla('conta_cobro_gocardless').select('company_id, cobro_real').eq('account_id', cuenta).in('company_id', empresas).limit(50) : Promise.resolve({ data: [], error: null }),
    gcs.length ? tabla('conta_gc_mandato').select('company_id, gc_id').eq('account_id', cuenta).in('gc_cliente_id', gcs).limit(200) : Promise.resolve({ data: [], error: null }),
  ])
  const ajustes = ok<Fila>(ajR, 'los ajustes del cobro')
  const meses = ok<{ company_id: string; mes: string; aviso_el: string | null; cargo_el: string | null }>(mesR, 'el cobro del mes')
  const otraVia = ok<{ company_id: string; gc_id: string }>(ovR, 'lo cobrado por otra vía')
  const subs = ok<SubLeida>(subR, 'sus suscripciones de GoCardless')
  // PCF1 · Quién crea los cargos de cada empresa: Sumied (cobro_real) o GoCardless con sus suscripciones. Sin conexión, como antes.
  const conexion = ok<{ company_id: string; cobro_real: boolean | null }>(conR, 'quién crea los cargos')
  const mandatos = ok<{ company_id: string; gc_id: string }>(manR, 'sus mandatos').map((x) => x.gc_id)
  const cargos = mandatos.length ? ok<Fila>(await tabla('conta_gc_cobro').select('company_id, gc_id, suscripcion_gc_id, fecha, importe, descripcion, estado').eq('account_id', cuenta)
    .in('mandato_gc_id', mandatos).gte('fecha', `${hoyMes}-01`).order('fecha').limit(500), 'sus cargos de GoCardless') : []
  // Dos fichas pueden pagar con el mismo cliente de GoCardless: el cargo de la nota de la otra no es suyo.
  const deSueltos = cargos.filter((c) => !c.suscripcion_gc_id).map((c) => String(c.gc_id))
  const deOtras = deSueltos.length ? (ok<{ gc_cobro_id: string }>(await tabla('conta_recibo').select('gc_cobro_id').eq('account_id', cuenta).in('gc_cobro_id', deSueltos).neq('party_id', partyId).limit(500), 'de quién es cada cargo').map((x) => x.gc_cobro_id)) : []
  // GC1 · Como `conta-cobro`: una suscripción pausada por Sumied (C4) sigue siendo un cliente que GoCardless cobra. Solo para la vista previa.
  const pausadasPorSumied = await pausadasPorSumiedDe(tabla, ok, cuenta, gcs)
  return { notas, dias, ajustes, meses, subs, pausadas: pausadasPorSumied, sueltos, fuera: fueraDe, otraVia, conexion, cargos, deOtras }
}

/** GC1 · Las suscripciones en pausa de estos clientes de GoCardless cuya última acción de Sumied (C4, conta_cobro_pausa) es «pausar», hecha. */
async function pausadasPorSumiedDe(tabla: Tabla, ok: Comprobar, cuenta: string, gcs: string[]): Promise<SubLeida[]> {
  if (!gcs.length) return []
  const r = await tabla('conta_gc_suscripcion').select('company_id, gc_id, gc_cliente_id, nombre, importe, intervalo, cada, estado, inicio, proximo_cobro_fecha')
    .eq('account_id', cuenta).in('gc_cliente_id', gcs).eq('estado', 'paused').limit(200)
  const pausadas = ok<SubLeida>(r, 'sus suscripciones en pausa')
  if (!pausadas.length) return []
  const p = await tabla('conta_cobro_pausa').select('gc_suscripcion_id, accion, estado, creado_at').eq('account_id', cuenta)
    .in('gc_suscripcion_id', pausadas.map((s) => s.gc_id)).neq('estado', 'saltada').order('creado_at', { ascending: false }).limit(1000)
  const ultima = new Map<string, { accion: string; estado: string }>()
  for (const x of ok<{ gc_suscripcion_id: string; accion: string; estado: string }>(p, 'lo que pausó Sumied')) if (!ultima.has(x.gc_suscripcion_id)) ultima.set(x.gc_suscripcion_id, x)
  return pausadas.filter((s) => ultima.get(s.gc_id)?.accion === 'pausar' && ultima.get(s.gc_id)?.estado === 'hecha')
}
