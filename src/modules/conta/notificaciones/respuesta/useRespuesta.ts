// src/modules/conta/notificaciones/respuesta/useRespuesta.ts
//
// NOT5 · La lectura de la carta, su expediente y su borrador. La usan varios pasos con la misma clave: se pide una vez. Mientras Sumied trabaja, se relee sola.
import { useQuery } from '@tanstack/react-query'
import type { Notificacion } from '../modelo'
import { leerRespuesta } from './api'
import { trabajando } from './modelo'

export const claveDe = (id: string) => ['cyn-respuesta', id]
export const useRespuesta = (n: Notificacion) => useQuery({ queryKey: claveDe(n.id), queryFn: () => leerRespuesta(n.id), refetchInterval: (x) => (trabajando(x.state.data) ? 6000 : false) })
