// src/modules/conta/gestoria/r22/datos.ts
//
// R22b · Lo que se lee y se guarda de la revisión de las facturas (la 1925): lo revisado de cada factura, «Está bien» /
// «Hay un error» y «Todo correcto: QBO da el visto bueno» (que escribe el visto bueno del paso 4 del R21). Y el logo de
// la empresa (company.logo_path, el de Ajustes) para la factura.
// R22c · Y el «Qué incluye» de cada servicio de «Tarifa y paquetes» (conta_servicio.clave e incluye), para la
// explicación debajo del nombre de cada línea.
// Columnas de conta_factura_revision: las de la 1925; company.logo_path: la 0120; conta_servicio (company_id, clave,
// incluye, activo): comprobadas en producción el 28/11 (regla 40).
// R22e · Los suplidos de cada línea (conta_factura_suplido, la 2140 de esta rama): leer los del mes, «Es suplido» y
// «Quitar el suplido».
// R22f · Las correcciones de cada línea (conta_factura_correccion, la 0015 de esta rama): leer las del mes, contar las
// del mes de antes, guardar y «Deshacer».

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { dbDeLaPantalla } from '@/modules/conta/services/dbLote'
import { leerClientesQueRetienen as leerClientesQueRetienenCon, leerCorrecciones as leerCorreccionesCon, leerIncluye as leerIncluyeCon, leerSuplidos as leerSuplidosCon } from '../../../../../supabase/functions/_shared/factura/loteQbo/leer'
import { logoParaPdf } from '@/modules/conta/services/ventasService'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { EstadoRevision, RevisionGuardada } from './revision'
import type { SuplidoGuardado } from './suplidos'
import { nombreNormal } from './lineas'
import type { CorreccionGuardada, CorreccionServicio, NoSeFactura, TipoCorreccion } from './correcciones'

type Fila = Record<string, unknown>
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
// eslint-disable-next-line no-restricted-syntax -- x es un entero (céntimos): a euros con dos decimales
const aEuros = (x: number) => (x / 100).toFixed(2)

/**
 * Lo revisado vivo (no sustituido) de un mes, por la clave de su factura («<serie>|<cliente de Cegid>»). R23u · De todas las
 * series (la 1 y Contasimple, la 3): un cliente puede tener las dos (la 54 de QBO).
 */
export async function leerRevisiones(empresa: string, mes: string): Promise<Map<string, RevisionGuardada>> {
  const r = await tabla('conta_factura_revision').select('cliente, serie, total, estado, frase, quien, at, por_decision, decision_at')
    .eq('company_id', empresa).eq('mes', `${mes}-01`).is('sustituido_at', null).limit(5000)
  if (r.error) throw new Error(mensaje('No se ha podido leer lo revisado', r.error))
  return new Map(((r.data ?? []) as Fila[]).map((x) => [`${String(x.serie)}|${Number(x.cliente)}`, {
    cliente: Number(x.cliente), serie: String(x.serie), totalCent: cent(x.total), estado: String(x.estado) as EstadoRevision,
    frase: x.frase == null ? null : String(x.frase), quien: x.quien == null ? null : String(x.quien), at: String(x.at),
    // R23r · La revisión que escribió una decisión (2340): «Revisada al decidir: …» y cuándo se decidió.
    porDecision: x.por_decision == null ? null : String(x.por_decision), decisionAt: x.decision_at == null ? null : String(x.decision_at),
  }]))
}

/** «Está bien» o «Hay un error» (con su frase) de una factura. Devuelve la frase de la base. */
export async function revisarFactura(empresa: string, mes: string, serie: string, cliente: number, totalCent: number, estado: EstadoRevision, frase: string | null): Promise<string> {
  const r = await rpc<Fila>('conta_factura_revisar', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_total: aEuros(totalCent), p_estado: estado, p_frase: frase })
  return String(r?.frase ?? 'Apuntado.')
}

/** «Todo correcto: QBO da el visto bueno»: el visto bueno del paso 4, solo si la base ve las N bien y ninguna con error. */
export async function todoCorrecto(empresa: string, mes: string, serie: string, totalCent: number, facturas: number): Promise<string> {
  const r = await rpc<Fila>('conta_factura_revision_todo_correcto', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_total: aEuros(totalCent), p_facturas: facturas })
  return String(r?.frase ?? 'QBO da el visto bueno.')
}

/** El logo de la empresa (Ajustes › logo, company.logo_path) para la factura; null si no tiene (salen las iniciales). */
export async function leerLogoEmpresa(cuenta: string, empresa: string): Promise<DatosFacturaQbo['emisor']['logo']> {
  const r = await tabla('company').select('logo_path').eq('account_id', cuenta).eq('id', empresa).maybeSingle()
  if (r.error) throw new Error(mensaje('No se ha podido leer el logo de la empresa', r.error))
  const ruta = (r.data as Fila | null)?.logo_path
  return typeof ruta === 'string' && ruta ? logoParaPdf(ruta) : null
}

/** R22c · El «Qué incluye» de los servicios de la empresa. QF2a · Vive en _shared/factura/loteQbo/leer.ts (lo comparte el servidor). */
export const leerIncluye = async (empresa: string): Promise<Map<string, string>> => leerIncluyeCon(dbDeLaPantalla(), empresa)

/** R22e · Los suplidos de un mes y una serie, vivos y deshechos. QF2a · Vive en _shared/factura/loteQbo/leer.ts. */
export const leerSuplidos = async (empresa: string, mes: string, serie = '1'): Promise<SuplidoGuardado[]> => leerSuplidosCon(dbDeLaPantalla(), empresa, mes, serie)

/** R22e · «Es suplido (sin IVA)»: cuánto de la línea es suplido y qué es. Devuelve la frase de la base; si falla, lanza. */
export async function marcarSuplido(empresa: string, mes: string, serie: string, cliente: number, clave: string, importeCent: number, frase: string): Promise<string> {
  const r = await rpc<Fila>('conta_factura_suplido_marcar', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_clave: clave, p_importe: aEuros(importeCent), p_frase: frase })
  return String(r?.frase ?? 'Apuntado el suplido.')
}

/** R22e · «Quitar el suplido»: la línea vuelve a ir entera con IVA. Devuelve la frase de la base; si falla, lanza. */
export async function deshacerSuplido(empresa: string, mes: string, serie: string, cliente: number, clave: string): Promise<string> {
  const r = await rpc<Fila>('conta_factura_suplido_deshacer', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_clave: clave })
  return String(r?.frase ?? 'Quitado el suplido.')
}

/** R22f · Las correcciones de un mes y una serie, vivas y deshechas. QF2a · Vive en _shared/factura/loteQbo/leer.ts. */
export const leerCorrecciones = async (empresa: string, mes: string, serie = '1'): Promise<CorreccionGuardada[]> => leerCorreccionesCon(dbDeLaPantalla(), empresa, mes, serie)

/** R22f · Cuántas correcciones vivas (más los suplidos vivos) tiene un mes: el «octubre: 41» de arriba. */
export async function contarCorreccionesDe(empresa: string, mes: string, serie = '1'): Promise<number> {
  const [a, b] = await Promise.all([
    tabla('conta_factura_correccion').select('id', { count: 'exact', head: true }).eq('company_id', empresa).eq('mes', `${mes}-01`).eq('serie', serie).is('deshecho_at', null),
    tabla('conta_factura_suplido').select('id', { count: 'exact', head: true }).eq('company_id', empresa).eq('mes', `${mes}-01`).eq('serie', serie).is('deshecho_at', null),
  ])
  if (a.error) throw new Error(mensaje('No se han podido contar las correcciones', a.error))
  if (b.error) throw new Error(mensaje('No se han podido contar los suplidos', b.error))
  return (a.count ?? 0) + (b.count ?? 0)
}

/** R22f · «Guardar la corrección» de una línea. Devuelve la frase de la base; si falla, lanza. */
export async function guardarCorreccion(empresa: string, mes: string, serie: string, cliente: number, clave: string, c: { tipo: 'servicio'; datos: CorreccionServicio } | { tipo: 'no_se_factura'; datos: NoSeFactura }): Promise<string> {
  const datos = c.tipo === 'servicio'
    ? { ...(c.datos.concepto ? { concepto: c.datos.concepto } : {}), ...(c.datos.mes ? { mes: c.datos.mes } : {}),
        ...(c.datos.trabajadores?.length ? { trabajadores: c.datos.trabajadores.map((t) => ({ nombre: t.nombre, importe: aEuros(t.cent) })) } : {}),
        ...(c.datos.texto?.trim() ? { texto: c.datos.texto.trim() } : {}),
        ...(c.datos.texto?.trim() && c.datos.enLugarDelNombre ? { en_lugar_del_nombre: true } : {}) }
    : c.datos
  const r = await rpc<Fila>('conta_factura_correccion_guardar', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_clave: clave, p_tipo: c.tipo, p_datos: datos })
  return String(r?.frase ?? 'Apuntada la corrección.')
}

/** R22f · «Deshacer» una corrección de una línea. Devuelve la frase de la base; si falla, lanza. */
export async function deshacerCorreccion(empresa: string, mes: string, serie: string, cliente: number, clave: string, tipo: TipoCorreccion): Promise<string> {
  const r = await rpc<Fila>('conta_factura_correccion_deshacer', { p_company: empresa, p_mes: `${mes}-01`, p_serie: serie, p_cliente: cliente, p_clave: clave, p_tipo: tipo })
  return String(r?.frase ?? 'Deshecha la corrección.')
}

/**
 * R22f · Los trabajadores que Sumied ya tiene de cada cliente (sus líneas de trabajador en «Clientes y cuotas»,
 * conta_linea.empleado_nombre, vivas en el mes del servicio o después), por cliente (party). Para proponerlos en
 * «El servicio o el mes». Columnas: las que ya lee gestoriaService (party_id, company_id, empleado_nombre, desde, hasta).
 */
export async function leerTrabajadoresDeClientes(empresa: string, desdeMes: string): Promise<Map<string, string[]>> {
  const r = await tabla('conta_linea').select('party_id, empleado_nombre, hasta').eq('company_id', empresa).not('empleado_nombre', 'is', null).limit(10000)
  if (r.error) throw new Error(mensaje('No se han podido leer los trabajadores de los clientes', r.error))
  const m = new Map<string, string[]>()
  for (const x of (r.data ?? []) as Fila[]) {
    // Un «(2)» no es un trabajador (así está en la ficha de algún cliente): solo los que tienen letras, en formato normal.
    const nombre = nombreNormal(String(x.empleado_nombre ?? ''))
    if (!/\p{L}/u.test(nombre) || x.party_id == null) continue
    if (x.hasta != null && String(x.hasta).slice(0, 7) < desdeMes) continue
    const k = String(x.party_id)
    const ya = m.get(k) ?? []
    if (!ya.some((y) => y.toLowerCase() === nombre.toLowerCase())) m.set(k, [...ya, nombre])
  }
  return m
}

/** RET1 · Los clientes de la empresa que en su ficha llevan la retención de profesionales. QF2a · Vive en _shared/factura/loteQbo/leer.ts. */
export const leerClientesQueRetienen = async (cuenta: string, empresa: string): Promise<Set<number>> => leerClientesQueRetienenCon(dbDeLaPantalla(), cuenta, empresa)
