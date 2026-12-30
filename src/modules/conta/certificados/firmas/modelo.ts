// src/modules/conta/certificados/firmas/modelo.ts
//
// FIR1 · El texto con el que se pide a cada cliente que autorice al despacho en la DEHú, y en qué punto está cada uno. Lo que pide el
// formulario sale de la guía de la DEHú para Grandes Destinatarios: cada titular firma una vez con su certificado. Sumied no envía el texto.
import type { FilaDehu } from '../firmas'
import { diasHasta, fecha } from '../modelo'

export interface Receptor { nombre: string; nif: string; contacto: string }
export type Quien = 'cliente' | 'despacho'
export interface Peticion { party_id: string; quien: Quien; texto: string; preparada_at: string; revisada_at: string | null }
export interface CertificadoVivo { party_id: string; caduca_el: string; donde: 'cliente' | 'despacho' | 'custodio' | 'no_se' }

/** A partir de cuántos días sin firmar conviene insistir. Ordena, no esconde. */
export const DIAS_INSISTIR = 15

/** Si el despacho custodia un certificado suyo en vigor, puede firmar él, con permiso del cliente. Si no, firma el cliente. */
export const quienFirma = (certificados: readonly CertificadoVivo[], ahora: Date): Quien =>
  certificados.some((c) => (c.donde === 'despacho' || c.donde === 'custodio') && diasHasta(c.caduca_el, ahora) >= 0) ? 'despacho' : 'cliente'

export function redactar(f: Pick<FilaDehu, 'cliente' | 'nif' | 'certificado_hasta'>, quien: Quien, r: Receptor, ahora: Date): string {
  const inicio = [
    `Hola, ${f.cliente}:`,
    `Hacienda y otros organismos mandan sus notificaciones a un buzón oficial de internet, la DEHú. Si una no se abre en diez días naturales, se da por rechazada y el trámite sigue adelante. Para que no se pase ninguna, queremos mirar cada día si tienes algo pendiente.`,
    `Para eso tienes que autorizar una sola vez a ${r.nombre} (NIF ${r.nif}). Nosotros solo miraremos la lista de lo pendiente: de qué organismo es, el asunto y la fecha. Con esto no abriremos ninguna: eso lo hablaremos aparte cuando llegue.`,
  ]
  const fin = [`Puedes retirar la autorización cuando quieras. Si tienes dudas, pregunta a ${r.contacto}.`, 'Un saludo.']
  if (quien === 'despacho') {
    return [...inicio,
      `Ya custodiamos tu certificado digital${f.nif ? ` (NIF ${f.nif})` : ''}, así que podemos firmar esa autorización por ti. No lo haremos sin tu permiso. Si estás de acuerdo, contéstanos con esta frase:`,
      `«Autorizo a ${r.nombre} a usar mi certificado digital, una sola vez, para firmar en la DEHú la declaración responsable que le permite consultar mis notificaciones pendientes.»`,
      ...fin].join('\n\n')
  }
  const cert = !f.certificado_hasta ? 'Necesitas un certificado digital en vigor a nombre del titular. No nos consta que lo tengas: si no es así, dínoslo y te ayudamos a sacarlo.'
    : diasHasta(f.certificado_hasta, ahora) < 0 ? `Necesitas un certificado digital en vigor. El que nos consta caducó el ${fecha(f.certificado_hasta)}: dínoslo y te ayudamos a renovarlo.`
      : `Necesitas tu certificado digital. El que nos consta vale hasta el ${fecha(f.certificado_hasta)}.`
  return [...inicio, cert,
    [`1. Escribe tú la dirección en el navegador: dehu.redsara.es, y entra con el certificado${f.nif ? ` del NIF ${f.nif}` : ''}.`,
      '2. Elige «Gran Destinatario» y abre la declaración responsable.',
      `3. Pon los datos de ${r.nombre} y adjunta el archivo de nuestro certificado, que te daremos nosotros. Es solo la parte pública y no lleva ninguna clave.`,
      '4. Firma y avísanos.'].join('\n'),
    'No nos mandes tu certificado ni tu contraseña: no hacen falta.', ...fin].join('\n\n')
}

export type Paso = 'sin_nif' | 'sin_preparar' | 'por_revisar' | 'revisada' | 'pedida' | 'insistir' | 'firmada'
export const PASOS: Record<Paso, { titulo: string; tono: 'neutro' | 'duda' | 'seguro' | 'falta' | 'accion' }> = {
  sin_nif: { titulo: 'Sin NIF', tono: 'falta' }, sin_preparar: { titulo: 'Sin preparar', tono: 'neutro' }, por_revisar: { titulo: 'Por revisar', tono: 'duda' },
  revisada: { titulo: 'Revisadas, sin pedir', tono: 'accion' }, pedida: { titulo: 'Pedidas', tono: 'neutro' }, insistir: { titulo: `Pedidas hace más de ${DIAS_INSISTIR} días`, tono: 'duda' }, firmada: { titulo: 'Firmadas', tono: 'seguro' },
}

/** En qué punto está cada cliente: uno solo, así los números suman el total. La retirada vuelve a empezar. */
export function pasoDe(f: FilaDehu, p: Peticion | undefined, ahora: Date): Paso {
  if (f.estado === 'firmada') return 'firmada'
  if (f.estado === 'pedida') return f.pedida_el && -diasHasta(f.pedida_el, ahora) > DIAS_INSISTIR ? 'insistir' : 'pedida'
  if (!f.nif) return 'sin_nif'
  return !p ? 'sin_preparar' : p.revisada_at ? 'revisada' : 'por_revisar'
}
