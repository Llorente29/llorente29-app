// src/modules/conta/gestoria/f3/lecturas.ts
//
// F3e (12/12) · Las lecturas de «Facturar el mes», cada una por su lado y dicha en palabras de calle. Puro: lo prueban las
// unitarias (tests/unit/modules/conta/gestoria/f3eLecturas.test.ts).
//   · «Volver a leer» lee GoCardless y ERP10 cada uno por su lado: si uno falla, el otro sigue, y la frase dice los dos
//     («GoCardless: no se ha podido leer · ERP10: leído ahora, 3 clientes nuevos · Banco y tarjeta: …»).
//   · El vigía de los clientes de ERP10: leídos hace más de 36 horas, sale un aviso en el paso 1. Solo avisa; no esconde
//     nada (regla 7).
//   · El caso «sin código de cliente» del paso 2, con la fecha de la lista de ERP10 que se miró.

export type Lectura =
  | { que: 'gocardless' | 'erp10'; bien: true; nuevos?: number }
  | { que: 'gocardless' | 'erp10'; bien: false; porque: string }
  | { que: 'banco'; at: string | null }

const NOMBRE = { gocardless: 'GoCardless', erp10: 'ERP10' } as const
const diaMes = (iso: string) => { const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}` }
const horaMin = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
const mismoDia = (a: string, b: Date) => diaMes(a) === diaMes(b.toISOString())

/** Una lectura, en una frase corta. */
export function fraseLectura(l: Lectura, ahora: Date = new Date()): string {
  if (l.que === 'banco') {
    if (!l.at) return 'Banco y tarjeta: aún no se han cruzado'
    return `Banco y tarjeta: cruzados ${mismoDia(l.at, ahora) ? 'hoy' : `el ${diaMes(l.at)}`} a las ${horaMin(l.at)} (se leen solos cada hora)`
  }
  if (!l.bien) return `${NOMBRE[l.que]}: no se ha podido leer (${l.porque}). Pulsa «Volver a leer» para reintentar`
  if (l.que === 'erp10' && l.nuevos != null) return `ERP10: leído ahora, ${l.nuevos === 0 ? 'ningún cliente nuevo' : l.nuevos === 1 ? '1 cliente nuevo' : `${l.nuevos} clientes nuevos`}`
  return `${NOMBRE[l.que]}: leído ahora`
}

/** Todas, separadas por « · ». El tono: «mal» si alguna no se ha podido leer. */
export function fraseLecturas(ls: readonly Lectura[], ahora: Date = new Date()): { estado: 'bien' | 'mal'; frase: string } {
  const mal = ls.some((l) => l.que !== 'banco' && !l.bien)
  return { estado: mal ? 'mal' : 'bien', frase: ls.map((l) => fraseLectura(l, ahora)).join(' · ') }
}

export const HORAS_VIGIA_ERP10 = 36

/** El aviso del paso 1 si los clientes de ERP10 llevan más de 36 h sin leerse (o nunca se han leído); si no, null. */
export function avisoErp10(leidoAt: string | null, ahora: Date = new Date()): string | null {
  if (!leidoAt) return 'Los clientes de ERP10 aún no se han leído'
  const horas = (ahora.getTime() - new Date(leidoAt).getTime()) / 3_600_000
  if (!(horas > HORAS_VIGIA_ERP10)) return null
  const dias = Math.floor(horas / 24)
  return `Clientes de ERP10 leídos hace ${dias === 1 ? '1 día' : `${dias} días`} (el ${diaMes(leidoAt)})`
}

/**
 * El caso «sin código de cliente» del paso 2: la ficha no está en la lista de ERP10 que se leyó. Sin «430» ni «NIF»: qué
 * pasa y qué hacer. Lo que sí se dice es cuándo se leyó esa lista, porque es lo que explica el caso casi siempre.
 */
export function fraseSinCodigo(leidoAt: string | null, despacho?: string | null): string {
  const cuando = leidoAt ? ` leída el ${diaMes(leidoAt)}` : ''
  // F3b-2 · A quién se pide: el despacho de la cuenta (como el pie del envío), no un nombre escrito a mano.
  return `Este cliente no está en la lista de ERP10${cuando}. Si ya existe en ERP10, pulsa «Volver a leer ERP10» en el paso 1; si no, pide a ${despacho?.trim() || 'la gestoría'} que lo cree.`
}
