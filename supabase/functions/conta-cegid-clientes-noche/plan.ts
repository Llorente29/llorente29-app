// supabase/functions/conta-cegid-clientes-noche/plan.ts
//
// F3e (12/12) · Lo que se guarda de la lista de clientes de ERP10 leída de noche. Puro: lo prueban las unitarias
// (tests/unit/modules/conta/gestoria/f3eClientesNoche.test.ts).
//   · Cada cliente del listado (clienteCegid) con la empresa, la cuenta y la hora de la lectura.
//   · SIN la columna «conceptos»: los conceptos fijos de cada cliente salen del detalle (GetCustomer), que la lectura de
//     noche no hace; así lo que leyó una persona con «Volver a leer» no se pierde. Un cliente nuevo queda sin ellos (null)
//     hasta la siguiente lectura entera.
//   · Nada se borra: un cliente que ya no sale en la lista se queda como estaba (lo quita la lectura entera, a mano).
//   · Cuántos son nuevos: los códigos que no estaban en la copia de antes.
import { clienteCegid } from '../_shared/diezRec.ts'

type Fila = Record<string, unknown>

export interface PlanClientes { filas: Fila[]; leidos: number; nuevos: number[] }

export function planClientes(paginas: readonly (readonly Fila[])[], antes: ReadonlySet<number>, base: { company_id: string; account_id: string; leido_at: string }): PlanClientes {
  const porCodigo = new Map<number, Fila>()
  for (const filas of paginas) for (const x of filas) {
    const c = clienteCegid(x)
    if (!c) continue
    // Sin «conceptos»: ver arriba.
    porCodigo.set(c.codigo, { ...base, ...c })
  }
  const filas = [...porCodigo.values()].sort((a, b) => Number(a.codigo) - Number(b.codigo))
  return { filas, leidos: filas.length, nuevos: filas.map((f) => Number(f.codigo)).filter((c) => !antes.has(c)) }
}

/** La frase de la lectura, en palabras de calle. */
export function fraseClientes(p: Pick<PlanClientes, 'leidos' | 'nuevos'>): string {
  const n = p.nuevos.length
  return `ERP10: ${p.leidos === 1 ? 'leído 1 cliente' : `leídos ${p.leidos} clientes`}, ${n === 0 ? 'ninguno nuevo' : n === 1 ? '1 nuevo' : `${n} nuevos`}. No se ha escrito nada en ERP10.`
}
