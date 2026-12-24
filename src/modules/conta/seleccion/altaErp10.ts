// src/modules/conta/seleccion/altaErp10.ts
//
// ALT5 (19/12) · «Dar de alta desde ERP10»: lo que la pantalla pide a la edge conta-erp10-alta (ALT3) y cómo se leen sus
// contestaciones (ALT_especificacion.md §5). Solo el administrador del despacho; nada se decide aquí: la modalidad, los
// modelos y el territorio los elige la persona en la vista previa.
import { supabase } from '@/lib/supabase'

export type Modalidad = 'simplificada' | 'normal' | 'modulos'

export interface PropuestaAlta {
  ok: boolean
  frenos: string[]
  avisos: string[]
  ficha: null | { legal_name: string; trade_name: string | null; tax_id: string; poblacion: string | null; provincia: string | null; falta_direccion: boolean }
  perfil: null | { tax_regime_propuesto: Modalidad; puede_elegir_simplificada: boolean; tax_territory: string | null; territorio_a_elegir: boolean; vat_scheme_code?: string | null }
  actividades: { erp10_number: number; description: string; iae_code: string; started_on: string | null; ended_on: string | null; is_main: boolean }[]
  modelos: string[]
  documentos: { emitidas: number; recibidas: number } | null
}

export interface VistaPrevia {
  propuesta: PropuestaAlta
  empresaYa: { nombre: string; company_id?: string } | null
  empresaConEseNif: { nombre: string; company_id: string } | null
  ejercicio: number
}

export interface Traido { leidas?: Record<string, number>; texto?: string; por_ejercicio?: unknown; avisos?: string[] }
export interface ResultadoAlta {
  company_id: string
  frase: string
  avisos: string[]
  traida: Traido | null
  ingresos: Traido | null
  /** COM1 · Compras y otros gastos leídos de ERP10 que no han entrado. */
  no_entran?: number
}

/** Los modelos que se ofrecen: en módulos, el 131 en vez del 130. */
export const modelosQueSeOfrecen = (m: Modalidad | undefined): string[] => ['303', '390', m === 'modulos' ? '131' : '130', '111', '190']

/** Llama a la edge y devuelve su cuerpo; si contesta con error, lanza la frase en palabras que dice la edge (regla 8). */
async function llamar<T>(cuerpo: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-alta', { body: cuerpo })
  if (!error && data && !(data as { error?: string }).error) return data as T
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const c = await ctx.clone().json().catch(() => null) as { error?: string } | null
    if (c?.error) throw new ErrorAlta(c.error, ctx.status, c as Record<string, unknown>)
    throw new ErrorAlta(`La lectura de ERP10 ha contestado ${ctx.status}. Inténtalo otra vez en un momento.`, ctx.status, {})
  }
  const d = (data as { error?: string } | null)?.error
  throw new ErrorAlta(d ?? `No se ha podido hablar con ERP10${error ? ` (${error.message})` : ''}.`, 0, {})
}

export class ErrorAlta extends Error {
  status: number
  cuerpo: Record<string, unknown>
  constructor(texto: string, status: number, cuerpo: Record<string, unknown>) { super(texto); this.status = status; this.cuerpo = cuerpo }
}

export const codigoValido = (t: string) => /^[0-9]{1,8}$/.test(t.trim())

export const verAlta = (despacho: string, codigo: string) =>
  llamar<VistaPrevia & { ok: true }>({ despacho, codigo: codigo.trim().replace(/^0+(?=\d)/, ''), accion: 'ver' })

export interface Eleccion { regimen: Modalidad; modelos: string[]; territorio?: string | null; atarEmpresa?: string | null }
export const darDeAlta = (despacho: string, codigo: string, e: Eleccion) =>
  llamar<ResultadoAlta & { ok: true }>({
    despacho, codigo: codigo.trim().replace(/^0+(?=\d)/, ''), accion: 'dar_de_alta',
    regimen: e.regimen, modelos: e.modelos, ...(e.territorio ? { territorio: e.territorio } : {}), ...(e.atarEmpresa ? { atar_empresa: e.atarEmpresa } : {}),
  })

/** Las líneas de la comprobación por libro: lo que se ha leído de ERP10 en cada libro (sin esconder ninguno, aunque sea 0). */
export function lineasDeComprobacion(r: ResultadoAlta): { libro: string; erp10: number }[] {
  const i = r.ingresos?.leidas ?? {}
  const t = r.traida?.leidas ?? {}
  return [
    { libro: 'Emitidas', erp10: i.emitidas ?? 0 }, { libro: 'Otros ingresos', erp10: i.otros ?? 0 },
    { libro: 'Recibidas', erp10: t.recibidas ?? 0 }, { libro: 'Otros gastos', erp10: t.otros ?? 0 },
  ]
}
