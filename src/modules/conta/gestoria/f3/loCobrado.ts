// src/modules/conta/gestoria/f3/loCobrado.ts
//
// F3 · PR 1 · El paso 1 de «Facturar el mes», «Lo cobrado». No hay motor nuevo: lee lo mismo que ya usan el cuadre, «Resolver
// lo pendiente» y «Emitir» (cuadreVias, el plan del banco, lo mandado, las «No se factura», lo ya facturado y lo listo para
// añadir) y lo ordena en una fila por vía: Cobrado = Facturado + Listo para emitir + Falta decidir, al céntimo.
//   · Cobrado sale de cuadreVias (la misma cifra del cuadre de hoy), sin lo que no es de un cliente ni los suplidos recibidos:
//     esos van a «Apartado», cada uno en su línea. Un suplido recibido (Julio, 30/11) es dinero que el cliente adelanta para
//     pagar algo en su nombre: va a la 555, no se factura al cobrarlo y se factura al terminar el trámite. Cuando su cobro ya
//     está en una factura emitida (conta_gc_cobro_factura), pasa a «Facturado». Un suplido DENTRO de una factura (la línea
//     «Suplidos» sin IVA, r22/suplidos.ts) es otra cosa: es un cobro normal y no llega aquí como suplido recibido.
//   · Facturado: el cobro (o su línea) ya está en una factura emitida en Sumied, o paga una que ya existía («↩ de antes»).
//   · Listo para emitir: decidido (se sabe el cliente y el servicio) y sin factura todavía: lo que emite el paso 3.
//   · Falta decidir: el resto de cada cobro.
// Lo cobrado sale de un sitio y las tres columnas de otro (cobro a cobro): si no suman, la fila no cuadra y lo dice.
import { clavesDelCobro, cuadreVias, esCobroDeCliente, type MandadaVia, type MotivoNoSeFactura, type PlanCobro } from '../../../../../supabase/functions/_shared/cegidBanco'
import { cobradoAlCerrar, mesDelCobro, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'

export type ViaPaso1 = 'GoCardless' | 'Transferencia' | 'Tarjeta'
export type Columna = 'facturado' | 'listo' | 'falta'

/** Un cobro (o la parte de un cobro) dentro de una cifra: lo que sale en el panel lateral. */
export interface CobroDeLaCifra { clave: string; fecha: string; cent: number; quien: string; concepto: string; deAntes: string | null }
export interface Celda { cent: number; cobros: CobroDeLaCifra[] }
export interface FilaPaso1 {
  via: ViaPaso1 | 'Total'
  cobradoCent: number
  /** Cobros distintos de la fila (sin los apartados enteros). */
  cobros: number
  facturado: Celda
  /** Los de «Facturado» que pagan una factura que ya existía. */
  deAntes: number
  listo: Celda
  falta: Celda
  /** Cobrado − Facturado − Listo − Falta. Cero: cuadra. */
  diferenciaCent: number
}
/** Cómo se deshace un apartado: con la misma decisión que lo apartó (no hay verdad nueva). */
export type DeshacerApartado =
  | { que: 'correccion'; cliente: number; clave: string }
  | { que: 'suplido_banco'; clave: string }
  /** «No es un cobro» del banco: se deshace con la decisión del banco (conta_banco_decision_deshacer, F3b-1). */
  | { que: 'decision_banco'; clave: string }
export interface Apartado { clave: string; fecha: string; cent: number; texto: string; porque: 'no_es_cliente' | 'suplido'; deshacer: DeshacerApartado }
export interface LoCobrado { filas: FilaPaso1[]; total: FilaPaso1; apartado: Apartado[]; cuadra: boolean }

export interface EntradaLoCobrado {
  mes: string
  gc: readonly CobroParaMandar[]
  planes: readonly PlanCobro[]
  /** Lo mandado vivo (conta_cegid_incidencia mandando, mandada o facturada): una línea por clave. */
  mandadas: readonly MandadaVia[]
  noSeFactura: ReadonlyMap<string, MotivoNoSeFactura>
  /** La factura que paga cada línea con «Ya facturado» (su número). */
  facturaDe?: ReadonlyMap<string, string>
  /** Las claves (cobro o línea) que ya están en una factura emitida en Sumied (conta_gc_cobro_factura). */
  facturados: ReadonlySet<string>
  /** Los cobros de GoCardless decididos y aún sin mandar (lo de «Añadir N cobros a las facturas»). */
  porMandarGc: ReadonlySet<string>
  /** Los de Contasimple (serie 3): también se emiten en el paso 3. */
  serie3: ReadonlySet<string>
  nombresGc?: ReadonlyMap<string, string>
  nombresCegid?: ReadonlyMap<number, string | null>
}

const vacia = (via: FilaPaso1['via']): FilaPaso1 => ({ via, cobradoCent: 0, cobros: 0, facturado: { cent: 0, cobros: [] }, deAntes: 0, listo: { cent: 0, cobros: [] }, falta: { cent: 0, cobros: [] }, diferenciaCent: 0 })
const cent = (n: number) => Math.round(n * 100)

export function loCobrado(e: EntradaLoCobrado): LoCobrado {
  // Lo cobrado de cada vía, del mismo cálculo que el cuadre de hoy.
  const cv = cuadreVias(e.mes, e.gc, e.planes, e.mandadas, e.noSeFactura)
  const viva = new Map(e.mandadas.map((m) => [m.clave, m]))
  const filas = new Map<ViaPaso1, FilaPaso1>()
  const fila = (v: ViaPaso1) => { const x = filas.get(v) ?? vacia(v); filas.set(v, x); return x }
  const contados = new Map<ViaPaso1, Set<string>>()
  const apartado: Apartado[] = []
  /** Lo de los suplidos recibidos que ya está en una factura emitida: vuelve a lo cobrado, en «Facturado». */
  const supFacturado = new Map<ViaPaso1, number>()
  const suplidoFacturado = (f: FilaPaso1, k: string, cent: number, base: Omit<CobroDeLaCifra, 'cent' | 'deAntes' | 'clave'>) => {
    supFacturado.set(f.via as ViaPaso1, (supFacturado.get(f.via as ViaPaso1) ?? 0) + cent)
    poner(f, 'facturado', { ...base, clave: k, cent, concepto: `${base.concepto ? `${base.concepto} · ` : ''}suplido, ya en la factura de su trámite`, deAntes: null })
  }
  const poner = (f: FilaPaso1, col: Columna, x: CobroDeLaCifra) => {
    if (x.cent === 0) return
    f[col].cent += x.cent; f[col].cobros.push(x)
    if (col === 'facturado' && x.deAntes) f.deAntes += 1
    const s = contados.get(f.via as ViaPaso1) ?? new Set<string>(); s.add(x.clave.replace(/:(reparto|l\d+)$/, '')); contados.set(f.via as ViaPaso1, s)
  }
  /** Una línea mandada, a su columna (o a «Apartado» si no se factura). */
  const linea = (f: FilaPaso1, k: string, m: MandadaVia, base: Omit<CobroDeLaCifra, 'cent' | 'deAntes' | 'clave'>) => {
    const q = e.noSeFactura.get(k)
    if (q === 'suplido_recibido' && e.facturados.has(k)) return suplidoFacturado(f, k, m.totalCent, base)
    if (q === 'no_es_cliente' || q === 'suplido_recibido') {
      apartado.push({ clave: k, fecha: base.fecha, cent: m.totalCent, texto: `${base.quien} · ${base.concepto}`.replace(/ · $/, ''), porque: q === 'no_es_cliente' ? 'no_es_cliente' : 'suplido',
        deshacer: { que: 'correccion', cliente: m.cliente, clave: k } })
      return
    }
    if (q === 'ya_facturado') return poner(f, 'facturado', { ...base, clave: k, cent: m.totalCent, deAntes: e.facturaDe?.get(k) ?? 'una factura de antes' })
    poner(f, e.facturados.has(k) ? 'facturado' : 'listo', { ...base, clave: k, cent: m.totalCent, deAntes: null })
  }

  for (const c of e.gc) {
    if (mesDelCobro(c) !== e.mes || !cobradoAlCerrar(c, e.mes)) continue
    const f = fila('GoCardless')
    const t = cent(c.importe)
    const base = { fecha: c.fecha, quien: c.nombre ?? e.nombresGc?.get(c.gcId) ?? 'Cobro de GoCardless', concepto: c.concepto ?? c.descripcion ?? '' }
    const ks = [c.gcId, `${c.gcId}:reparto`].filter((k) => viva.has(k))
    if (ks.length) { for (const k of ks) linea(f, k, viva.get(k)!, base); continue }
    // Lo que ya tiene factura (también la de la serie 3, p. ej. 2026/3/18) es «Facturado»: no «Listo para emitir».
    if (e.facturados.has(c.gcId)) { poner(f, 'facturado', { ...base, clave: c.gcId, cent: t, deAntes: null }); continue }
    if (e.porMandarGc.has(c.gcId) || e.serie3.has(c.gcId)) { poner(f, 'listo', { ...base, clave: c.gcId, cent: t, deAntes: null }); continue }
    poner(f, 'falta', { ...base, clave: c.gcId, cent: t, deAntes: null })
  }
  for (const p of e.planes) {
    const c = p.cobro
    if (c.fecha.slice(0, 7) !== e.mes || (c.tipo === 'tarjeta' && !c.movementId) || !esCobroDeCliente(c.via)) continue
    const v: ViaPaso1 = c.tipo === 'tarjeta' ? 'Tarjeta' : 'Transferencia'
    const f = fila(v)
    const t = cent(c.importe)
    const cli = p.cliente ?? c.codigo
    const base = { fecha: c.fecha, quien: (cli != null ? e.nombresCegid?.get(cli) : null) ?? c.texto ?? (c.tipo === 'tarjeta' ? 'Pago con tarjeta' : 'Cobro del banco'), concepto: c.texto ?? '' }
    let resto = t
    for (const k of [...new Set(clavesDelCobro(c))]) {
      const m = viva.get(k)
      if (!m) continue
      resto -= m.totalCent
      linea(f, k, m, base)
    }
    const tomar = (x: number) => { const y = Math.max(0, Math.min(x, resto)); resto -= y; return y }
    const paga = tomar(p.pagaFacturaCent)
    if (paga) poner(f, 'facturado', { ...base, clave: `${c.clave}:paga`, cent: paga, deAntes: c.decision?.factura ?? c.pagaFacturas?.join(', ') ?? 'una factura de antes' })
    const no = tomar(p.noCobroCent ?? 0)
    if (no) { apartado.push({ clave: c.clave, fecha: c.fecha, cent: no, texto: c.texto ?? 'Movimiento del banco', porque: 'no_es_cliente', deshacer: { que: 'decision_banco', clave: c.clave } }) }
    const sup = tomar(p.suplidoRecibidoCent ?? 0)
    if (sup && e.facturados.has(c.clave)) suplidoFacturado(f, `${c.clave}:suplido`, sup, base)
    else if (sup) { apartado.push({ clave: c.clave, fecha: c.fecha, cent: sup, texto: `${base.quien} · suplido`, porque: 'suplido', deshacer: { que: 'suplido_banco', clave: c.clave } }) }
    const simp = tomar(p.simplificadaCent ?? 0)
    if (simp) poner(f, 'listo', { ...base, clave: `${c.clave}:simplificada`, cent: simp, deAntes: null })
    if (resto > 0) poner(f, p.estado === 'listo' && resto === t ? 'listo' : 'falta', { ...base, clave: c.clave, cent: resto, deAntes: null })
  }

  // Cobrado: el de cuadreVias, sin lo que no es de un cliente ni los suplidos (van a «Apartado»).
  const desdeCv = new Map(cv.vias.map((x) => [x.via === 'Banco' ? 'Transferencia' : x.via, x]))
  const orden: ViaPaso1[] = ['GoCardless', 'Transferencia', 'Tarjeta']
  const res = orden.filter((v) => filas.has(v) || desdeCv.has(v)).map((v) => {
    const f = fila(v)
    const x = desdeCv.get(v)
    // cuadreVias ya separa lo que no es de un cliente y los suplidos (de una línea o del banco): lo cobrado de clientes es lo
    // cobrado menos eso. Se usa lo que separa el cuadre, no lo apartado aquí, para que un descuadre se vea.
    f.cobradoCent = x ? x.cobradoCent - x.noCobroCent - x.suplidoRecibidoCent + (supFacturado.get(v) ?? 0) : 0
    f.cobros = contados.get(v)?.size ?? 0
    for (const col of ['facturado', 'listo', 'falta'] as const) f[col].cobros.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave))
    f.diferenciaCent = f.cobradoCent - f.facturado.cent - f.listo.cent - f.falta.cent
    return f
  })
  const total = res.reduce<FilaPaso1>((t, f) => ({ via: 'Total', cobradoCent: t.cobradoCent + f.cobradoCent, cobros: t.cobros + f.cobros,
    facturado: { cent: t.facturado.cent + f.facturado.cent, cobros: [...t.facturado.cobros, ...f.facturado.cobros] }, deAntes: t.deAntes + f.deAntes,
    listo: { cent: t.listo.cent + f.listo.cent, cobros: [...t.listo.cobros, ...f.listo.cobros] },
    falta: { cent: t.falta.cent + f.falta.cent, cobros: [...t.falta.cobros, ...f.falta.cobros] }, diferenciaCent: t.diferenciaCent + f.diferenciaCent }), vacia('Total'))
  apartado.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave))
  return { filas: res, total, apartado, cuadra: res.every((f) => f.diferenciaCent === 0) }
}

/** Por qué no se puede emitir, en una frase, o null si las tres vías cuadran. */
export function porQueNoEmitir(l: LoCobrado, euros: (c: number) => string): string | null {
  const malas = l.filas.filter((f) => f.diferenciaCent !== 0)
  if (!malas.length) return null
  return `${malas.map((f) => `${nombreVia(f.via)} no cuadra por ${euros(Math.abs(f.diferenciaCent))}`).join('; ')}. Hasta que cuadre no se puede emitir.`
}

export const nombreVia = (v: FilaPaso1['via']) => (v === 'Tarjeta' ? 'Tarjeta (TPV)' : v === 'Total' ? 'Total del mes' : v)

/** «Leído hoy a las 04:19» (hora de Madrid), «Leído el 11/12 a las 04:19» o «Aún no se ha leído». */
const enMadrid = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d)

export function textoLeido(at: string | null, ahora = new Date()): string {
  if (!at) return 'Aún no se ha leído'
  const d = new Date(at)
  const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d)
  const hora = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }).format(d)
  if (fecha === enMadrid(ahora)) return `Leído hoy a las ${hora}`
  return `Leído el ${fecha.slice(8, 10)}/${fecha.slice(5, 7)} a las ${hora}`
}
