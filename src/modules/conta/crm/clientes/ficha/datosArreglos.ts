// src/modules/conta/crm/clientes/ficha/datosArreglos.ts
//
// CB3 · Hacer un arreglo de un clic: llama a la función de la base y devuelve su frase (lo que hizo), para decirlo en pantalla (regla 8).
import { rpc } from '@/modules/conta/services/bd'
import { argumentosDe, type Arreglo } from '@/modules/conta/crm/clientes/ficha/modeloArreglos'

export async function hacerArreglo(a: Arreglo, empresa: string, partyId: string, mes: string, motivo?: string): Promise<string> {
  const r = await rpc<{ frase?: string } | null>(a.rpc, argumentosDe(a, empresa, partyId, mes, motivo))
  if (!r?.frase) throw new Error('La base no ha dicho qué ha hecho: míralo en la ficha antes de repetirlo.')
  return String(r.frase)
}
