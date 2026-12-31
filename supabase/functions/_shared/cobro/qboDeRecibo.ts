// supabase/functions/_shared/cobro/qboDeRecibo.ts
//
// FQM2 (Julio, 21/12: «el 100 % de las facturas emitidas en QBO y Anny, manuales, automáticas o por el proceso que sea, con el
// mismo formato») · La factura que sale de un recibo (cobro de GoCardless) con el modelo de «Facturar el mes» (facturaQboPdf)
// cuando la empresa lo usa, en vez del modelo «Sumied». Va por empresa (quien llama decide con modeloQboDeLaEmpresa / la misma
// consulta en el servidor): nada a medida de un despacho. Puro: de los datos del modelo «Sumied» (montarDatosSumied, los mismos
// en la ficha y en el servidor) a los del modelo de QBO; el emisor con su logo lo da quien llama.

import type { DatosFacturaSumied } from '../facturaSumiedPdf.ts'
import { comprobarFacturaQbo, mesDeLinea, type DatosFacturaQbo, type FilaQbo } from '../facturaQboPdf.ts'

const MAX_NOMBRES_EN_LINEA = 10

/** Los datos del modelo de QBO de una factura de un recibo. Lanza si lleva lo que el modelo no pinta o si no cuadra. */
export function datosQboDeRecibo(d: DatosFacturaSumied, emisor: DatosFacturaQbo['emisor'], mes: string): DatosFacturaQbo {
  // Ninguna factura de QBO ni de Anny lleva QR de VERI*FACTU (21/12); si alguna lo lleva, el modelo no lo pinta: no se hace en silencio.
  if (d.verifactu && d.verifactu !== 'no') throw new Error(`La ${d.numero} lleva el QR de VERI*FACTU y el modelo de factura de la empresa aún no lo pinta: su PDF no se hace.`)
  // En una cuota mensual nueva, el mes de las líneas es el de los servicios, no el del cobro.
  const delMes = d.cuota ? mesDeLinea(d.cuota.mesServicios) : d.mesServicios ? mesDeLinea(d.mesServicios) : /^\d{4}-\d{2}/.test(mes) ? mesDeLinea(mes) : null
  const notas: string[] = []
  const filas: FilaQbo[] = d.lineas.map((l) => {
    const nombres = (l.trabajadores ?? []).map((t) => t.nombre).filter(Boolean)
    let explicacion = l.explicacion
    if (nombres.length && nombres.length <= MAX_NOMBRES_EN_LINEA) explicacion = [explicacion, nombres.join(', ')].filter(Boolean).join(' · ')
    else if (nombres.length) notas.push(`Trabajadores de «${l.concepto}»: ${nombres.join(', ')}.`)
    return { tipo: 'linea', nombre: l.concepto, mes: delMes, explicacion, cantidad: l.cantidad, precioCent: l.precioCent, importeCent: l.importeCent }
  })
  // Un trabajo extra (TE3c) trae su propio texto de periodo; el de siempre («Servicios de …») es el mes de las líneas.
  if (!/^Servicios de /.test(d.periodo)) notas.unshift(d.periodo)
  // La referencia a su nota de cargo (NC-…), que el modelo «Sumied» decía en el pago.
  const nc = d.pago.texto?.match(/nota de cargo (\S+)/)?.[1]
  if (nc) notas.push(`Nota de cargo ${nc}.`)
  const q: DatosFacturaQbo = {
    emisor,
    numero: d.numero, fecha: d.fecha,
    periodo: /^Servicios de /.test(d.periodo) ? delMes : null,
    frasePeriodo: d.cuota?.frases ?? null,
    cliente: { nombre: d.cliente.nombre, nif: d.cliente.nif || null, direccion: d.cliente.direccion ? d.cliente.direccion.split(' · ').filter(Boolean) : [], codigo: d.cliente.codigo },
    filas,
    // TE3e · Pagada por enlace: la forma es la del pago («Tarjeta», «Bizum»), sin cuenta.
    pago: d.pago.forma !== 'Domiciliación SEPA' ? { forma: d.pago.forma, detalle: 'Enlace de pago' }
      : { forma: 'Domiciliación bancaria SEPA', detalle: d.pago.cuenta ? d.pago.cuenta.replace(/^Cuenta /, 'IBAN ') : null },
    porTipo: d.porTipo, baseCent: d.baseCent, ivaCent: d.ivaCent, retencion: d.retencion, suplidos: [], totalCent: d.totalCent,
    pagado: d.pagadaEl ? { fecha: d.pagadaEl.slice(0, 10), cent: d.totalCent } : null,
    pie: { registro: null, datos: null },
    notas,
  }
  const mal = comprobarFacturaQbo(q)
  if (mal.length) throw new Error(`La ${d.numero} no cuadra para el modelo de la empresa: ${mal.join('; ')}.`)
  return q
}
