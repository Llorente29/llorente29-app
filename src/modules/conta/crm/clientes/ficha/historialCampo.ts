// FD2 · Historial de un dato de «Datos» («Ver cambios»). Solo LEE lo que ya se apunta al escribir, sin tocar la base:
//  · lo fiscal (nombre, NIF, teléfono, correo, dirección) está en conta_cliente_dato_cambio (quién, cuándo, de qué a qué, desde dónde);
//  · los campos del sector están en las notas «sistema» del cliente (conta_crm_cliente_nota): «Cambió «X»: antes → después.»,
//    sin autor con nombre ni origen (A COMPROBAR del documento: hoy solo guardan el momento).
import { mensaje, tabla } from '@/modules/conta/services/bd'
import type { EdicionDato } from '@/modules/conta/crm/clientes/ficha/modeloDatos'

export interface CambioDato { id: string; cuando: string; quien: string | null; desde: string | null; antes: string | null; despues: string | null }

/** Los códigos de conta_cliente_dato_cambio.campo que toca cada fila editable. null = esta fila no tiene historial propio. */
export function camposHistorialFiscal(e: EdicionDato | null): string[] | null {
  if (!e) return null
  if (e.tipo === 'fiscal') return [e.campo]
  if (e.tipo === 'direccion') return ['calle', 'cp', 'ciudad', 'provincia']
  return null
}

/** «Cambió «IVA»: General → Simplificado.» → antes y después. Si la frase no encaja, devuelve el texto entero como «despues». */
export function partirNota(texto: string): { antes: string | null; despues: string | null } {
  const m = /^Cambió «[^»]*»: (.*) → (.*)\.$/s.exec(texto.trim())
  return m ? { antes: m[1], despues: m[2] } : { antes: null, despues: texto.trim() }
}

export async function leerCambios(cuenta: string, partyId: string, fila: { nombre: string; edicion: EdicionDato | null }): Promise<CambioDato[]> {
  const fiscales = camposHistorialFiscal(fila.edicion)
  if (fiscales) {
    const r = await tabla('conta_cliente_dato_cambio').select('id, campo, valor_antes, valor_nuevo, fuente, hecho_por_nombre, hecho_at')
      .eq('account_id', cuenta).eq('party_id', partyId).in('campo', fiscales).order('hecho_at', { ascending: false }).limit(20)
    if (r.error) throw new Error(mensaje('No se ha podido leer el historial', r.error))
    return ((r.data ?? []) as { id: string; valor_antes: string | null; valor_nuevo: string | null; fuente: string; hecho_por_nombre: string; hecho_at: string }[])
      .map((x) => ({ id: x.id, cuando: x.hecho_at, quien: x.hecho_por_nombre || null, desde: x.fuente || null, antes: x.valor_antes, despues: x.valor_nuevo }))
  }
  if (fila.edicion?.tipo !== 'campo') return []
  const r = await tabla('conta_crm_cliente_nota').select('id, texto, creado_at')
    .eq('account_id', cuenta).eq('party_id', partyId).eq('tipo', 'sistema').like('texto', `Cambió «${fila.nombre}»%`).order('creado_at', { ascending: false }).limit(20)
  if (r.error) throw new Error(mensaje('No se ha podido leer el historial', r.error))
  return ((r.data ?? []) as { id: string; texto: string; creado_at: string }[]).map((x) => ({ id: x.id, cuando: x.creado_at, quien: null, desde: null, ...partirNota(x.texto) }))
}
