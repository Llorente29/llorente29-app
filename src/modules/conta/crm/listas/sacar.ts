// CRML1 · Saca una lista a Excel y devuelve la frase que se enseña (regla 8: qué ha salido y en qué fichero).
import type { ListaExcel } from './excel'

export async function sacarAExcel(l: ListaExcel, uno: string, varios: string): Promise<string> {
  const { bajarExcel } = await import('./excel')
  const fichero = bajarExcel(l)
  return `${l.filas.length.toLocaleString('es-ES', { useGrouping: 'always' })} ${l.filas.length === 1 ? uno : varios} en «${fichero}», en tus descargas.`
}
