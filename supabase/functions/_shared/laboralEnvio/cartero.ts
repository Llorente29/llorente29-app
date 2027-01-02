// supabase/functions/_shared/laboralEnvio/cartero.ts
//
// A1 · Quien habla con un organismo (la Seguridad Social, el SEPE) en nombre de una empresa. Hoy NO HAY NINGUNO: la lista está vacía a propósito, y es
// el segundo cerrojo, además de la puerta de la base (lab_envio_puerta). Cada trámite añadirá el suyo cuando Julio diga que sí.

/** Lo que sale: lo que una persona confirmó, sin tocar. */
export interface Envio { tramite: string; intento: number; contenido: Record<string, unknown>; referencia: string | null }

/** Lo que contesta el organismo. no_consta: dice que no lo tiene. */
export interface Respuesta { resultado: 'enviado' | 'aceptado' | 'rechazado' | 'no_consta'; texto: string; referencia?: string; cuerpo?: Record<string, unknown> }

export interface Cartero {
  mandar(e: Envio): Promise<Respuesta>
  /** ¿En qué ha quedado? No manda nada. */
  consultar(e: Envio): Promise<Respuesta>
}

/** SEGURO que no llegó a salir (sin conexión, sin certificado…). Solo entonces se puede repetir. Cualquier otro error es «no se sabe». */
export class NoHaSalido extends Error {}

/** Los carteros de verdad, por trámite. */
export const CARTEROS: Readonly<Record<string, Cartero>> = {}
