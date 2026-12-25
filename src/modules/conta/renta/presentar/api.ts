// src/modules/conta/renta/presentar/api.ts
//
// REN24 (25/12) · Sacar el fichero de las rentas aprobadas y presentarlas en Hacienda (función conta-renta-hacienda; base 20261226T0010_c47bxi_ren24_lista_para_presentar.sql).
import { rpc } from '@/modules/conta/services/bd'
import { leerFamilia } from '@/modules/conta/renta/mesa/api'
import { leerFiscales, pedir } from '@/modules/conta/renta/fiscales/api'
import { preparar } from '@/modules/conta/renta/prerenta/api'
import type { CandidatoPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import type { Visto } from '@/modules/conta/renta/visto/modelo'
import { revisar, type Envio, type Presentada, type Revisada } from './lista'

export interface Aprobada { candidato: CandidatoPrerenta; nombre: string; visto: Visto }
export const leerEnvios = (cuenta: string, ejercicio: number) => rpc<Envio[] | null>('conta_renta_envios', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])

/** Vuelve a calcular cada aprobada y saca su fichero, de tres en tres. Lo que falle en una sale en la suya. */
export async function revisarTodas(cuenta: string, ejercicio: number, l: readonly Aprobada[], conHacienda: boolean, alAvanzar: (r: Revisada) => void, sigue: () => boolean): Promise<void> {
  const envios = new Map((await leerEnvios(cuenta, ejercicio)).map((e) => [e.declaracion_id, e])), cola = [...l]
  await Promise.all([0, 1, 2].map(async () => {
    while (cola.length && sigue()) {
      const { candidato, nombre, visto } = cola.shift()!, id = visto.declaracion_id
      try {
        const hecha = await preparar(cuenta, ejercicio, candidato, conHacienda)
        const [familia, fiscales] = await Promise.all([leerFamilia(cuenta, id), leerFiscales(cuenta, ejercicio, id)])
        alAvanzar(revisar({ nombre, ejercicio, visto, hecha, familia, fiscales, envio: envios.get(id) }))
      } catch (x) { alAvanzar({ declaracion: id, nombre, resultado: visto.resultado_cents, xml: null, faltan: [x instanceof Error ? x.message : String(x)], antes: null, pendiente: false }) }
    }
  }))
}

/** Presenta una. No lanza: si se corta, no se sabe, y la próxima vez el servidor pregunta antes a Hacienda. */
export async function presentarUna(r: Revisada): Promise<Presentada> {
  const de = { declaracion: r.declaracion, nombre: r.nombre }
  try { return { ...de, ...await pedir<Pick<Presentada, 'estado' | 'mensaje'>>({ presentar: r.declaracion, xml: r.xml }) } } catch (x) { return { ...de, estado: 'sin_saber', mensaje: x instanceof Error ? x.message : String(x) } }
}
