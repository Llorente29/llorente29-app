// src/modules/conta/estimacion/banco.ts
//
// BAN1 (13/12) · «Revisar el banco» de un autónomo en estimación (maqueta aprobada de autónomos, #banco): lo puro.
//   · en qué pestaña va cada movimiento (sin casar, por aprobar, aprobados por regla / a mano, apartados, facturas pedidas)
//     según su revisión (conta_banco_revision; sin fila, sin casar);
//   · lo que PROPONE Sumied para cada movimiento sin casar (★), con su porqué en palabras: es solo una propuesta; nada entra
//     en el libro sin que una persona lo procese (decisión de Julio, 13/12);
//   · el resumen antes de procesar (cuántos de cada acción, su importe y qué pasa con cada uno) y el correo de «Pedir la
//     factura».
// Sin red ni base: se prueba suelto (tests/unit/modules/conta/estimacion/banco.test.ts).

import { eur, fechaEs } from './libro'

export type Accion = 'gasto' | 'ingreso' | 'personal' | 'no_gasto' | 'no_ingreso' | 'pedir' | 'buscar' | 'aprobar'
export type Estado = 'por_aprobar' | 'aprobado' | 'apartado' | 'pedida' | 'casado' | 'sin_casar'
export type Pestana = 'sin-casar' | 'por-aprobar' | 'por-regla' | 'a-mano' | 'apartados' | 'pedidas' | 'reglas'

export interface Movimiento {
  id: string
  fecha: string
  /** En céntimos: negativo, un cargo; positivo, un abono. */
  importe: number
  concepto: string
  cuentaId: string
}

export interface Revision {
  movimientoId: string
  estado: Estado
  salida: string | null
  fuente: 'persona' | 'regla' | 'sumied'
  reglaId: string | null
  otroId: string | null
  documento: 'emitida' | 'recibida' | null
  documentoIds: string[]
  propuesta: Propuesta | null
  porque: string
  fueraMargen: boolean
  peticionId: string | null
  lote: string | null
  quien: string | null
  cuando: string
  /** BAN2 · La remesa de GoCardless (payout) de un abono casado con ella. */
  payout?: string | null
}

export interface Propuesta { salida?: string | null; grupo?: string | null; concepto?: string | null; actividad?: string | null; tercero?: string | null; nif?: string | null; destino?: 'otro' | 'recibida'; documento_id?: string | null }

export interface Regla {
  id: string
  numero: number
  contiene: string
  signo: 'cargo' | 'abono'
  aprueba: boolean
  salida: 'gasto' | 'ingreso' | 'personal' | 'no_gasto' | 'no_ingreso'
  grupo: string | null
  concepto: string | null
  importe: number | null
  margen: number
  aprobadaPor: string | null
  aprobadaEn: string | null
  creadaPor: string | null
}

/**
 * C5 (Julio, 21/12) · Una regla guardada en OTRO autónomo del despacho (conta_banco_regla_est de la misma cuenta): el
 * diccionario de comercios. Solo propone (★), nunca aprueba: nada entra en el libro sin procesarlo.
 */
export interface ReglaDespacho { contiene: string; signo: 'cargo' | 'abono'; salida: Regla['salida']; grupo: string | null; empresa: string }

/** Una factura del libro con la que se puede casar (recibida guardada o expedida). */
export interface FacturaLibro {
  id: string; documento: 'emitida' | 'recibida'; fecha: string; numero: string; tercero: string; total: number; casada: boolean
  /** BAN4 · Una expedida del libro que vino de Cegid: sus cobros de GoCardless no se pueden atar uno a uno. */
  deCegid?: true
}

export interface ReglaPropia { contiene: string; salida: Accion }

/** Lo que propone Sumied para un movimiento sin casar. */
export interface Sugerencia { accion: Accion; porque: string; grupo?: string; facturas?: string[]; documento?: 'emitida' | 'recibida' }

// ── Las acciones, en palabras ───────────────────────────────────────────────────────────────────────────────────────

export const ACCIONES_CARGO: readonly Accion[] = ['gasto', 'personal', 'no_gasto', 'pedir', 'buscar']
export const ACCIONES_ABONO: readonly Accion[] = ['ingreso', 'no_ingreso', 'personal', 'buscar']

export function textoAccion(a: Accion, cargo = true): string {
  switch (a) {
    case 'gasto': return 'Aprobar como gasto'
    case 'ingreso': return 'Aprobar como ingreso'
    case 'personal': return 'Es personal'
    case 'no_gasto': return 'No es un gasto'
    case 'no_ingreso': return 'No es un ingreso'
    case 'pedir': return 'Pedir la factura'
    case 'buscar': return 'Buscar la factura'
    case 'aprobar': return cargo ? 'Aprobar como gasto' : 'Aprobar como ingreso'
  }
}

/** La palabra corta de la barra de abajo («Aprobar 1 · No es gasto 1 · Personal 2…»). */
export function textoCorto(a: Accion): string {
  return ({ gasto: 'Aprobar', ingreso: 'Aprobar', aprobar: 'Aprobar', personal: 'Personal', no_gasto: 'No es gasto', no_ingreso: 'No es ingreso', pedir: 'Pedir factura', buscar: 'Buscar factura' } as const)[a]
}

/** Qué pasa con cada acción, para el resumen antes de procesar. */
export function quePasa(a: Accion, para: string | null, sale = false): string {
  switch (a) {
    case 'gasto': case 'ingreso': case 'aprobar': return 'Entran en el libro y en el 130, cada uno con su grupo, casados con su cargo.'
    case 'personal': return 'Se apartan. No van al libro.'
    case 'no_gasto': return 'Se apartan (impuestos, traspasos, préstamos…). No van al libro.'
    case 'no_ingreso': return 'Se apartan (traspaso, devolución…). No van al libro.'
    case 'pedir': return `Un solo correo${para ? ` a ${para}` : ''} con todos. ${sale ? 'Sale al procesar.' : 'NO se envía: queda guardado en «Facturas pedidas» hasta que alguien lo envíe.'} Al llegar cada factura, queda «Por aprobar».`
    case 'buscar': return 'Se casan con las facturas que ya están en el libro: solo las marca como pagadas. Si no hay ninguna, se quedan sin casar.'
  }
}

// ── Las pestañas ────────────────────────────────────────────────────────────────────────────────────────────────────

/** La pestaña de un movimiento por su revisión (sin revisión o deshecho por una persona: sin casar). */
export function pestanaDe(r: Revision | undefined): Pestana {
  if (!r || r.estado === 'sin_casar' || r.estado === 'pedida') return 'sin-casar'
  if (r.estado === 'por_aprobar' || r.estado === 'casado') return 'por-aprobar'
  if (r.estado === 'aprobado') return r.fuente === 'regla' ? 'por-regla' : 'a-mano'
  if (r.estado === 'apartado') return r.fuente === 'regla' ? 'por-regla' : 'apartados'
  return 'sin-casar'
}

export interface Contadores { cargosSinGasto: { n: number; importe: number }; porAprobar: { n: number; importe: number }; abonosSinIngreso: { n: number; importe: number } }

/** Los contadores de arriba, igual que conta_banco_est_contador (lo que leerá el 130). */
export function contar(movs: readonly Movimiento[], revs: ReadonlyMap<string, Revision>): Contadores {
  const c: Contadores = { cargosSinGasto: { n: 0, importe: 0 }, porAprobar: { n: 0, importe: 0 }, abonosSinIngreso: { n: 0, importe: 0 } }
  for (const m of movs) {
    const e = revs.get(m.id)?.estado ?? 'sin_casar'
    if (m.importe < 0 && (e === 'sin_casar' || e === 'pedida')) { c.cargosSinGasto.n++; c.cargosSinGasto.importe -= m.importe }
    if (m.importe < 0 && e === 'por_aprobar') { c.porAprobar.n++; c.porAprobar.importe -= m.importe }
    if (m.importe > 0 && (e === 'sin_casar' || e === 'pedida' || e === 'por_aprobar')) { c.abonosSinIngreso.n++; c.abonosSinIngreso.importe += m.importe }
  }
  return c
}

/**
 * Cuántos movimientos quedan por revisar: la suma de los tres contadores de «Revisar el banco». Es la cifra que enseñan el
 * menú, Bancos y la propia pantalla (regla 9).
 */
export function porRevisar(c: Partial<Record<'cargos_sin_gasto' | 'por_aprobar' | 'abonos_sin_ingreso', { n?: number } | null>> | Contadores): number {
  if ('cargosSinGasto' in c) return c.cargosSinGasto.n + c.porAprobar.n + c.abonosSinIngreso.n
  return Number(c.cargos_sin_gasto?.n ?? 0) + Number(c.por_aprobar?.n ?? 0) + Number(c.abonos_sin_ingreso?.n ?? 0)
}

// ── Lo que propone Sumied ───────────────────────────────────────────────────────────────────────────────────────────

const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()

/**
 * La clave de un concepto para «los próximos iguales» y «Hacer siempre así»: el trozo seguido de palabras de verdad más
 * largo del concepto (sin números ni referencias), como mucho 40 letras. Tiene que ser un trozo SEGUIDO del concepto en
 * mayúsculas, porque la base busca la regla con position(contiene in concepto). «YOIGO - FACTURA-YC2600 · XFERA MOVILES
 * S.A» → «XFERA MOVILES S.A»; «ADEUDO TELEFONIA DE MUESTRA SA» → «TELEFONIA DE MUESTRA SA».
 */
export function claveConcepto(concepto: string): string {
  const alto = concepto.toUpperCase()
  const RUN = /[A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ.,&'-]*(?: +[A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ.,&'-]*)*/g
  const letras = (t: string) => t.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '').length
  const largo = (t: string) => [...(t.match(RUN) ?? [])].sort((x, y) => letras(y) - letras(x))[0] ?? ''
  // El emisor suele ir en el primer trozo («SANITAS S A SEG. · Recibo entidad de previsión»): si ese trozo es de palabras
  // (no una referencia con números), manda; si no, el trozo de palabras más largo de todo el concepto.
  const primero = alto.split('·')[0]
  const delPrimero = largo(primero)
  let mejor = !/[0-9]/.test(primero) && letras(delPrimero) >= 4 ? delPrimero : largo(alto) || alto.trim()
  mejor = mejor.replace(/^(ADEUDO|RECIBO|PAGO TARJ(ETA)?|COMPRA TARJ(ETA)?|TRANSF(ERENCIA)?\.? (A|DE)) +/, '')
  if (mejor.length > 40) mejor = mejor.slice(0, 41).replace(/ +[^ ]*$/, '')
  return mejor.replace(/[ .,&'-]+$/, '').trim() || alto.trim().slice(0, 40)
}

/**
 * Quién manda un abono (el ordenante), leído del concepto: lo de después del «·» («TRANSFER INMEDIATA · AGENCIA DE
 * MUESTRA SA») o lo de después de «TRANSF. DE» / «BIZUM DE» / «ABONO DE». Sin ordenante («TRASPASO», «BIZUM RECIBIDO ·
 * BIZUM»), null. Es un trozo SEGUIDO del concepto en mayúsculas (la base busca la regla con position).
 */
export function ordenanteDe(concepto: string): string | null {
  const alto = concepto.toUpperCase()
  const RUN = /[A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ.,&'-]*(?: +[A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ.,&'-]*)*/g
  const letras = (t: string) => t.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '').length
  const GENERICO = /^(BIZUM|TRANSFERENCIA|TRANSFER|TRANSF|ABONO|INGRESO|RECIBIDO|RECIBIDA|INMEDIATA|SEPA|NOMINA)( |$)/
  let resto: string | null = null
  const punto = alto.indexOf('·')
  if (punto >= 0) resto = alto.slice(punto + 1)
  else {
    const m = /^(TRANSF(ERENCIA)?\.?|BIZUM|ABONO|INGRESO) +(DE|DESDE) +/.exec(alto)
    if (m) resto = alto.slice(m[0].length)
  }
  if (!resto) return null
  const run = [...(resto.match(RUN) ?? [])].sort((x, y) => letras(y) - letras(x))[0]
  if (!run || letras(run) < 3 || GENERICO.test(run.trim())) return null
  let o = run.trim()
  if (o.length > 60) o = o.slice(0, 61).replace(/ +[^ ]*$/, '')
  return o.replace(/[ .,&'-]+$/, '') || null
}

/**
 * La clave de una regla («los próximos iguales», «Hacer siempre así»). En un cargo, la del concepto. En un abono, atada al
 * ordenante (Julio, 13/12): «TRANSFER INMEDIATA» sola casaría con todas las transferencias. Un abono sin ordenante no
 * tiene clave: no se le ofrece la regla (null).
 */
export function claveRegla(concepto: string, cargo: boolean): string | null {
  return cargo ? claveConcepto(concepto) : ordenanteDe(concepto)
}

const EMPRESA = /\b(S\.?L\.?U?|S\.?A\.?U?|S\.?L\.?P|SLU|SAU|SL|SA|S COOP|CB)\b/
const R = {
  cajero: /\b(CAJERO|REINTEGRO CAJ|RETIRADA (DE )?EFECTIVO|DISPOSICION EFECTIVO|ATM)\b/,
  impuesto: /\b(AEAT|AGENCIA TRIBUTARIA|HACIENDA|I\.?R\.?P\.?F|MODELO \d{3}|IMPUESTO|AYTO|AYUNTAMIENTO|IBI)\b/,
  traspaso: /\b(TRASPASO|TRANSFERENCIA ENTRE CUENTAS|ENTRE CUENTAS PROPIAS)\b/,
  prestamo: /\b(PRESTAMO|PRES\.|CUOTA PRESTAMO|AMORTIZACION PRESTAMO)/,
  ss: /\b(TESORERIA GENERAL|SEGURIDAD SOCIAL|TGSS|AUTONOMOS|RETA)\b/,
  comision: /\b(COMISION|COMISIONES|MANTENIMIENTO CUENTA|ED\. EXTRACTO|EXTRACTO|CUOTA TARJETA|CUOTA MANTEN)\b/,
  devolucion: /\b(DEVOLUCION|DEVOL)\b/,
  // R5 (Julio, 21/12) · Consumo que casi nunca es de la actividad: moda, perfumería y cosmética, peluquería y estética,
  // ocio y juego. Solo propone «Es personal» (★): si es del negocio (una peluquera, un fotógrafo), se cambia en la fila.
  consumo: /\b(ZARA|PRIMARK|MANGO|BERSHKA|PULL ?& ?BEAR|STRADIVARIUS|LEFTIES|OYSHO|MASSIMO DUTTI|H ?& ?M|KIKO|SEPHORA|DOUGLAS|DRUNI|PRIMOR|DRUIDE|PERFUMERIA|PELUQUERIA|BARBERIA|LLONGUERAS|ESTETICA|CINES?|YELMO|CINESA|NETFLIX|SPOTIFY|DISNEY ?PLUS|LOTERIA|LOTERIAS|APUESTAS|BET365|CODERE|SPORTIUM|JUGUETES|TOYS)\b/,
}

/**
 * Lo que propone Sumied para un movimiento SIN CASAR, con su porqué. Nada de esto entra en el libro: es la acción que
 * sale ya puesta en la fila (★) y que una persona confirma o cambia antes de procesar. Si no hay nada razonable que
 * decir, null (la fila sale igual, sin acción puesta: regla 7).
 *   1. Una o varias facturas del libro, sin casar, que suman el importe: «Buscar la factura».
 *   2. Lo que una persona ya hizo con el mismo concepto en otro movimiento (aprendido de lo aprobado o apartado).
 *   3. Lo evidente por el concepto: cajero y consumo (moda, cosmética, peluquería, ocio, juego; R5) → personal; impuestos, traspasos y préstamos → no es un gasto; la Seguridad
 *      Social → gasto 08; comisiones del banco → gasto 21; devoluciones de Hacienda → no es un ingreso.
 *   4. Un cargo de una empresa (S.L., S.A.…) sin factura en el libro: «Pedir la factura».
 */
export function proponer(m: Movimiento, o: { facturas: readonly FacturaLibro[]; hechas: readonly { clave: string; accion: Accion; fecha: string; grupo?: string }[]; despacho?: readonly ReglaDespacho[] }): Sugerencia | null {
  const cargo = m.importe < 0
  const imp = Math.abs(m.importe)
  const c = normal(m.concepto)
  const doc: 'emitida' | 'recibida' = cargo ? 'recibida' : 'emitida'
  const libres = o.facturas.filter((f) => f.documento === doc && !f.casada && Math.abs(diasEntre(f.fecha, m.fecha)) <= 120)
  // 1 · Una factura del mismo importe, o dos del mismo tercero que suman el importe.
  // BAN4 · Con varias del mismo importe (cuotas iguales), la de quien nombra el banco, si solo es una.
  const iguales = libres.filter((f) => f.total === imp)
  const una = iguales.length > 1 ? iguales.filter((f) => primerasPalabras(f.tercero).some((p) => c.includes(p))) : iguales
  if (una.length === 1) {
    const f = una[0]
    return { accion: 'buscar', documento: doc, facturas: [f.id], porque: `Mismo importe (${eur(imp)} €) que la factura ${f.numero} de ${f.tercero}, que ya está en el libro: casarla solo la marca como ${cargo ? 'pagada' : 'cobrada'}.` }
  }
  const porTercero = new Map<string, FacturaLibro[]>()
  for (const f of libres) porTercero.set(f.tercero, [...(porTercero.get(f.tercero) ?? []), f])
  for (const [tercero, fs] of porTercero) {
    if (fs.length < 2 || fs.length > 6) continue
    const suma = fs.reduce((s, f) => s + f.total, 0)
    if (suma === imp && primerasPalabras(tercero).some((p) => c.includes(p))) {
      return { accion: 'buscar', documento: doc, facturas: fs.map((f) => f.id), porque: `Son las facturas ${fs.map((f) => f.numero).join(' y ')} de ${tercero}: suman ${eur(imp)} €, lo mismo que el ${cargo ? 'cargo' : 'abono'}.` }
    }
  }
  // 2 · Lo que una persona ya hizo con el mismo concepto.
  const clave = claveConcepto(m.concepto)
  const antes = o.hechas.filter((h) => h.clave === clave && (cargo ? h.accion !== 'ingreso' && h.accion !== 'no_ingreso' : h.accion !== 'gasto' && h.accion !== 'no_gasto'))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
  if (antes && clave.length >= 4) {
    return { accion: antes.accion, ...(antes.grupo ? { grupo: antes.grupo } : {}), porque: `Igual que el del ${fechaEs(antes.fecha)} con el mismo concepto, que se hizo así («${textoAccion(antes.accion, cargo)}»).` }
  }
  // 2b · C5 · El diccionario del despacho: lo que otro autónomo del despacho tiene en una regla guardada para el mismo
  // texto (como la busca la base: el texto de la regla dentro del concepto). Solo si todas las que encajan dicen lo mismo.
  const delDespacho = (o.despacho ?? []).filter((r) => r.signo === (cargo ? 'cargo' : 'abono') && normal(r.contiene).trim().length >= 3 && c.includes(normal(r.contiene).trim()))
  if (delDespacho.length && new Set(delDespacho.map((r) => `${r.salida}:${r.grupo ?? ''}`)).size === 1) {
    const r = delDespacho[0]
    const empresas = [...new Set(delDespacho.map((x) => x.empresa))]
    const en = empresas.length === 1 ? `en ${empresas[0]}` : `en ${empresas.length} clientes del despacho (${empresas.slice(0, 3).join(', ')}${empresas.length > 3 ? '…' : ''})`
    return { accion: r.salida, ...(r.grupo ? { grupo: r.grupo } : {}),
      porque: `Diccionario del despacho: ${en} hay una regla «${r.contiene}» que lo hace así («${textoAccion(r.salida, cargo)}»). Solo lo propone: no entra en el libro hasta que lo proceses.` }
  }
  // 3 · Lo evidente por el concepto.
  if (cargo) {
    if (R.traspaso.test(c)) return { accion: 'no_gasto', porque: 'Traspaso entre cuentas: el dinero no sale de la titular; no es un gasto.' }
    if (R.cajero.test(c)) return { accion: 'personal', porque: 'Retirada de efectivo en cajero, sin ticket: si no hay un gasto detrás, es personal.' }
    if (R.impuesto.test(c)) return { accion: 'no_gasto', porque: 'Pago de un impuesto (Hacienda o el ayuntamiento): el IRPF y el IVA no son gasto del libro. Si es un tributo de la actividad, cámbialo a «Aprobar como gasto».' }
    if (R.prestamo.test(c)) return { accion: 'no_gasto', porque: 'Cuota de un préstamo: la devolución del capital no es gasto; los intereses, si son de la actividad, sí.' }
    if (R.ss.test(c)) return { accion: 'gasto', grupo: '08', porque: 'Recibo de la Seguridad Social (cuota de autónomos): gasto del grupo 08.' }
    if (R.comision.test(c)) return { accion: 'gasto', grupo: '21', porque: 'Comisión del banco: gasto financiero del grupo 21, sin factura.' }
    if (R.consumo.test(c)) return { accion: 'personal', porque: 'Parece un gasto de consumo (ropa, cosmética, peluquería, ocio o juego): casi nunca es de la actividad. Si lo es, cámbialo a «Aprobar como gasto».' }
    if (EMPRESA.test(c)) return { accion: 'pedir', porque: 'Cargo de una empresa y no hay ninguna factura suya en el libro: pídesela al cliente.' }
    return null
  }
  if (R.devolucion.test(c) && R.impuesto.test(c)) return { accion: 'no_ingreso', porque: 'Abono de la Agencia Tributaria: es la devolución de un impuesto, no un ingreso de la actividad.' }
  if (R.traspaso.test(c)) return { accion: 'no_ingreso', porque: 'Traspaso entre cuentas: no es un ingreso de la actividad.' }
  return null
}

const primerasPalabras = (t: string) => normal(t).replace(/[^A-ZÑ ]/g, ' ').split(' ').filter((p) => p.length > 3 && !['EJEMPLO'].includes(p)).slice(0, 2)

export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000)
}

// ── El resumen antes de procesar ────────────────────────────────────────────────────────────────────────────────────

export interface Marcada { mov: Movimiento; accion: Accion }
export interface LineaResumen { accion: Accion; cuantos: number; importe: number }

/**
 * R2 (Julio, 21/12) · Lo que acaba de elegir una persona en esta misma revisión se propone (★) a los demás sin casar
 * del mismo concepto que Sumied no sabía qué eran. Solo propone: nada se marca ni entra en el libro sin procesarlo.
 * No se copia «Buscar la factura» (cada cargo tiene la suya) y se respeta el signo (un cargo no copia un ingreso).
 */
export function comoLoElegido(m: Movimiento, elegidas: readonly { id: string; concepto: string; fecha: string; cargo: boolean; accion: Accion; grupo?: string | null }[]): Sugerencia | null {
  const clave = claveConcepto(m.concepto)
  if (clave.length < 4) return null
  const cargo = m.importe < 0
  const vale = (a: Accion) => a !== 'buscar' && a !== 'aprobar' && (cargo ? a !== 'ingreso' && a !== 'no_ingreso' : a !== 'gasto' && a !== 'no_gasto' && a !== 'pedir')
  const x = elegidas.filter((e) => e.id !== m.id && e.cargo === cargo && vale(e.accion) && claveConcepto(e.concepto) === clave)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
  if (!x) return null
  return { accion: x.accion, ...(x.grupo ? { grupo: x.grupo } : {}), porque: `Como el del ${fechaEs(x.fecha)} con el mismo concepto, que acabas de elegir («${textoAccion(x.accion, cargo)}»).` }
}

// ── Tanda 2 (Julio, 21/12): agrupar los iguales, ordenar y buscar en «Sin casar» ────────────────────────────────────

/** Los movimientos del mismo concepto y signo, juntos (C1). Uno solo, o sin concepto que los una, va en su grupo de uno. */
export interface Iguales { clave: string; movs: Movimiento[] }
export type Orden = { campo: 'fecha' | 'importe' | 'concepto'; sube: boolean }
export const ORDEN_DE_SIEMPRE: Orden = { campo: 'fecha', sube: true }

export function agruparIguales(ms: readonly Movimiento[], agrupar: boolean): Iguales[] {
  const out: Iguales[] = []
  const por = new Map<string, Iguales>()
  for (const m of ms) {
    const c = claveConcepto(m.concepto)
    const clave = agrupar && c.length >= 4 ? `${m.importe < 0 ? 'cargo' : 'abono'}:${c}` : `uno:${m.id}`
    const g = por.get(clave)
    if (g) g.movs.push(m)
    else { const n = { clave, movs: [m] }; por.set(clave, n); out.push(n) }
  }
  return out
}

/** El importe de un grupo (la suma, con su signo) y su fecha (la primera). */
export const sumaDe = (g: Iguales): number => g.movs.reduce((s, m) => s + m.importe, 0)

/** C3 · Por fecha (la primera del grupo), por importe (el grande primero al bajar) o por concepto. Estable. */
export function ordenarIguales(gs: readonly Iguales[], o: Orden): Iguales[] {
  const val = (g: Iguales): number | string => (o.campo === 'fecha' ? g.movs[0].fecha : o.campo === 'importe' ? Math.abs(sumaDe(g)) : g.movs[0].concepto.toUpperCase())
  return gs.map((g, i) => ({ g, i })).sort((a, b) => {
    const x = val(a.g), y = val(b.g)
    const c = x < y ? -1 : x > y ? 1 : 0
    return (o.sube ? c : -c) || a.i - b.i
  }).map((x) => x.g)
}

/** R6 · Lo escrito: en el concepto (sin acentos ni mayúsculas) o en el importe («17,30», «17.3», «-17,30»). */
export function buscarMovimientos(ms: readonly Movimiento[], escrito: string): Movimiento[] {
  const t = normal(escrito.trim())
  if (!t) return [...ms]
  const cifra = /^[-−+]?\d+([.,]\d{1,2})?$/.test(t) ? Math.round(Math.abs(Number(t.replace('−', '-').replace(',', '.'))) * 100) : null
  return ms.filter((m) => normal(m.concepto).includes(t) || (cifra !== null && Math.abs(m.importe) === cifra))
}

/** Cuántos de cada acción y su importe, en el orden de la maqueta (aprobar, personal, no es, pedir, buscar). */
export function resumir(marcadas: readonly Marcada[]): { lineas: LineaResumen[]; total: { cuantos: number; importe: number } } {
  const orden: Accion[] = ['gasto', 'ingreso', 'aprobar', 'personal', 'no_gasto', 'no_ingreso', 'pedir', 'buscar']
  const m = new Map<Accion, LineaResumen>()
  for (const x of marcadas) {
    const l = m.get(x.accion) ?? { accion: x.accion, cuantos: 0, importe: 0 }
    l.cuantos++; l.importe += Math.abs(x.mov.importe); m.set(x.accion, l)
  }
  const lineas = orden.map((a) => m.get(a)).filter((l): l is LineaResumen => !!l)
  return { lineas, total: { cuantos: marcadas.length, importe: lineas.reduce((s, l) => s + l.importe, 0) } }
}

/** «Hola, Marta:» con el nombre de pila de «APELLIDOS, NOMBRE» (como ERP10 guarda a los autónomos); si no, «Hola:». */
export function saludo(razonSocial: string | null | undefined): string {
  const r = (razonSocial ?? '').trim()
  const nombre = r.includes(',') ? r.split(',').pop()!.trim() : ''
  if (!nombre) return 'Hola:'
  const bonito = nombre.toLowerCase().replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase())
  return `Hola, ${bonito.split(' ')[0]}:`
}

export interface CargoPedido { fecha: string; proveedor: string; importe: number }

/** Un cargo en el correo. La misma línea se guarda para el recordatorio, que lleva solo las que sigan faltando. */
export const lineaPedida = (c: CargoPedido) => `${fechaEs(c.fecha)} · ${c.proveedor} · ${eur(Math.abs(c.importe))} €`

/** El correo de «Pedir la factura»: asunto y cuerpo, tal cual le llega al autónomo. */
export function correoPedir(o: { razonSocial: string | null; cuenta: string; despacho: string; cargos: readonly CargoPedido[] }): { asunto: string; cuerpo: string } {
  const n = o.cargos.length
  const asunto = n === 1 ? 'Nos falta 1 factura de tu banco' : `Nos faltan ${n} facturas de tu banco`
  const lineas = o.cargos.map((c) => `  · ${lineaPedida(c)}`)
  const cuerpo = [
    saludo(o.razonSocial), '',
    `En tu ${o.cuenta} hay ${n === 1 ? 'este cargo del que' : 'estos cargos de los que'} no tenemos factura:`, '',
    ...lineas, '',
    'Responde a este correo con el PDF o una foto.',
    'Si alguno no es un gasto del negocio, dínoslo y lo apartamos.', '',
    'Un saludo,', o.despacho,
  ].join('\n')
  return { asunto, cuerpo }
}

/** El proveedor que se lee en el concepto del banco: sin la operación delante («ADEUDO», «PAGO TARJ», «TRANSF. A»…). */
export function proveedorDelConcepto(concepto: string): string {
  return normal(concepto).split('·')[0].replace(/^(ADEUDO|RECIBO|PAGO TARJ(ETA)?|PAGO|COMPRA TARJ(ETA)?|TRANSF(ERENCIA)?\.? (A|DE)|BIZUM (A|DE))\s+/, '').trim()
}

/** El trimestre (1 a 4) de un año: del día 1 al último. */
export function trimestre(anio: number, t: 1 | 2 | 3 | 4): { desde: string; hasta: string } {
  const m1 = (t - 1) * 3 + 1
  const ultimo = new Date(Date.UTC(anio, m1 + 2, 0)).getUTCDate()
  return { desde: `${anio}-${String(m1).padStart(2, '0')}-01`, hasta: `${anio}-${String(m1 + 2).padStart(2, '0')}-${ultimo}` }
}

/** El día que cae d días después ('YYYY-MM-DD'). */
export function sumarDias(iso: string, d: number): string {
  const t = new Date(`${iso}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + d)
  return t.toISOString().slice(0, 10)
}
