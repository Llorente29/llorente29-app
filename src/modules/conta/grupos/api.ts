// src/modules/conta/grupos/api.ts
//
// GRE1 · Lo que leen y guardan las pantallas de grupos. Todo por las funciones de la migración 20261226T1400: conta_grupos,
// conta_grupo_guardar, conta_grupo_borrar, conta_grupo_saldos y conta_grupo_iva.

import { rpc } from '@/modules/conta/services/bd'
import type { Estado, Modelo } from '@/modules/conta/lib/cuentasAnuales'
import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import type { EmpresaConSaldos, IvaEmpresa } from './informeGrupo'

type Fila = Record<string, unknown>
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const txt = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const lista = (v: unknown): Fila[] => (Array.isArray(v) ? (v as Fila[]) : [])

export interface EmpresaElegible { id: string; nombre: string; nif: string | null }
export interface EmpresaDeGrupo extends EmpresaElegible {
  /** Autónomo en estimación: no lleva balance. */
  estimacion: boolean
  /** Quien mira puede ver sus cifras. */
  ve: boolean
}
export interface Grupo { id: string; nombre: string; empresas: EmpresaDeGrupo[] }
export interface Grupos { puede: boolean; grupos: Grupo[]; empresas: EmpresaElegible[] }

const empresa = (f: Fila): EmpresaElegible => ({ id: String(f.id), nombre: String(f.nombre), nif: txt(f.nif) })

export async function leerGrupos(): Promise<Grupos> {
  const r = await rpc<Fila>('conta_grupos', {})
  return {
    puede: r.puede === true, empresas: lista(r.empresas).map(empresa),
    grupos: lista(r.grupos).map((g) => ({ id: String(g.id), nombre: String(g.nombre), empresas: lista(g.empresas).map((e) => ({ ...empresa(e), estimacion: e.estimacion === true, ve: e.ve === true })) })),
  }
}

export const guardarGrupo = (id: string | null, nombre: string, empresas: readonly string[]): Promise<{ id: string; texto: string }> =>
  rpc('conta_grupo_guardar', { p_grupo: id, p_nombre: nombre, p_empresas: empresas })
export const borrarGrupo = async (id: string): Promise<string> => (await rpc<{ texto: string }>('conta_grupo_borrar', { p_grupo: id })).texto

const saldo = (f: Fila): SaldoPartido => ({
  code: String(f.code), name: String(f.name), templateCode: txt(f.template_code), inicialDebe: num(f.inicial_debe), inicialHaber: num(f.inicial_haber),
  aperturaDebe: num(f.apertura_debe), aperturaHaber: num(f.apertura_haber), periodoDebe: num(f.periodo_debe), periodoHaber: num(f.periodo_haber),
  regularizacionDebe: num(f.regularizacion_debe), regularizacionHaber: num(f.regularizacion_haber), cierreDebe: num(f.cierre_debe), cierreHaber: num(f.cierre_haber),
})

export async function leerSaldos(grupo: string, e: EmpresaDeGrupo, hasta: string): Promise<EmpresaConSaldos> {
  const r = await rpc<Fila>('conta_grupo_saldos', { p_grupo: grupo, p_company: e.id, p_desde: `${hasta.slice(0, 4)}-01-01`, p_hasta: hasta })
  const ej = r.ejercicio as Fila | null
  return {
    id: e.id, nombre: e.nombre, modelo: String(r.modelo) as Modelo, ejercicio: ej ? { inicio: String(ej.inicio), fin: String(ej.fin) } : null,
    saldos: lista(r.saldos).map(saldo), entre: lista(r.entre).map((f) => ({ ...saldo(f), con: String(f.con) })), mezclados: num(r.mezclados),
    mapeo: lista(r.mapeo).map((f) => ({
      model: String(f.model) as Modelo, statement: String(f.statement) as Estado, lineCode: String(f.line_code), prefix: String(f.account_prefix),
      sign: f.sign === 'resta' ? 'resta' : 'suma', byBalance: txt(f.by_balance) as 'deudor' | 'acreedor' | null, origin: String(f.origin) as 'empresa', excluded: f.excluded === true, note: txt(f.note),
    })),
  }
}

export async function leerIva(grupo: string, empresaId: string, ejercicio: number, trimestre: number): Promise<IvaEmpresa> {
  const r = await rpc<Fila>('conta_grupo_iva', { p_grupo: grupo, p_company: empresaId, p_ejercicio: ejercicio, p_trimestre: trimestre })
  return { estado: String(r.estado) as IvaEmpresa['estado'], repercutido: num(r.repercutido), soportado: num(r.soportado) }
}
