// src/modules/conta/services/dbLote.ts
//
// QF2a · El cliente de la base del navegador, con la forma que piden las lecturas compartidas con el servidor
// (_shared/factura/loteQbo/leer.ts): sus mismas consultas, y los errores técnicos en palabras normales (lib/errorBase).

import { supabase } from '@/lib/supabase'
import { hayBase } from '@/modules/conta/services/bd'
import { textoParaPantalla } from '@/modules/conta/lib/errorBase'
import type { Db } from '../../../../supabase/functions/_shared/factura/loteQbo/leer'

export function dbDeLaPantalla(): Db {
  hayBase()
  const c = supabase as unknown as { from: Db['from']; rpc: Db['rpc'] }
  return { from: (t) => c.from(t), rpc: (n, a) => c.rpc(n, a), texto: (prefijo, e, reserva) => textoParaPantalla(prefijo, e, reserva) }
}
