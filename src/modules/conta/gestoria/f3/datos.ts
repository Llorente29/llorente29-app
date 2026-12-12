// src/modules/conta/gestoria/f3/datos.ts
//
// F3 · PR 1 · Lo poco que lee y escribe el paso 1 que no estaba ya en «Facturar el mes». Nada nuevo en la base:
//   · la hora de la última lectura de GoCardless de la empresa (conta_cobro_gocardless.ultima_lectura_at, la que ya lee
//     gestoriaService), para «Leído hoy a las HH:MM»;
//   · «Deshacer» un suplido recibido del banco con su función de siempre (conta_banco_suplido_recibido_deshacer).
// Columnas y firmas comprobadas en producción el 12/12 (regla 40).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'

export async function leerUltimaLectura(empresa: string): Promise<{ at: string | null; bancoAt: string | null }> {
  // F3e · También cuándo se cruzó por última vez lo cobrado por el banco y con tarjeta (banco_cruzado_at, comprobada el 12/12).
  const r = await tabla('conta_cobro_gocardless').select('ultima_lectura_at, banco_cruzado_at').eq('company_id', empresa).order('ultima_lectura_at', { ascending: false, nullsFirst: false }).limit(1)
  if (r.error) throw new Error(mensaje('No se ha podido leer cuándo se leyó GoCardless', r.error))
  const x = ((r.data ?? []) as Record<string, unknown>[])[0]
  return { at: x?.ultima_lectura_at == null ? null : String(x.ultima_lectura_at), bancoAt: x?.banco_cruzado_at == null ? null : String(x.banco_cruzado_at) }
}

/** F3e · Los códigos de cliente de la copia de ERP10 (regla 9: cuenta y empresa), para contar los nuevos al volver a leer. */
export async function leerCodigosErp10(cuenta: string, empresa: string): Promise<Set<number>> {
  const out = new Set<number>()
  for (let i = 0; ; i += 1000) {
    const r = await tabla('conta_cegid_cliente').select('codigo').eq('account_id', cuenta).eq('company_id', empresa).order('codigo').range(i, i + 999)
    if (r.error) throw new Error(mensaje('No se ha podido leer la copia de clientes de ERP10', r.error))
    const xs = (r.data ?? []) as Record<string, unknown>[]
    for (const x of xs) out.add(Number(x.codigo))
    if (xs.length < 1000) return out
  }
}

export async function deshacerSuplidoBanco(empresa: string, clave: string): Promise<string> {
  const r = await rpc<Record<string, unknown> | null>('conta_banco_suplido_recibido_deshacer', { p_company: empresa, p_clave: clave })
  return String(r?.frase ?? 'Deshecho: vuelve a «Falta decidir».')
}

// F3c-1 · Lo que lee el paso 2 para proponer cliente y servicio, con su porqué. Nada nuevo en la base; solo lee (regla 9: cuenta y
// empresa en cada lectura; conta_crm_bitrix_crudo no tiene empresa: es de la cuenta, y se lee por cuenta). Columnas comprobadas en
// producción el 12/12 (regla 40): conta_banco_cobro (movement_id, fecha, porque, ordenante), conta_banco_decision (clave, decision,
// cliente, concepto, at), conta_crm_bitrix_crudo (tipo, n.titulo, n.importe, n.creado, borrado_bitrix_at).
export interface BaseDePropuestas {
  /** Por movimiento del banco: lo que dice el motor y quién manda el dinero. */
  motor: Map<string, { porque: string | null; ordenante: string | null; fecha: string }>
  decisiones: { clave: string; decision: string; cliente: number | null; concepto: string | null }[]
  bitrix: { titulo: string; importeCent: number; creado: string }[]
}

export async function leerBaseDePropuestas(cuenta: string, empresa: string, mes: string): Promise<BaseDePropuestas> {
  const d = new Date(`${mes}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 6)
  const desde = d.toISOString().slice(0, 10)
  const b = new Date(`${mes}-01T00:00:00Z`); b.setUTCDate(b.getUTCDate() - 75)
  const [c, x, n] = await Promise.all([
    tabla('conta_banco_cobro').select('movement_id, fecha, porque, ordenante').eq('account_id', cuenta).eq('company_id', empresa).gte('fecha', desde).limit(5000),
    tabla('conta_banco_decision').select('clave, decision, cliente, concepto').eq('account_id', cuenta).eq('company_id', empresa).limit(5000),
    tabla('conta_crm_bitrix_crudo').select('n').eq('account_id', cuenta).eq('tipo', 'deal').is('borrado_bitrix_at', null).gte('n->>creado', b.toISOString().slice(0, 10)).limit(5000),
  ])
  if (c.error) throw new Error(mensaje('No se han podido leer los cobros del banco', c.error))
  if (x.error) throw new Error(mensaje('No se han podido leer las decisiones de antes', x.error))
  const motor = new Map(((c.data ?? []) as Record<string, unknown>[]).map((r) => [`mov:${String(r.movement_id)}`,
    { porque: r.porque == null ? null : String(r.porque), ordenante: r.ordenante == null ? null : String(r.ordenante), fecha: String(r.fecha) }]))
  const decisiones = ((x.data ?? []) as Record<string, unknown>[]).map((r) => ({ clave: String(r.clave), decision: String(r.decision),
    cliente: r.cliente == null ? null : Number(r.cliente), concepto: r.concepto == null ? null : String(r.concepto) }))
  // Bitrix es una ayuda: si no se puede leer (permisos del CRM), se propone sin él y no se para la pantalla.
  const bitrix = n.error ? [] : ((n.data ?? []) as Record<string, unknown>[]).flatMap((r) => {
    const v = (r.n ?? {}) as Record<string, unknown>
    const imp = Number(v.importe)
    return v.titulo && Number.isFinite(imp) && v.creado ? [{ titulo: String(v.titulo), importeCent: Math.round(imp * 100), creado: String(v.creado) }] : []
  })
  return { motor, decisiones, bitrix }
}

/** «Deshacer» una decisión de un cobro del banco mientras no esté emitida (conta_banco_decision_deshacer, la tanda del F3c-1). */
export async function deshacerDecisionBanco(empresa: string, clave: string): Promise<string> {
  const r = await rpc<Record<string, unknown> | null>('conta_banco_decision_deshacer', { p_company: empresa, p_clave: clave })
  return String(r?.frase ?? 'Deshecho: vuelve a «Lo que falta decidir».')
}
