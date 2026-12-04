// src/modules/conta/erp10/leerLoNuevo.ts
//
// A21e · Lee de ERP10, por la conexión, lo que hace falta para «Traer lo nuevo de ERP10» entre dos días: las subcuentas (los
// nombres de las cuentas y los terceros que falten) y, mes a mes, los asientos y las facturas. Una página cada vez, con la
// misma función que «Traer de ERP10» (conta-erp10-leer, accion traer) y las mismas reglas de páginas que su lector
// (lectorTraer.ts): 200 como mucho y, al pasarse del final, ERP10 vuelve a dar la primera sin avisar. Es poco (un mes o
// dos): no se guarda nada en el navegador. Si una llamada falla, se reintenta dos veces; si sigue, se dice.
// Solo lee: no escribe nada ni en ERP10 ni en Sumied.

import type { ApunteT, FacturaT, Pagina, PedirPagina, QueTraer, SubcuentaT } from '../../../../supabase/functions/_shared/erp10Traer'
import type { PedirAErp10 } from './lectorTraer'
import { mesDeGente } from '@/modules/conta/lib/traer/conexion'

export interface LeidoEntre { subcuentas: SubcuentaT[]; apuntes: ApunteT[]; facturas: FacturaT[] }

/** Los meses (AAAA-MM) entre dos días, los dos incluidos. */
export function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = []
  let a = Number(desde.slice(0, 4)), m = Number(desde.slice(5, 7))
  const ah = Number(hasta.slice(0, 4)), mh = Number(hasta.slice(5, 7))
  while (a < ah || (a === ah && m <= mh)) {
    out.push(`${a}-${String(m).padStart(2, '0')}`)
    m++; if (m > 12) { m = 1; a++ }
  }
  return out
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function conReintentos(pedir: PedirAErp10, p: PedirPagina, reintentosMs: readonly number[]): Promise<Pagina> {
  for (let i = 0; ; i++) {
    try { return await pedir(p) } catch (e) {
      if (i >= reintentosMs.length || (e as { noReintentar?: boolean }).noReintentar) throw e
      await espera(reintentosMs[i])
    }
  }
}

/** Todas las páginas de una parte. */
async function todas(pedir: PedirAErp10, que: QueTraer, ejercicio: string, mes: string | null, reintentosMs: readonly number[],
  avance?: (texto: string) => void): Promise<Pagina['filas']> {
  const filas: Pagina['filas'] = []
  let primera: string | null = null
  for (let pagina = 0; pagina < 5000; pagina++) {
    avance?.(que === 'subcuentas' ? `Leyendo las cuentas de ERP10${pagina ? ` (página ${pagina + 1})` : ''}…`
      : `Leyendo ${que === 'apuntes' ? 'los asientos' : 'las facturas'} de ${mesDeGente(String(mes))} en ERP10${pagina ? ` (página ${pagina + 1})` : ''}…`)
    const p: PedirPagina = { que, ejercicio, mes, pagina }
    const r = await conReintentos(pedir, p, reintentosMs)
    if (pagina > 0 && r.primera !== null && r.primera === primera) break   // ERP10 ha vuelto al principio
    if (pagina === 0) primera = r.primera
    filas.push(...r.filas)
    if (r.ultima || r.filas.length === 0) break
  }
  return filas
}

/** Lo de ERP10 entre dos días (AAAA-MM-DD): subcuentas, y mes a mes, asientos y facturas. */
export async function leerEntre(pedir: PedirAErp10, desde: string, hasta: string, o: { avance?: (texto: string) => void; reintentosMs?: number[] } = {}): Promise<LeidoEntre> {
  const re = o.reintentosMs ?? [2000, 6000]
  const meses = mesesEntre(desde, hasta)
  const subcuentas = await todas(pedir, 'subcuentas', hasta.slice(0, 4), null, re, o.avance) as SubcuentaT[]
  const apuntes: ApunteT[] = [], facturas: FacturaT[] = []
  for (const m of meses) apuntes.push(...await todas(pedir, 'apuntes', m.slice(0, 4), m, re, o.avance) as ApunteT[])
  for (const m of meses) facturas.push(...await todas(pedir, 'facturas', m.slice(0, 4), m, re, o.avance) as FacturaT[])
  return { subcuentas, apuntes, facturas }
}
