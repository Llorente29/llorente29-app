// src/modules/conta/services/empresasInactivasService.ts
//
// A01b · Las empresas inactivas se ven (Julio, 05/12 22:15, con SIHANA LAEL SL recién importada: «¿y dónde puedo
// verlo?»). Una empresa traída con «Importación empresa» entra INACTIVA: sale en el selector de empresa («Inactivas»),
// en Clientes del despacho y en Importación empresa, se abre para mirarla (sin cambiar nada) y se activa desde allí.
// Activar (conta_activar_empresa) deja quién y cuándo. Una inactiva no entra en nada que se facture.

import { CONTA, rutaConta } from '@/config/navegacion'
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { aResumen } from '@/modules/conta/services/empresaService'

export type EstadoImportada = 'inactiva' | 'activa' | 'importando' | 'fallida' | 'sin_empresa'

export interface EmpresaImportada {
  companyId: string | null
  codigo: number
  nombre: string
  nif: string | null
  aplicacion: string
  importadaEl: string
  estado: EstadoImportada
  texto: string | null
  activadaEl: string | null
  activadaPor: string | null
  /** IMP4 · Sus libros se trajeron a una empresa que ya estaba en el despacho: no se ofrece «Eliminar» desde aquí. */
  existente?: boolean
}

type Registro = { codigo: number; company_id: string | null; nombre: string; nif: string | null; aplicacion: string; estado: string; texto: string | null; creado_en: string; existente?: boolean | null }
type Empresa = { id: string; is_active: boolean | null; legal_name?: string | null }
type Activacion = { company_id: string; activada_en: string; activada_por_nombre: string | null }

/** «05/12», en la hora de Madrid. */
export function diaMes(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'numeric', timeZone: 'Europe/Madrid' })
    .formatToParts(d).map((x) => [x.type, x.value]))
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}`
}

/**
 * Una fila por empresa importada (la última vez que se intentó cada código de ERP10), con su estado de hoy: inactiva o
 * activa (la empresa manda), importándose, o fallida. Primero las inactivas; dentro, las más recientes.
 */
export function unirImportadas(registros: Registro[], empresas: Empresa[], activaciones: Activacion[]): EmpresaImportada[] {
  const porId = new Map(empresas.map((e) => [e.id, e]))
  const activada = new Map<string, Activacion>()
  for (const a of activaciones) {
    const ya = activada.get(a.company_id)
    if (!ya || ya.activada_en < a.activada_en) activada.set(a.company_id, a)
  }
  const ultimo = new Map<number, Registro>()
  for (const r of registros) {
    const ya = ultimo.get(r.codigo)
    // Un intento bueno pesa más que uno fallido; entre iguales, el último.
    const mejor = !ya || (ya.estado === 'fallida' && r.estado !== 'fallida') || (ya.estado === r.estado && ya.creado_en < r.creado_en)
    if (mejor) ultimo.set(r.codigo, r)
  }
  const orden: Record<EstadoImportada, number> = { inactiva: 0, importando: 1, fallida: 2, activa: 3, sin_empresa: 4 }
  return [...ultimo.values()].map((r) => {
    const e = r.company_id ? porId.get(r.company_id) : undefined
    const estado: EstadoImportada = r.estado === 'importando' ? 'importando' : r.estado === 'fallida' ? 'fallida'
      : !e ? 'sin_empresa' : (e.is_active ?? true) ? 'activa' : 'inactiva'
    const a = r.company_id ? activada.get(r.company_id) : undefined
    return {
      companyId: e ? r.company_id : null, codigo: r.codigo, nombre: r.nombre, nif: r.nif, aplicacion: r.aplicacion, importadaEl: r.creado_en,
      estado, texto: r.texto, activadaEl: a?.activada_en ?? null, activadaPor: a?.activada_por_nombre ?? null,
      // IMP4 · Si alguna importación de este código fue a una empresa que ya estaba, esa empresa no es de la importación.
      existente: registros.some((x) => x.codigo === r.codigo && x.company_id === r.company_id && x.existente === true),
    }
  }).sort((x, y) => orden[x.estado] - orden[y.estado] || (x.importadaEl < y.importadaEl ? 1 : -1))
}

/** Cómo está, en palabras: «Inactiva», «Activa · activada el 05/12 por Julio»… */
export function textoEstado(e: EmpresaImportada): string {
  switch (e.estado) {
    case 'inactiva': return 'Inactiva'
    case 'activa': return e.activadaEl ? `Activa · activada el ${diaMes(e.activadaEl)}${e.activadaPor ? ` por ${e.activadaPor}` : ''}` : 'Activa'
    case 'importando': return 'Importándose'
    case 'fallida': return e.texto ? `No se importó: ${e.texto}` : 'No se importó'
    default: return 'Ya no está'
  }
}

/** La franja de una empresa inactiva: «Empresa inactiva · importada de ERP10 el 05/12». */
export function fraseInactiva(importadaEl: string | null | undefined): string {
  return importadaEl ? `Empresa inactiva · importada de ERP10 el ${diaMes(importadaEl)}` : 'Empresa inactiva'
}

/** A02 · «Eliminar» lo hace «Eliminar empresa» (#997): lleva a esa ventana con la empresa ya elegida. */
export function rutaEliminar(companyId: string): string {
  return `${rutaConta(CONTA.rutas.eliminarEmpresa)}?empresa=${companyId}`
}

export async function leerEmpresasImportadas(accountId: string): Promise<EmpresaImportada[]> {
  const leer = (columnas: string) => tabla('conta_erp10_empresa_importada').select(columnas)
    .eq('account_id', accountId).order('creado_en', { ascending: false }).limit(2000)
  let { data: regs, error } = await leer('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en, existente')
  // IMP4 · En una base sin la 1619 (sin la columna «existente»), se lee como antes: solo falta no ofrecer «Eliminar» ahí.
  if (error && /existente/.test(error.message)) ({ data: regs, error } = await leer('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en'))
  if (error) throw new Error(`No se han podido leer las empresas importadas: ${error.message}`)
  const registros = (regs ?? []) as Registro[]
  const ids = [...new Set(registros.map((r) => r.company_id).filter((x): x is string => !!x))]
  if (!ids.length) return unirImportadas(registros, [], [])
  const [emp, act] = await Promise.all([
    tabla('company').select('id, is_active').eq('account_id', accountId).in('id', ids),
    tabla('conta_empresa_activada').select('company_id, activada_en, activada_por_nombre').eq('account_id', accountId).in('company_id', ids),
  ])
  if (emp.error) throw new Error(`No se han podido leer las empresas importadas: ${emp.error.message}`)
  // Sin la tabla de activaciones (la tanda aún sin aplicar), se ve igual: solo falta «activada el … por …».
  return unirImportadas(registros, (emp.data ?? []) as Empresa[], act.error ? [] : ((act.data ?? []) as Activacion[]))
}

/** Las inactivas de la cuenta, para el selector de empresa, con el día en que se importaron (si vienen de ERP10). */
export async function listarInactivas(accountId: string): Promise<EmpresaResumen[]> {
  const { data, error } = await tabla('company')
    .select('id, legal_name, trade_name, tax_id, setup_completed_at, setup_step, fiscal_street')
    .eq('account_id', accountId).eq('is_active', false).order('legal_name', { ascending: true }).limit(2000)
  if (error) throw new Error(`No se han podido leer las empresas inactivas: ${error.message}`)
  const filas = (data ?? []) as Record<string, unknown>[]
  if (!filas.length) return []
  const { data: regs } = await tabla('conta_erp10_empresa_importada').select('company_id, creado_en, estado')
    .eq('account_id', accountId).in('company_id', filas.map((f) => String(f.id)))
  const cuando = new Map<string, string>()
  for (const r of (regs ?? []) as { company_id: string; creado_en: string; estado: string }[]) {
    if (r.estado !== 'fallida' && (!cuando.has(r.company_id) || cuando.get(r.company_id)! < r.creado_en)) cuando.set(r.company_id, r.creado_en)
  }
  return filas.map((f) => ({ ...aResumen(f), inactiva: true, importadaEl: cuando.get(String(f.id)) ?? null }))
}

/** Activa la empresa (después de confirmarlo en pantalla). La frase de la base llega sin el nombre de la función. */
export async function activarEmpresa(companyId: string): Promise<{ nombre: string; ya: boolean }> {
  try {
    const r = await rpc<{ nombre: string; ya: boolean }>('conta_activar_empresa', { p_company: companyId })
    return { nombre: r?.nombre ?? '', ya: !!r?.ya }
  } catch (e) {
    throw new Error(String(e instanceof Error ? e.message : e).replace(/^conta_activar_empresa: /, ''), { cause: e })
  }
}
