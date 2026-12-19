// src/modules/conta/crm/clientes/ficha/v4/useCuentaAvisos.ts
//
// Ficha v4 · Las cuentas de «Necesita atención» (el bloque cuenta todos; la insignia de la cabecera, solo los urgentes), con
// la misma lectura de FD9 que pinta ZonaAvisos (React Query la comparte: no hay una llamada más).
import { useAvisosFicha } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { repartir } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'

/** Cuántos avisos vivos hay y cuántos son urgentes (rojos), contando los de los módulos. null mientras se leen. */
export function useCuentaAvisos(cuenta: string, partyId: string, otros: { tono: 'rojo' | 'ambar' }[]): { total: number; urgentes: number } | null {
  const q = useAvisosFicha(cuenta, partyId)
  if (q.isLoading || q.isError) return null   // con error, la tarjeta sale y ZonaAvisos lo dice
  const { arriba, mas } = repartir(q.data?.avisos ?? [])
  const vivos = [...arriba, ...mas]
  return { total: vivos.length + otros.length, urgentes: vivos.filter((a) => a.tono === 'rojo').length + otros.filter((o) => o.tono === 'rojo').length }
}
