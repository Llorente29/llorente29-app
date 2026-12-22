// supabase/functions/_shared/conector/correoCobro.ts
//
// IAN2 · EL CORREO DE COBRO PENDIENTE que la IA le da a la persona: cómo van los trámites, lo que queda por pagar línea a línea,
// las entregas a cuenta, cómo pagar y la firma. Puro. LAS CUENTAS SE HACEN AQUÍ, en céntimos: la IA solo adapta el tono.
//   · Lo que se pide: las facturas sin cobrar (con sus suplidos) + los recibos devueltos y la deuda anterior (el motor de «Te
//     deben», desgloseCarta.ts) − las entregas a cuenta abiertas. Por empresa, porque cada una cobra en su cuenta.
//   · Lo que NO se pide y se le dice a la persona: lo que ya se va a cobrar solo (el recibo del mes, una remesa en marcha, un
//     trabajo extra que entra en la próxima nota). Pedirlo sería cobrarlo dos veces.
// Los identificadores del cliente van tapados; el IBAN es el de la empresa que cobra y sale entero, porque es para pagar.

import { desgloseDeLaBase, euros, referenciaDeNotas, SIN_EXTRAS, type ExtrasDesglose } from '../cobros/desgloseCarta.ts'
import { firmaDe, type DatosFirma } from '../crm/firma.ts'
import { fecha, limpio, type EmpresaQueCobra } from './respuestas.ts'

interface Linea { concepto: string; cent: number }
export interface FacturaPendiente {
  id: string; numero: string | null; fecha: string; borrador: boolean
  total_cent: number; pendiente_cent: number; retencion_cent: number; recargo_cent: number
  lineas: (Linea & { con_iva: boolean })[]; suplidos: Linea[]
  /** Ya se cobra por otro camino: no se pide. */
  por: 'recibo' | 'remesa' | null
}
export interface EmpresaCorreo extends EmpresaQueCobra {
  iban: string | null; facturas: FacturaPendiente[]
  extras: { concepto: string; mes: string; cent: number; como?: 'aparte' | 'enlace' | null }[]
  entregas: { concepto: string; fecha: string; cent: number; via: string }[]
}
export interface MaterialCorreo {
  cliente: string; correo: string | null
  tramites: { titulo: string; paso: string | null; hecho: boolean; puntos: { texto: string; hecho: boolean }[] }[]
  empresas: EmpresaCorreo[]
}

const VIA: Readonly<Record<string, string>> = { transferencia: 'transferencia', tarjeta: 'tarjeta', bizum: 'Bizum', efectivo: 'efectivo' }
const suma = (xs: readonly { cent: number }[]) => xs.reduce((t, x) => t + x.cent, 0)
const ibanLegible = (x: string) => x.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')
/** Un concepto dentro de una tabla: sin la barra que la parte. */
const celda = (x: string) => limpio(x).replace(/\|/g, '/')
const nombreFactura = (f: FacturaPendiente) => (f.numero ? `factura ${celda(f.numero)}` : `borrador del ${fecha(f.fecha)}`)

/** Las filas de una factura. Suman siempre su pendiente: si sus líneas no cuadran con su total, va en una sola fila. */
export function filasDeFactura(f: FacturaPendiente): Linea[] {
  const filas: Linea[] = [
    ...f.suplidos.map((s) => ({ concepto: `Suplido: ${celda(s.concepto)}`, cent: s.cent })),
    ...f.lineas.map((l) => ({ concepto: `${celda(l.concepto)}${l.con_iva ? ' (IVA incluido)' : ''}`, cent: l.cent })),
  ]
  if (f.recargo_cent) filas.push({ concepto: 'Recargo de equivalencia', cent: f.recargo_cent })
  if (f.retencion_cent) filas.push({ concepto: 'Retención de IRPF', cent: -f.retencion_cent })
  if (!filas.length || suma(filas) !== f.total_cent) return [{ concepto: f.numero ? `Factura ${celda(f.numero)}, pendiente` : 'Trabajos pendientes de facturar', cent: f.pendiente_cent }]
  const ya = f.total_cent - f.pendiente_cent
  if (ya) filas.push({ concepto: f.numero ? `Ya pagado o abonado de la factura ${celda(f.numero)}` : 'Ya pagado', cent: -ya })
  return filas
}

export interface CuentaCorreo {
  empresa: string; iban: string | null; filas: Linea[]; totalCent: number
  entregas: EmpresaCorreo['entregas']; pendienteCent: number; referencia: string | null; avisos: string[]
}

export function cuentaDeEmpresa(e: EmpresaCorreo, partyId: string, extras: ExtrasDesglose = SIN_EXTRAS): CuentaCorreo {
  const pedidas = e.facturas.filter((f) => !f.por)
  const d = desgloseDeLaBase(e, partyId, extras)
  const filas = [
    ...pedidas.flatMap(filasDeFactura),
    ...d.lineas.filter((l) => l.pendienteCent > 0).map((l) => ({ concepto: celda(l.concepto), cent: l.pendienteCent })),
  ]
  if (d.recargoCent > 0) filas.push({ concepto: `Recargo por devolución (${d.devueltosConRecargo} ${d.devueltosConRecargo === 1 ? 'recibo' : 'recibos'})`, cent: d.recargoCent })
  const totalCent = suma(filas)
  const pendienteCent = totalCent - suma(e.entregas)
  const empresa = limpio(e.empresa) || 'el despacho'
  const avisos: string[] = []
  for (const f of pedidas) if (f.borrador) avisos.push(`El ${nombreFactura(f)}, de ${euros(f.total_cent)}, aún no es una factura emitida. Comprueba que está al día.`)
  for (const f of e.facturas) if (f.por) avisos.push(`La ${nombreFactura(f)} (${euros(f.pendiente_cent)}) no está en el correo: ${f.por === 'remesa' ? 'está en una remesa en marcha' : 'se cobra con su recibo'}.`)
  for (const x of e.extras) {
    const como = x.como === 'enlace' ? 'se paga con su enlace de pago' : x.como === 'aparte' ? 'se cobra aparte, con su propia nota' : `entra en su nota de ${x.mes.slice(5)}/${x.mes.slice(0, 4)}`
    avisos.push(`«${limpio(x.concepto)}» (${euros(x.cent)}) no está en el correo: ${como}.`)
  }
  const sueltos = e.cobros_sin_cuota.map((c) => Number(c.cent) || 0)
  if (e.entregas.length && sueltos.length) avisos.push(`En el banco hay ${sueltos.length === 1 ? 'un cobro' : `${sueltos.length} cobros`} de este cliente sin casar con un recibo (${euros(sueltos.reduce((a, b) => a + b, 0))}). Si es la misma entrega a cuenta, no la restes dos veces.`)
  if (pendienteCent < 0) avisos.push(`Ha entregado a ${empresa} ${euros(-pendienteCent)} más de lo que debe.`)
  if (pendienteCent > 0 && !e.iban) avisos.push(`Sumied no sabe en qué cuenta cobra ${empresa}: escríbela tú.`)
  const numeros = pedidas.map((f) => f.numero).filter((x): x is string => !!x).map(celda)
  return { empresa, iban: e.iban, filas, totalCent, entregas: e.entregas, pendienteCent, referencia: [...numeros, referenciaDeNotas(d)].filter(Boolean).join(' ') || null, avisos }
}

function bloqueTramites(ts: MaterialCorreo['tramites']): string {
  if (!ts.length) return ''
  const filas = ts.flatMap((t) => [
    `${t.hecho ? '✓' : '◷'} ${limpio(t.titulo)}${t.hecho ? '' : t.paso ? `: ${limpio(t.paso)}` : ''}`,
    ...t.puntos.map((p) => `   ${p.hecho ? '✓' : '◷'} ${limpio(p.texto)}`),
  ])
  return `**Cómo van tus trámites**\n${filas.join('\n')}`
}

function bloqueCuenta(c: CuentaCorreo, varias: boolean, cliente: string): string {
  const fila = (a: string, cent: number, fuerte = false) => (fuerte ? `| **${a}** | **${euros(cent)}** |` : `| ${a} | ${euros(cent)} |`)
  const tabla = ['| Concepto | Importe |', '| --- | ---: |', ...c.filas.map((f) => fila(f.concepto, f.cent))]
  if (c.entregas.length) {
    tabla.push(fila('Total', c.totalCent, true))
    for (const n of c.entregas) tabla.push(fila(`Entrega a cuenta del ${fecha(n.fecha)}, ${VIA[n.via] ?? celda(n.via)}: ${celda(n.concepto)}`, -n.cent))
  }
  tabla.push(fila('Pendiente de pago', c.pendienteCent, true))
  const pagar = `**Cómo pagar**\nPor transferencia a ${c.empresa}, ${c.iban ? `cuenta ${ibanLegible(c.iban)}` : 'cuenta [escribe aquí la cuenta]'}. En el concepto pon «${c.referencia ?? cliente}».`
  return `**Lo que queda por pagar${varias ? ` a ${c.empresa}` : ''}**\n${tabla.join('\n')}\n\n${pagar}`
}

export function textoCorreo(m: MaterialCorreo, partyId: string, extras: ReadonlyMap<string, ExtrasDesglose>, firma: DatosFirma | null, hoy: string): string {
  const cliente = limpio(m.cliente)
  const cuentas = m.empresas.map((e) => cuentaDeEmpresa(e, partyId, extras.get(e.company_id)))
  const deben = cuentas.filter((c) => c.pendienteCent > 0)
  const avisos = cuentas.flatMap((c) => c.avisos)
  const paraTi = (xs: string[]) => (xs.length ? `\n\nPara la persona del despacho, no para el correo:\n${xs.map((x) => `- ${x}`).join('\n')}` : '')
  if (!deben.length) return `# ${cliente}\nA ${fecha(hoy)} Sumied no tiene nada pendiente de pedirle: no hay correo que preparar.${paraTi(avisos)}`

  if (!m.correo) avisos.push('Este cliente no tiene correo en su ficha.')
  const pie = firmaDe(firma) ?? limpio(firma?.nombre)
  if (!pie) avisos.push('No hay firma: ponla tú.')
  const cuerpo = [
    'Hola:',
    `Te resumo lo que queda por pagar a ${fecha(hoy)}${m.tramites.length ? ' y cómo van tus trámites' : ''}.`,
    bloqueTramites(m.tramites),
    ...deben.map((c) => bloqueCuenta(c, deben.length > 1, cliente)),
    'Si ya lo has pagado o ves algo que no cuadra, respóndeme a este correo y lo miro.',
    `Un saludo,\n${pie || '[tu firma]'}`,
  ].filter(Boolean).join('\n\n')
  return [
    `Correo de cobro pendiente de ${cliente}, preparado por Sumied. Enséñaselo entero a la persona para que lo revise y lo envíe. Puedes cambiar el tono y el saludo; las cifras, las fechas y la cuenta, no.`,
    `Para: ${m.correo ?? '[sin correo en la ficha]'}\nAsunto: Pendiente de pago a ${fecha(hoy)}, ${cliente}`,
    `---\n${cuerpo}\n---`,
  ].join('\n\n') + paraTi(avisos)
}
