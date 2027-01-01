// supabase/functions/_shared/hacienda/puerta.ts
//
// I01a · 6 · LA PUERTA DE HACIENDA: toda llamada a la AEAT pasa por aquí, y
// por ningún otro sitio.
//
// Tres llamadas (informe I01 paso 1, §1.2 y §1.5; Especificaciones de
// Presentación Directa, Consulta de Declaraciones Presentadas y Validación de
// Impresión, v3.0, y su esquema consultas.xsd; releídos el 01/01/2027):
//   · presentar: Presentación Directa (PresBasicaDos), POST JSON con el
//     fichero del diseño de registro. Correcta: {respuesta:{correcta:{…}}} con
//     CSV, justificante, expediente, urlPdf… Con errores: {respuesta:{errores:
//     […]}}, hasta 100, y NO se graba nada.
//   · consultar: Consulta de declaraciones presentadas (ConsultaExt), POST de
//     formulario con certificado (NIF, ANR, MOD y EJF, obligatorios); XML con
//     hasta 100 <respuestaCorrecta> (csv, justificante, fecha…), o un <error>.
//     Sirve también para «Probar con Hacienda»: lleva certificado y no
//     presenta nada.
//   · pdf: el justificante. El de una presentación, de su urlPdf; el de una
//     declaración presentada fuera, de la URL del CSV (VisualizaSc). Sin
//     certificado (si esa URL lo pide, no se sabe: §1.5 [?]). Si no responde,
//     se dice, y quien llama pide subir el PDF.
//
// Hay dos: la de verdad (HaciendaAeat) y el doble (doble.ts). La de verdad
// NO SE ABRE sola: abrirPuerta solo la da con el entorno puesto a propósito y
// su autorización (el freno de abajo). Sin nada, la puerta está cerrada y
// todo se niega con un mensaje que lo dice. Las pruebas usan siempre el doble.
//
// Núcleo sin Deno: el certificado viaja con llamarConCertificado (mtls.ts),
// que pone tiempo límite y cierra el cliente. Aquí no se escribe nada en el
// registro: ni cabeceras, ni cuerpos, ni el certificado, ni el CSV.

import { llamarConCertificado, type MaterialCertificado, type Opciones as OpcionesMtls } from '../certificados/mtls.ts'
import type { Firmante } from '../certificados/leerP12.ts'

export type Entorno = 'cerrada' | 'doble' | 'pruebas' | 'produccion'

export interface PeticionPresentar {
  modelo: string
  ejercicio: number
  periodo: string
  /** El fichero del diseño de registro, sin saltos de línea ni tabuladores. */
  fichero: string
  /** Solo si se paga con NRC. */
  nrc?: string | null
  firmante: Firmante
}

export interface ErrorHacienda { codigo: string; texto: string }

export type ResultadoPresentar =
  | {
      ok: true
      csv: string
      fecha: string | null
      hora: string | null
      expediente: string | null
      justificante: string | null
      nifPresentador: string | null
      tipoRepresentacion: string | null
      nifDeclarante: string | null
      nrc: string | null
      importe: string | null
      urlPdf: string | null
      avisos: string[]
      advertencias: string[]
    }
  | { ok: false; errores: ErrorHacienda[] }

/** Lo que la consulta exige: de quién (NIF y nombre), qué modelo y de qué ejercicio. El periodo es lo único opcional. */
export interface PeticionConsultar { nif: string; nombre: string; modelo: string; ejercicio: number; periodo?: string }

export interface Presentada {
  ejercicio: string
  modelo: string
  periodo: string
  nif: string
  csv: string
  expediente: string | null
  justificante: string | null
  justificanteAnterior: string | null
  fechaHora: string | null
}

export type ResultadoPdf =
  | { ok: true; pdf: Uint8Array }
  | { ok: false; motivo: 'no_responde' | 'no_es_pdf'; mensaje: string }

export interface Hacienda {
  readonly entorno: Entorno
  presentar(m: MaterialCertificado, p: PeticionPresentar): Promise<ResultadoPresentar>
  consultar(m: MaterialCertificado, p: PeticionConsultar): Promise<Presentada[]>
  /**
   * El PDF de una URL de Hacienda (la urlPdf de una presentación o la del CSV),
   * sin certificado. Si Hacienda no lo da así, se pide subirlo.
   */
  pdf(url: string): Promise<ResultadoPdf>
  /** La URL del PDF de una declaración, a partir de su CSV. */
  urlPdfDeCsv(csv: string): string
}

/** Hacienda ha contestado algo que no se entiende: no se sabe si ha pasado. */
export class RespuestaRara extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'RespuestaRara'
  }
}

/** La puerta está cerrada (o este entorno no está autorizado). */
export class PuertaCerrada extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'PuertaCerrada'
  }
}

// ── Las direcciones (informe I01 paso 1, §1.2, §1.4 y §1.5) ──────────────────
export const DIRECCIONES = {
  pruebas: {
    presentar: 'https://prewww1.aeat.es/wlpl/PFTW-PICW/PresBasicaDos',
    consultar: 'https://prewww1.aeat.es/wlpl/SCEJ-MANT/ConsultaExt',
    pdfCsv: 'https://prewww2.aeat.es/wlpl/inwinvoc/es.aeat.dit.adu.eeca.catalogo.VisualizaSc?COMPLETA=SI&ORIGEN=C&CSV=',
  },
  produccion: {
    presentar: 'https://www1.agenciatributaria.gob.es/wlpl/PFTW-PICW/PresBasicaDos',
    consultar: 'https://www1.agenciatributaria.gob.es/wlpl/SCEJ-MANT/ConsultaExt',
    pdfCsv: 'https://www2.agenciatributaria.gob.es/wlpl/inwinvoc/es.aeat.dit.adu.eeca.catalogo.VisualizaSc?COMPLETA=SI&ORIGEN=C&CSV=',
  },
} as const

// ── Leer lo que contesta Hacienda ───────────────────────────────────────────
const texto = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).filter(Boolean) : texto(v) ? [String(v)] : [])

/** Un objeto JSON con los nombres sin espacios: el ejemplo oficial trae «CodigoSeguroVerificacion » con uno al final. */
const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.trim(), x])) : {}

/** «E00 - Error.  Código de error: E00000000000C Ejemplo…»: el código es el segundo, y detrás va lo que pasa. */
function unError(e: unknown): ErrorHacienda {
  const t = (typeof e === 'string' ? e : JSON.stringify(e)).trim()
  const m = t.match(/c\S+digo de error:\s*([A-Z]\w+)\s*([\s\S]*)$/i)
  return m ? { codigo: m[1], texto: m[2].trim() || t } : { codigo: 'SIN_CODIGO', texto: t }
}

/**
 * La respuesta de PresBasicaDos (§1.3). Correcta si `respuesta.correcta` trae
 * el CSV; con errores si trae `respuesta.errores` y ningún CSV. Cualquier otra
 * cosa es RespuestaRara: no se sabe si se ha grabado, y así se dice.
 */
export function leerPresentacion(cuerpo: string): ResultadoPresentar {
  let json: unknown
  try {
    json = JSON.parse(cuerpo)
  } catch {
    throw new RespuestaRara('Hacienda ha contestado algo que no se entiende. No sabemos si se ha presentado: compruébalo antes de repetir.')
  }
  const respuesta = objeto(objeto(json).respuesta)
  const r = objeto(respuesta.correcta)
  const csv = texto(r.CodigoSeguroVerificacion)
  if (csv) {
    return {
      ok: true, csv,
      fecha: texto(r.Fecha), hora: texto(r.Hora), expediente: texto(r.Expediente), justificante: texto(r.Justificante),
      nifPresentador: texto(r.NIFPresentador), tipoRepresentacion: texto(r.TipoRepresentacion), nifDeclarante: texto(r.NIFDeclarante),
      nrc: texto(r.NRCPago), importe: texto(r.ImporteAIngresar), urlPdf: texto(r.urlPdf),
      avisos: lista(r.avisos), advertencias: lista(r.advertencias),
    }
  }
  const errores = lista(respuesta.errores)
  if (errores.length > 0) return { ok: false, errores: errores.map(unError) }
  throw new RespuestaRara('Hacienda ha contestado sin CSV y sin errores. No sabemos si se ha presentado: compruébalo antes de repetir.')
}

const ENTIDADES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }
const sinEntidades = (v: string) => v.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (todo, d, h, n) =>
  d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENTIDADES[n] ?? todo)

const etiqueta = (xml: string, nombre: string): string | null => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${nombre}>([\\s\\S]*?)</(?:\\w+:)?${nombre}>`))
  return m ? texto(sinEntidades(m[1].replace(/<!\[CDATA\[|\]\]>/g, ''))) : null
}

/**
 * La respuesta de ConsultaExt (consultas.xsd): <servicioConsultasDirectas> con
 * una <respuestaCorrecta> por declaración presentada, o un solo <error>.
 *
 * Una lista vacía quiere decir «no está presentado» y deja presentar, así que
 * solo la da la respuesta entera del servicio, sin error y sin declaraciones.
 * Una página de acceso, una respuesta cortada, una declaración a medias o un
 * <error> son RespuestaRara. El esquema no dice cómo contesta Hacienda cuando
 * no hay ninguna: si lo hace con un <error>, aquí se para y se enseña su texto
 * (se verá en su entorno de pruebas); nunca se da por bueno sin saberlo.
 */
export function leerConsulta(xml: string): Presentada[] {
  const raiz = xml.match(/<(?:\w+:)?servicioConsultasDirectas\b[^>]*?(?:\/>|>([\s\S]*)<\/(?:\w+:)?servicioConsultasDirectas>)/)
  if (!raiz) throw new RespuestaRara('Hacienda ha contestado a la consulta algo que no se entiende.')
  const dentro = raiz[1] ?? ''
  if (/<(?:\w+:)?error\b/.test(dentro)) {
    throw new RespuestaRara(`Hacienda no ha dado la consulta: «${etiqueta(dentro, 'descripcionError') ?? 'sin decir por qué'}».`)
  }
  const bloques = [...dentro.matchAll(/<(?:\w+:)?respuestaCorrecta\b[^>]*>([\s\S]*?)<\/(?:\w+:)?respuestaCorrecta>/g)].map((m) => m[1])
  if (bloques.length === 0 && dentro.trim() !== '') throw new RespuestaRara('Hacienda ha contestado a la consulta algo que no se entiende.')
  return bloques.map((b) => {
    const obligatorio = (nombre: string) => {
      const v = etiqueta(b, nombre)
      if (!v) throw new RespuestaRara('Hacienda ha contestado a la consulta con una declaración incompleta.')
      return v
    }
    return {
      ejercicio: obligatorio('ejercicio'), modelo: obligatorio('modelo'), periodo: obligatorio('periodo'), nif: obligatorio('nif'), csv: obligatorio('csv'),
      expediente: etiqueta(b, 'expediente'),
      justificante: etiqueta(b, 'justificante'),
      justificanteAnterior: etiqueta(b, 'just_anterior'),
      fechaHora: etiqueta(b, 'fechaYHoraPresentacion'),
    }
  })
}

/**
 * Un nombre sacado de un certificado. La librería que los lee entrega el texto
 * UTF-8 letra a letra, sin juntar («PEÃ\u0091A» por «PEÑA»): aquí se junta.
 * Lo que ya está bien (sea «PEÑA» o un nombre sin acentos) se queda igual.
 */
export function nombreLegible(v: string): string {
  if (![...v].every((c) => c.charCodeAt(0) < 256)) return v
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(v, (c) => c.charCodeAt(0)))
  } catch {
    return v
  }
}

/** Lo que se manda a PresBasicaDos (§1.2). El NRC va siempre, vacío si no se paga con él. */
export function cuerpoPresentar(p: PeticionPresentar): Record<string, string> {
  return {
    MODELO: p.modelo, EJERCICIO: String(p.ejercicio), PERIODO: p.periodo, NRC: p.nrc ?? '', IDI: 'ES', F01: p.fichero,
    FIR: 'FirmaBasica', FIRNIF: p.firmante.nif, FIRNOMBRE: nombreLegible(p.firmante.nombre),
  }
}

/** Lo que se manda a ConsultaExt (§2), en su orden. Sin los cuatro obligatorios no se pregunta. */
export function cuerpoConsultar(p: PeticionConsultar): Record<string, string> {
  if (!p.nif.trim() || !p.nombre.trim() || !p.modelo || !p.ejercicio) {
    throw new RespuestaRara('Para preguntar a Hacienda hacen falta el NIF, el nombre, el modelo y el ejercicio.')
  }
  return { NIF: p.nif, ANR: nombreLegible(p.nombre), MOD: p.modelo, EJF: String(p.ejercicio), ...(p.periodo ? { PER: p.periodo } : {}) }
}

/** Un PDF de verdad empieza por «%PDF-». */
export function esPdf(b: Uint8Array): boolean {
  return b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d
}

// ── La de verdad ────────────────────────────────────────────────────────────
export class HaciendaAeat implements Hacienda {
  constructor(readonly entorno: 'pruebas' | 'produccion', private readonly red: OpcionesMtls,
              private readonly pedirSinCertificado: (url: string) => Promise<Response>) {}

  async presentar(m: MaterialCertificado, p: PeticionPresentar): Promise<ResultadoPresentar> {
    if (/[\r\n\t]/.test(p.fichero)) throw new RespuestaRara('El fichero lleva saltos de línea o tabuladores: no se envía.')
    const r = await llamarConCertificado(m, DIRECCIONES[this.entorno].presentar, {
      method: 'POST', headers: { 'Content-Type': 'application/json;charset=UTF-8' }, body: JSON.stringify(cuerpoPresentar(p)),
    }, this.red)
    if (r.status >= 500) throw new RespuestaRara(`Hacienda ha dado un error suyo (${r.status}). No sabemos si se ha presentado: compruébalo antes de repetir.`)
    if (r.status === 401 || r.status === 403) return { ok: false, errores: [{ codigo: `HTTP${r.status}`, texto: 'Hacienda no acepta este certificado para presentar.' }] }
    return leerPresentacion(r.cuerpo)
  }

  async consultar(m: MaterialCertificado, p: PeticionConsultar): Promise<Presentada[]> {
    const r = await llamarConCertificado(m, DIRECCIONES[this.entorno].consultar, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(cuerpoConsultar(p)).toString(),
    }, this.red)
    if (r.status === 401 || r.status === 403) throw new RespuestaRara('Hacienda no acepta este certificado para consultar las declaraciones de este NIF.')
    if (r.status >= 400) throw new RespuestaRara(`Hacienda no ha contestado a la consulta (${r.status}).`)
    return leerConsulta(r.cuerpo)
  }

  async pdf(url: string): Promise<ResultadoPdf> {
    let host = ''
    try { host = new URL(url).hostname } catch { /* no es una URL */ }
    if (!/(^|\.)agenciatributaria\.gob\.es$|(^|\.)aeat\.es$/.test(host)) {
      return { ok: false, motivo: 'no_es_pdf', mensaje: 'La dirección del justificante no es de Hacienda: no se baja.' }
    }
    try {
      const s = await this.pedirSinCertificado(url)
      if (s.status !== 200) return { ok: false, motivo: 'no_responde', mensaje: 'Hacienda no da el justificante desde aquí.' }
      const bytes = new Uint8Array(await s.arrayBuffer())
      return esPdf(bytes) ? { ok: true, pdf: bytes } : { ok: false, motivo: 'no_es_pdf', mensaje: 'Hacienda ha devuelto algo que no es el PDF del justificante.' }
    } catch {
      return { ok: false, motivo: 'no_responde', mensaje: 'Hacienda no da el justificante desde aquí.' }
    }
  }

  urlPdfDeCsv(csv: string): string {
    return DIRECCIONES[this.entorno].pdfCsv + encodeURIComponent(csv)
  }
}

// ── El freno ────────────────────────────────────────────────────────────────
export const CERRADA =
  'Todavía no se presenta desde Sumied: la conexión con Hacienda no está abierta. No se ha enviado nada.'

/**
 * Las condiciones para abrir la puerta, sin red:
 *   · sin entorno (o «cerrada»): cerrada;
 *   · «doble»: el doble, nunca contra la base de producción;
 *   · «pruebas» (prewww): con la autorización de ese día para UNA persona
 *     («pruebas:AAAA-MM-DD:<su usuario>»); para las demás sigue cerrada, que
 *     nadie mande a las pruebas creyendo que presenta. Y solo en laborable de 8:00 a 15:00 de Madrid, el horario del entorno de
 *     pruebas de la AEAT;
 *   · «produccion»: con los modelos que Julio ha autorizado, uno a uno la
 *     primera vez («produccion:111» o «produccion:303,111»).
 * Esto no es la autorización: es su cerrojo. La da Julio, poniendo los dos
 * secretos a mano.
 */
export function comprobarPuerta(a: { entorno: string | undefined; autorizacion: string | undefined; ahora: Date; esProduccion: boolean; usuario: string }): Entorno {
  const entorno = (a.entorno ?? '').trim() || 'cerrada'
  if (entorno === 'cerrada') return 'cerrada'
  if (entorno === 'doble') {
    if (a.esProduccion) throw new PuertaCerrada('El doble de Hacienda no se usa contra la base de producción. No se ha enviado nada.')
    return 'doble'
  }
  if (entorno === 'pruebas') {
    const madrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false, weekday: 'short' })
      .formatToParts(a.ahora).reduce<Record<string, string>>((o, p) => ({ ...o, [p.type]: p.value }), {})
    const dia = `${madrid.year}-${madrid.month}-${madrid.day}`
    const [que, cuando, quien] = (a.autorizacion ?? '').trim().split(':')
    if (que !== 'pruebas' || cuando !== dia || !quien) {
      throw new PuertaCerrada(`El entorno de pruebas de Hacienda no está autorizado para hoy (${dia}). No se ha enviado nada.`)
    }
    if (quien.toLowerCase() !== a.usuario.toLowerCase()) return 'cerrada'
    const hora = Number(madrid.hour) % 24
    if (madrid.weekday === 'Sat' || madrid.weekday === 'Sun' || hora < 8 || hora >= 15) {
      throw new PuertaCerrada('El entorno de pruebas de Hacienda solo se usa en laborable, de 8:00 a 15:00. No se ha enviado nada.')
    }
    return 'pruebas'
  }
  if (entorno === 'produccion') {
    if (modelosAutorizados(a.autorizacion).length === 0) throw new PuertaCerrada('Presentar en Hacienda de verdad no está autorizado. No se ha enviado nada.')
    return 'produccion'
  }
  throw new PuertaCerrada(`«${entorno}» no es un entorno de Hacienda. No se ha enviado nada.`)
}

/** Los modelos que se pueden presentar de verdad: «produccion:303,111» → 303 y 111. Sin decir cuáles, ninguno. */
export function modelosAutorizados(autorizacion: string | undefined): string[] {
  const m = (autorizacion ?? '').trim().match(/^produccion:(\d{3}(?:,\d{3})*)$/)
  return m ? m[1].split(',') : []
}

/** Lo que hace una puerta cerrada: negarse, diciéndolo. */
export class HaciendaCerrada implements Hacienda {
  readonly entorno = 'cerrada' as const
  presentar(): Promise<ResultadoPresentar> { return Promise.reject(new PuertaCerrada(CERRADA)) }
  consultar(): Promise<Presentada[]> { return Promise.reject(new PuertaCerrada(CERRADA)) }
  pdf(): Promise<ResultadoPdf> { return Promise.reject(new PuertaCerrada(CERRADA)) }
  urlPdfDeCsv(): string { return '' }
}
