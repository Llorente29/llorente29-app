// FD16 · Lee y guarda la disposición de la ficha. Tabla conta_crm_ficha_disposicion y función
// conta_crm_ficha_disposicion_guardar, comprobadas en supabase/migrations/20261218T2100_fd16_ficha_disposicion.sql (regla 40).
// Siempre con la cuenta (regla 9). Lo de cada persona (plegar) no va a base: se queda en su navegador.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerDatos } from '@/modules/conta/crm/clientes/campos/api'
import { aFilas, tipoDeDatos, type Entrada, type FilaDisposicion, type PlegadoPersona } from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'

export async function leerDisposicion(cuenta: string): Promise<FilaDisposicion[]> {
  const r = await tabla('conta_crm_ficha_disposicion').select('tipo_cliente, seccion, visible, plegada, orden').eq('account_id', cuenta).limit(2000)
  if (r.error) throw new Error(`No se ha podido leer cómo tiene el despacho la ficha: ${r.error.message}`)
  return (r.data ?? []) as FilaDisposicion[]
}

/** El tipo de este cliente (dato «tipo_cliente» de su ficha), ya como clave; '' si no tiene o no se conoce. */
export async function leerTipoDelCliente(cuenta: string, party: string): Promise<string> {
  const d = await leerDatos(cuenta, party)
  return tipoDeDatos(d.datos?.tipo_cliente)
}

/** Guarda la disposición de un tipo (sustituye la anterior); lista vacía = volver a lo de serie. Devuelve cuántas guardó. */
export const guardarDisposicion = (cuenta: string, tipo: string, entradas: readonly Entrada[]): Promise<number> =>
  rpc<number>('conta_crm_ficha_disposicion_guardar', { p_cuenta: cuenta, p_tipo: tipo, p_filas: aFilas(entradas) })
export const restablecerDisposicion = (cuenta: string, tipo: string): Promise<number> =>
  rpc<number>('conta_crm_ficha_disposicion_guardar', { p_cuenta: cuenta, p_tipo: tipo, p_filas: [] })

// Plegado de cada persona: ADAPTADOR en localStorage (clave por cuenta y persona), como «Ver como» (FD4).
const clave = (cuenta: string, persona: string) => `crm.ficha.plegadas.${cuenta}.${persona}`
export function leerPlegadoPersona(cuenta: string, persona: string): PlegadoPersona {
  try {
    const v = JSON.parse(window.localStorage.getItem(clave(cuenta, persona)) ?? '{}') as unknown
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === 'boolean')) as PlegadoPersona
  } catch { return {} }
}
export function guardarPlegadoPersona(cuenta: string, persona: string, p: PlegadoPersona): void {
  try { window.localStorage.setItem(clave(cuenta, persona), JSON.stringify(p)) } catch { /* sin almacenamiento: vale para esta visita */ }
}
