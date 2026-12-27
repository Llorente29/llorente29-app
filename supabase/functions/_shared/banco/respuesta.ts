// supabase/functions/_shared/banco/respuesta.ts
//
// PED1 · Lo que contesta un cliente a «Pedir la factura»: qué adjuntos se leen y qué se dice de ellos. Sin red
// (tests/unit/modules/conta/estimacion/respuestaBanco.test.ts); el mundo lo pone conta-banco-respuestas.

export const MAX_BYTES_ADJUNTO = 20 * 1024 * 1024
/** Los que se leen de un mismo correo; si trae más, se dice y se miran a mano. */
export const MAX_ADJUNTOS = 10
/** Una imagen más pequeña es el logo de una firma, no la foto de una factura. */
const MIN_BYTES_FOTO = 30 * 1024

export interface AdjuntoCorreo { id: string; nombre: string; tipo: string; tamano: number; enLinea: string | null }
export interface Papel { nombre: string; estado: string; texto: string }

const esPdf = (a: AdjuntoCorreo) => a.tipo === 'application/pdf' || /\.pdf$/i.test(a.nombre)
const esFoto = (a: AdjuntoCorreo) => /^image\/(jpe?g|png|webp)$/.test(a.tipo) || /\.(jpe?g|png|webp)$/i.test(a.nombre)

/** Los adjuntos que pueden ser una factura, y los que no se leen, con su porqué. Los logos de la firma no se nombran. */
export function repartirAdjuntos(xs: readonly AdjuntoCorreo[]): { leer: AdjuntoCorreo[]; fuera: Papel[] } {
  const leer: AdjuntoCorreo[] = [], fuera: Papel[] = []
  for (const a of xs) {
    const no = (texto: string) => { fuera.push({ nombre: a.nombre, estado: 'fuera', texto }) }
    if (!esPdf(a) && esFoto(a) && a.tamano < MIN_BYTES_FOTO) continue
    if (!esPdf(a) && !esFoto(a)) no('No es un PDF ni una foto que se pueda leer: ábrelo en el correo.')
    else if (a.tamano > MAX_BYTES_ADJUNTO) no('Pesa más de 20 MB: bájalo del correo.')
    else if (leer.length >= MAX_ADJUNTOS) no(`Solo se leen ${MAX_ADJUNTOS} de cada correo: súbelo a mano.`)
    else leer.push(a)
  }
  return { leer, fuera }
}

/** Una frase con lo que ha pasado con todos. */
export function resumenPapeles(ps: readonly Papel[]): string {
  const n = (f: (p: Papel) => boolean) => ps.filter(f).length
  const facturas = n((p) => p.estado === 'factura'), ya = n((p) => p.estado === 'repetida'), mal = ps.length - facturas - ya
  if (!ps.length) return 'Ha contestado, pero no trae ninguna factura adjunta: lee su correo.'
  const partes = [
    facturas ? `${facturas} ${facturas === 1 ? 'factura ha entrado' : 'facturas han entrado'} en Facturas recibidas` : '',
    ya ? `${ya} ya ${ya === 1 ? 'estaba' : 'estaban'}` : '',
    mal ? `${mal} ${mal === 1 ? 'fichero no se ha podido leer' : 'ficheros no se han podido leer'}: míralo en su correo` : '',
  ].filter(Boolean)
  return `Ha contestado: ${partes.join('; ')}.`
}

/** Un mensaje del hilo de una petición mandada a un correo del propio despacho. `id`: su Message-ID, sin < >. */
export interface DelHilo { id: string; gmailId: string; ts: string; borrador: boolean }

/**
 * Los que son una respuesta y no lo que mandó Sumied. Al escribirse a sí mismo todo sale de la misma dirección, así que se distinguen por su Message-ID y,
 * por si Gmail lo cambió y no se pudo leer, por la hora: lo de menos de un minuto alrededor de un envío nuestro es ese envío.
 */
export function respuestasDelHilo(ms: readonly DelHilo[], nuestros: readonly string[], enviados: readonly string[]): DelHilo[] {
  const suyos = new Set(nuestros)
  const horas = enviados.map((x) => new Date(x).getTime())
  const primero = Math.min(...horas)
  return ms.filter((m) => {
    const t = new Date(m.ts).getTime()
    return !m.borrador && !!m.id && !suyos.has(m.id) && t > primero && !horas.some((h) => Math.abs(t - h) < 60_000)
  })
}

export const nombreDeFichero = (nombre: string): string =>
  (nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '') || 'factura').slice(-80)
