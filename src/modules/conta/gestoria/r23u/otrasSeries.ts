// src/modules/conta/gestoria/r23u/otrasSeries.ts
//
// R23u (Julio, 01/12) · «Revisar las N facturas» revisa TODAS las facturas del mes, no solo las de la serie 1: también las de
// Contasimple (serie 3, las arma la base: conta_qbo_contasimple_del_mes, con la 3/54 del banco) y las simplificadas (serie S,
// sin destinatario: conta_qbo_simplificadas_del_mes). Cada una sale como una factura más de la revisión (un Borrador), con
// su vista y su «Está bien». Puro: sin base ni pantalla.
//   · borradoresContasimple: una por cliente, con sus filas (las de su PDF), su IVA línea a línea y su forma de pago.
//   · borradoresSimplificadas: una por cobro (las abonadas o ya emitidas), sin destinatario, con su nota interna aparte.
//   · revisionesDeSimplificadas: una simplificada la decide siempre una persona («Factura simplificada» en Pendientes), así
//     que está «Revisada al decidir» por quien la decidió (la regla del R23r).
//   · desglose: «197 de la serie 1 · 11 de Contasimple · 4 simplificadas», para el botón y la cabecera.
//   · datosDeLaVista y numeroDeLaFactura: lo que pinta cada una en pantalla y en el PDF de las facturas (la simplificada, sin
//     destinatario, como su PDF), con su número y su fecha si ya está emitida.
// Lo prueba tests/unit/modules/conta/r23u/otrasSeries.test.ts.

import type { Borrador, ClienteCegid, FormaDePago, LineaBorrador } from '@/modules/conta/gestoria/r22/borradores'
import type { RevisionGuardada } from '@/modules/conta/gestoria/r22/revision'
import type { SimplificadasMes } from '@/modules/conta/gestoria/r23n/simplificadas'
import type { DatosFacturaQbo, FilaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'

/** Una factura de Contasimple como la da conta_qbo_contasimple_del_mes. */
export interface FacturaContasimple {
  cliente: number
  nombre: string
  cobros: readonly string[]
  lineas: readonly { concepto: string; base_cent: number; iva_cent: number }[]
  total_cent: number
  pdf?: { filas: FilaQbo[]; pago: DatosFacturaQbo['pago'] | null; pagado: DatosFacturaQbo['pagado'] } | null
}

const FORMAS: readonly FormaDePago[] = ['Domiciliación bancaria SEPA', 'Transferencia bancaria', 'Tarjeta', 'Varias formas']
const forma = (x: string | null | undefined): FormaDePago => (FORMAS.includes(x as FormaDePago) ? (x as FormaDePago) : 'Domiciliación bancaria SEPA')
/** «IBAN ES•• •••• •••• •••• •••• 0002» → { pais: 'ES', final: '0002' }, para que la vista la pinte igual que el PDF. */
export function cuentaDeIban(detalle: string | null | undefined): Borrador['cuenta'] {
  const m = /^IBAN (\S{2})••.*?([0-9A-Z]{1,4})$/.exec(String(detalle ?? '').trim())
  return m ? { pais: m[1] === '••' ? null : m[1], final: m[2] } : null
}
/** El origen de un cobro, como en la revisión: null (GoCardless), «mov:…» (el banco) o «tpv:…» (con tarjeta). */
const origen = (clave: string) => (clave.startsWith('mov:') || clave.startsWith('tpv:') ? clave.replace(/(:(recargo|reparto|l\d+))+$/, '') : null)

function borrador(x: { clave: string; serie: string; cliente: Borrador['cliente']; lineas: LineaBorrador[]; filas: FilaQbo[]; forma: FormaDePago; pagadoEl: string | null; cuenta: Borrador['cuenta'] }): Borrador {
  const baseCent = x.lineas.reduce((t, l) => t + l.baseCent, 0)
  const totalCent = x.lineas.reduce((t, l) => t + l.totalCent, 0)
  const ivaFilas = x.lineas.map((l) => l.totalCent - l.baseCent)
  return {
    clave: x.clave, serie: x.serie, cliente: x.cliente, lineas: x.lineas, porTipo: [{ tipo: 21, baseCent, ivaCent: totalCent - baseCent }], ivaFilas,
    baseCent, ivaCent: totalCent - baseCent, retencion: null, totalCent, forma: x.forma,
    filas: x.filas.map((fila, i) => ({ fila, claves: [x.lineas[i]?.gcCobroId ?? x.clave], avisos: [] })),
    pagadoEl: x.pagadoEl, cuenta: x.cuenta, anteriores: [], avisos: [], suplidos: [], suplidosAt: null, mandadoCent: totalCent, fuera: [], correccionesAt: null,
  }
}

/** Las facturas de Contasimple (serie 3) del mes, como facturas de la revisión. El NIF, el de Cegid de cada cliente. */
export function borradoresContasimple(facturas: readonly FacturaContasimple[], clientes: readonly ClienteCegid[] = []): Borrador[] {
  const nif = new Map(clientes.map((c) => [c.codigo, c.nif]))
  return facturas.map((f) => {
    const lineas: LineaBorrador[] = f.lineas.map((l, i) => ({
      gcCobroId: f.cobros[i] ?? `${f.cliente}:${i}`, texto: l.concepto, concepto: { codigo: '0016', nombre: 'Contasimple' },
      baseCent: l.base_cent, ivaPct: 21, totalCent: l.base_cent + l.iva_cent, origen: origen(f.cobros[i] ?? ''), suplido: null, baseMandadaCent: l.base_cent, laboral: false, correccion: null,
    }))
    const filas: FilaQbo[] = f.pdf?.filas?.length === lineas.length ? f.pdf.filas
      : lineas.map((l) => ({ tipo: 'linea', nombre: 'Contasimple', mes: null, explicacion: null, cantidad: 1, precioCent: l.baseCent, importeCent: l.baseCent }))
    return borrador({ clave: `3|${f.cliente}`, serie: '3', cliente: { codigo: f.cliente, nombre: f.nombre, nif: nif.get(f.cliente) ?? null, conNombre: true },
      lineas, filas, forma: forma(f.pdf?.pago?.forma), pagadoEl: f.pdf?.pagado?.fecha ?? null, cuenta: cuentaDeIban(f.pdf?.pago?.detalle) })
  })
}

/** La clave de la factura simplificada de un cobro, en la revisión. */
export const claveSimplificada = (cobro: string) => `S|${cobro}`
export const NOMBRE_SIMPLIFICADA = 'Factura simplificada (sin destinatario)'

/** Las simplificadas del mes (las abonadas o ya emitidas), como facturas de la revisión: una por cobro, sin destinatario. */
export function borradoresSimplificadas(s: SimplificadasMes | null | undefined): Borrador[] {
  return (s?.lista ?? []).filter((x) => x.invoiceId || x.abonado).map((x) => {
    const base = x.baseCent ?? Math.round(x.cent / 1.21)
    const total = x.totalCent ?? x.cent
    const linea: LineaBorrador = { gcCobroId: x.clave, texto: x.texto, concepto: { codigo: 'S', nombre: 'Factura simplificada' }, baseCent: base, ivaPct: 21, totalCent: total, origen: x.clave,
      suplido: null, baseMandadaCent: base, laboral: false, correccion: null }
    const filas: FilaQbo[] = x.pdf?.filas?.length ? x.pdf.filas : [{ tipo: 'linea', nombre: x.texto, mes: null, explicacion: null, cantidad: 1, precioCent: base, importeCent: base }]
    return borrador({ clave: claveSimplificada(x.clave), serie: 'S', cliente: { codigo: 0, nombre: NOMBRE_SIMPLIFICADA, nif: null, conNombre: false },
      lineas: [linea], filas, forma: x.via === 'Tarjeta' ? 'Tarjeta' : 'Transferencia bancaria', pagadoEl: x.fecha || null, cuenta: null })
  })
}

/** Las notas internas de QBO de cada simplificada (por su clave en la revisión): no salen en la factura. */
export function notasDeSimplificadas(s: SimplificadasMes | null | undefined): Map<string, string> {
  return new Map((s?.lista ?? []).filter((x) => x.nota).map((x) => [claveSimplificada(x.clave), x.nota!]))
}

/**
 * Lo revisado de cada simplificada: la decidió una persona («Factura simplificada» en Pendientes, con su texto y su nota),
 * así que cuenta como revisada al decidir por ella (la regla del R23r), sobre el importe de su cobro.
 */
export function revisionesDeSimplificadas(s: SimplificadasMes | null | undefined): Map<string, RevisionGuardada> {
  const m = new Map<string, RevisionGuardada>()
  for (const x of s?.lista ?? []) {
    if ((!x.invoiceId && !x.abonado) || !x.at) continue
    m.set(claveSimplificada(x.clave), { cliente: 0, serie: 'S', totalCent: x.totalCent ?? x.cent, estado: 'bien', frase: null, quien: x.quien ?? null, at: x.at,
      porDecision: 'Revisada al decidir: factura simplificada (sin destinatario)', decisionAt: x.at })
  }
  return m
}

/** «197 de la serie 1 · 11 de Contasimple · 4 simplificadas» (solo las series que tienen alguna). */
export function desglose(serie1: number, contasimple: number, simplificadas: number): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  return [serie1 ? `${n(serie1)} de la serie 1` : null, contasimple ? `${n(contasimple)} de Contasimple` : null,
    simplificadas ? `${n(simplificadas)} ${simplificadas === 1 ? 'simplificada' : 'simplificadas'}` : null].filter(Boolean).join(' · ')
}

/**
 * Lo que pinta una factura de la revisión (en pantalla y en «Facturas (PDF)»): la de la serie 1 y Contasimple, con su
 * cliente; la simplificada, sin destinatario y sin periodo, como su PDF (r23n/simplificadas.ts, datosDeSimplificada).
 */
export function datosDeLaVista(f: Borrador, emisor: DatosFacturaQbo['emisor'], direccion: string[] = []): DatosFacturaQbo {
  const d = datosBorrador(f, emisor, { direccion })
  return f.serie === 'S' ? { ...d, periodo: null, simplificada: true, cliente: { nombre: 'Sin destinatario', nif: null, direccion: [], codigo: null } } : d
}

/** El número y la fecha de cada factura ya emitida, por la clave de su factura en la revisión («1|54», «3|54», «S|<cobro>»). */
export type Emitidas = ReadonlyMap<string, { numero: string | null; fecha: string | null }>
export function emitidasPorClave(normales: readonly { serie: string; cliente: number; numero: string | null; fecha: string | null }[], s: SimplificadasMes | null | undefined): Map<string, { numero: string | null; fecha: string | null }> {
  const m = new Map<string, { numero: string | null; fecha: string | null }>()
  for (const x of normales) m.set(`${x.serie}|${x.cliente}`, { numero: x.numero, fecha: x.fecha })
  for (const x of s?.lista ?? []) if (x.numero) m.set(claveSimplificada(x.clave), { numero: x.numero, fecha: x.fechaFactura })
  return m
}
