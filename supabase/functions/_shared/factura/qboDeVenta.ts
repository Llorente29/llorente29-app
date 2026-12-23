// supabase/functions/_shared/factura/qboDeVenta.ts
//
// FQM1 (Julio, 21/12: «el 100 % de las facturas emitidas en QBO y Anny, manuales, automáticas o por el proceso que sea, han de ir
// con el mismo formato») · Una factura hecha a mano en «Nueva factura» (o rehecha desde su ficha) de una empresa que factura su mes
// con «Facturar el mes» sale con el MISMO modelo de PDF que esas (facturaQboPdf: su logo, sus letras, sus colores), no con la
// plantilla de la V01. Aquí, de los datos de la V01 (DatosFacturaPdf, las cifras de la base) a los del modelo de QBO, sin leer nada:
// lo que no está en la factura (el emisor con su logo, el código del cliente, el cobro) lo da quien llama.
//
// Lo que el modelo aún no pinta no se calla: el QR de VERI*FACTU (ninguna factura de QBO ni de Anny lo lleva, 21/12) lanza.

import type { DatosFacturaPdf } from '../facturaVentaPdf.ts'
import type { DatosFacturaQbo, FilaQbo } from '../facturaQboPdf.ts'

const cts = (x: number) => Math.round(x * 100)
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const pct = (x: number) => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(x)} %`

export interface ExtrasQbo {
  emisor: DatosFacturaQbo['emisor']
  /** El código del cliente en la empresa (conta_cobro_cliente), o null. */
  codigo: number | null
  /** La dirección del cliente en sus líneas («Calle …», «28001 Madrid (Madrid)»). */
  direccion: string[]
  /** Lo cobrado (la fecha del último cobro y cuánto), o null. */
  pagado: DatosFacturaQbo['pagado']
  /** Un borrador: sin número ni fecha («se pone al emitir»). */
  borrador?: boolean
}

/** Los datos del modelo de QBO de una factura de la V01. Lanza si lleva lo que el modelo no pinta. */
export function datosQboDeVenta(d: DatosFacturaPdf, x: ExtrasQbo): DatosFacturaQbo {
  if (d.verifactu) throw new Error(`La ${d.numero} lleva el QR de VERI*FACTU y el modelo de factura de la empresa aún no lo pinta: su PDF no se hace.`)
  // Con más de un tipo (o una línea sin IVA), cada línea dice el suyo (art. 6.1 RD 1619/2012), como la columna de la V01.
  const variosTipos = new Set((d.rectifica?.diferencias?.length ? d.rectifica.diferencias : d.lineas).map((l) => l.tipo)).size > 1
  // Una rectificativa de importes dice solo lo que cambia (cada línea con su diferencia), no la factura entera con las cifras de
  // «lo que debe ser» y un total en negativo: así se entiende (art. 15 RD 1619/2012, rectificación por diferencias).
  const dif = d.rectifica?.diferencias?.length ? d.rectifica.diferencias : null
  const lineasPdf = dif ? dif.map((x) => ({ concepto: x.concepto, cantidad: 1, precio: x.importe, descuento: 0, tipo: x.tipo, importe: x.importe })) : d.lineas
  const filas: FilaQbo[] = lineasPdf.map((l) => ({
    tipo: 'linea', nombre: l.concepto, mes: null,
    explicacion: [variosTipos ? (l.tipo ? `IVA ${pct(l.tipo)}` : 'Sin IVA') : null, l.descuento ? `Descuento ${pct(l.descuento)}` : null].filter(Boolean).join(' · ') || null,
    // A09 · El precio puede llevar 4 decimales (165,29 céntimos = 1,6529 €).
    cantidad: l.cantidad, precioCent: Math.round(l.precio * 10_000) / 100, importeCent: cts(l.importe),
  }))
  const recargoCent = cts(d.recargo)
  const notas = [
    ...(d.rectifica ? [`Rectifica la ${d.rectifica.numero}: ${d.rectifica.que}${d.rectifica.motivo ? `. Motivo: ${d.rectifica.motivo}` : ''}.`,
      'Los importes son la diferencia con la factura que rectifica.'] : []),
    ...(d.sinIva ? [d.sinIva] : []),
    ...(d.vence ? [`Vencimiento: ${fechaCorta(d.vence)}`] : []),
    ...(d.notas?.trim() ? [d.notas.trim()] : []),
  ]
  // La V01 pone «consumidor final» donde no hay NIF; aquí, sin la línea del NIF.
  const nif = d.cliente.nif?.trim() && d.cliente.nif.trim() !== 'consumidor final' ? d.cliente.nif.trim() : null
  return {
    emisor: x.emisor,
    numero: x.borrador ? null : d.numero,
    fecha: x.borrador ? null : d.fecha,
    periodo: null,
    cliente: { nombre: d.cliente.nombre, nif, direccion: x.direccion, codigo: x.codigo },
    filas,
    pago: { forma: d.formaCobro?.trim() ?? '', detalle: null },
    porTipo: d.porTipo.map((t) => ({ tipo: t.tipo, baseCent: cts(t.base), ivaCent: cts(t.iva), ...(recargoCent ? { recargoCent: cts(t.recargo) } : {}) })),
    baseCent: cts(d.base),
    ivaCent: cts(d.iva),
    retencion: d.retencion?.importe ? { pct: d.retencion.pct, cent: cts(d.retencion.importe) } : null,
    suplidos: [],
    totalCent: cts(d.total),
    pagado: x.pagado,
    pie: { registro: null, datos: null },
    rectifica: d.rectifica,
    fechaOperacion: d.fechaOperacion ?? null,
    ...(recargoCent ? { recargoCent } : {}),
    notas,
  }
}

/** La dirección del cliente en las líneas del modelo de QBO (como datosDeEmitida). */
export function direccionQbo(c: { calle: string | null; cp: string | null; ciudad: string | null; provincia: string | null }): string[] {
  const t = (v: string | null) => (v == null || v.trim() === '' ? null : v.trim())
  const ciudad = [t(c.cp), t(c.ciudad)].filter(Boolean).join(' ')
  const prov = t(c.provincia)
  return [t(c.calle), ciudad + (prov && prov !== t(c.ciudad) ? ` (${prov})` : '')].filter((x): x is string => !!x && x.trim() !== '')
}

/** Lo cobrado de una factura, para «Pagado el … / Pendiente de pago»: la fecha del último cobro y la suma (nunca más que el total). */
export function pagadoDeCobros(cobros: readonly { fecha: string; importe: number }[], total: number): DatosFacturaQbo['pagado'] {
  const suma = cobros.reduce((t, c) => t + cts(c.importe), 0)
  if (suma <= 0 || total <= 0) return null
  const ultima = [...cobros].sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1)!.fecha
  return { fecha: ultima.slice(0, 10), cent: Math.min(suma, cts(total)) }
}

/**
 * FQM1 · Si lo guardado al emitir con «Facturar el mes» (pdf_datos) es ESTA factura tal como está: número, fecha, cliente, cifras
 * y cada línea («nombre · mes[ · trabajador]» con su importe, como las escribe la emisión). Si se modificó después (o es la vista
 * previa de lo que se está cambiando), no: el PDF se hace de la factura misma.
 */
export function guardadoEsLaFactura(g: DatosFacturaQbo, d: DatosFacturaPdf): boolean {
  if (g.numero !== d.numero || g.fecha !== d.fecha) return false
  if (g.baseCent !== cts(d.base) || g.ivaCent !== cts(d.iva) || g.totalCent !== cts(d.total) || (g.retencion?.cent ?? 0) !== cts(d.retencion?.importe ?? 0)) return false
  const nif = d.cliente.nif?.trim() && d.cliente.nif.trim() !== 'consumidor final' ? d.cliente.nif.trim() : null
  if ((g.cliente.nombre ?? '').trim() !== (d.cliente.nombre ?? '').trim() || (g.cliente.nif ?? null) !== nif) return false
  const conMes = (...xs: (string | null)[]) => xs.filter((x) => x && x.trim()).join(' · ')
  const deLoGuardado = g.filas.flatMap((f) => (f.tipo === 'linea' ? [`${conMes(f.nombre, f.mes)}|${f.importeCent}`]
    : f.trabajadores.map((t) => `${conMes(f.nombre, f.mes, t.nombre)}|${t.importeCent}`))).sort()
  const deLaFactura = d.lineas.map((l) => `${l.concepto}|${cts(l.importe)}`).sort()
  return deLoGuardado.length === deLaFactura.length && deLoGuardado.every((x, i) => x === deLaFactura[i])
}

/** La frase que lleva el PDF por qué va sin IVA, con su artículo (la «referencia» que pide el reglamento). La pantalla la toma de aquí. */
export const MENCION_SIN_IVA = {
  N2: 'Operación no sujeta a IVA en España por reglas de localización (arts. 69 y 70 de la Ley 37/1992).',
  E2: 'Exportación exenta de IVA (art. 21 de la Ley 37/1992).',
  E5: 'Entrega intracomunitaria exenta de IVA (art. 25 de la Ley 37/1992).',
  E1: 'Operación exenta de IVA (art. 20 de la Ley 37/1992).',
} as const

/** Lo que cambia en una rectificativa de importes: por línea (su concepto), lo que debe ser menos lo que era; las que no cambian, fuera. */
export function diferenciasDeLineas(nuevas: readonly { concepto: string; tipo: number; importe: number }[], viejas: readonly { concepto: string; tipo: number; importe: number }[]): { concepto: string; importe: number; tipo: number }[] {
  const por = new Map<string, { importe: number; tipo: number }>()
  const sumar = (l: { concepto: string; tipo: number; importe: number }, signo: 1 | -1) => { const a = por.get(l.concepto) ?? { importe: 0, tipo: l.tipo }; por.set(l.concepto, { importe: Math.round((a.importe + signo * l.importe) * 100) / 100, tipo: a.tipo }) }
  nuevas.forEach((l) => sumar(l, 1)); viejas.forEach((l) => sumar(l, -1))
  return [...por.entries()].filter(([, v]) => v.importe !== 0).map(([concepto, v]) => ({ concepto, importe: v.importe, tipo: v.tipo }))
}
