// src/modules/conta/gestoria/f3/completarFicha.ts
//
// F3b-2 · El paso 2 dice, de cada cobro que no entra en lo que se emite, POR QUÉ, con lo que guardó la base al apuntar el mes
// (conta_cobro_emision.motivo, F3b-1: «Le falta la dirección en la ficha.», «Puede ser el mismo cliente que 1204 de Cegid: revisa el
// NIF.»…) y QUÉ puede hacer la persona: «Completar la ficha» (abre la ficha del cliente en sus datos de contacto; al volver, el mes
// se apunta otra vez solo y el cobro se vuelve a mirar), «Es el cliente N» (cuando Sumied duda entre fichas de Cegid) o revisar la
// otra ficha. Puro: lo prueba tests/unit/modules/conta/f3b2/completarFicha.test.ts, con los motivos que hay hoy en producción.
import type { CasoF3 } from './faltaDecidir'

/** Lo que guardó la base de un cobro del mes (conta_cobro_emision). */
export interface EmisionCobro { clave: string; entra: boolean; motivo: string | null; partyId: string | null }
/** La clase de una ficha sin número (conta_clientes_numeracion): los clientes de Cegid que la explican, o la otra ficha. */
export interface ClaseFicha { partyId: string; clase: string; cegid: number[]; otro: number | null }

export type QueFalta = 'nif' | 'direccion' | 'numero' | 'otra_ficha' | 'sin_ficha'
export interface FichaQueFalta {
  /** La ficha del cliente (sin ella no hay nada que abrir). */
  partyId: string | null
  que: QueFalta
  /** Lo que puede hacer la persona, en una frase. */
  queHacer: string
  /** «Es el cliente N»: los clientes de Cegid entre los que duda Sumied (posible el mismo, varios en Cegid). */
  esElCliente: number[]
}

/** Los motivos que son de la ficha del cliente (y no de qué se cobra), con lo que se hace. */
export function queFaltaEnLaFicha(motivo: string | null | undefined, partyId: string | null, clase?: ClaseFicha | null): FichaQueFalta | null {
  const m = String(motivo ?? '')
  if (/Le falta el NIF/i.test(m)) return { partyId, que: 'nif', esElCliente: [], queHacer: 'Pon su NIF en la ficha y vuelve aquí: el cobro se vuelve a mirar solo.' }
  if (/Le falta la dirección/i.test(m)) return { partyId, que: 'direccion', esElCliente: [], queHacer: 'Pon su dirección en la ficha (calle, código postal y población) y vuelve aquí: el cobro se vuelve a mirar solo.' }
  if (/también está en la ficha del cliente/i.test(m)) {
    return { partyId, que: 'otra_ficha', esElCliente: [],
      queHacer: 'Hay dos fichas para el mismo cliente. Abre la ficha, mira cuál es la buena y únelas; después vuelve aquí.' }
  }
  if (/Puede ser el mismo cliente que|Su NIF está en|En Cegid es el|subcuenta ya es de otro|aún no tiene número de cliente/i.test(m)) {
    // Los clientes de Cegid entre los que duda, de su clase (conta_clientes_numeracion); sin ella, ninguno (no se sacan del texto).
    const cegid = clase?.cegid ?? []
    const varios = /Su NIF está en/i.test(m)
    return { partyId, que: 'numero', esElCliente: [...new Set(cegid)],
      queHacer: varios ? 'Su NIF está en varios clientes de Cegid: elige cuál es.'
        : cegid.length ? `Si es el mismo cliente, pulsa «Es el cliente ${cegid[0]}»; si no, corrige el NIF en la ficha.`
        : 'Revisa el NIF en la ficha y vuelve aquí: el cobro se vuelve a mirar solo.' }
  }
  if (/no tiene ficha en Sumied|no tiene su cliente atado a una ficha/i.test(m)) {
    return { partyId, que: 'sin_ficha', esElCliente: [], queHacer: 'Este cobro aún no tiene ficha de cliente: elige el cliente en «Cambiar».' }
  }
  return null
}

/** Una clave de cobro del paso 1, sin sus sufijos de línea («:paga», «:l2», «:reparto»…): la de conta_cobro_emision. */
const claveDelCobro = (k: string) => k.replace(/:(simplificada|paga|suplido|reparto|recargo|l\d+)$/, '')

/**
 * A cada caso del paso 2, el motivo de la base por el que no entra (el del primero de sus cobros que lo tenga) y, si es de la ficha,
 * qué falta y qué se hace. Un caso con algo de su ficha va al grupo «A la ficha le falta un dato», con «Completar la ficha».
 */
export function conLoQueFalta(casos: readonly CasoF3[], emision: ReadonlyMap<string, EmisionCobro>, clases: ReadonlyMap<string, ClaseFicha> = new Map()): CasoF3[] {
  return casos.map((c) => {
    const e = c.cobros.map((x) => emision.get(claveDelCobro(x.clave))).find((x) => x && !x.entra && x.motivo) ?? null
    if (!e) return c
    const ficha = queFaltaEnLaFicha(e.motivo, e.partyId, e.partyId ? clases.get(e.partyId) ?? null : null)
    return { ...c, motivo: e.motivo, ficha, grupo: ficha && ficha.que !== 'sin_ficha' && ficha.partyId ? 'dato' : c.grupo }
  })
}

/** ¿Hace falta leer las clases de las fichas sin número? Solo si algún motivo es de la numeración (es una lectura de toda la empresa). */
export const hacenFaltaClases = (emision: ReadonlyMap<string, EmisionCobro>) =>
  [...emision.values()].some((e) => !e.entra && /Puede ser el mismo cliente que|Su NIF está en|En Cegid es el/i.test(e.motivo ?? ''))

/** El concepto dice SUPLIDO: Sumied propone que es un suplido recibido (decisión 9) y la persona lo confirma. */
export const pareceSuplido = (c: { concepto: string; quien: string }) => /\bSUPLIDO/i.test(`${c.concepto} ${c.quien}`)

/**
 * La primera frase de un texto largo (para «ver más»): hasta el primer punto, dos puntos o punto y coma seguido de espacio y de una
 * mayúscula, fuera de unas comillas «…» y después de 20 letras. null si no hay ninguna.
 */
export function primeraFrase(t: string): string | null {
  for (const m of t.matchAll(/[.:;]\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/g)) {
    const i = m.index ?? 0
    const antes = t.slice(0, i + 1)
    if (i < 20 || (antes.match(/«/g) ?? []).length !== (antes.match(/»/g) ?? []).length) continue
    return antes.trim()
  }
  return null
}
