// src/modules/conta/bancos/directo/bancoDirecto.ts
//
// CNX1 · CONECTAR EL BANCO SIN AYUDA. Lo que no es pantalla: la conexión de la
// empresa (bank_aggregator_connection, sin nada secreto), las llamadas a
// conta-banco-conectar y los textos de cada estado. Cada empresa contrata su
// cuenta en open-banking.io, que es quien habla con el banco, y sube aquí el
// fichero que le da su web. Pruebas: tests/unit/modules/conta/bancos/directo.test.ts.

import { supabase } from '@/lib/supabase'
import { tabla } from '@/modules/conta/services/bd'

export const WEB_OBI = 'https://open-banking.io'

export interface ConexionDirecta { banco: string; encendida: boolean; leida: string | null; error: string | null; conectadaPor: string | null }
export interface CuentaDelBanco { id: string; tipo: 'cuenta' | 'tarjeta'; banco: string; titular: string | null; iban: string | null; ultimos4: string; va: string | null }
export type Salida<T = Record<string, unknown>> = ({ ok: true; texto?: string } & T) | { ok: false; texto: string; demo?: boolean }

/** La conexión de la empresa con open-banking.io, o null si nunca la ha tenido. */
export async function leerConexionDirecta(companyId: string): Promise<ConexionDirecta | null> {
  const { data, error } = await tabla('bank_aggregator_connection').select('*').eq('company_id', companyId).eq('provider', 'open-banking-io').maybeSingle()
  if (error) throw new Error(`No se ha podido leer la conexión con el banco: ${error.message}`)
  const f = data as unknown as Record<string, unknown> | null
  const s = (x: unknown) => (typeof x === 'string' && x ? x : null)
  return f ? { banco: s(f.bank_name) ?? 'el banco', encendida: f.enabled === true, leida: s(f.last_run_at), error: s(f.last_error), conectadaPor: s(f.conectada_por_nombre) } : null
}

/** Llama a conta-banco-conectar. Nunca lanza: si falla, su `texto` dice por qué y qué hacer. */
export async function bancoDirecto<T = Record<string, unknown>>(accion: 'probar' | 'conectar' | 'leer' | 'quitar', cuerpo: Record<string, unknown>): Promise<Salida<T>> {
  if (!supabase) return { ok: false, texto: 'Sin conexión con la base.' }
  const { data, error } = await supabase.functions.invoke('conta-banco-conectar', { body: { accion, ...cuerpo } })
  if (!error && data && typeof data === 'object' && 'ok' in data) return data as Salida<T>
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const c = await ctx.clone().json().catch(() => null) as { texto?: string } | null
    if (c && typeof c.texto === 'string') return { ok: false, texto: c.texto }
    if (ctx.status === 404) return { ok: false, texto: 'Conectar el banco aún no está publicado aquí.' }
  }
  return { ok: false, texto: 'No se ha podido hablar con el servidor. Vuelve a intentarlo en un momento.' }
}

export interface LineaDirecta { nivel: 'nada' | 'ok' | 'error'; texto: string; conectada: boolean }

export function lineaDirecta(c: ConexionDirecta | null, cuando: (iso: string) => string): LineaDirecta {
  if (!c?.encendida) return { nivel: 'nada', conectada: false, texto: 'Conecta tu banco y sus movimientos entran solos cada noche, sin subir extractos.' }
  const ultima = c.leida ? ` Última lectura, ${cuando(c.leida)}.` : ''
  if (c.error) return { nivel: 'error', conectada: true, texto: `${c.banco} · la última lectura no ha ido bien: ${c.error}` }
  return { nivel: 'ok', conectada: true, texto: `${c.banco} · se lee solo cada noche.${ultima || ' Aún no se ha leído.'}` }
}

/** Cómo se llama una cuenta del banco al enseñarla: «CaixaBank ···1234». */
export const nombreDeCuenta = (c: Pick<CuentaDelBanco, 'banco' | 'ultimos4' | 'tipo'>) => `${c.tipo === 'tarjeta' ? 'Tarjeta ' : ''}${c.banco}${c.ultimos4 ? ` ···${c.ultimos4}` : ''}`

/** Qué se dice de cada cuenta antes de conectar. */
export function destinoDeCuenta(c: CuentaDelBanco): { texto: string; alta: boolean } {
  if (c.va) return { texto: `Va con «${c.va}».`, alta: false }
  if (c.tipo === 'tarjeta') return { texto: 'Tarjeta: aún no está enlazada con ninguna de esta empresa. No se lee.', alta: false }
  return c.iban ? { texto: 'No está dada de alta en esta empresa. Si no es suya, déjala así: no se lee.', alta: true } : { texto: 'El banco no da su IBAN. No se lee.', alta: false }
}

/** El primer día que se puede pedir: los bancos dejan leer unos tres meses. */
export function primerDiaPosible(hoy: string): string {
  return new Date(Date.parse(`${hoy}T00:00:00Z`) - 88 * 86_400_000).toISOString().slice(0, 10)
}
