// src/modules/conta/gestoria/r23n/resumen.ts
//
// R23n (Julio, 30/11) · «Lo que se factura en <mes>»: el resumen para QBO en «Revisar las facturas» (pantalla, Excel y PDF),
// cada cosa en su apartado, con un título, una frase que dice qué es y su total:
//   1 · Facturas normales, por serie (la 1 y Contasimple, la 3).
//   2 · Facturas simplificadas, serie S: número (el previsto, si aún no está emitida), cobro, concepto, importe y la nota
//       interna de QBO (quién pagó y por qué va sin destinatario).
//   3 · Suplidos recibidos, sin factura: titular, día del cobro, importe, su 555 y su asiento propuesto: «No se hace factura:
//       se factura cuando termine el trámite».
//   4 · Pagos de facturas que ya existían y pagos a cuenta: la factura, lo pagado este mes y lo que le queda (o por qué no se
//       sabe: «Pagos anteriores al 01/11/2026: no están en Sumied»).
//   Y el cuadre: cobrado del mes = 1 + 2 + 3 + 4 + pendientes, con su diferencia (0,00 €).
// Las cifras del cuadre son las de los cobros (la relación del mes, conta_qbo_relacion_del_mes); las listas, las de las
// facturas. Contasimple aún sin mandar está en «pendientes» de la relación: aquí pasa a su apartado (serie 3). Puro: sin base
// ni pantalla. Lo prueba tests/unit/modules/conta/r23n/resumen.test.ts.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { cobroEnPalabras, fechaCorta, pagoACuentaEnPalabras, type Relacion } from '../r23/relacion'
import { numeroPrevisto, type SimplificadasMes } from './simplificadas'

export interface FacturaNormal { numero: string | null; cliente: number | null; nombre: string; totalCent: number; estado: 'emitida' | 'por_emitir' | 'prueba' }
export interface SerieNormal { serie: string; titulo: string; facturas: FacturaNormal[]; totalCent: number }
export interface SimplificadaResumen { numero: string | null; previsto: boolean; cobro: string; concepto: string; cent: number; nota: string | null }
export interface SuplidoResumen { titular: string; fecha: string; cent: number; cuenta: string; asiento: string }
export interface PagoResumen { factura: string; nombre: string; pagadoMesCent: number; queda: string }
export interface CuadreResumen {
  cobradoCent: number
  normalesCent: number
  simplificadasCent: number
  suplidosCent: number
  pagosCent: number
  pendientesCent: number
  diferenciaCent: number
  cuadra: boolean
}
export interface ResumenMes {
  mes: string
  normales: SerieNormal[]
  simplificadas: { lista: SimplificadaResumen[]; totalCent: number }
  suplidos: { lista: SuplidoResumen[]; totalCent: number }
  pagos: { lista: PagoResumen[]; totalCent: number }
  cuadre: CuadreResumen
}

/** Contasimple aún sin emitir (conta_qbo_contasimple_del_mes): una factura por cliente, con sus cobros de GoCardless. */
export interface ContasimpleResumen { facturas: readonly { cliente: number; nombre: string; cobros: readonly string[]; total_cent: number }[] }

/** El título y la frase de cada apartado, como salen en la pantalla, el Excel y el PDF. */
export const APARTADOS = {
  normales: { titulo: '1 · Facturas normales', frase: 'Las facturas de cada cliente, con su nombre y su NIF, por serie: la 1 (la de siempre) y la 3 (Contasimple).' },
  simplificadas: { titulo: '2 · Facturas simplificadas · serie S', frase: 'Cobros sin destinatario: nadie sabe de quién son o quien pagó no da su NIF. Cada una, con el número que llevará, su cobro y la nota interna de QBO (quién pagó y por qué va sin destinatario), que no sale en la factura.' },
  suplidos: { titulo: '3 · Suplidos recibidos, sin factura', frase: 'Dinero que un cliente adelanta para un trámite que QBO paga por él (notaría, registro…). No se hace factura: se factura cuando termine el trámite. Va a su cuenta 555, con su asiento propuesto.' },
  pagos: { titulo: '4 · Pagos de facturas que ya existían y pagos a cuenta', frase: 'Cobros que pagan una factura de antes, entera o en parte: la factura, lo pagado este mes y lo que le queda.' },
  cuadre: { titulo: 'El cuadre', frase: 'Todo lo cobrado del mes está en uno de los cuatro apartados o en pendientes: cobrado = 1 + 2 + 3 + 4 + pendientes.' },
} as const
export const TEXTO_SUPLIDO = 'No se hace factura: se factura cuando termine el trámite'

const nombreDe = (nombre: string | null, codigo: number | null) => (nombre ? `${nombre}${codigo != null ? ` (${codigo})` : ''}` : codigo != null ? `Cliente ${codigo}` : 'Sin cliente')
const ESTADOS_ASIENTO: Record<string, string> = { propuesto: 'propuesto (por validar)', borrador: 'en borrador', validado: 'validado' }

export function resumenDelMes(rel: Relacion, simpl: SimplificadasMes | null, contasimple: ContasimpleResumen | null): ResumenMes {
  // 1 · Las normales: las de Sumied de la serie 1 y la 3 (emitidas o por emitir) y Contasimple aún sin emitir.
  const deSumied = rel.facturas.filter((f) => f.origen === 'sumied' && !f.simplificada)
  const csClaves = new Set((contasimple?.facturas ?? []).flatMap((f) => f.cobros))
  const series = new Map<string, FacturaNormal[]>()
  const poner = (serie: string, f: FacturaNormal) => series.set(serie, [...(series.get(serie) ?? []), f])
  for (const f of deSumied) poner(f.serie ?? '1', { numero: f.numero, cliente: f.cliente, nombre: nombreDe(f.nombre, f.cliente), totalCent: f.totalCent, estado: f.estado })
  for (const f of contasimple?.facturas ?? []) poner('3', { numero: null, cliente: f.cliente, nombre: nombreDe(f.nombre, f.cliente), totalCent: f.total_cent, estado: 'por_emitir' })
  const normales = [...series.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([serie, facturas]) => ({
    serie, titulo: serie === '1' ? 'Serie 1' : serie === '3' ? 'Serie 3 · Contasimple' : `Serie ${serie}`, facturas,
    totalCent: facturas.reduce((t, f) => t + f.totalCent, 0),
  }))

  // 2 · Las simplificadas: las del mes (con su abono, o ya emitidas), con su número (el previsto si aún no lo tiene).
  const lista2 = (simpl?.lista ?? []).filter((x) => x.invoiceId || x.abonado).map((x) => ({
    numero: simpl ? numeroPrevisto(simpl, x.clave) : x.numero, previsto: !x.numero, cobro: cobroEnPalabras({ fecha: x.fecha, via: x.via, cent: x.cent }),
    concepto: x.texto, cent: x.cent, nota: x.nota,
  }))

  // 3 y 4 · De los cobros: los suplidos recibidos y lo que paga facturas que ya existían.
  const lista3: SuplidoResumen[] = []
  const pagos = new Map<string, { nombre: string; cent: number }>()
  let simplCent = 0, csCent = 0
  for (const c of rel.cobros) {
    for (const p of c.partes) {
      if (p.que === 'suplido_recibido') {
        const a = p.asiento
        lista3.push({ titular: p.titular ?? nombreDe(c.nombre, c.cliente), fecha: c.fecha, cent: p.cent, cuenta: `${p.cuenta ?? '555'}${p.titular ? ` ${p.titular}` : ''}`,
          asiento: a ? `Asiento ${a.numero != null ? `nº ${a.numero} ` : ''}${ESTADOS_ASIENTO[a.estado] ?? a.estado}${a.fecha ? ` del ${fechaCorta(a.fecha)}` : ''}: banco a la ${p.cuenta ?? '555'}, ${euros(a.cent)}` : 'Sin asiento propuesto' })
      } else if (p.que === 'existente') {
        const k = p.factura ?? 'Factura sin número'
        const ya = pagos.get(k)
        pagos.set(k, { nombre: ya?.nombre ?? nombreDe(c.nombre, c.cliente), cent: (ya?.cent ?? 0) + p.cent })
      } else if (p.que === 'nueva' && p.simplificada) simplCent += p.cent
      else if (p.que === 'pendiente' && csClaves.has(c.clave)) csCent += p.cent
    }
  }
  const acuenta = new Map(rel.pagosACuenta.map((x) => [x.factura, x]))
  const lista4: PagoResumen[] = [...pagos.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([factura, x]) => {
    const ac = acuenta.get(factura)
    return { factura, nombre: x.nombre, pagadoMesCent: x.cent, queda: ac ? pagoACuentaEnPalabras(ac).replace(/^Pago a cuenta: este mes [^·]+· ?/, '') : 'Pagada entera: le queda 0,00 €' }
  })

  const cuadre: CuadreResumen = {
    cobradoCent: rel.cobradoCent,
    normalesCent: rel.nuevaCent - simplCent + csCent,
    simplificadasCent: simplCent,
    suplidosCent: rel.suplidoRecibidoCent,
    pagosCent: rel.existenteCent,
    pendientesCent: rel.pendienteCent - csCent,
    diferenciaCent: 0,
    cuadra: false,
  }
  cuadre.diferenciaCent = cuadre.cobradoCent - cuadre.normalesCent - cuadre.simplificadasCent - cuadre.suplidosCent - cuadre.pagosCent - cuadre.pendientesCent
  cuadre.cuadra = cuadre.diferenciaCent === 0
  return {
    mes: rel.mes, normales,
    simplificadas: { lista: lista2, totalCent: lista2.reduce((t, x) => t + x.cent, 0) },
    suplidos: { lista: lista3, totalCent: lista3.reduce((t, x) => t + x.cent, 0) },
    pagos: { lista: lista4, totalCent: lista4.reduce((t, x) => t + x.pagadoMesCent, 0) },
    cuadre,
  }
}

/** Las líneas del cuadre, en su orden: [texto, céntimos]. La última, la diferencia. */
export function lineasCuadre(r: ResumenMes): [string, number][] {
  const c = r.cuadre
  return [
    ['Cobrado del mes', c.cobradoCent],
    ['− 1 · Facturas normales', c.normalesCent],
    ['− 2 · Facturas simplificadas', c.simplificadasCent],
    ['− 3 · Suplidos recibidos, sin factura', c.suplidosCent],
    ['− 4 · Pagos de facturas que ya existían', c.pagosCent],
    ['− Pendientes (falta saber de quién son)', c.pendientesCent],
    ['Diferencia', c.diferenciaCent],
  ]
}

/** Una tabla de un apartado: columnas (las cifras, marcadas) y filas; y su total. */
export interface TablaApartado { titulo: string; frase: string; columnas: { titulo: string; cifra?: boolean; peso: number }[]; filas: (string | number)[][]; total: string | null }

/** Los apartados, como tablas, para el Excel y el PDF (y la pantalla, que pinta lo mismo). */
export function tablasResumen(r: ResumenMes): TablaApartado[] {
  const t: TablaApartado[] = []
  const estado = (f: FacturaNormal) => (f.numero ?? (f.estado === 'por_emitir' ? 'Por emitir' : '—'))
  for (const s of r.normales) {
    t.push({ titulo: `${APARTADOS.normales.titulo} · ${s.titulo}`, frase: APARTADOS.normales.frase,
      columnas: [{ titulo: 'Número', peso: 1.2 }, { titulo: 'Cliente', peso: 4 }, { titulo: 'Total', cifra: true, peso: 1.2 }],
      filas: s.facturas.map((f) => [estado(f), f.nombre, f.totalCent / 100]),
      total: `${s.facturas.length} ${s.facturas.length === 1 ? 'factura' : 'facturas'} · ${euros(s.totalCent)}` })
  }
  if (!r.normales.length) t.push({ titulo: APARTADOS.normales.titulo, frase: APARTADOS.normales.frase, columnas: [{ titulo: 'Número', peso: 1 }], filas: [], total: 'Ninguna' })
  t.push({ titulo: APARTADOS.simplificadas.titulo, frase: APARTADOS.simplificadas.frase,
    columnas: [{ titulo: 'Número', peso: 1.3 }, { titulo: 'Cobro', peso: 2.2 }, { titulo: 'Concepto', peso: 2 }, { titulo: 'Importe', cifra: true, peso: 1 },
      { titulo: 'Persona y por qué es simplificada (nota interna)', peso: 3.5 }],
    filas: r.simplificadas.lista.map((x) => [`${x.numero ?? '—'}${x.previsto && x.numero ? ' (previsto)' : ''}`, x.cobro, x.concepto, x.cent / 100, x.nota ?? 'Sin nota']),
    total: `${r.simplificadas.lista.length} ${r.simplificadas.lista.length === 1 ? 'factura simplificada' : 'facturas simplificadas'} · ${euros(r.simplificadas.totalCent)}` })
  t.push({ titulo: APARTADOS.suplidos.titulo, frase: APARTADOS.suplidos.frase,
    columnas: [{ titulo: 'Cliente o titular', peso: 2.2 }, { titulo: 'Cobro', peso: 1 }, { titulo: 'Importe', cifra: true, peso: 1 }, { titulo: 'Cuenta 555', peso: 2.4 },
      { titulo: 'Qué se hace', peso: 3.6 }],
    filas: r.suplidos.lista.map((x) => [x.titular, fechaCorta(x.fecha), x.cent / 100, x.cuenta, `${TEXTO_SUPLIDO}. ${x.asiento}.`]),
    total: `${r.suplidos.lista.length} ${r.suplidos.lista.length === 1 ? 'suplido' : 'suplidos'} · ${euros(r.suplidos.totalCent)}` })
  t.push({ titulo: APARTADOS.pagos.titulo, frase: APARTADOS.pagos.frase,
    columnas: [{ titulo: 'Factura', peso: 1.3 }, { titulo: 'Cliente', peso: 3 }, { titulo: 'Pagado este mes', cifra: true, peso: 1.3 }, { titulo: 'Lo que le queda', peso: 4 }],
    filas: r.pagos.lista.map((x) => [x.factura, x.nombre, x.pagadoMesCent / 100, x.queda]),
    total: `${r.pagos.lista.length} ${r.pagos.lista.length === 1 ? 'factura' : 'facturas'} · ${euros(r.pagos.totalCent)} pagados este mes` })
  return t
}

/**
 * Las filas del Excel: cada apartado con su título, su frase, la cabecera de su tabla, sus filas y su total, y una fila en
 * blanco; al final, el cuadre. Una sola hoja, para leerla de arriba abajo.
 */
export function filasExcelResumen(r: ResumenMes, cabecera: { titulo: string; subtitulo: string }): (string | number | null)[][] {
  const f: (string | number | null)[][] = [[cabecera.titulo], [cabecera.subtitulo], []]
  for (const t of tablasResumen(r)) {
    f.push([t.titulo], [t.frase], t.columnas.map((c) => c.titulo), ...t.filas)
    if (!t.filas.length) f.push(['Ninguna este mes.'])
    if (t.total) f.push([`Total: ${t.total}`])
    f.push([])
  }
  f.push([APARTADOS.cuadre.titulo], [APARTADOS.cuadre.frase], ...lineasCuadre(r).map(([t, c]) => [t, c / 100]), [r.cuadre.cuadra ? 'Cuadra al céntimo.' : 'No cuadra.'])
  return f
}
