// supabase/functions/_shared/laboralEnvio/doble.ts
//
// A1 · El doble de un organismo, para las pruebas: contesta lo que se eligió al crear la prueba y no sale a ningún sitio. Nunca atiende un envío de
// verdad (enviar.ts lo elige solo si el envío nació de prueba).

import { type Cartero, type Envio, NoHaSalido, type Respuesta } from './cartero.ts'

export type Escenario = 'aceptado' | 'tarda' | 'rechazado' | 'sin_respuesta' | 'no_sale'

const referencia = (e: Envio) => `PRUEBA-${e.intento}`
const aceptado = (e: Envio): Respuesta => ({ resultado: 'aceptado', texto: 'Aceptado por el organismo de prueba.', referencia: referencia(e) })

export class CarteroDoble implements Cartero {
  private readonly escenario: Escenario
  constructor(escenario: Escenario) { this.escenario = escenario }

  async mandar(e: Envio): Promise<Respuesta> {
    switch (this.escenario) {
      case 'tarda': return { resultado: 'enviado', texto: 'Recogido. La respuesta llegará más tarde.', referencia: referencia(e) }
      case 'rechazado': return { resultado: 'rechazado', texto: 'El organismo de prueba lo rechaza: falta un dato.', referencia: referencia(e) }
      // Estos dos fallan la primera vez; al repetirlo, entra.
      case 'sin_respuesta': if (e.intento === 1) throw new Error('Se ha cortado la conexión de prueba.'); return aceptado(e)
      case 'no_sale': if (e.intento === 1) throw new NoHaSalido('No se ha podido conectar con el organismo de prueba.'); return aceptado(e)
      default: return aceptado(e)
    }
  }

  async consultar(e: Envio): Promise<Respuesta> {
    if (this.escenario === 'sin_respuesta') return { resultado: 'no_consta', texto: 'El organismo de prueba dice que no lo tiene.' }
    return aceptado(e)
  }
}
