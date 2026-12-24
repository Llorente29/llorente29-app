// supabase/functions/_shared/cobro/repetido.ts
//
// EP1 (24/12/2026) · ¿UN CARGO SUELTO DE GOCARDLESS REPITE LA CUOTA DEL MES?
// Desde GC1 (19/12) un cargo suelto se cobra aparte y no para la nota. Caso real
// de enero: un cliente con su cuota y, además, un suelto del mismo importe y con
// el mismo concepto. Se le cobraría dos veces sin que nadie lo viera. Ahora ese
// cliente, y solo él, se para hasta que una persona lo arregle (Julio, 24/12).
//
// Repite si coinciden las DOS cosas:
//   · el importe: el de la nota entera o el de una de sus líneas (ya con impuestos);
//   · el concepto: habla de la cuota. El importe solo no basta: de julio a diciembre
//     hubo nueve sueltos con el importe justo de una cuota y ninguno la repetía
//     (un registro de marca, un modelo 600, la cuota atrasada de octubre…).
// En la duda (sin concepto, o solo «gestoría»), para: es peor cobrar dos veces.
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
/** Dice con todas las letras que es otra cosa: un trámite o algo atrasado. */
const OTRA_COSA = /^(altas?|bajas?|tramites?|tramitacion|solicitud|registro|certificados?|modelo|renovacion|presentacion|precontrato|contratos?|cambio|recargo|constitucion|pendientes?|atrasad[oa]s?|impagad[oa]s?|devuelt[oa]s?|acuerdo|extra)$/
/** Dice que es la cuota. */
const ES_CUOTA = /^(cuotas?|mensual|mensuales|mensualidad|mensualidades|igualas?)$/
/** Palabras que lleva cualquier cuota: no dicen que sea otra cosa. */
const VOCABULARIO = new Set(['servicio', 'servicios', 'gestoria', 'asesoria', 'asesoramiento', 'contable', 'contables', 'contabilidad', 'fiscal', 'fiscales', 'laboral', 'laborales',
  'autonomo', 'autonomos', 'autonoma', 'sociedad', 'empresa', 'honorarios', 'cobro', 'cargo', 'recibo', 'pago', 'factura', 'tarifa', 'mes'])
const MENUDAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'a', 'al', 'en', 'por', 'para', 'con', 'su', 'sl', 'slu', 'sa'])

const palabras = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((p) => p.length > 1 && !MENUDAS.has(p))

/** ¿El concepto del suelto habla de la cuota de este mes? */
export function hablaDeLaCuota(concepto: string | null | undefined, n: Pick<NotaConLineas, 'mes' | 'lineas' | 'cliente' | 'conceptos'>): boolean {
  const ps = palabras(concepto)
  const m = Number(n.mes.slice(5, 7)) - 1
  // El cargo de un mes es por los servicios del anterior: nombrar cualquiera de los dos es este cobro; nombrar otro mes, no.
  const suyos = [MESES[m], MESES[(m + 11) % 12]]
  const meses = ps.filter((p) => MESES.includes(p))
  if (meses.length && !meses.some((p) => suyos.includes(p))) return false
  // Nombra el suyo y otro: «gestoría noviembre, a cobrar en enero» es la de noviembre.
  if (meses.some((p) => !suyos.includes(p))) return false
  const resto = ps.filter((p) => !MESES.includes(p))
  if (resto.some((p) => OTRA_COSA.test(p))) return false
  if (resto.some((p) => ES_CUOTA.test(p))) return true
  const suyas = new Set([...n.lineas.map((l) => l.texto), ...(n.conceptos ?? []), n.cliente ?? ''].flatMap(palabras))
  return resto.every((p) => VOCABULARIO.has(p) || suyas.has(p))
}

/** Qué repite el suelto: la nota entera, una de sus líneas (con su texto) o nada (null). */
export function loQueRepite(n: NotaConLineas, s: SueltoDeGc): { linea: string | null } | null {
  if (s.importeCent <= 0) return null
  const linea = s.importeCent === n.importeCent ? null : n.lineas.find((l) => l.importeCent === s.importeCent)
  if (linea === undefined) return null
  return hablaDeLaCuota(s.concepto, n) ? { linea: linea?.texto ?? null } : null
}

/** El primer suelto del mes que repite la cuota, con su frase para la pantalla. Null si ninguno. */
export function sueltoRepetido<S extends SueltoDeGc>(n: NotaConLineas, sueltos: readonly S[]): { suelto: S; porque: string } | null {
  for (const s of sueltos) {
    const r = loQueRepite(n, s)
    if (!r) continue
    const dia = s.fecha ? ` el ${s.fecha.slice(8, 10)}/${s.fecha.slice(5, 7)}` : ''
    const concepto = s.concepto?.trim() ? ` («${s.concepto.trim()}»)` : ''
    return { suelto: s, porque: `En GoCardless ya hay un cargo suelto de ${euros(s.importeCent)}${dia}${concepto}, igual que ${r.linea ? `«${r.linea}» de su nota` : 'su cuota'}: se le cobraría dos veces. Cancela en GoCardless el que sobre o deja fuera a este cliente este mes.` }
  }
  return null
}
