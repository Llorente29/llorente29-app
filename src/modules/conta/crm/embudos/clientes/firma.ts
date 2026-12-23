// src/modules/conta/crm/embudos/clientes/firma.ts
//
// EMB7 · Un documento de la ficha que se manda a firmar con un enlace: el mensaje, el paso al que pasa y cómo va. Núcleo puro:
// tests/unit/modules/conta/crm/embudos/firma.test.ts.
import { diaYHora } from '@/lib/fechas'
import type { PasoEmbudo } from '../modelo'
import { porDonde } from './presupuesto'

const DIA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' })
const HORA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
/** «21 de febrero de 2027», en hora de Madrid. */
export const diaLargo = (iso: string) => DIA.format(new Date(iso))
const momento = (iso: string) => `${diaLargo(iso)}, a las ${HORA.format(new Date(iso))}`

/** Uno ya mandado (conta_crm_firmas). */
export interface Firma {
  id: string; archivo_id: string | null; ruta: string; archivo_nombre: string; titulo: string; huella: string; empresa: string
  estado: 'enviado' | 'firmado' | 'anulado'; canales: ('correo' | 'whatsapp')[]; enviado_at: string; caduca_at: string; token: string | null; aperturas: number; abierto_at: string | null
  firmado_at: string | null; nombre: string | null; documento: string | null; cargo: string | null; ip: string | null; navegador: string | null
}

export const urlFirma = (origen: string, token: string) => `${origen.replace(/\/$/, '')}/firmar.html?t=${encodeURIComponent(token)}`

/** «Encargo_Frango_2026.pdf» se propone como «Encargo Frango 2026». */
export const tituloDe = (nombre: string) => nombre.replace(/\.pdf$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 200)

/** Si el embudo tiene un paso «Firmado» más adelante, ahí pasa al firmar; si no, se queda donde está. */
export function pasoAlFirmar(pasos: readonly PasoEmbudo[], ahora: PasoEmbudo): string {
  const p = pasos.find((x) => !x.cierre && x.orden > ahora.orden && /^firmad[oa]s?\b/i.test(x.nombre.trim()))
  return p && !ahora.cierre ? p.id : ''
}

/** La llave de la descarga firmada del almacén: es lo único suyo que se guarda, nunca una dirección entera. */
export function llaveDe(direccion: string): string {
  const t = new URL(direccion, 'https://almacen.invalid').searchParams.get('token')
  if (!t) throw new Error('No se ha podido preparar el documento. Vuelve a intentarlo.')
  return t
}

export function mensajeFirma(x: { titulo: string; empresa: string; url: string; caduca: string }): { asunto: string; texto: string } {
  return {
    asunto: `Para firmar: ${x.titulo}`.slice(0, 200),
    texto: `Hola:\n\nTe mandamos «${x.titulo}» para que lo leas y lo firmes.\n\nSe firma desde el móvil o el ordenador, en este enlace:\n${x.url}\n\nTen a mano tu DNI o NIE. El enlace vale hasta el ${diaLargo(x.caduca)}.\n\nSi quieres cambiar algo o tienes cualquier duda, contesta a este mensaje antes de firmar.\n\nUn saludo,\n${x.empresa}`,
  }
}

const caducada = (f: Pick<Firma, 'estado' | 'caduca_at'>, ahora: Date) => f.estado === 'enviado' && new Date(f.caduca_at) < ahora

export function etiquetaFirma(f: Pick<Firma, 'estado' | 'caduca_at'>, ahora = new Date()): { texto: string; tono: 'ok' | 'duda' | 'gris' | 'falta' } {
  if (f.estado === 'firmado') return { texto: 'Firmado', tono: 'ok' }
  if (f.estado === 'anulado') return { texto: 'Sin valor', tono: 'gris' }
  return caducada(f, ahora) ? { texto: 'Caducado', tono: 'falta' } : { texto: 'Sin firmar', tono: 'duda' }
}
/** Cómo va, en una frase. */
export function comoVaFirma(f: Firma, ahora = new Date()): string {
  if (f.estado === 'firmado') return `Lo firmó ${f.nombre}${f.cargo ? ` (${f.cargo})` : ''} el ${diaYHora(f.firmado_at!)}`
  const enviado = `Enviado por ${porDonde(f.canales)} el ${diaYHora(f.enviado_at)}`
  if (f.estado === 'anulado') return `${enviado}. Ya no vale`
  if (caducada(f, ahora)) return `${enviado}. Caducó el ${diaLargo(f.caduca_at)}: vuelve a mandarlo`
  return `${enviado}. ${f.aperturas ? `Ha abierto el enlace ${f.aperturas === 1 ? 'una vez' : `${f.aperturas} veces`}, la última el ${diaYHora(f.abierto_at!)}` : 'Aún no ha abierto el enlace'}`
}

/** Lo que dice la constancia de firma, fila a fila. */
export function filasConstancia(f: Firma): [string, string][] {
  return [
    ['Documento', f.titulo], ['Archivo', f.archivo_nombre], ['Lo envió', f.empresa], ['Enviado', `${momento(f.enviado_at)}, por ${porDonde(f.canales)}`],
    ['Firmado por', f.nombre ?? ''], ['DNI, NIE o pasaporte', f.documento ?? ''], ...(f.cargo ? [['En calidad de', f.cargo] as [string, string]] : []),
    ['Fecha y hora', `${momento(f.firmado_at!)}, hora de Madrid`], ['Dirección de internet', f.ip || 'No consta'], ['Navegador', f.navegador || 'No consta'],
    ['Huella del documento (SHA-256)', f.huella], ['Referencia de la firma', f.id],
  ]
}
