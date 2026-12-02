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
//   Y el cuadre: cobrado del mes = 1 + 2 + 3 + 4 + cobros por añadir + pendientes, con su diferencia (0,00 €).
// R23p (Julio, 30/11) · En el 4, el nombre es el de la factura: el de su ficha de Sumied y, sin ficha, el nombre fiscal de
// Cegid, con su código; nunca «Sin cliente» si Cegid tiene nombre. Un pago sin número de factura va en su fila, con su cobro y
// por qué no lo tiene (dos sin número no se juntan en una). Y en el cuadre, los cobros ya resueltos que aún no están en una
// factura (los de «Añadir N cobros a las facturas») van en su fila, aparte de los pendientes de verdad.
// R23w (Julio, 01/12) · Y lo cobrado por vía (GoCardless, banco, tarjeta): `porVia`, de las partes de cada cobro con las mismas
// reglas que el cuadre (apartadoDeParte), con las facturas que mezclan vías. Lo prueba tests/unit/modules/conta/r23w/porVia.test.ts.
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
/** R23p · De quién es una factura de Cegid: su código de cliente, el nombre de su ficha de Sumied (si la tiene) y su nombre fiscal. */
export interface FacturaCegidNombre { cliente: number | null; nombreFicha: string | null; nombreFiscal: string | null }
/** R23p · Los cobros ya resueltos que aún no están en una factura: sus claves y cuántos son (lo que dice «Añadir N cobros»). */
export interface PorAnadir { claves: readonly string[]; cobros: number }
export interface ExtrasResumen {
  /** Las facturas de Cegid que se pagan este mes, por su número entero («2026/1/2745») o corto («1/2745»). */
  facturasCegid?: ReadonlyMap<string, FacturaCegidNombre> | null
  porAnadir?: PorAnadir | null
}
export interface CuadreResumen {
  cobradoCent: number
  normalesCent: number
  simplificadasCent: number
  suplidosCent: number
  pagosCent: number
  /** R23p · Cobros ya resueltos que aún no están en una factura (se meten con «Añadir N cobros a las facturas»). */
  porAnadirCent: number
  porAnadirCobros: number
  pendientesCent: number
  /** R23p · Cuántos cobros tienen algo pendiente de verdad. */
  pendientesCobros: number
  diferenciaCent: number
  cuadra: boolean
}
/**
 * R23w (Julio, 01/12: QBO ha visto errores) · Lo cobrado, por cómo se cobró: GoCardless, banco o tarjeta. De cada vía, cuántos
 * cobros y cuánto, y en qué apartado del cuadre acaba cada euro. Sale de las partes de cada cobro de la relación del mes: las
 * mismas reglas que el cuadre, así que las vías suman lo cobrado y cada apartado suma lo mismo que en el cuadre.
 */
export interface ViaResumen {
  via: string
  /** «GoCardless», «Banco», «Tarjeta» (o la vía tal cual, si es otra). */
  titulo: string
  cobros: number
  cent: number
  normalesCent: number
  simplificadasCent: number
  suplidosCent: number
  pagosCent: number
  porAnadirCent: number
  pendientesCent: number
  /** Lo que el cobro no reparte (su diferencia en la relación): debe ser 0. */
  sinRepartirCent: number
  /** En cuántas facturas distintas va (nuevas del mes, simplificadas y facturas que ya existían). */
  facturas: number
  facturasNuevas: number
  simplificadas: number
  facturasAnteriores: number
}
/** R23w · Una factura con cobros de más de una vía: se cuenta una vez, y se ve qué parte viene de cada una. */
export interface FacturaMixta { factura: string; vias: { via: string; cobros: number; cent: number }[]; cent: number }
export interface PorVia {
  vias: ViaResumen[]
  gocardless: ViaResumen
  /** Banco, tarjeta y cualquier otra vía que no sea GoCardless, juntas (su desglose, en `vias`). */
  bancoYTarjeta: ViaResumen
  mixtas: FacturaMixta[]
  /** Las vías de cada factura del mes, por su clave («1|101», «3|902001», «S|<cobro>», «ant|2026/1/2275»), en su orden. */
  viasDeFactura: ReadonlyMap<string, readonly string[]>
  cobradoCent: number
  diferenciaCent: number
  cuadra: boolean
}
export interface ResumenMes {
  mes: string
  porVia: PorVia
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
  porVia: { titulo: 'Cobrado por: GoCardless, banco y tarjeta', frase: 'Lo cobrado del mes, separado por cómo se cobró: los recibos de GoCardless por un lado; las transferencias al banco y los pagos con tarjeta por otro. De cada uno, en qué apartado acaba cada euro. Una factura con cobros de las dos cosas se cuenta una vez.' },
  mixtas: { titulo: 'Facturas con cobros de GoCardless y de banco o tarjeta', frase: 'La misma factura lleva cobros de las dos vías. En los totales cuenta una sola vez; aquí se ve qué parte viene de cada una.' },
  cuadre: { titulo: 'El cuadre', frase: 'Todo lo cobrado del mes está en uno de los cuatro apartados, en los cobros que faltan por añadir a una factura o en pendientes: cobrado = 1 + 2 + 3 + 4 + por añadir + pendientes.' },
} as const
export const TEXTO_SUPLIDO = 'No se hace factura: se factura cuando termine el trámite'

const nombreDe = (nombre: string | null, codigo: number | null) => (nombre ? `${nombre}${codigo != null ? ` (${codigo})` : ''}` : codigo != null ? `Cliente ${codigo}` : 'Sin cliente')
/** «2026/1/2745» → «1/2745» (el número corto de Cegid, sin el ejercicio). */
const corto = (n: string) => n.replace(/^\d{4}\//, '')
/** La clave del cobro de una línea: sin «:recargo», «:reparto» ni «:l2» (las líneas de un mismo cobro). */
export const claveDelCobro = (k: string) => k.replace(/(:(recargo|reparto|l\d+))+$/, '')
/**
 * R23p · De quién es una factura que ya existía: el nombre de su ficha de Sumied; si no tiene ficha, el nombre fiscal de Cegid;
 * los dos con su código de cliente de Cegid. Solo sin nada de Cegid, el del cobro.
 */
export function nombreDeFactura(f: FacturaCegidNombre | null | undefined, delCobro: string): string {
  const nombre = f?.nombreFicha?.trim() || f?.nombreFiscal?.trim() || null
  if (nombre) return nombreDe(nombre, f?.cliente ?? null)
  return f?.cliente != null && delCobro === 'Sin cliente' ? `Cliente ${f.cliente}` : delCobro
}
const ESTADOS_ASIENTO: Record<string, string> = { propuesto: 'propuesto (por validar)', borrador: 'en borrador', validado: 'validado' }

export function resumenDelMes(rel: Relacion, simpl: SimplificadasMes | null, contasimple: ContasimpleResumen | null, extras: ExtrasResumen = {}): ResumenMes {
  // 1 · Las normales: las de Sumied de la serie 1 y la 3 (emitidas o por emitir) y Contasimple aún sin emitir.
  const deSumied = rel.facturas.filter((f) => f.origen === 'sumied' && !f.simplificada)
  const csClaves = new Set((contasimple?.facturas ?? []).flatMap((f) => f.cobros))
  const series = new Map<string, FacturaNormal[]>()
  const poner = (serie: string, f: FacturaNormal) => series.set(serie, [...(series.get(serie) ?? []), f])
  for (const f of deSumied) poner(f.serie ?? '1', { numero: f.numero, cliente: f.cliente, nombre: nombreDe(f.nombre, f.cliente), totalCent: f.totalCent, estado: f.estado })
  // R23u · La relación del mes ya lleva las de Contasimple por emitir (y la 3/54 del banco): no se cuentan dos veces.
  const yaEn3 = new Set(deSumied.filter((f) => (f.serie ?? '1') === '3').map((f) => f.cliente))
  for (const f of contasimple?.facturas ?? []) {
    if (yaEn3.has(f.cliente)) continue
    poner('3', { numero: null, cliente: f.cliente, nombre: nombreDe(f.nombre, f.cliente), totalCent: f.total_cent, estado: 'por_emitir' })
  }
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
  const pagos = new Map<string, { factura: string; nombre: string; cent: number; queda: string | null }>()
  const deCegid = (n: string) => extras.facturasCegid?.get(n) ?? extras.facturasCegid?.get(corto(n)) ?? null
  const porAnadir = new Set((extras.porAnadir?.claves ?? []).map(claveDelCobro))
  let simplCent = 0, csCent = 0, anadirCent = 0
  const conPendiente = new Set<string>()
  // R23w · Por vía: lo de cada cobro, con las mismas reglas que el cuadre; y en qué facturas va (para ver las que mezclan vías).
  const vias = new Map<string, ViaResumen>()
  const facturasDe = new Map<string, { nombre: string; vias: Map<string, { cobros: Set<string>; cent: number }> }>()
  const enFactura = (k: string, nombre: string, via: string, clave: string, cent: number) => {
    const f = facturasDe.get(k) ?? { nombre, vias: new Map() }
    const v = f.vias.get(via) ?? { cobros: new Set<string>(), cent: 0 }
    v.cobros.add(clave); v.cent += cent
    f.vias.set(via, v); facturasDe.set(k, f)
  }
  const tipoFactura = new Map<string, 'nueva' | 'simplificada' | 'anterior'>()
  for (const c of rel.cobros) {
    const via = c.via || 'Otra'
    const v = vias.get(via) ?? viaVacia(via)
    v.cobros += 1; v.cent += c.importeCent; v.sinRepartirCent += c.importeCent
    vias.set(via, v)
    const nombreCobro = nombreDe(c.nombre, c.cliente)
    for (const p of c.partes) {
      v.sinRepartirCent -= p.cent
      const ap = apartadoDeParte(c.clave, p, csClaves, porAnadir)
      v[`${ap}Cent`] += p.cent
      if (ap === 'pagos') {
        const k = p.factura ? `ant|${p.factura}` : `ant|sin:${c.clave}`
        tipoFactura.set(k, 'anterior'); enFactura(k, p.factura ? `${p.factura} · ${nombreDeFactura(deCegid(p.factura), nombreCobro)}` : `Sin número · ${nombreCobro}`, via, c.clave, p.cent)
      } else if (ap === 'simplificadas') {
        const k = `S|${p.factura ?? c.clave}`
        tipoFactura.set(k, 'simplificada'); enFactura(k, `${p.factura ?? 'Simplificada por emitir'} · ${cobroEnPalabras({ fecha: c.fecha, via: c.via, cent: c.importeCent })}`, via, c.clave, p.cent)
      } else if (ap === 'normales') {
        const serie = p.que === 'pendiente' ? '3' : p.serie ?? '1'
        const k = c.cliente != null ? `${serie}|${c.cliente}` : `${serie}|${p.factura ?? c.clave}`
        tipoFactura.set(k, 'nueva'); enFactura(k, `${p.factura ? `${p.factura} · ` : serie === '3' ? 'Contasimple · ' : ''}${nombreCobro}`, via, c.clave, p.cent)
      }
      if (p.que === 'suplido_recibido') {
        const a = p.asiento
        lista3.push({ titular: p.titular ?? nombreDe(c.nombre, c.cliente), fecha: c.fecha, cent: p.cent, cuenta: `${p.cuenta ?? '555'}${p.titular ? ` ${p.titular}` : ''}`,
          asiento: a ? `Asiento ${a.numero != null ? `nº ${a.numero} ` : ''}${ESTADOS_ASIENTO[a.estado] ?? a.estado}${a.fecha ? ` del ${fechaCorta(a.fecha)}` : ''}: banco a la ${p.cuenta ?? '555'}, ${euros(a.cent)}` : 'Sin asiento propuesto' })
      } else if (p.que === 'existente' && p.factura) {
        const ya = pagos.get(p.factura)
        pagos.set(p.factura, { factura: p.factura, nombre: ya?.nombre ?? nombreDeFactura(deCegid(p.factura), nombreDe(c.nombre, c.cliente)), cent: (ya?.cent ?? 0) + p.cent, queda: null })
      } else if (p.que === 'existente') {
        // Sin número de factura: cada cobro en su fila, con qué cobro es y por qué no se sabe la factura (nunca juntos).
        const k = `sin:${c.clave}`
        const ya = pagos.get(k)
        pagos.set(k, { factura: 'Sin número', nombre: c.nombre || c.cliente != null ? nombreDe(c.nombre, c.cliente) : 'Sin cliente en el CRM',
          cent: (ya?.cent ?? 0) + p.cent, queda: `${cobroEnPalabras({ fecha: c.fecha, via: c.via, cent: c.importeCent })}. ${p.porque}`.trim() })
      } else if (p.que === 'nueva' && p.simplificada) simplCent += p.cent
      else if (p.que === 'pendiente' && csClaves.has(c.clave)) csCent += p.cent
      else if (p.que === 'pendiente' && porAnadir.has(claveDelCobro(c.clave))) anadirCent += p.cent
      else if (p.que === 'pendiente' && p.cent) conPendiente.add(c.clave)
    }
  }
  const acuenta = new Map(rel.pagosACuenta.map((x) => [x.factura, x]))
  const lista4: PagoResumen[] = [...pagos.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([, x]) => {
    const ac = acuenta.get(x.factura)
    return { factura: x.factura, nombre: x.nombre, pagadoMesCent: x.cent,
      queda: x.queda ?? (ac ? pagoACuentaEnPalabras(ac).replace(/^Pago a cuenta: este mes [^·]+· ?/, '') : 'Pagada entera: le queda 0,00 €') }
  })

  for (const [k, f] of facturasDe) {
    for (const via of f.vias.keys()) {
      const v = vias.get(via)!
      v.facturas += 1
      const t = tipoFactura.get(k)
      if (t === 'nueva') v.facturasNuevas += 1
      else if (t === 'simplificada') v.simplificadas += 1
      else v.facturasAnteriores += 1
    }
  }
  const orden = (a: string) => (a === 'GoCardless' ? 0 : a === 'Banco' ? 1 : a === 'Tarjeta' ? 2 : 3)
  const listaVias = [...vias.values()].sort((a, b) => orden(a.via) - orden(b.via) || a.via.localeCompare(b.via, 'es'))
  const gocardless = vias.get('GoCardless') ?? viaVacia('GoCardless')
  const bancoYTarjeta = sumarVias('Banco y tarjeta', listaVias.filter((x) => x.via !== 'GoCardless'))
  // Una factura con cobros de más de una vía cuenta una vez en el total de facturas.
  bancoYTarjeta.facturas = 0; bancoYTarjeta.facturasNuevas = 0; bancoYTarjeta.simplificadas = 0; bancoYTarjeta.facturasAnteriores = 0
  for (const [k, f] of facturasDe) {
    if (![...f.vias.keys()].some((x) => x !== 'GoCardless')) continue
    bancoYTarjeta.facturas += 1
    const t = tipoFactura.get(k)
    if (t === 'nueva') bancoYTarjeta.facturasNuevas += 1
    else if (t === 'simplificada') bancoYTarjeta.simplificadas += 1
    else bancoYTarjeta.facturasAnteriores += 1
  }
  const mixtas: FacturaMixta[] = [...facturasDe.values()].filter((f) => f.vias.size > 1)
    .map((f) => ({ factura: f.nombre,
      vias: [...f.vias.entries()].sort(([a], [b]) => orden(a) - orden(b)).map(([via, x]) => ({ via, cobros: x.cobros.size, cent: x.cent })),
      cent: [...f.vias.values()].reduce((t, x) => t + x.cent, 0) }))
    .sort((a, b) => a.factura.localeCompare(b.factura, 'es', { numeric: true }))
  const viasDeFactura = new Map([...facturasDe.entries()].map(([k, f]) => [k, [...f.vias.keys()].sort((a, b) => orden(a) - orden(b))]))
  const porVia: PorVia = { vias: listaVias, gocardless, bancoYTarjeta, mixtas, viasDeFactura, cobradoCent: rel.cobradoCent,
    diferenciaCent: rel.cobradoCent - gocardless.cent - bancoYTarjeta.cent, cuadra: false }
  porVia.cuadra = porVia.diferenciaCent === 0

  const cuadre: CuadreResumen = {
    cobradoCent: rel.cobradoCent,
    normalesCent: rel.nuevaCent - simplCent + csCent,
    simplificadasCent: simplCent,
    suplidosCent: rel.suplidoRecibidoCent,
    pagosCent: rel.existenteCent,
    porAnadirCent: anadirCent,
    porAnadirCobros: extras.porAnadir?.cobros ?? 0,
    pendientesCent: rel.pendienteCent - csCent - anadirCent,
    pendientesCobros: conPendiente.size,
    diferenciaCent: 0,
    cuadra: false,
  }
  cuadre.diferenciaCent = cuadre.cobradoCent - cuadre.normalesCent - cuadre.simplificadasCent - cuadre.suplidosCent - cuadre.pagosCent - cuadre.porAnadirCent - cuadre.pendientesCent
  cuadre.cuadra = cuadre.diferenciaCent === 0
  return {
    mes: rel.mes, porVia, normales,
    simplificadas: { lista: lista2, totalCent: lista2.reduce((t, x) => t + x.cent, 0) },
    suplidos: { lista: lista3, totalCent: lista3.reduce((t, x) => t + x.cent, 0) },
    pagos: { lista: lista4, totalCent: lista4.reduce((t, x) => t + x.pagadoMesCent, 0) },
    cuadre,
  }
}

/** R23w · Los apartados del cuadre, como los cuenta cada parte de un cobro. */
export type ApartadoCobro = 'normales' | 'simplificadas' | 'suplidos' | 'pagos' | 'porAnadir' | 'pendientes'
/**
 * R23w · En qué apartado del cuadre acaba una parte de un cobro: las mismas reglas que el cuadre (Contasimple aún sin mandar va
 * a las facturas nuevas; los cobros ya resueltos sin factura, a «por añadir»; lo demás sin factura, a pendientes).
 */
export function apartadoDeParte(clave: string, p: { que: string; simplificada?: boolean }, contasimple: ReadonlySet<string>, porAnadir: ReadonlySet<string>): ApartadoCobro {
  if (p.que === 'suplido_recibido') return 'suplidos'
  if (p.que === 'existente') return 'pagos'
  if (p.que === 'nueva') return p.simplificada ? 'simplificadas' : 'normales'
  if (contasimple.has(clave)) return 'normales'
  if (porAnadir.has(claveDelCobro(clave))) return 'porAnadir'
  return 'pendientes'
}

const TITULO_VIA: Record<string, string> = { GoCardless: 'GoCardless', Banco: 'Banco', Tarjeta: 'Tarjeta' }
function viaVacia(via: string): ViaResumen {
  return { via, titulo: TITULO_VIA[via] ?? via, cobros: 0, cent: 0, normalesCent: 0, simplificadasCent: 0, suplidosCent: 0, pagosCent: 0, porAnadirCent: 0,
    pendientesCent: 0, sinRepartirCent: 0, facturas: 0, facturasNuevas: 0, simplificadas: 0, facturasAnteriores: 0 }
}
function sumarVias(titulo: string, xs: readonly ViaResumen[]): ViaResumen {
  const t = { ...viaVacia(titulo), titulo }
  for (const x of xs) for (const k of ['cobros', 'cent', 'normalesCent', 'simplificadasCent', 'suplidosCent', 'pagosCent', 'porAnadirCent', 'pendientesCent', 'sinRepartirCent',
    'facturas', 'facturasNuevas', 'simplificadas', 'facturasAnteriores'] as const) t[k] += x[k]
  return t
}

/** R23w · Los apartados de una vía, en su orden: [texto, céntimos]. Solo los que tienen algo (los pendientes, siempre). */
export function apartadosDeVia(v: ViaResumen): [string, number][] {
  const xs: [string, number][] = [
    ['Facturas nuevas del mes', v.normalesCent],
    ['Facturas simplificadas', v.simplificadasCent],
    ['Suplidos recibidos, sin factura', v.suplidosCent],
    ['Pagos de facturas que ya existían', v.pagosCent],
    ['Cobros que aún no están en una factura', v.porAnadirCent],
    ['Pendientes (falta saber de quién son)', v.pendientesCent],
  ]
  if (v.sinRepartirCent) xs.push(['Sin repartir', v.sinRepartirCent])
  return xs.filter(([, c], i) => c !== 0 || i === 5)
}

const n = (x: number) => x.toLocaleString('es-ES')
/** R23w · Las vías de una factura, en palabras: «GoCardless», «GoCardless y banco», «Banco y tarjeta». */
export function viasEnPalabras(vias: readonly string[] | null | undefined): string {
  const xs = (vias ?? []).map((v, i) => (i === 0 ? TITULO_VIA[v] ?? v : (TITULO_VIA[v] ?? v).toLowerCase()))
  return xs.length < 2 ? xs[0] ?? '—' : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}
export const tituloVia = (v: string) => TITULO_VIA[v] ?? v

/** R23w · «274 cobros · 20.113,24 €». */
export const cobrosEnPalabras = (v: ViaResumen) => `${n(v.cobros)} ${v.cobros === 1 ? 'cobro' : 'cobros'} · ${euros(v.cent)}`
/** R23w · En qué facturas va una vía: «en 180 facturas nuevas del mes» o «en 40 facturas: 20 nuevas, 5 simplificadas y 15 que ya existían». */
export function facturasEnPalabras(v: ViaResumen): string {
  if (!v.facturas) return 'en ninguna factura'
  const partes = [v.facturasNuevas ? `${n(v.facturasNuevas)} ${v.facturasNuevas === 1 ? 'nueva' : 'nuevas'} del mes` : '',
    v.simplificadas ? `${n(v.simplificadas)} ${v.simplificadas === 1 ? 'simplificada' : 'simplificadas'}` : '',
    v.facturasAnteriores ? `${n(v.facturasAnteriores)} que ya ${v.facturasAnteriores === 1 ? 'existía' : 'existían'}` : ''].filter(Boolean)
  if (partes.length === 1) {
    if (v.facturasNuevas) return `en ${n(v.facturas)} ${v.facturas === 1 ? 'factura nueva' : 'facturas nuevas'} del mes`
    if (v.simplificadas) return `en ${n(v.facturas)} ${v.facturas === 1 ? 'factura simplificada' : 'facturas simplificadas'}`
    return `en ${n(v.facturas)} ${v.facturas === 1 ? 'factura que ya existía' : 'facturas que ya existían'}`
  }
  return `en ${n(v.facturas)} facturas: ${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}
/** R23w · «GoCardless 12,10 € (1 cobro) + Banco 30,00 € (1 cobro)». */
export const mezclaEnPalabras = (m: FacturaMixta) => m.vias.map((x) => `${TITULO_VIA[x.via] ?? x.via} ${euros(x.cent)} (${n(x.cobros)} ${x.cobros === 1 ? 'cobro' : 'cobros'})`).join(' + ')

/** R23p · El botón del paso 3, como se lee en él: «Añadir 16 cobros» (sin saber cuántos, «Añadir los cobros»). */
const botonAnadir = (n: number) => (n > 0 ? `Añadir ${n.toLocaleString('es-ES')} ${n === 1 ? 'cobro' : 'cobros'}` : 'Añadir los cobros')

/** Las líneas del cuadre, en su orden: [texto, céntimos]. La última, la diferencia. */
export function lineasCuadre(r: ResumenMes): [string, number][] {
  const c = r.cuadre
  return [
    ['Cobrado del mes', c.cobradoCent],
    ['− 1 · Facturas normales', c.normalesCent],
    ['− 2 · Facturas simplificadas', c.simplificadasCent],
    ['− 3 · Suplidos recibidos, sin factura', c.suplidosCent],
    ['− 4 · Pagos de facturas que ya existían', c.pagosCent],
    // R23p · Solo si los hay: después de «Añadir N cobros», están en las facturas (1).
    ...(c.porAnadirCent ? [[`− Cobros resueltos que aún no están en una factura: pulsa “${botonAnadir(c.porAnadirCobros)}”`, c.porAnadirCent] as [string, number]] : []),
    ['− Pendientes (falta saber de quién son)', c.pendientesCent],
    ['Diferencia', c.diferenciaCent],
  ]
}

/** R23p · Una fila de la tarjeta del paso 3: el apartado en palabras llanas, cuántas, su cifra del cuadre y sus listas. */
export interface FilaTarjeta { id: 'normales' | 'simplificadas' | 'suplidos' | 'pagos' | 'anadir' | 'pendientes'; titulo: string; cuantas: string; n: number; cent: number
  tablas: TablaApartado[]; tono: 'aviso' | null
  /** R23q · El enlace que abre su lista: «Ver la» / «Ver las N» (facturas), «Ver el cobro» / «Ver los N cobros» (cobros). */
  ver: string }

/** R23q · El texto del enlace de una fila: de facturas, «Ver la» / «Ver las N»; de cobros, «Ver el cobro» / «Ver los N cobros». */
export const textoVer = (n: number, de: 'factura' | 'cobro') =>
  de === 'cobro' ? (n === 1 ? 'Ver el cobro' : `Ver los ${n.toLocaleString('es-ES')} cobros`) : (n === 1 ? 'Ver la' : `Ver las ${n.toLocaleString('es-ES')}`)

/**
 * R23q · Cuántas facturas normales, por serie: «197 de la serie 1 · 11 de Contasimple». Las dos juntas son las de «Ver las
 * N» (R23u: «Revisar las N facturas» revisa ya todas, también las simplificadas). Con una sola serie, «N facturas».
 */
export function cuantasNormales(normales: readonly { serie: string; facturas: readonly unknown[] }[]): string {
  const total = normales.reduce((s, x) => s + x.facturas.length, 0)
  if (normales.length < 2) return cuantas(total, 'factura', 'facturas')
  return normales.map((x) => `${x.facturas.length.toLocaleString('es-ES')} de ${x.serie === '3' ? 'Contasimple' : `la serie ${x.serie}`}`).join(' · ')
}

const cuantas = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/**
 * R23p · Las filas de la tarjeta del paso 3 (las del cuadre, sin la diferencia, que va arriba): una por apartado, con su lista
 * para el panel; los cobros por añadir, solo si los hay; y los pendientes. Suman lo cobrado menos la diferencia.
 */
export function filasTarjeta(r: ResumenMes): FilaTarjeta[] {
  const c = r.cuadre
  const t = tablasResumen(r)
  const de = (titulo: string) => t.filter((x) => x.titulo.startsWith(titulo))
  const nNormales = r.normales.reduce((s, x) => s + x.facturas.length, 0)
  const series = r.normales.map((x) => x.serie)
  const filas: FilaTarjeta[] = [
    { id: 'normales', titulo: `Facturas normales (${series.length > 1 ? `serie ${series.slice(0, -1).join(', ')} y ${series[series.length - 1]}` : `serie ${series[0] ?? '1'}`})`,
      cuantas: cuantasNormales(r.normales), n: nNormales, cent: c.normalesCent, tablas: de(APARTADOS.normales.titulo), tono: null, ver: textoVer(nNormales, 'factura') },
    { id: 'simplificadas', titulo: 'Facturas simplificadas (sin destinatario)', cuantas: cuantas(r.simplificadas.lista.length, 'factura', 'facturas'), n: r.simplificadas.lista.length,
      cent: c.simplificadasCent, tablas: de(APARTADOS.simplificadas.titulo), tono: null, ver: textoVer(r.simplificadas.lista.length, 'factura') },
    { id: 'suplidos', titulo: 'Suplidos recibidos (sin factura hasta que acabe el trámite)', cuantas: cuantas(r.suplidos.lista.length, 'cobro', 'cobros'), n: r.suplidos.lista.length,
      cent: c.suplidosCent, tablas: de(APARTADOS.suplidos.titulo), tono: null, ver: textoVer(r.suplidos.lista.length, 'cobro') },
    { id: 'pagos', titulo: 'Pagos de facturas que ya existían', cuantas: cuantas(r.pagos.lista.length, 'factura', 'facturas'), n: r.pagos.lista.length,
      cent: c.pagosCent, tablas: de(APARTADOS.pagos.titulo), tono: null, ver: textoVer(r.pagos.lista.length, 'factura') },
  ]
  if (c.porAnadirCent) filas.push({ id: 'anadir', titulo: `Cobros resueltos que aún no están en una factura: pulsa “${botonAnadir(c.porAnadirCobros)}”`,
    cuantas: c.porAnadirCobros ? cuantas(c.porAnadirCobros, 'cobro', 'cobros') : '', n: c.porAnadirCobros, cent: c.porAnadirCent, tablas: [], tono: 'aviso', ver: textoVer(c.porAnadirCobros, 'cobro') })
  filas.push({ id: 'pendientes', titulo: 'Pendientes (falta saber de quién son)', cuantas: cuantas(c.pendientesCobros, 'cobro', 'cobros'), n: c.pendientesCobros,
    cent: c.pendientesCent, tablas: [], tono: c.pendientesCent ? 'aviso' : null, ver: textoVer(c.pendientesCobros, 'cobro') })
  return filas
}

/** Una tabla de un apartado: columnas (las cifras, marcadas) y filas; y su total. */
export interface TablaApartado { titulo: string; frase: string; columnas: { titulo: string; cifra?: boolean; peso: number }[]; filas: (string | number)[][]; total: string | null }

/** R23w · Las filas de «Cobrado por»: GoCardless, cada vía del banco y la tarjeta, su subtotal y el total. */
export function filasPorVia(pv: PorVia): { titulo: string; v: ViaResumen; tipo: 'via' | 'subtotal' | 'total' }[] {
  const otras = pv.vias.filter((x) => x.via !== 'GoCardless')
  const total = sumarVias('Total cobrado', pv.vias)
  // El total de facturas: cada una una vez, aunque mezcle vías.
  const mixtas = pv.mixtas.filter((m) => m.vias.some((x) => x.via === 'GoCardless')).length
  total.facturas = pv.gocardless.facturas + pv.bancoYTarjeta.facturas - mixtas
  const filas: { titulo: string; v: ViaResumen; tipo: 'via' | 'subtotal' | 'total' }[] = [{ titulo: 'GoCardless', v: pv.gocardless, tipo: 'via' }]
  for (const x of otras) filas.push({ titulo: x.titulo, v: x, tipo: 'via' })
  filas.push({ titulo: 'Subtotal banco y tarjeta', v: pv.bancoYTarjeta, tipo: 'subtotal' }, { titulo: 'Total cobrado', v: total, tipo: 'total' })
  return filas
}

/** R23w · «Cobrado por» y, si las hay, las facturas que mezclan vías: como tablas, para la pantalla, el PDF y el Excel. */
export function tablasPorVia(r: ResumenMes): TablaApartado[] {
  const pv = r.porVia
  const t: TablaApartado[] = [{ titulo: APARTADOS.porVia.titulo, frase: APARTADOS.porVia.frase,
    columnas: [{ titulo: 'Cobrado por', peso: 1.9 }, { titulo: 'Cobros', peso: 0.7 }, { titulo: 'Importe', cifra: true, peso: 1.1 }, { titulo: 'Facturas nuevas', cifra: true, peso: 1.2 },
      { titulo: 'Simplificadas', cifra: true, peso: 1.1 }, { titulo: 'Suplidos', cifra: true, peso: 0.9 }, { titulo: 'Pagos anteriores', cifra: true, peso: 1.3 },
      { titulo: 'Por añadir', cifra: true, peso: 1 }, { titulo: 'Pendientes', cifra: true, peso: 1 }, { titulo: 'Facturas', peso: 0.8 }],
    filas: filasPorVia(pv).map(({ titulo, v }) => [titulo, n(v.cobros), v.cent / 100, v.normalesCent / 100, v.simplificadasCent / 100, v.suplidosCent / 100, v.pagosCent / 100,
      v.porAnadirCent / 100, v.pendientesCent / 100, n(v.facturas)]),
    total: `Cobrado ${euros(pv.cobradoCent)} = GoCardless ${euros(pv.gocardless.cent)} + banco y tarjeta ${euros(pv.bancoYTarjeta.cent)} · diferencia ${euros(pv.diferenciaCent)}` }]
  if (pv.mixtas.length) t.push({ titulo: APARTADOS.mixtas.titulo, frase: APARTADOS.mixtas.frase,
    columnas: [{ titulo: 'Factura', peso: 4 }, { titulo: 'De dónde viene', peso: 4 }, { titulo: 'Total', cifra: true, peso: 1.2 }],
    filas: pv.mixtas.map((m) => [m.factura, mezclaEnPalabras(m), m.cent / 100]),
    total: `${n(pv.mixtas.length)} ${pv.mixtas.length === 1 ? 'factura' : 'facturas'}` })
  return t
}

/** Los apartados, como tablas, para el Excel y el PDF (y la pantalla, que pinta lo mismo). R23w · Primero, «Cobrado por». */
export function tablasResumen(r: ResumenMes): TablaApartado[] {
  const t: TablaApartado[] = [...tablasPorVia(r)]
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
