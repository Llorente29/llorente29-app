// src/modules/conta/inicio/modulos/despacho/datos.ts
//
// D5 · Lo que lee el Inicio de Despacho: SOLO LEE, y lo mismo que sus pantallas, con sus mismas funciones.
//   · Gestoría: «Clientes y cuotas» (leerClientes + modeloClientes de la G04) y «El mes de un vistazo» (leerLoDelMes +
//     entradaDelMes + mesDeUnVistazo de la X35), del mes de hoy y de la empresa activa.
//   · Asesoría: «Clientes del despacho» (conta_despacho_trimestre, el trimestre que se está presentando).

import { leerClientes } from '@/modules/conta/gestoria/g04/datos'
import { modeloClientes, type Empresa } from '@/modules/conta/gestoria/g04/modelo'
import { entradaDelMes, leerLoDelMes } from '@/modules/conta/gestoria/x35/datos'
import { mesDeUnVistazo } from '@/modules/conta/gestoria/x35/modelo'
import { leerTrimestre } from '@/modules/conta/services/despachoService'
import { trimestreDe, type TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import { vistaGestoria, type VistaGestoria } from './vista'

/** Lo de la gestoría, del mes de hoy. Lo que no se pueda leer del mes (Cegid, el banco) lo dice en `faltan`, y sigue. */
export async function leerGestoria(accountId: string, empresas: readonly Empresa[], empresa: Empresa, hoy: string): Promise<VistaGestoria> {
  const mes = hoy.slice(0, 7)
  const [d, delMes] = await Promise.all([
    leerClientes(accountId),
    leerLoDelMes(accountId, empresa.id, mes).then((l) => ({ l, error: null as string | null }), (e: unknown) => ({ l: null, error: e instanceof Error ? e.message : String(e) })),
  ])
  const mc = modeloClientes(d, empresas, [empresa.id], hoy)
  const m = mesDeUnVistazo(entradaDelMes(mes, hoy, empresa, delMes.l, mc.cifras).entrada)
  const v = vistaGestoria(m, mc.tareas)
  const fallos = [...(delMes.l?.fallos ?? []).map((f) => `No se ha podido leer ${f}.`), ...(delMes.error ? [`No se han podido leer los cobros del mes: ${delMes.error}`] : [])]
  return { ...v, faltan: [...fallos, ...v.faltan] }
}

/** Lo de la asesoría: el trimestre que se está presentando (el que abre «Clientes del despacho»). */
export function leerAsesoria(accountId: string, hoy: string): Promise<TrimestreDespacho> {
  const t = trimestreDe(hoy)
  return leerTrimestre(accountId, t.ejercicio, t.periodo)
}
