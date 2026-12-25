// CRML1 · Las columnas de la lista de un embudo de clientes y su Excel.
import type { CeldaExcel, ListaExcel } from '@/modules/conta/crm/listas/excel'
import type { Columna, ColumnaElegida } from '@/modules/conta/crm/listas/columnas'
import type { TarjetaCliente } from './modelo'

export type ColCliente = 'paso' | 'siguiente' | 'importe' | 'tipo' | 'origen' | 'persona' | 'contactar' | 'telefono' | 'correo' | 'entro' | 'dias'
export const CLAVE_COLUMNAS_CLIENTES = 'sumied.embudos.clientes.columnas'
export const COLUMNAS_CLIENTES: readonly Columna<ColCliente>[] = [
  { clave: 'paso', nombre: 'Paso' }, { clave: 'siguiente', nombre: 'Lo siguiente' }, { clave: 'importe', nombre: 'Importe' }, { clave: 'tipo', nombre: 'Tipo' }, { clave: 'origen', nombre: 'Origen' },
  { clave: 'persona', nombre: 'Lo lleva' }, { clave: 'contactar', nombre: 'Contactar' },
  { clave: 'telefono', nombre: 'Teléfono', apagada: true }, { clave: 'correo', nombre: 'Correo', apagada: true }, { clave: 'entro', nombre: 'Entró', apagada: true }, { clave: 'dias', nombre: 'Días en el paso', apagada: true },
]
/** Las que se guardan cuando la lista es estrecha. */
export const esAncha = (c: ColCliente) => !['paso', 'siguiente', 'importe', 'contactar'].includes(c)

function celdas(t: TarjetaCliente, c: ColCliente, nombreDe: (u: string | null) => string): CeldaExcel[] {
  switch (c) {
    case 'paso': return [t.paso.nombre]
    case 'siguiente': return [t.tarea?.titulo ?? null, t.tarea?.vence ? { fecha: t.tarea.vence } : null]
    case 'importe': return [t.importeCent ? { cent: t.importeCent } : null]
    case 'tipo': return [t.tipo]
    case 'origen': return [t.origen]
    case 'persona': return [t.responsableId ? nombreDe(t.responsableId) : null]
    case 'contactar': return []
    case 'telefono': return []
    case 'correo': return []
    case 'entro': return [{ fecha: t.ficha.creado_at }]
    case 'dias': return [t.dias]
  }
}
const TITULOS: Partial<Record<ColCliente, string[]>> = { siguiente: ['Lo siguiente', 'Para cuándo'], contactar: [], telefono: [], correo: [] }

/** El nombre, el teléfono y el correo van siempre; detrás, las columnas que se ven, en su orden. */
export function excelDeClientes(nombre: string, filas: readonly TarjetaCliente[], visibles: readonly ColumnaElegida<ColCliente>[], nombreDe: (u: string | null) => string): ListaExcel {
  return {
    nombre, columnas: ['Nombre', 'Teléfono', 'Correo', ...visibles.flatMap((c) => TITULOS[c.clave] ?? [c.nombre])],
    filas: filas.map((t) => [t.nombre, t.telefono, t.correo, ...visibles.flatMap((c) => celdas(t, c.clave, nombreDe))]),
  }
}
