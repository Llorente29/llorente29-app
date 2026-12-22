// supabase/functions/_shared/facturaQboPdf.ts
//
// R22c · EL MODELO DE FACTURA DE QBO, fiel a la maqueta aprobada por Julio (28/11: Main.dc.html del lienzo de la
// factura de QBO; diseño en docs/conta/diseno_factura_qbo.md). La pantalla de revisión pinta la misma factura en HTML
// (src/modules/conta/gestoria/r22/FacturaQbo.tsx) con las mismas medidas: si se cambia una, se cambia la otra.
//
// La hoja de la maqueta mide 794 × 1123 px (A4 a 96 ppp): aquí cada medida va en px de la maqueta y se pasa a mm.
//   · arriba, el logo a 128 px a la izquierda y, a la derecha, «Factura», el número y la fecha. Sin QR ni VERI*FACTU
//     (QBO no usa Verifactu desde el 28/11). A11 (Julio, 02/12) · El logo, sin deformar y hasta 4 veces más ancho que alto
//     (antes, 2: un logo 4:1 salía pequeño), y nunca más ancho que el sitio libre hasta «Factura / Nº / Fecha» (24 px de
//     aire); si no cabe, se baja su alto (_shared/factura/logo.ts). Va centrado en su caja de 128 px, como en la pantalla;
//   · los datos del emisor (sin etiqueta) y el recuadro «Cliente» con su «Código cliente», lado a lado;
//   · las líneas: el nombre del servicio en negrita y « · mes»; la gestión laboral como una fila de grupo sin importes
//     y, debajo y con sangría, una línea por trabajador (más de 10, a una hoja aparte);
//   · a la izquierda «Forma de pago» y, a la derecha, los totales y, bajo el total, «Pagado el …» y «Pendiente de
//     pago»;
//   · el pie: el emisor y su NIF (y los datos registrales y la cláusula de datos cuando QBO los dé) y «Página N de M».
// R22e · Los SUPLIDOS (lo que QBO paga en nombre del cliente: notaría, registro, tasas) van SIN IVA y FUERA de la base
// (art. 78.Tres.3 de la Ley del IVA): una línea propia «Suplidos · <qué es>» debajo de las líneas con IVA y antes de los
// totales, y en los totales «Base imponible», «IVA 21 %», «Suplidos» y «Total». Total = base + IVA − retención + suplidos.
// Si las cifras no cuadran con las líneas, NO hay PDF: lanza y dice qué. Sin dependencias de Node ni de Deno: jsPDF
// se pasa desde fuera. No lo importa ninguna función del servidor (de momento solo la pantalla).
// Lo prueba tests/unit/modules/conta/r22/facturaQbo.test.ts.

import { INTER_400, INTER_600, INTER_700 } from './fuentes/sumied.ts'
import { tamanoDelLogo } from './factura/logo.ts'
import { letrasSeguras } from './pdfLetras.ts'

export interface TrabajadorQbo { nombre: string; cantidad: number; precioCent: number; importeCent: number }

/** Una fila de la factura: una línea con su importe, o un grupo (la gestión laboral) con sus trabajadores debajo. */
export type FilaQbo =
  /** A09 · precioCent puede llevar 2 decimales: un precio de 4 (1,6529 € = 165,29) en una línea partida como Cegid. */
  | { tipo: 'linea'; nombre: string; /** «octubre 2026», o null (un trámite suelto no lleva mes). */ mes: string | null; explicacion: string | null; cantidad: number; precioCent: number; importeCent: number }
  | { tipo: 'grupo'; nombre: string; mes: string | null; explicacion: string | null; trabajadores: TrabajadorQbo[] }

/** R22e · Un suplido: sin IVA y fuera de la base. `frase`: qué es («Notaría y registro constitución»). */
export interface SuplidoQbo { frase: string; cent: number }

export interface DatosFacturaQbo {
  emisor: {
    nombre: string
    nif: string
    /** La dirección, en sus líneas («Avenida …», «28051 Madrid»). */
    direccion: string[]
    /** «teléfono · correo», solo arriba. */
    contacto: string | null
    logo: { base64: string; formato: 'PNG' | 'JPEG' } | null
  }
  /** El número, o null en un borrador: «se pone al emitir». */
  numero: string | null
  /** AAAA-MM-DD, o null en un borrador: «Se pone al emitir». */
  fecha: string | null
  /**
   * R23g · «Periodo del servicio: octubre 2026», debajo de la fecha (art. 6.1.j del Reglamento de facturación: la factura
   * se expide en un mes por un servicio de otro). Los meses de sus líneas; sin ninguno, no se pinta.
   */
  periodo?: string | null
  /** Julio, 22/12 · En una cuota mensual nueva, las líneas que se imprimen en vez de «Periodo del servicio: …». */
  frasePeriodo?: string[] | null
  cliente: { nombre: string; nif: string | null; direccion: string[]; codigo: number | null }
  filas: FilaQbo[]
  /** «Domiciliación bancaria SEPA» con «IBAN ES•• … ••34»; «Transferencia bancaria»; «Tarjeta». */
  pago: { forma: string; detalle: string | null }
  /** FQM1 · recargoCent: el recargo de equivalencia de ese tipo (solo en una factura con recargo). */
  porTipo: { tipo: number; baseCent: number; ivaCent: number; recargoCent?: number }[]
  baseCent: number
  ivaCent: number
  retencion: { pct: number; cent: number } | null
  /** R22e · Los suplidos (sin IVA, fuera de la base). Sin ninguno: vacío o sin el campo. */
  suplidos?: SuplidoQbo[]
  totalCent: number
  /** El cobro: «Pagado el dd/mm/aaaa −importe» y «Pendiente de pago». null: sin cobrar. */
  pagado: { fecha: string; cent: number } | null
  /** Los datos del Registro Mercantil y la cláusula de protección de datos: pendientes de QBO (null: no se pintan). */
  pie: { registro: string | null; datos: string | null }
  /**
   * R23n · Una factura simplificada (serie S, Verifactu F2): arriba «Factura simplificada» y SIN el recuadro del cliente (no
   * lleva destinatario: RD 1619/2012, art. 7). `cliente` no se pinta.
   */
  simplificada?: boolean
  /**
   * FQM1 (Julio, 21/12: «el 100 % de las facturas emitidas, manuales, automáticas o por el proceso que sea, con el mismo
   * formato») · Lo que solo trae una factura hecha a mano en «Nueva factura» (_shared/factura/qboDeVenta.ts). Sin ello, nada
   * cambia en las de «Facturar el mes».
   *   · rectifica: arriba «Factura rectificativa» y «Rectifica la …» (art. 15 RD 1619/2012); sus cifras son la diferencia,
   *     así que sus líneas (lo que debía ser) no tienen por qué sumar la base, como en la V01;
   *   · fechaOperacion: «Fecha de operación: …» si no es la de la factura (art. 6.1.f);
   *   · recargoCent: el recargo de equivalencia, una fila en los totales;
   *   · notas: lo que va debajo, a lo ancho (el motivo de la rectificativa, por qué va sin IVA, el vencimiento, las notas).
   */
  rectifica?: { numero: string; motivo: string; que: string } | null
  fechaOperacion?: string | null
  recargoCent?: number
  notas?: string[]
}

/** Los textos fijos de la maqueta. */
export const QBO_PDF = {
  factura: 'Factura',
  /** R23n · El título de una factura simplificada. */
  simplificada: 'Factura simplificada',
  /** FQM1 · El título de una rectificativa. */
  rectificativa: 'Factura rectificativa',
  sinNumero: 'se pone al emitir',
  sinFecha: 'Se pone al emitir',
  cliente: 'Cliente',
  formaDePago: 'Forma de pago',
  pendiente: 'Pendiente de pago',
  aparte: (n: number) => `Los ${n} trabajadores, en la hoja aparte`,
  /** R22e · La línea y la fila de los totales de los suplidos, y lo que dice debajo de cada uno. */
  suplidos: 'Suplidos',
  sinIva: 'Sin IVA: pagado en nombre del cliente',
} as const
/** R22e · Lo que suman los suplidos de una factura. */
export const suplidosDe = (d: Pick<DatosFacturaQbo, 'suplidos'>) => (d.suplidos ?? []).reduce((t, x) => t + x.cent, 0)
/** Más trabajadores que estos en un grupo: a la hoja aparte. */
export const MAX_TRABAJADORES_EN_LINEA = 10

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-10» → «octubre 2026». */
export const mesDeLinea = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
/**
 * R23g · El periodo del servicio de una factura: los meses de sus filas, en el orden en que salen, sin repetir («octubre 2026»,
 * «septiembre y octubre 2026», «diciembre 2025 y enero 2026»). Una fila sin mes es del mes del servicio de la factura
 * (`delServicio`, «octubre 2026»). Sin ninguno, null.
 */
export function periodoDelServicio(filas: readonly { mes: string | null }[], delServicio: string | null): string | null {
  const meses: string[] = []
  for (const f of filas) { const m = (f.mes ?? delServicio)?.trim(); if (m && !meses.includes(m)) meses.push(m) }
  if (!meses.length) return null
  const anio = (m: string) => m.split(' ').at(-1) ?? ''
  const mismoAnio = meses.every((m) => anio(m) === anio(meses[0]))
  const partes = mismoAnio ? meses.map((m, i) => (i === meses.length - 1 ? m : m.replace(/\s+\d{4}$/, ''))) : meses
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`
}
export const fraseDelPeriodo = (periodo: string) => `Periodo del servicio: ${periodo}`
const frasesDe = (d: { periodo?: string | null; frasePeriodo?: string[] | null }) => d.frasePeriodo ?? (d.periodo ? [fraseDelPeriodo(d.periodo)] : [])
/** AAAA-MM-DD → dd/mm/aaaa. */
export const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
/**
 * A09 · El precio de una fila: con 2 decimales y, si los tiene (una línea partida como Cegid), hasta 4: 165,29 céntimos → «1,6529 €».
 * El importe y los totales, siempre con 2 (eurQbo).
 */
export const precioQbo = (cent: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: 'always' } as Intl.NumberFormatOptions).format(Math.round(cent * 100) / 10_000)} €`
export const eurQbo = (cent: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(cent / 100)} €`
const cant = (x: number) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(x)
const pctQ = (x: number) => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(x)} %`

/**
 * El IBAN oculto, como la maqueta: «IBAN ES•• •••• •••• •••• •••• ••34», con el país real de la cuenta del mandato
 * (hay mandatos BE y DE). GoCardless solo da los últimos dígitos. Sin dígitos, null.
 */
export function ibanOculto(pais: string | null, final: string | null): string | null {
  const f = (final ?? '').replace(/\s+/g, '').slice(-4)
  if (!f) return null
  const p = (pais ?? '').trim().toUpperCase().slice(0, 2) || '••'
  return `IBAN ${p}•• •••• •••• •••• •••• ${'•'.repeat(4 - f.length)}${f}`
}

/** El importe de las filas (un grupo, la suma de sus trabajadores). */
export const importeDeFila = (f: FilaQbo) => (f.tipo === 'linea' ? f.importeCent : f.trabajadores.reduce((t, x) => t + x.importeCent, 0))

/** Lo que tiene que cuadrar antes de pintar nada. Vacío = cuadra. */
export function comprobarFacturaQbo(d: DatosFacturaQbo): string[] {
  const mal: string[] = []
  const lineas = d.filas.reduce((t, f) => t + importeDeFila(f), 0)
  // FQM1 · En una rectificativa las cifras son la diferencia: sus líneas son lo que debía ser, no lo que suma (como la V01).
  if (!d.rectifica && lineas !== d.baseCent) mal.push(`las líneas suman ${eurQbo(lineas)} y la base es ${eurQbo(d.baseCent)}`)
  const base = d.porTipo.reduce((t, x) => t + x.baseCent, 0)
  const iva = d.porTipo.reduce((t, x) => t + x.ivaCent, 0)
  if (base !== d.baseCent) mal.push(`la base por tipos (${eurQbo(base)}) no es la base (${eurQbo(d.baseCent)})`)
  if (iva !== d.ivaCent) mal.push(`el IVA por tipos (${eurQbo(iva)}) no es el IVA (${eurQbo(d.ivaCent)})`)
  const sup = suplidosDe(d)
  for (const x of d.suplidos ?? []) {
    if (!Number.isInteger(x.cent) || x.cent <= 0) mal.push(`un suplido de ${eurQbo(x.cent)}: tiene que ser más de 0`)
    if (!x.frase.trim()) mal.push('un suplido sin decir qué es')
  }
  const rec = d.recargoCent ?? 0
  const recPorTipo = d.porTipo.reduce((t, x) => t + (x.recargoCent ?? 0), 0)
  if (recPorTipo !== rec) mal.push(`el recargo por tipos (${eurQbo(recPorTipo)}) no es el recargo (${eurQbo(rec)})`)
  const total = d.baseCent + d.ivaCent + rec - (d.retencion?.cent ?? 0) + sup
  if (total !== d.totalCent) mal.push(`base + IVA${rec ? ' + recargo' : ''} − retención${sup ? ' + suplidos' : ''} (${eurQbo(total)}) no es el total (${eurQbo(d.totalCent)})`)
  for (const f of d.filas) if (f.tipo === 'grupo' && !f.trabajadores.length) mal.push(`el grupo «${f.nombre}» no tiene ningún trabajador`)
  return mal
}

/** Lo que sale en la línea de cada fila: «Gestoría mensual» + « · octubre 2026». */
export const textoDeFila = (f: { nombre: string; mes: string | null }) => ({ negrita: f.nombre, resto: f.mes ? ` · ${f.mes}` : '' })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsPdfCtor = new (o: { unit: 'mm'; format: 'a4'; orientation: 'portrait' }) => any
type Rgb = [number, number, number]

// Los colores de la maqueta.
const TINTA: Rgb = [0x14, 0x23, 0x2b]
const VERDE: Rgb = [0x0e, 0x6f, 0x6b]
const APOYO: Rgb = [0x4a, 0x5a, 0x61]
const PIE: Rgb = [0x5a, 0x6a, 0x70]
const RAYA: Rgb = [0xdc, 0xe6, 0xe5]
const CAJA: Rgb = [0xf2, 0xf7, 0xf6]

// Medidas de la maqueta, en px: la hoja, sus márgenes (padding 52 56 40), el hueco entre bloques (gap 22) y las
// columnas de la tabla (concepto, 70, 90, 90, con 12 entre columnas).
const MM = 210 / 794
const PT = MM / 0.352778
const HOJA = { ancho: 794, alto: 1123, arriba: 52, lado: 56, abajo: 40 }
const IZQ = HOJA.lado
const DER = HOJA.ancho - HOJA.lado
const HUECO = 22
const COL = { importe: DER, precio: DER - 90 - 12, cant: DER - 90 - 12 - 90 - 12 }
const LH = 1.45
// Inter: ascendente y descendente (en em). En CSS el texto va centrado en su caja de línea.
const ASC = 0.96875
const DESC = 0.2421875

/** A11 · El ancho libre para el logo (px de la maqueta): de la izquierda a la columna de la derecha, con 24 px de aire (el gap de la cabecera). */
export const logoAnchoLibre = (anchoDerecha: number) => DER - IZQ - anchoDerecha - 24

/** El PDF de la factura de QBO, en bytes. Lanza si no cuadra. */
export function facturaQboPdf(JsPDF: JsPdfCtor, d: DatosFacturaQbo): Uint8Array {
  const mal = comprobarFacturaQbo(d)
  if (mal.length) throw new Error(`La factura ${d.simplificada ? d.numero ?? 'simplificada' : `de ${d.cliente.nombre}`} no cuadra: ${mal.join('; ')}`)
  const doc = letrasSeguras(new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }))
  for (const [fichero, nombre, b64] of [['Inter-400.ttf', 'Inter', INTER_400], ['Inter-600.ttf', 'InterSemi', INTER_600], ['Inter-700.ttf', 'InterBold', INTER_700]] as const) {
    doc.addFileToVFS(fichero, b64); doc.addFont(fichero, nombre, 'normal')
  }
  type Letra = 'Inter' | 'InterSemi' | 'InterBold'
  const color = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2])
  const usar = (letra: Letra, px: number, espacio = 0) => { doc.setFont(letra, 'normal'); doc.setFontSize(px * PT); doc.setCharSpace(espacio * MM) }
  const ancho = (t: string, letra: Letra, px: number, espacio = 0) => { usar(letra, px, espacio); return doc.getTextWidth(t) / MM }
  /** Escribe `t` en una caja de línea que empieza en `arriba` (px); x en px; a la derecha si `derecha`. */
  const texto = (t: string, x: number, arriba: number, letra: Letra, px: number, c: Rgb, o: { derecha?: boolean; espacio?: number; caja?: number } = {}) => {
    usar(letra, px, o.espacio ?? 0); color(c)
    const caja = o.caja ?? px * LH
    const base = arriba + (caja - (ASC + DESC) * px) / 2 + ASC * px
    doc.text(t, x * MM, base * MM, { baseline: 'alphabetic', ...(o.derecha ? { align: 'right' } : {}) })
    doc.setCharSpace(0)
  }
  const raya = (y: number, c: Rgb, grosor: number, x0 = IZQ, x1 = DER) => { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(grosor * MM); doc.line(x0 * MM, y * MM, x1 * MM, y * MM) }
  const partir = (t: string, letra: Letra, px: number, w: number): string[] => { usar(letra, px); return doc.splitTextToSize(t, w * MM) }

  // ── El pie (lo que ocupa, para saber dónde acaban las líneas) ───────────────────────────────────────────────
  const pie = [`${d.emisor.nombre} · NIF ${d.emisor.nif}${d.pie.registro ? ` · ${d.pie.registro}` : ''}`, ...(d.pie.datos ? partir(d.pie.datos, 'Inter', 10, DER - IZQ) : [])]
  const altoPie = 1 + 12 + (pie.length + 1) * 10 * LH + pie.length * 4
  const finCuerpo = HOJA.alto - HOJA.abajo - altoPie - HUECO

  // ── Cabecera: el logo a la izquierda; «Factura», el número y la fecha a la derecha ──────────────────────────
  let y = HOJA.arriba
  // FQM1 · El título y lo que va debajo de la fecha en una hecha a mano (rectificativa, fecha de operación).
  const titulo = d.simplificada ? QBO_PDF.simplificada : d.rectifica ? QBO_PDF.rectificativa : QBO_PDF.factura
  const masArriba = [
    ...(d.fechaOperacion && d.fechaOperacion !== d.fecha ? [`Fecha de operación: ${fechaCorta(d.fechaOperacion)}`] : []),
    ...(d.rectifica ? [`Rectifica la ${d.rectifica.numero}`] : []),
  ]
  if (d.emisor.logo) {
    // A11 · El sitio libre: hasta la columna de la derecha (lo más ancho de «Factura», el número, la fecha y el periodo).
    const derecha = Math.max(ancho(titulo, 'InterBold', 26, -0.5), ancho(`Nº ${d.numero ?? QBO_PDF.sinNumero}`, 'InterSemi', 13),
      ancho(`Fecha: ${d.fecha ? fechaCorta(d.fecha) : QBO_PDF.sinFecha}`, 'Inter', 12), ...frasesDe(d).map((l) => ancho(l, 'Inter', 12)),
      ...masArriba.map((l) => ancho(l, 'Inter', 12)))
    const p = doc.getImageProperties(d.emisor.logo.base64)
    const t = tamanoDelLogo({ ancho: p.width, alto: p.height }, 128, logoAnchoLibre(derecha))
    if (t) doc.addImage(d.emisor.logo.base64, d.emisor.logo.formato, IZQ * MM, (y + (128 - t.alto) / 2) * MM, t.ancho * MM, t.alto * MM, undefined, 'FAST')
  }
  let yd = y
  texto(titulo, DER, yd, 'InterBold', 26, VERDE, { derecha: true, espacio: -0.5 }); yd += 26 * LH + 2
  texto(`Nº ${d.numero ?? QBO_PDF.sinNumero}`, DER, yd, 'InterSemi', 13, TINTA, { derecha: true }); yd += 13 * LH + 2
  texto(`Fecha: ${d.fecha ? fechaCorta(d.fecha) : QBO_PDF.sinFecha}`, DER, yd, 'Inter', 12, APOYO, { derecha: true }); yd += 12 * LH
  for (const l of frasesDe(d)) { texto(l, DER, yd, 'Inter', 12, APOYO, { derecha: true }); yd += 12 * LH }
  for (const l of masArriba) { texto(l, DER, yd, 'Inter', 12, APOYO, { derecha: true }); yd += 12 * LH }
  y += Math.max(d.emisor.logo ? 128 : 0, yd - y) + HUECO

  // ── El emisor y el cliente, lado a lado ─────────────────────────────────────────────────────────────────────
  const colW = (DER - IZQ - 24) / 2
  const xCli = IZQ + colW + 24
  // Cada dato en sus líneas: lo que no cabe en su columna se parte, como en la maqueta.
  type Dato = { ls: string[]; letra: Letra; px: number; c: Rgb }
  const dato = (t: string, letra: Letra, px: number, c: Rgb, w: number): Dato => ({ ls: partir(t, letra, px, w), letra, px, c })
  const altoDe = (ds: Dato[]) => ds.reduce((t, x) => t + x.ls.length * x.px * LH + 3, 0) - 3
  const pintar = (ds: Dato[], x: number, arriba: number) => {
    let yy = arriba
    for (const dd of ds) { for (const l of dd.ls) { texto(l, x, yy, dd.letra, dd.px, dd.c); yy += dd.px * LH } yy += 3 }
  }
  const emisor: Dato[] = [dato(d.emisor.nombre, 'InterSemi', 13, TINTA, colW),
    ...[`NIF ${d.emisor.nif}`, ...d.emisor.direccion, ...(d.emisor.contacto ? [d.emisor.contacto] : [])].map((l) => dato(l, 'Inter', 12, TINTA, colW))]
  pintar(emisor, IZQ, y)
  const ye = y + altoDe(emisor)
  const dentro = colW - 32
  const cli: Dato[] = [
    dato(d.cliente.nombre, 'InterSemi', 13, TINTA, dentro),
    ...(d.cliente.nif ? [dato(`NIF ${d.cliente.nif}`, 'Inter', 12, TINTA, dentro)] : []),
    ...d.cliente.direccion.map((l) => dato(l, 'Inter', 12, TINTA, dentro)),
    ...(d.cliente.codigo != null ? [dato(`Código cliente ${d.cliente.codigo}`, 'Inter', 12, APOYO, dentro)] : []),
  ]
  // R23n · Una simplificada no lleva destinatario: sin el recuadro del cliente.
  const altoCaja = d.simplificada ? 0 : 14 + 10 * LH + 3 + altoDe(cli) + 14
  if (!d.simplificada) {
    doc.setFillColor(CAJA[0], CAJA[1], CAJA[2]); doc.roundedRect(xCli * MM, y * MM, colW * MM, altoCaja * MM, 10 * MM, 10 * MM, 'F')
    texto(QBO_PDF.cliente.toUpperCase(), xCli + 16, y + 14, 'InterSemi', 10, VERDE, { espacio: 0.6 })
    pintar(cli, xCli + 16, y + 14 + 10 * LH + 3)
  }
  y = Math.max(ye, y + altoCaja) + HUECO

  // ── Las líneas ─────────────────────────────────────────────────────────────────────────────────────────────
  const cabeza = () => {
    for (const [t, x, der] of [['CONCEPTO', IZQ, false], ['CANT.', COL.cant, true], ['PRECIO', COL.precio, true], ['IMPORTE', COL.importe, true]] as const) {
      texto(t, x, y + 8, 'InterSemi', 10, APOYO, { derecha: der, espacio: 0.5 })
    }
    y += 8 + 10 * LH + 8; raya(y, TINTA, 1.5); y += 1.5
  }
  const anchoConcepto = COL.cant - 70 - 12 - IZQ
  const hojaNueva = () => { doc.addPage(); y = HOJA.arriba; cabeza() }
  /**
   * R22g · El nombre de la fila, partido dentro de la celda del concepto: lo que no cabe detrás de la negrita (el mes y
   * el texto añadido) sigue en las líneas de debajo, sin pisar la cantidad ni los importes.
   */
  const lineasDeNombre = (f: { nombre: string; mes: string | null }) => {
    const { negrita, resto } = textoDeFila(f)
    const wN = ancho(negrita, 'InterSemi', 12)
    if (!resto || wN + ancho(resto, 'Inter', 12) <= anchoConcepto) return { negrita, primera: resto, siguen: [] as string[] }
    const hueco = anchoConcepto - wN - ancho(' ', 'Inter', 12)
    const p = hueco > 40 ? partir(resto.trimStart(), 'Inter', 12, hueco) : ['']
    const sigue = (hueco > 40 ? p.slice(1).join(' ') : resto.trimStart()).trim()
    return { negrita, primera: p[0] ? ` ${p[0].trim()}` : '', siguen: sigue ? partir(sigue, 'Inter', 12, anchoConcepto) : [] }
  }
  /** Pinta el nombre de la fila y devuelve cuántas líneas de más ha ocupado. */
  const nombreDeFila = (f: { nombre: string; mes: string | null }, x: number, arriba: number) => {
    const { negrita, primera, siguen } = lineasDeNombre(f)
    texto(negrita, x, arriba, 'InterSemi', 12, TINTA)
    if (primera) texto(primera, x + ancho(negrita, 'InterSemi', 12), arriba, 'Inter', 12, TINTA)
    siguen.forEach((l, i) => texto(l, x, arriba + (i + 1) * 12 * LH, 'Inter', 12, TINTA))
    return siguen.length
  }
  const importes = (arriba: number, c: number, p: number, i: number, px = 12) => {
    texto(cant(c), COL.cant, arriba, 'Inter', px, TINTA, { derecha: true })
    texto(precioQbo(p), COL.precio, arriba, 'Inter', px, TINTA, { derecha: true })
    texto(eurQbo(i), COL.importe, arriba, 'Inter', px, TINTA, { derecha: true })
  }
  const explicar = (t: string | null) => (t ? partir(t, 'Inter', 11, anchoConcepto) : [])
  const aparte: Extract<FilaQbo, { tipo: 'grupo' }>[] = []
  cabeza()
  for (const f of d.filas) {
    const ex = explicar(f.explicacion)
    const mas = lineasDeNombre(f).siguen.length * 12 * LH
    if (f.tipo === 'linea') {
      const alto = 10 + 12 * LH + mas + ex.length * 11 * LH + 10 + 1
      if (y + alto > finCuerpo) hojaNueva()
      nombreDeFila(f, IZQ, y + 10)
      importes(y + 10, f.cantidad, f.precioCent, f.importeCent)
      ex.forEach((l, i) => texto(l, IZQ, y + 10 + 12 * LH + mas + i * 11 * LH, 'Inter', 11, APOYO))
      y += alto - 1; raya(y + 0.5, RAYA, 1); y += 0.5
      continue
    }
    const enHoja = f.trabajadores.length > MAX_TRABAJADORES_EN_LINEA
    const debajo = enHoja ? [] : f.trabajadores
    const altoGrupo = 10 + 12 * LH + mas + ex.length * 11 * LH + (enHoja ? 10 : 4)
    if (y + altoGrupo + (debajo.length ? 4 + 12 * LH : 0) > finCuerpo) hojaNueva()
    nombreDeFila(f, IZQ, y + 10)
    ex.forEach((l, i) => texto(l, IZQ, y + 10 + 12 * LH + mas + i * 11 * LH, 'Inter', 11, APOYO))
    if (enHoja) {
      // Con más de 10, el grupo lleva su total y los trabajadores van a la hoja aparte.
      const total = importeDeFila(f)
      texto(QBO_PDF.aparte(f.trabajadores.length), IZQ + 16, y + 10 + 12 * LH + mas + ex.length * 11 * LH, 'Inter', 11, APOYO)
      texto(cant(f.trabajadores.length), COL.cant, y + 10, 'Inter', 12, TINTA, { derecha: true })
      texto(eurQbo(total), COL.importe, y + 10, 'Inter', 12, TINTA, { derecha: true })
      y += altoGrupo + 11 * LH
      aparte.push(f)
      raya(y + 0.5, RAYA, 1); y += 1
      continue
    }
    y += altoGrupo
    debajo.forEach((t, i) => {
      const ultima = i === debajo.length - 1
      const alto = 4 + 12 * LH + (ultima ? 10 : 4)
      if (y + alto > finCuerpo) hojaNueva()
      texto(t.nombre, IZQ + 16, y + 4, 'Inter', 12, TINTA)
      importes(y + 4, t.cantidad, t.precioCent, t.importeCent)
      y += alto
    })
    raya(y + 0.5, RAYA, 1); y += 1
  }

  // R22e · Los suplidos: debajo de las líneas con IVA, cada uno en la suya, con «Sin IVA…» debajo.
  for (const x of d.suplidos ?? []) {
    // «Suplidos · <frase>»; si la frase no cabe en la columna, lo que sobra sigue debajo (nunca se corta).
    const neg = ancho(QBO_PDF.suplidos, 'InterSemi', 12) + ancho(' ', 'Inter', 12)
    const resto = partir(`· ${x.frase}`, 'Inter', 12, anchoConcepto - neg)
    const sigue = resto.length > 1 ? partir(resto.slice(1).join(' '), 'Inter', 12, anchoConcepto) : []
    const ex = explicar(QBO_PDF.sinIva)
    const alto = 10 + (1 + sigue.length) * 12 * LH + ex.length * 11 * LH + 10 + 1
    if (y + alto > finCuerpo) hojaNueva()
    texto(QBO_PDF.suplidos, IZQ, y + 10, 'InterSemi', 12, TINTA)
    texto(resto[0] ?? '', IZQ + neg, y + 10, 'Inter', 12, TINTA)
    sigue.forEach((l, i) => texto(l, IZQ, y + 10 + (i + 1) * 12 * LH, 'Inter', 12, TINTA))
    importes(y + 10, 1, x.cent, x.cent)
    ex.forEach((l, i) => texto(l, IZQ, y + 10 + (1 + sigue.length) * 12 * LH + i * 11 * LH, 'Inter', 11, APOYO))
    y += alto - 1; raya(y + 0.5, RAYA, 1); y += 0.5
  }

  // ── La forma de pago y los totales ──────────────────────────────────────────────────────────────────────────
  y += HUECO
  // FQM1 · Con más de un tipo, la base de cada uno (art. 6.1 RD 1619/2012); con recargo, el de cada tipo. Con uno, como siempre.
  const basePorTipo = d.porTipo.length > 1
  const filasTot = 1 + d.porTipo.length * (basePorTipo ? 2 : 1) + d.porTipo.filter((t) => t.recargoCent).length + (d.retencion?.cent ? 1 : 0) + (d.suplidos?.length ? 1 : 0)
  const altoTot = filasTot * (12 * LH + 6) + 2 + 8 + 20 * LH + (d.pagado ? 2 * (12 * LH + 6) : 0)
  if (y + altoTot > finCuerpo + HUECO) { doc.addPage(); y = HOJA.arriba }
  let yp = y + 2
  // FQM1 · Una hecha a mano sin forma de cobro no inventa una: sin el bloque.
  if (d.pago.forma) {
    texto(QBO_PDF.formaDePago.toUpperCase(), IZQ, yp, 'InterSemi', 10, VERDE, { espacio: 0.6 }); yp += 10 * LH + 4
    texto(d.pago.forma, IZQ, yp, 'Inter', 12, TINTA); yp += 12 * LH + 4
    if (d.pago.detalle) { texto(d.pago.detalle, IZQ, yp, 'Inter', 12, APOYO); yp += 12 * LH }
  }
  const xTot = DER - 280
  let yt = y
  const fila = (e: string, v: string, letra: Letra = 'Inter', c: Rgb = TINTA, negativo = false) => {
    texto(e, xTot, yt, letra, 12, c)
    // PDF1 · El negativo, con su signo escrito: «−84,70 €» sale «-84,70 €» (letrasSeguras), y se lee al copiar el texto
    // (antes el signo se dibujaba aparte con una raya y el texto del PDF decía «84,70 €»).
    texto(negativo ? `−${v}` : v, DER, yt, letra, 12, c, { derecha: true })
    yt += 12 * LH + 6
  }
  fila('Base imponible', eurQbo(d.baseCent))
  for (const t of d.porTipo) {
    if (basePorTipo) fila(t.tipo ? `Base al ${pctQ(t.tipo)}` : 'Base sin IVA', eurQbo(t.baseCent))
    fila(`IVA ${pctQ(t.tipo)}`, eurQbo(t.ivaCent))
    if (t.recargoCent) fila(`Recargo de equivalencia (IVA ${pctQ(t.tipo)})`, eurQbo(t.recargoCent))
  }
  if (d.retencion?.cent) fila(`Retención IRPF ${pctQ(d.retencion.pct)}`, eurQbo(d.retencion.cent), 'Inter', TINTA, true)
  if (d.suplidos?.length) fila(QBO_PDF.suplidos, eurQbo(suplidosDe(d)))
  // La raya del total: margin-top 2 y padding-top 8 (el hueco de 6 ya va sumado).
  yt += 2
  raya(yt + 0.75, TINTA, 1.5, xTot, DER); yt += 1.5 + 8
  // «Total» y su importe en la misma línea base (align-items: baseline): la caja del importe, de 20 px.
  const cajaTotal = 20 * LH
  const baseTotal = yt + (cajaTotal - (ASC + DESC) * 20) / 2 + ASC * 20
  usar('InterSemi', 12); color(TINTA); doc.text('Total', xTot * MM, baseTotal * MM, { baseline: 'alphabetic' })
  usar('InterBold', 20); color(VERDE); doc.text(eurQbo(d.totalCent), DER * MM, baseTotal * MM, { baseline: 'alphabetic', align: 'right' })
  yt += cajaTotal + 6
  if (d.pagado) {
    fila(`Pagado el ${fechaCorta(d.pagado.fecha)}`, eurQbo(d.pagado.cent), 'Inter', APOYO, true)
    fila(QBO_PDF.pendiente, eurQbo(d.totalCent - d.pagado.cent), 'InterSemi')
  }

  // FQM1 · Las notas de una hecha a mano, a lo ancho, debajo de la forma de pago y los totales.
  const notas = (d.notas ?? []).filter((x) => x.trim()).flatMap((x) => partir(x, 'Inter', 11, DER - IZQ))
  if (notas.length) {
    y = Math.max(yp, yt) + HUECO
    for (const l of notas) {
      if (y + 11 * LH > finCuerpo + HUECO) { doc.addPage(); y = HOJA.arriba }
      texto(l, IZQ, y, 'Inter', 11, APOYO); y += 11 * LH
    }
  }

  // ── La hoja aparte: los trabajadores de cada grupo que lleva más de 10 ──────────────────────────────────────
  for (const g of aparte) {
    doc.addPage(); y = HOJA.arriba
    texto(`${g.nombre}${g.mes ? ` · ${g.mes}` : ''}`, IZQ, y, 'InterBold', 18, TINTA); y += 18 * LH + 4
    texto(`${d.cliente.nombre} · los ${g.trabajadores.length} trabajadores de esta línea`, IZQ, y, 'Inter', 12, APOYO); y += 12 * LH + HUECO
    cabeza()
    for (const t of g.trabajadores) {
      if (y + 8 + 12 * LH > finCuerpo) hojaNueva()
      texto(t.nombre, IZQ, y + 4, 'Inter', 12, TINTA)
      importes(y + 4, t.cantidad, t.precioCent, t.importeCent)
      y += 8 + 12 * LH
    }
  }

  // ── El pie de cada hoja ───────────────────────────────────────────────────────────────────────────────────
  const n = doc.getNumberOfPages()
  for (let p = 1; p <= n; p++) {
    doc.setPage(p)
    let yf = HOJA.alto - HOJA.abajo - altoPie
    raya(yf + 0.5, RAYA, 1); yf += 1 + 12
    for (const l of pie) { texto(l, IZQ, yf, 'Inter', 10, PIE); yf += 10 * LH + 4 }
    texto(`Página ${p} de ${n}`, DER, yf, 'Inter', 10, PIE, { derecha: true })
  }
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
