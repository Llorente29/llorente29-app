// supabase/functions/_shared/cobro/conexion.ts
//
// C3 · Con qué se crean cargos en GoCardless, y los tres cerrojos del cobro real. Sacado tal cual de conta-cobro/index.ts (UB1): lo miran conta-cobro
// antes de cargar y conta-cobro-mes antes de aceptar el «Sí».

import type { Entorno } from '../../conta-gocardless-leer/lector.ts'
import { empresaEnLista } from './frenos.ts'

/**
 * C3 · La conexión con la que se crean cargos. En pruebas, la de siempre. En real, tres cosas a la vez: el interruptor de la
 * empresa encendido (lo enciende Julio), su clave de cobro guardada y la empresa en el secreto COBRO_GC_REAL. Si falta
 * alguna, dice cuál.
 */
// deno-lint-ignore no-explicit-any
export async function conexionDeCobro(admin: any, empresa: string): Promise<{ entorno: Entorno; lectura: string; cobro: string } | { porque: string }> {
  const { data: sec, error: e1 } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
  if (e1) throw new Error(`No se ha podido leer la conexión: ${e1.message}`)
  const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
  if (!s?.token) return { porque: 'Esta empresa no tiene conectada su cuenta de GoCardless.' }
  if (s.entorno === 'pruebas') return { entorno: 'pruebas', lectura: s.token, cobro: s.token }
  const { data: sc, error: e2 } = await admin.rpc('conta_gocardless_secreto_cobro', { p_company: empresa })
  if (e2) throw new Error(`No se ha podido leer la clave de cobro: ${e2.message}`)
  const c = (sc as { cobro_real: boolean; token: string | null }[] | null)?.[0]
  if (!c?.cobro_real) return { porque: 'El cobro real de esta empresa está apagado: Sumied no crea cargos en su GoCardless de verdad. Lo enciende Julio en Ajustes › Cobros.' }
  if (!c.token) return { porque: 'Falta la clave de cobro de GoCardless de esta empresa (Ajustes › Cobros): sin ella no se crea ningún cargo.' }
  if (!empresaEnLista(Deno.env.get('COBRO_GC_REAL'), empresa)) return { porque: 'Esta empresa aún no está en la lista del cobro real del servidor (COBRO_GC_REAL, la pone Julio en Supabase): no se crea ningún cargo.' }
  return { entorno: 'real', lectura: s.token, cobro: c.token }
}
