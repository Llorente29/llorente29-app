// supabase/functions/_shared/justificantes/pedir.ts
//
// A22 · «Pedir la factura» de un movimiento sin justificante. Para los que tienen un sitio conocido donde se descarga
// (Uber, Amazon, Repsol/Waylet), el enlace y cómo. Para los demás, un BORRADOR de correo al proveedor: nunca sale solo;
// la persona lo copia o lo abre en su correo y lo envía ella (no hay envío por Gmail para esto: el Gmail conectado solo
// manda facturas emitidas). El texto del correo está pendiente de que Julio lo confirme (pregunta del A22).

import { euros, normal, type FilaJustificante } from './clasificar.ts'

export interface SitioConocido { nombre: string; enlace: string; como: string }

const SITIOS: { busca: RegExp; sitio: SitioConocido }[] = [
  { busca: /\bUBER\b/, sitio: { nombre: 'Uber', enlace: 'https://riders.uber.com/trips', como: 'Entra en Uber › Viajes, abre el viaje y descarga la factura.' } },
  { busca: /AMAZON|\bAMZN\b/, sitio: { nombre: 'Amazon', enlace: 'https://www.amazon.es/gp/css/order-history', como: 'Entra en Amazon › Mis pedidos y pulsa «Factura» en el pedido.' } },
  { busca: /REPSOL|WAYLET|SOLRED/, sitio: { nombre: 'Repsol', enlace: 'https://www.repsol.es/particulares/faqs/waylet/como-descargar-facturas/', como: 'En la app Waylet › Movimientos, elige el repostaje y pide la factura.' } },
]

/** Dónde se descarga la factura de este cargo, si es de un sitio conocido. */
export function sitioConocido(concepto: string): SitioConocido | null {
  const c = normal(concepto)
  return SITIOS.find((s) => s.busca.test(c))?.sitio ?? null
}

const fecha = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

/** El borrador del correo al proveedor. No se envía solo. */
export function borradorDeCorreo(f: Pick<FilaJustificante, 'fecha' | 'concepto' | 'importe' | 'correo' | 'proveedor'>, empresa: string, responder: string | null):
  { para: string; asunto: string; texto: string; enlace: string } {
  const asunto = `Factura del cargo de ${euros(Math.abs(f.importe))} del ${fecha(f.fecha)}`
  const texto = [
    'Hola:',
    '',
    `En el banco de ${empresa} hay un cargo de ${euros(Math.abs(f.importe))} del ${fecha(f.fecha)} con el concepto «${f.concepto.trim()}» y no tenemos su factura.`,
    `¿Nos la podéis enviar${responder ? ` a ${responder}` : ''}?`,
    '',
    'Gracias.',
    empresa,
  ].join('\n')
  const para = f.correo ?? ''
  const enlace = `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`
  return { para, asunto, texto, enlace }
}
