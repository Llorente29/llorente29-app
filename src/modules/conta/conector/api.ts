// src/modules/conta/conector/api.ts
//
// IAN1 · Lo que las pantallas de la conexión con la IA piden a la función conta-conector (raíz, con la sesión de la persona):
// el apartado de Administración › Configuración y la página del permiso (conector.html). La función comprueba quién es.
import { supabase } from '@/lib/supabase'

export interface Conexion { id: string; ia: string; mia: boolean; persona: string; creado_at: string; ultimo_uso_at: string | null }
export interface EstadoConexion { activo: boolean; es_admin: boolean; tope: number; conexiones: Conexion[] }
export interface PermisoPedido { ia: string; despacho: { id: string; nombre: string }; porque_no: string | null }

async function pedir<T>(cuerpo: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sumied no está conectado.')
  const { data, error } = await supabase.functions.invoke('conta-conector', { body: cuerpo })
  if (error) {
    let texto = 'Sumied no ha podido contestar. Vuelve a probar en un minuto.'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.texto) texto = j.texto } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  return data as T
}

export const leerEstado = async (cuenta: string) => (await pedir<{ estado: EstadoConexion }>({ accion: 'estado', cuenta })).estado
export const encender = async (cuenta: string, activo: boolean) => (await pedir<{ cortadas: number }>({ accion: 'encender', cuenta, activo })).cortadas
export const cortar = (cuenta: string, permiso: string) => pedir<{ ok: true }>({ accion: 'cortar', cuenta, permiso })
export const verPermiso = (cliente: string, vuelta: string) => pedir<PermisoPedido>({ accion: 'ver', cliente, vuelta })
export const permitir = async (cuenta: string, cliente: string, vuelta: string, reto: string) =>
  (await pedir<{ codigo: string }>({ accion: 'permitir', cuenta, cliente, vuelta, reto })).codigo

/** La dirección que la persona pega en su IA: la del Sumied que tiene delante. Fuera de sumied.com (pruebas), la de siempre. */
export function direccionDelConector(host: string): string {
  return `https://${/(^|\.)sumied\.com$/.test(host) ? host : 'app.sumied.com'}/mcp`
}

/** Lo que se dice al encender o apagar (regla 8: con contenido). */
export function textoAlCambiar(activo: boolean, cortadas: number): string {
  if (activo) return 'Encendida. Cada persona del despacho puede conectar ya su IA.'
  if (!cortadas) return 'Apagada. No había ninguna IA conectada.'
  return `Apagada. ${cortadas === 1 ? 'Se ha cortado 1 conexión' : `Se han cortado ${cortadas} conexiones`}.`
}
