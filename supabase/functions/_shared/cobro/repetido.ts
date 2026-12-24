// supabase/functions/_shared/cobro/repetido.ts
//
// EP1 (24/12/2026) · ¿UN CARGO SUELTO DE GOCARDLESS REPITE LA CUOTA DEL MES?
// Desde GC1 (19/12) un cargo suelto se cobra aparte y no para la nota. Caso real
// de enero: un cliente con su cuota y, además, un suelto del mismo importe y con
// el mismo concepto. Se le cobraría dos veces sin que nadie lo viera. Ahora ese
// cliente, y solo él, se para hasta que una persona lo arregle (Julio, 24/12).
//
// Repite si coinciden las DOS cosas:
//   · el importe: el de la nota entera, el de una de sus líneas o el de varias juntas (ya con impuestos);
//   · el concepto: no dice que sea otra cosa. El importe solo no basta: de julio a diciembre hubo nueve
//     sueltos con el importe justo de una cuota y ninguno la repetía (un registro de marca, un modelo 600,
//     la cuota atrasada de octubre…). Lo que se llama igual que algo de la nota sí la repite.
// En la duda (sin concepto o con uno que no se reconoce), para: es peor cobrar dos veces.
//
// Puro. Lo usan los frenos del cargo, el aviso de cargo, lo que se aprueba y la
// pantalla; lo prueba tests/unit/modules/conta/c3/repetido.test.ts.

import { euros } from '../tarifa/precio.ts'

export interface NotaConLineas {
  /** AAAA-MM. */
  mes: string
  importeCent: number
  lineas: readonly { texto: string; importeCent: number | null }[]
  cliente?: string | null
  /** Otros nombres de su cuota (el de su suscripción en GoCardless). */
  conceptos?: readonly string[]
}
export interface SueltoDeGc { importeCent: number; fecha: string | null; concepto?: string | null }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MES_CORTO: Record<string, number> = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, sept: 8, set: 8, setiembre: 8, oct: 9, nov: 10, dic: 11 }
const mesDe = (p: string) => (MESES.includes(p) ? MESES.indexOf(p) : MES_CORTO[p] ?? null)
/** Dice con todas las letras que es otra cosa: un trámite, algo atrasado o un pago a plazos. */
const OTRA_COSA = /^(altas?|bajas?|tramites?|tramitacion|solicitud|registro|marca|certificados?|modelo|renta|renovacion|presentacion|precontrato|contratos?|cambio|recargo|multas?|sancion|suplidos?|tasas?|notaria|licencia|recurso|escrituras?|residencia|constitucion|requerimientos?|inspeccion|finiquitos?|reconstruccion|pendientes?|atrasad[oa]s?|atrasos?|impagad[oa]s?|devuelt[oa]s?|acuerdo|plazos?|aplazad[oa]s?|aplazamiento|fraccionad[oa]s?|fraccionamiento|extras?)$/
const MENUDAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'a', 'al', 'en', 'por', 'para', 'con', 'su', 'sl', 'slu', 'sa'])
/** Más líneas que estas no se combinan entre sí (se miran el total y cada una). */
const MAX_LINEAS = 14

const palabras = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((p) => p.length > 1 && !MENUDAS.has(p))

/** ¿El concepto del suelto puede ser la cuota de este mes? Sí, salvo que diga que es otra cosa. */
export function hablaDeLaCuota(concepto: string | null | undefined, n: Pick<NotaConLineas, 'mes' | 'lineas' | 'cliente' | 'conceptos'>): boolean {
  // Lo que ya está en la nota o en el nombre del cliente no dice que sea otra cosa («Altas y bajas» si es una línea suya, «Registro Inventado, S.L.»).
  const suyas = new Set([...n.lineas.map((l) => l.texto), ...(n.conceptos ?? []), n.cliente ?? ''].flatMap(palabras))
  const ps = palabras(concepto).filter((p) => !suyas.has(p))
  // El cargo de un mes es por los servicios del anterior: nombrar cualquiera de los dos es este cobro. Nombrar otro, aunque también nombre
  // el suyo («gestoría noviembre, a cobrar en enero»), es de otro mes.
  const m = Number(n.mes.slice(5, 7)) - 1
  if (ps.some((p) => { const x = mesDe(p); return x !== null && x !== m && x !== (m + 11) % 12 })) return false
  return !ps.some((p) => OTRA_COSA.test(p)) && !(ps.includes('plan') && ps.includes('pagos'))
}

/** ¿Suman ese importe dos o más de estas líneas? */
function sumanVarias(importes: readonly number[], cent: number): boolean {
  if (importes.length < 2 || importes.length > MAX_LINEAS) return false
  let sumas = new Set([0])
  for (const x of importes) sumas = new Set([...sumas, ...[...sumas].map((s) => s + x)])
  return sumas.has(cent)
}

/** Qué repite el suelto, en palabras («su cuota», ««Autónomos» de su nota»…), o null si nada. */
export function loQueRepite(n: NotaConLineas, s: SueltoDeGc): string | null {
  if (s.importeCent <= 0) return null
  const linea = n.lineas.find((l) => l.importeCent === s.importeCent)
  const que = s.importeCent === n.importeCent ? 'su cuota' : linea ? `«${linea.texto}» de su nota`
    : sumanVarias(n.lineas.flatMap((l) => (l.importeCent === null ? [] : [l.importeCent])), s.importeCent) ? 'varias líneas de su nota juntas' : null
  return que && hablaDeLaCuota(s.concepto, n) ? que : null
}

/** El primer suelto del mes que repite la cuota, con su frase para la pantalla. Null si ninguno. */
export function sueltoRepetido<S extends SueltoDeGc>(n: NotaConLineas, sueltos: readonly S[]): { suelto: S; porque: string } | null {
  for (const s of sueltos) {
    const r = loQueRepite(n, s)
    if (!r) continue
    const dia = s.fecha ? ` el ${s.fecha.slice(8, 10)}/${s.fecha.slice(5, 7)}` : ''
    const concepto = s.concepto?.trim() ? ` («${s.concepto.trim()}»)` : ''
    return { suelto: s, porque: `En GoCardless ya hay un cargo suelto de ${euros(s.importeCent)}${dia}${concepto}, igual que ${r}: se le cobraría dos veces. Cancela en GoCardless el que sobre o deja fuera a este cliente este mes.` }
  }
  return null
}
