// supabase/functions/_shared/cobro/porBancoBd.ts
//
// K14 · El motor de lo cobrado por el banco (porBanco.ts) contra la base: lee lo de la empresa
// (conta_banco_cobros_datos), casa y guarda (conta_banco_cobros_guardar). Lo llama la app al leer un extracto en
// Tesorería o en Bancos, y la pantalla al decidir una entrada. Sin cliente propio: recibe la llamada a la base.
//
// E9e (10/12) · Y corre solo, en el servidor, sin que nadie abra Bancos (pasadaCobrosServidor): después de cada lectura
// del banco (conta-banco-agregador) y en la lectura de cada noche de GoCardless (conta-gocardless-leer), antes de rehacer
// los recibos del mes. El mismo motor y las mismas reglas: solo cambia quién lo llama. Cada pasada deja su hora
// (conta_cobro_gocardless.banco_cruzado_at), que «Recibos y cobros» enseña.
//
// K14f (10/12) · conta_banco_cobros_datos trae también las facturas ya hechas de los clientes que un cobro puede pagar
// («facturas»: Sumied y la lectura de ERP10) y lo que decidió una persona en «Facturar el mes» («pagan»); el motor las
// mira antes de repartir entre recibos, y conta_banco_cobros_guardar guarda qué facturas paga cada entrada
// (conta_banco_cobro.paga_facturas). La versión del motor sube a k14f-1.
//
// CSF1 (24/12) · Sin propuesta cuando el nombre no coincide, y se lee quién paga en el banco en línea («texto · quien paga»). csf1-1.
//
// REP1 (26/12) · conta_banco_cobros_reparto trae lo que cada entrada ya paga (se queda: el reparto no se rehace cada noche) y el
// cliente que una persona eligió en «Facturar el mes» («facturar»), que hasta hoy no llegaba aquí: el pago se facturaba a su
// cliente y su recibo devuelto seguía como deuda. Lo decidido antes de REPARTO_DESDE no se aplica solo. rep1-1.

import { casarExtracto, eurosTexto, RECARGO_CENT, REPARTO_DESDE, type Casado, type ClienteBanco, type Decision, type EntradaBanco, type FacturaPrevia, type ReciboSinCobrar, type Repartido } from './porBanco.ts'

/** La versión del motor que queda en cada fila (conta_banco_cobro.motor). */
export const MOTOR_COBROS = 'rep1-1'

type Rpc = <T>(nombre: string, args: Record<string, unknown>) => Promise<T>
type Fila = Record<string, unknown>

const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const euros = (c: number) => Math.round(c) / 100
const lista = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])

export interface DatosCobros { entradas: EntradaBanco[]; clientes: ClienteBanco[]; recibos: ReciboSinCobrar[]; decisiones: Map<string, Decision>
  /** K14f · Las facturas ya hechas que un cobro puede pagar, y lo que decidió una persona (entrada → facturas). */
  facturas: FacturaPrevia[]; pagan: Map<string, string[]> }

/** Lo que devuelve conta_banco_cobros_datos, con la forma del motor. */
export function aDatos(d: Fila | null | undefined): DatosCobros {
  return {
    entradas: lista(d?.entradas).map((e) => ({ id: String(e.id), fecha: String(e.fecha), importeCent: cent(e.importe), concepto: String(e.concepto ?? '') })),
    clientes: lista(d?.clientes).map((c) => ({
      partyId: String(c.party_id), nombre: String(c.nombre ?? ''), nif: c.nif ? String(c.nif) : null,
      nombresGc: lista(c.nombres_gc).map(String).filter(Boolean), ibans: [],
    })),
    recibos: lista(d?.recibos).map((r) => ({ gcId: String(r.gc_id), partyId: String(r.party_id), fecha: String(r.fecha), importeCent: cent(r.importe), ...(r.sin_recargo === true ? { sinRecargo: true } : {}) })),
    decisiones: new Map(lista(d?.decisiones).map((x) => [String(x.movement_id), { partyId: x.ninguno ? null : (x.party_id ? String(x.party_id) : null) }])),
    facturas: lista(d?.facturas).map((f) => ({
      numero: String(f.numero), alias: lista(f.alias).map(String), origen: f.origen === 'sumied' ? 'sumied' as const : 'erp10' as const,
      partyId: String(f.party_id), fecha: String(f.fecha), totalCent: cent(f.total),
      lineas: lista(f.lineas).map((l) => ({ texto: String(l.texto ?? ''), totalCent: cent(l.total), recargo: l.recargo === true })),
    })),
    pagan: new Map(lista(d?.pagan).map((x) => [String(x.movement_id), lista(x.facturas).map(String).filter(Boolean)])),
  }
}

export interface DatosReparto { repartidos: Map<string, Repartido>; decisiones: Map<string, Decision>
  /** Las cuotas devueltas que una persona dijo que no se deben: ningún pago las paga. */
  noDebidos: Set<string> }

/**
 * REP1 · Lo que devuelve conta_banco_cobros_reparto, con las decisiones de siempre delante. El cliente elegido en «Facturar el
 * mes» cuenta como decisión si se eligió desde REPARTO_DESDE y no hay otra posterior en Bancos.
 */
export function aReparto(d: Fila | null | undefined, decisiones: ReadonlyMap<string, Decision>): DatosReparto {
  const todas = new Map(decisiones)
  for (const x of lista(d?.facturan)) {
    const id = String(x.movement_id)
    if (!x.party_id || String(x.el ?? '') < REPARTO_DESDE || (todas.has(id) && x.ultima !== true)) continue
    todas.set(id, { partyId: String(x.party_id), facturar: { recargoCent: cent(x.recargo) } })
  }
  return {
    repartidos: new Map(lista(d?.repartidos).map((x) => [String(x.movement_id), { partyId: String(x.party_id), gcIds: lista(x.recibos).map(String) }])),
    decisiones: todas,
    noDebidos: new Set(lista(d?.no_debidos).map(String)),
  }
}

/** Las filas para conta_banco_cobros_guardar (los abonos de GoCardless no se guardan: sus cobros ya están en Sumied). */
export function aFilas(casados: readonly Casado[]): Fila[] {
  return casados.filter((c) => c.estado !== 'gocardless').map((c) => ({
    movement_id: c.entradaId, fecha: c.fecha, importe: euros(c.importeCent), via: c.via === 'gocardless' ? 'otra' : c.via, estado: c.estado,
    party_id: c.partyId, porque: c.porque, recargo: euros(c.recargoCent), cobro: euros(c.cobroCent), ordenante: c.ordenante,
    recibos: c.recibos.map((r) => ({ gc_id: r.gcId, importe: euros(r.importeCent) })),
    facturas: c.facturas,
  }))
}

export interface ResumenCobros { guardadas: number; casados: number; casadosCent: number; porConfirmar: number; porConfirmarCent: number; tarjetaCent: number; recibos: number }

export function aResumen(r: Fila | null | undefined): ResumenCobros {
  return {
    guardadas: Number(r?.guardadas ?? 0), casados: Number(r?.casados ?? 0), casadosCent: cent(r?.casados_importe),
    porConfirmar: Number(r?.por_confirmar ?? 0), porConfirmarCent: cent(r?.por_confirmar_importe), tarjetaCent: cent(r?.tarjeta_importe), recibos: Number(r?.recibos ?? 0),
  }
}

/**
 * Casa lo cobrado por el banco de una empresa y lo guarda. Devuelve las cuentas de la tabla después, o null si la
 * empresa no cobra por GoCardless (no hay nada que casar).
 */
export async function casarCobrosDelBanco(rpc: Rpc, companyId: string): Promise<ResumenCobros | null> {
  const bruto = await rpc<Fila>('conta_banco_cobros_datos', { p_company: companyId })
  if (!bruto?.aplica) return null
  const d = aDatos(bruto)
  // REP1 · Si no se puede leer lo ya repartido, la pasada falla y no guarda nada: rehacerlo a ciegas cambiaría deudas.
  const rep = aReparto(await rpc<Fila>('conta_banco_cobros_reparto', { p_company: companyId }), d.decisiones)
  // REC1 · El recargo por devuelto de la empresa (el de serie, 2,00 €, si la base no lo da).
  const recargoBd = await rpc<unknown>('conta_recargo_devuelto_cent', { p_company: companyId })
  const recargo = recargoBd == null || recargoBd === '' ? NaN : Number(recargoBd)
  const casados = casarExtracto(d.entradas, d.clientes, d.recibos.filter((r) => !rep.noDebidos.has(r.gcId)), rep.decisiones, d.facturas, d.pagan,
    Number.isInteger(recargo) && recargo >= 0 ? recargo : RECARGO_CENT, rep.repartidos)
  const resumen = aResumen(await rpc<Fila>('conta_banco_cobros_guardar', { p_company: companyId, p_filas: aFilas(casados), p_motor: MOTOR_COBROS }))
  await cruzarConOtrasEmpresas(rpc, companyId)
  return resumen
}

/**
 * DA1b (Julio, 16/12 11:31) · Lo que un cliente paga al banco de esta empresa por los recibos devueltos de OTRA empresa de
 * la cuenta (un cliente de Anny que paga al banco de QBO): esta empresa lo factura como cobro suyo (como hasta hoy) y en la
 * otra deja de ser deuda. Lo decide la base (conta_cruce_otra_empresa, la 20261216T1725): solo lo que suma justo, nunca por
 * aproximación. No tumba la pasada de K14: si falla, se queda en el registro y lo vuelve a intentar la siguiente.
 */
export async function cruzarConOtrasEmpresas(rpc: Rpc, companyId: string): Promise<string | null> {
  try {
    const r = await rpc<Fila>('conta_cruce_otra_empresa', { p_company: companyId })
    return typeof r?.frase === 'string' ? r.frase : null
  } catch (e) {
    console.warn(`DA1b · el cruce con las otras empresas no se ha hecho: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
}

/** La frase de después de leer un extracto (regla 8: con números). */
export function fraseCobros(r: ResumenCobros): string {
  return `Cobros de clientes por el banco: ${r.casados} casados solos (${eurosTexto(r.casadosCent)} €) · ${r.porConfirmar} por confirmar (${eurosTexto(r.porConfirmarCent)} €) · tarjeta sin asignar ${eurosTexto(r.tarjetaCent)} €.`
}

/** E9e · Lo que deja una pasada del servidor: las cuentas, o null si la empresa no cobra por GoCardless; o el fallo. */
export interface PasadaCobros { empresa: string; resumen: ResumenCobros | null; error: string | null }

/**
 * E9e · La pasada de K14 en el servidor (con la clave de servicio): la misma que la de la app. No tumba a quien la llama:
 * si falla, lo devuelve en `error` para que quede en su registro (regla 8).
 */
export async function pasadaCobrosServidor(rpc: Rpc, companyId: string): Promise<PasadaCobros> {
  try { return { empresa: companyId, resumen: await casarCobrosDelBanco(rpc, companyId), error: null } } catch (e) {
    return { empresa: companyId, resumen: null, error: e instanceof Error ? e.message : String(e) }
  }
}
