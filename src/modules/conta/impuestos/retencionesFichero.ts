// src/modules/conta/impuestos/retencionesFichero.ts
//
// Lo que se decide sin red del fichero oficial del 111 y el 115: qué avisos
// faltan por mirar y cómo se paga, con el plazo y los bancos que haya.

export interface AvisoRetenciones { id: string; resultado: 'ok' | 'warning' | 'error'; titulo: string; aceptado: boolean }

export const avisosSinMirar = <T extends AvisoRetenciones>(l: T[]): T[] => l.filter((c) => c.resultado === 'warning' && !c.aceptado)

export interface PagoRetenciones { domiciliado: boolean; banco: string | null; bancos: { id: string; nombre: string; final: string }[] }

/** Cómo se paga, en palabras, y si aquí se puede domiciliar (en plazo, sin domiciliar todavía y con un banco con IBAN). */
export function formaDePago(p: PagoRetenciones, plazo: { domiciliacion: string | null; presentacion: string | null; hoy: string }, dia: (iso: string) => string): { texto: string; sePuedeDomiciliar: boolean } {
  const hasta = plazo.presentacion ? ` hasta el ${dia(plazo.presentacion)}` : ''
  const enPlazo = !!plazo.domiciliacion && plazo.hoy <= plazo.domiciliacion
  if (p.domiciliado) {
    const b = p.bancos.find((x) => x.id === p.banco)
    if (!b) return { texto: 'Está puesto domiciliado, pero sin un banco con su IBAN: elige el banco o quita la domiciliación.', sePuedeDomiciliar: enPlazo && p.bancos.length > 0 }
    return enPlazo
      ? { texto: `Domiciliado en ${b.nombre} ···· ${b.final}. Súbelo antes del final del ${dia(plazo.domiciliacion!)}.`, sePuedeDomiciliar: false }
      : { texto: `Está domiciliado en ${b.nombre} ···· ${b.final}, y ese plazo ya pasó${plazo.domiciliacion ? ` (era hasta el ${dia(plazo.domiciliacion)})` : ''}: quita la domiciliación y págalo${hasta}.`, sePuedeDomiciliar: false }
  }
  if (!enPlazo) return { texto: `Sin domiciliar: se paga al presentarlo${hasta ? `,${hasta}` : ''}.`, sePuedeDomiciliar: false }
  if (p.bancos.length === 0) return { texto: `Sin domiciliar. Sumied no tiene ningún banco de esta empresa con su IBAN: para domiciliarlo (hasta el ${dia(plazo.domiciliacion!)}), escribe la cuenta en la web de Hacienda al subir el fichero.`, sePuedeDomiciliar: false }
  return { texto: `Sin domiciliar: se paga al presentarlo${hasta ? `,${hasta}` : ''}. Domiciliado se puede hasta el ${dia(plazo.domiciliacion!)}.`, sePuedeDomiciliar: true }
}

/** Lo domiciliado, como se enseña antes de mandarlo: el banco, el final de la cuenta y el día del cargo. */
export function domiciliadoEn(p: PagoRetenciones, presentacion: string | null, dia: (iso: string) => string): string {
  const b = p.bancos.find((x) => x.id === p.banco)
  return b ? `Domiciliado en ${b.nombre}, cuenta ···· ${b.final}${presentacion ? `. Hacienda lo carga el ${dia(presentacion)}` : ''}.` : 'Domiciliado, sin un banco con su IBAN.'
}
