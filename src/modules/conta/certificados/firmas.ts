// src/modules/conta/certificados/firmas.ts
//
// DEH1 · Lo que la pestaña «DEHú» pide a la base y a la función conta-dehu (20261224T2350_4ujgub_deh1_dehu).
import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'
import { diasHasta } from './modelo'
import { nifLlano } from './lista'

export type EstadoFirma = 'sin_pedir' | 'pedida' | 'firmada' | 'retirada'
export interface FilaDehu {
  party_id: string; cliente: string; nif: string | null; estado: EstadoFirma; pedida_el: string | null; firmada_el: string | null; retirada_el: string | null
  correcta_at: string | null; fallo: string | null; certificado_hasta: string | null
}
export interface Conexion { lista: boolean; entorno?: 'pruebas' | 'real'; pendientes?: number; error?: string }

export const FIRMA: Record<EstadoFirma, { nombre: string; tono: 'neutro' | 'duda' | 'seguro' | 'falta' }> = {
  sin_pedir: { nombre: 'Sin pedir', tono: 'neutro' }, pedida: { nombre: 'Pedida', tono: 'duda' }, firmada: { nombre: 'Firmada', tono: 'seguro' }, retirada: { nombre: 'Retirada', tono: 'falta' },
}

/** Con qué puede firmar: hace falta un certificado suyo en vigor. */
export function conQueFirma(f: FilaDehu, ahora: Date = new Date()): 'si' | 'caducado' | 'no_consta' {
  return !f.certificado_hasta ? 'no_consta' : diasHasta(f.certificado_hasta, ahora) < 0 ? 'caducado' : 'si'
}
export const VISTAS = { todos: 'Todos', falta: 'Falta firmar', firmada: 'Firmadas', problema: 'Con problema' } as const
export type VistaDehu = keyof typeof VISTAS
export const enVista = (f: FilaDehu, v: VistaDehu): boolean => v === 'todos' || (v === 'falta' ? f.estado !== 'firmada' : v === 'firmada' ? f.estado === 'firmada' : f.estado === 'firmada' && (!!f.fallo || !f.nif))

export function filtrar(filas: readonly FilaDehu[], vista: VistaDehu, buscar: string): FilaDehu[] {
  const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const b = llano(buscar.trim()), n = nifLlano(buscar)
  return filas.filter((f) => enVista(f, vista) && (!b || llano(f.cliente).includes(b) || (!!n && nifLlano(f.nif).includes(n))))
}

/** De 1.000 en 1.000, el tope de la API. */
export async function leerDehu(cuenta: string): Promise<FilaDehu[]> {
  const fuera: FilaDehu[] = []
  const base = supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => { range: (de: number, a: number) => PromiseLike<{ data: FilaDehu[] | null; error: { message: string } | null }> } }
  for (;;) {
    const { data, error } = await base.rpc('conta_cyn_dehu_lista', { p_cuenta: cuenta }).range(fuera.length, fuera.length + 999)
    if (error || !data) throw new Error(`No se ha podido leer quién ha firmado: ${error?.message ?? 'sin datos'}`)
    fuera.push(...data)
    if (data.length < 1000) return fuera
  }
}
export const marcar = (cuenta: string, clientes: string[], estado: EstadoFirma, fecha: string) =>
  rpc<number>('conta_cyn_dehu_marcar', { p_cuenta: cuenta, p_clientes: clientes, p_estado: estado, p_fecha: estado === 'sin_pedir' ? null : fecha })
export const puede = (cuenta: string) => rpc<boolean>('conta_cyn_dehu_puede', { p_cuenta: cuenta })
export const encender = (cuenta: string, activa: boolean) => rpc<boolean>('conta_cyn_dehu_encender', { p_cuenta: cuenta, p_activa: activa })

export async function conexion(cuenta: string, probar: string | null = null): Promise<Conexion> {
  const { data, error } = await supabase!.functions.invoke('conta-dehu', { body: { cuenta, probar } })
  if (error) {
    const cuerpo = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
    throw new Error(cuerpo?.error ?? 'No se ha podido saber cómo está la conexión con la DEHú.')
  }
  return data as Conexion
}
