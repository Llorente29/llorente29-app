// src/modules/conta/gestoria/r22/lineasCegid.ts
//
// A02 · Las líneas de la factura como las escribe la propia empresa en su Cegid (Julio, 01/12: noviembre y diciembre de la
// autónoma salen EXACTAMENTE como factura ella el resto de 2026: conceptos, series, retención y descripciones; los cambios de
// criterio se proponen para 2027). Puro: no lee nada. Para QBO no se usa (sigue lineas.ts, con su mes y su agrupado).
//
// Cómo se nombra cada línea, sin mes (decisión 3):
//   · La gestión laboral (su concepto de laboral, el 0002 en el Cegid de la autónoma): el texto de una línea de laboral de
//     ESE cliente en sus facturas de 2026 («GESTION LABORAL <TRABAJADOR>», como lo escribe ella), la del trabajador del
//     cobro. Se casa por las palabras del nombre (sin tildes): gana la que comparte más palabras, con dos como mínimo (o
//     todas, si el nombre del cobro tiene una sola), y si empatan dos textos distintos no se elige. Si no casa ninguna: el
//     texto del cobro en mayúsculas («GESTION LABORAL <NOMBRE DEL COBRO>») y a «Para mirar».
//   · Lo demás: de los textos de ese concepto de ESE cliente en 2026, el que comparte palabras con el texto del cobro
//     («Servicios de facturacion Mensual» → «Servicio de Facturacion»; «Vigilancia … Nieves» → «VIGILANCIA DE
//     NOTIFICACIONES NIEVES»); si ninguno, el texto más usado de ese concepto en todas sus facturas de 2026 («Asesoria
//     Emprendimiento», «VIGILANCIA DE NOTIFICACIONES»): un mismo concepto se usa a veces para otra cosa (el 0023 también
//     para un certificado digital), y la última línea del cliente no basta. Si sale distinto de su última línea de ese
//     concepto, a «Para mirar». Sin nada de 2026, el título del concepto en Cegid; sin título, el texto del cobro sin el
//     cliente, y a «Para mirar».
//   · Los espacios dobles de Cegid se quedan en uno; las mayúsculas y las palabras, como ella.
//   · Cada línea, la suya: la laboral no se agrupa (en su Cegid cada trabajador es una línea con su texto).
//   · «Corregir» › «El servicio o el mes» y «Añadir un texto» siguen valiendo: el concepto corregido se nombra igual, y el
//     texto añadido sale detrás («… · <texto>»).
// Lo prueba tests/unit/modules/conta/a02/lineasCegid.test.ts.

import type { FilaArmada, LineaFactura } from './lineas'
import { conceptoDe, textoSinCliente, trabajadorDe } from './lineas'

/** Una factura de Cegid, con sus líneas como las lee conta-cegid-leer (conta_cegid_factura.lineas). */
export interface FacturaCegidConLineas {
  serie: string
  cliente: number | null
  codigo?: number
  /** AAAAMMDD */
  fecha: number | null
  lineas?: readonly Record<string, unknown>[] | null
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '')
/** Un texto de Cegid, con los espacios dobles en uno. */
export const textoCegid = (t: string) => t.replace(/\s+/g, ' ').trim()
const PALABRAS_VACIAS = new Set(['GESTION', 'LABORAL', 'DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'E', 'SERVICIO', 'SERVICIOS', 'MENSUAL', 'MENSUALES', 'SL', 'SA', 'SLU'])
/** Las palabras de un nombre, en mayúsculas y sin tildes ni puntos (las de dos letras o más). */
export function palabras(t: string): string[] {
  return sinTildes(t).toUpperCase().replace(/[^A-Z0-9Ñ ]/g, ' ').split(/\s+/).filter((p) => p.length >= 2 && !PALABRAS_VACIAS.has(p))
}

interface LineaCegid { cliente: number; concepto: string; titulo: string; orden: number }

/** Las líneas de Cegid de 2026 con texto, de la más nueva a la más antigua. */
function lineasDe2026(facturas: readonly FacturaCegidConLineas[]): LineaCegid[] {
  const r: LineaCegid[] = []
  for (const f of facturas) {
    if (f.cliente == null || f.fecha == null || Math.floor(f.fecha / 10000) !== 2026) continue
    for (const l of f.lineas ?? []) {
      const concepto = String(l.codigoConcepto ?? '').trim(), titulo = textoCegid(String(l.tituloConcepto ?? ''))
      if (!concepto || !titulo) continue
      r.push({ cliente: f.cliente, concepto, titulo, orden: f.fecha * 100000 + (f.codigo ?? 0) * 10 + Number(l.linea ?? 0) / 1000 })
    }
  }
  return r.sort((a, b) => b.orden - a.orden)
}

export interface Textos2026 {
  /** «cliente|concepto» → los textos de ese cliente y concepto, del más nuevo al más antiguo (sin repetir). */
  delCliente: Map<string, string[]>
  /** concepto → su texto más usado en 2026 (a igualdad, el más nuevo). */
  masUsado: Map<string, string>
}
/** Los textos de 2026 de la empresa en su Cegid, para nombrar las líneas como ella. */
export function textosDe2026(facturas: readonly FacturaCegidConLineas[]): Textos2026 {
  const delCliente = new Map<string, string[]>()
  const cuenta = new Map<string, Map<string, { n: number; orden: number }>>()
  for (const l of lineasDe2026(facturas)) {
    const k = `${l.cliente}|${l.concepto}`
    const xs = delCliente.get(k) ?? []
    if (!xs.includes(l.titulo)) xs.push(l.titulo)
    delCliente.set(k, xs)
    const m = cuenta.get(l.concepto) ?? new Map<string, { n: number; orden: number }>()
    const x = m.get(l.titulo) ?? { n: 0, orden: l.orden }
    m.set(l.titulo, { n: x.n + 1, orden: Math.max(x.orden, l.orden) })
    cuenta.set(l.concepto, m)
  }
  const masUsado = new Map<string, string>()
  for (const [c, m] of cuenta) masUsado.set(c, [...m].sort((a, b) => b[1].n - a[1].n || b[1].orden - a[1].orden)[0][0])
  return { delCliente, masUsado }
}

/**
 * De unos textos, el mismo que `texto` o, si no, el que comparte más palabras con él (al menos `minimo`); con un empate entre
 * distintos, null.
 */
function elQueCasa(texto: string, textos: readonly string[], minimo: number): string | null {
  // El mismo texto (sin tildes, mayúsculas ni espacios de más) gana siempre.
  const igual = (x: string) => sinTildes(textoCegid(x)).toUpperCase()
  const mismo = textos.find((t) => igual(t) === igual(texto))
  if (mismo) return mismo
  const del = new Set(palabras(texto))
  let mejor: string | null = null, puntos = 0, empate = false
  for (const t of textos) {
    const p = [...new Set(palabras(t))].filter((x) => del.has(x)).length
    if (p > puntos) { mejor = t; puntos = p; empate = false } else if (p === puntos && p > 0 && t !== mejor) empate = true
  }
  return puntos >= Math.max(1, minimo) && !empate ? mejor : null
}

/**
 * El texto de una línea de laboral de ese cliente que es la del trabajador del cobro, o null. Gana el que comparte más
 * palabras del nombre: dos como mínimo (todas, si el nombre tiene una sola); con un empate entre textos distintos, null.
 */
export function laboralDelCliente(nombreDelCobro: string, textos: readonly string[]): string | null {
  const n = new Set(palabras(nombreDelCobro)).size
  return n ? elQueCasa(nombreDelCobro, textos, Math.min(2, n)) : null
}

export interface ComoSuCegid {
  /** El concepto de su gestión laboral (el 0002 en el Cegid de la autónoma). */
  laboral: string
  /** El código de Cegid del cliente de la factura. */
  cliente: number
  textos: Textos2026
  /** Los títulos de los conceptos en su Cegid (conta_cegid_concepto), por código. */
  titulos: ReadonlyMap<string, string | null>
  /** El orden de los conceptos en sus facturas (la asesoría primero); lo demás detrás, en el orden en que vino. */
  orden?: readonly string[]
}

/** Las filas de una factura, una por línea, con el texto que pone ella en su Cegid y sin mes. */
export function filasComoSuCegid(ls: readonly LineaFactura[], c: ComoSuCegid, nombreCliente: string | null): FilaArmada[] {
  const filas: (FilaArmada & { peso: number })[] = []
  const orden = c.orden ?? []
  for (const l of ls) {
    const concepto = conceptoDe(l)
    const suyos = c.textos.delCliente.get(`${c.cliente}|${concepto}`) ?? []
    const avisos: FilaArmada['avisos'] = []
    let nombre: string
    if (concepto === c.laboral) {
      const trabajador = trabajadorDe(l.texto)
      const casa = laboralDelCliente(trabajador, suyos)
      if (casa) nombre = casa
      else {
        const base = textoCegid(c.titulos.get(concepto) ?? 'GESTION LABORAL')
        nombre = textoCegid(`${base} ${trabajador.toUpperCase()}`)
        avisos.push({ clave: l.clave, tipo: 'sin_servicio', texto: `Gestión laboral sin un texto igual en sus facturas de este año: sale «${nombre}». Míralo.` })
      }
    } else {
      const titulo = elQueCasa(l.texto, suyos, 1) ?? c.textos.masUsado.get(concepto) ?? textoCegid(c.titulos.get(concepto) ?? '')
      if (titulo) {
        nombre = titulo
        if (suyos.length && suyos[0] !== titulo) avisos.push({ clave: l.clave, tipo: 'sin_servicio', texto: `En su última factura de este año, esta línea decía «${suyos[0]}»; sale «${titulo}». Míralo.` })
      } else {
        nombre = textoSinCliente(l.texto, nombreCliente)
        avisos.push({ clave: l.clave, tipo: 'sin_servicio', texto: `Texto sin servicio conocido: el concepto ${concepto} no tiene título en Cegid. Sale «${nombre}».` })
      }
    }
    const texto = l.correccion?.texto?.trim() || null
    const i = orden.indexOf(concepto)
    filas.push({ fila: { tipo: 'linea', nombre, mes: texto, explicacion: null, cantidad: 1, precioCent: l.baseCent, importeCent: l.baseCent }, claves: [l.clave], avisos, peso: i < 0 ? orden.length : i })
  }
  // El orden de sus facturas (estable: a igual concepto, en el orden en que vino).
  const ordenadas: FilaArmada[] = filas.map((f, k) => ({ f, k })).sort((a, b) => a.f.peso - b.f.peso || a.k - b.k).map(({ f }) => ({ fila: f.fila, claves: f.claves, avisos: f.avisos }))
  // Dos líneas con el mismo texto: las dos se quedan (también en su Cegid) y a «Para mirar», como en QBO.
  const vistas = new Set<string>()
  for (const f of ordenadas) {
    if (f.fila.tipo !== 'linea') continue
    const k = `${f.fila.nombre}|${f.fila.mes ?? ''}`
    if (vistas.has(k)) f.avisos.push({ clave: f.claves[0], tipo: 'iguales', texto: `Dos líneas iguales: «${f.fila.nombre}». Mira su texto de GoCardless al lado.` })
    else vistas.add(k)
  }
  return ordenadas
}
