// src/modules/conta/crm/tareas/espejo.ts
//
// ESPJ · Qué se dice de la copia de una tarea con Bitrix24. Sin base ni pantalla: se prueba solo.
export interface Espejo { encendido: boolean; ultimo_ok_at: string | null; error: string | null; apagado_general: boolean; url: string | null; puedo: boolean }

export function fraseDelEspejo(e: Espejo, fecha: (iso: string) => string): { bien: boolean; texto: string } {
  const ultima = e.ultimo_ok_at ? ` La última copia buena fue ${fecha(e.ultimo_ok_at)}.` : ''
  if (!e.encendido) return { bien: false, texto: `La copia con Bitrix24 está parada: lo que se escribe aquí no llega allí, ni al revés.${ultima}` }
  if (e.apagado_general) return { bien: false, texto: `No se copia: «Actualizar Bitrix24» está apagado en la conexión.${ultima}` }
  if (e.error) return { bien: false, texto: `No se está copiando bien con Bitrix24. ${e.error.replace(/\.*$/, '.')} Se vuelve a intentar solo.${ultima}` }
  if (!e.ultimo_ok_at) return { bien: true, texto: 'Esta tarea se está creando en Bitrix24. Tarda un minuto o dos.' }
  return { bien: true, texto: `Igual en Bitrix24. Se copia cada minuto en los dos sentidos; la última vez, ${fecha(e.ultimo_ok_at)}.` }
}

/** BTAR · Toda tarea nueva nace en los dos sitios: lo que le falta a esta para estar también en Bitrix24. */
export type PorQueNoVa = 'va' | 'sin_responsable' | 'responsable_sin_bitrix' | 'solo_sumied'
export interface EspejoPendiente { porque: PorQueNoVa; puedo: boolean }
export const fraseDeLoQueFalta = (p: PorQueNoVa): string => ({
  va: 'También va a Bitrix24. Tarda un minuto o dos.',
  sin_responsable: 'Irá también a Bitrix24 cuando tenga responsable.',
  responsable_sin_bitrix: 'No está en Bitrix24: quien la lleva no tiene usuario activo allí. Irá cuando la lleve alguien que sí.',
  solo_sumied: 'Solo en Sumied: no se crea en Bitrix24.',
}[p])
