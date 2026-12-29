// supabase/functions/_shared/traer/loNuevo.ts  (ESP6, 22/12: mudado desde src/modules/conta/lib/traer/loNuevo.ts; src lo reexporta)
//
// A21e · «Traer lo nuevo de ERP10». Mientras QBO trabaje en ERP10, ERP10 manda: lo que QBO mete a mano en ERP10 desde el día
// de inicio también tiene que estar en Sumied (Julio, 04/12). Lo leído de ERP10 en un periodo (asientos y facturas por la
// conexión, erp10Traer.ts), menos lo que Sumied ya conoce (lo que salió de Sumied a ERP10 y lo ya traído), es lo nuevo.
// Puro: sin base, sin red y sin React.
//
// No reinventa el mapeo: lo nuevo pasa por el mismo camino que la carga anual (leidoDeLaConexion → paraLaBase),
// que pone a cada apunte de IVA su tipo y su base, y a cada retención la suya. Lo único distinto: cada factura se ata a SU
// asiento por lo que dice ERP10 (su serie y su documento), no adivinando por el día y la cuota, porque ERP10 lo sabe.
//
// Lo que sale:
//   · la lista para enseñar ANTES de que entre nada: fecha, número de ERP10, qué es, tercero e importe, una fila por asiento;
//   · lo que no se puede traer (no cuadra, o una línea con importe y sin cuenta), dicho, una frase cada uno (regla 7);
//   · los trozos para la base (conta_traer_lo_nuevo), cada uno con sus asientos, sus facturas y solo las cuentas y los
//     terceros que usan, para que cada llamada quepa en los 8 s.

import type { ApunteT, FacturaT, SubcuentaT } from '../erp10Traer.ts'
import { leidoDeLaConexion, clasificarFacturas, iso, lineaSinCuentaACero } from './conexion.ts'
import { pendientesPorPagos } from './casarPagos.ts'
import { paraLaBase, type AsientoParaLaBase, type CargaParaLaBase, type FacturaParaLaBase } from './paraLaBase.ts'
import type { Asiento, Factura } from './tipos.ts'
import { cuantos } from './textos.ts'

/** «ejercicio|serie|documento» de ERP10: con lo que Sumied reconoce un asiento de allí. */
export function claveErp10(ejercicio: string | number, serie: string, documento: string | number): string {
  const d = String(documento).trim()
  return `${String(ejercicio).trim()}|${String(serie).trim()}|${/^\d+$/.test(d) ? String(Number(d)) : d}`
}

/** Lo que Sumied ya conoce de ERP10 (conta_traer_lo_nuevo_conocidos). */
export interface Conocidos {
  inicio: string | null
  /** Lo que salió de Sumied a ERP10 (por la conexión, con su cobro, o con el Excel). */
  deSumied: ReadonlySet<string>
  /** Lo ya traído de ERP10. */
  traidos: ReadonlySet<string>
}

export function conocidosDe(r: { inicio?: unknown; de_sumied?: unknown; traidos?: unknown }): Conocidos {
  const norm = (xs: unknown) => new Set((Array.isArray(xs) ? xs : []).map((x) => {
    const [e, s, d] = String(x).split('|')
    return claveErp10(e ?? '', s ?? '', d ?? '')
  }))
  return { inicio: typeof r.inicio === 'string' ? r.inicio : null, deSumied: norm(r.de_sumied), traidos: norm(r.traidos) }
}

export type QueEs = 'emitida' | 'recibida' | 'asiento'

/** Una fila de la lista: un asiento de ERP10 que no está en Sumied. */
export interface FilaNueva {
  /** «1.2738|2026-11-03»: la del asiento en lo que va a la base. */
  clave: string
  fecha: string
  /** «1/2738»: la serie y el documento de ERP10. */
  numero: string
  que: QueEs
  /** El número de la factura, si es una factura. */
  factura: string | null
  tercero: string
  /** En céntimos: el total de la factura, o lo que suma el debe del asiento. */
  importe: number
}

export interface TrozoLoNuevo {
  version: 1
  asientos: AsientoParaLaBase[]
  facturas: FacturaParaLaBase[]
  cuentas: { codigo: string; nombre: string }[]
  terceros: { clase: 'proveedor' | 'cliente'; codigo: string; nombre: string; nombreComercial: string; nif: string | null }[]
}

export interface LoNuevo {
  filas: FilaNueva[]
  /** Lo que no se puede traer, en una frase cada uno. No va en ningún trozo. */
  noSe: string[]
  /** ESP6 · Lo mismo, documento a documento: para apuntarlo cuando va solo. */
  noSeDocs: { asiento: ApunteT; motivo: string }[]
  saltados: { deSumied: number; traidos: number; repetidos: number }
  trozos: TrozoLoNuevo[]
  /** En céntimos, lo que suman las filas. */
  total: number
}

const enPeriodo = (f: string | null, desde: string, hasta: string) => !!f && f >= desde && f <= hasta
const claveAsiento = (a: Pick<Asiento, 'clave' | 'fecha'>) => `${a.clave}|${a.fecha}`
const fechaGente = (isoF: string) => `${isoF.slice(8, 10)}/${isoF.slice(5, 7)}/${isoF.slice(0, 4)}`
const euros = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Lo que no deja traer un asiento (null si se puede). */
export function porQueNoSeTrae(a: ApunteT): string | null {
  const f = iso(a.fecha)
  const quien = `El asiento ${a.serie}/${a.documento}${f ? ` del ${fechaGente(f)}` : ''}`
  const lineas = a.lineas.filter((l) => !lineaSinCuentaACero(l))
  if (lineas.some((l) => !l.cuenta.trim())) return `${quien} lleva una línea con importe y sin cuenta: corrígelo en ERP10.`
  const debe = lineas.reduce((s, l) => s + l.debe, 0), haber = lineas.reduce((s, l) => s + l.haber, 0)
  // Por céntimos de redondeo (hasta 0,10 €) entra tal cual y marcado, como en la base (_conta_traer_marcar_descuadre).
  if (Math.abs(debe - haber) > 10) return `${quien} no cuadra en ERP10 (${euros(debe)} al debe y ${euros(haber)} al haber): corrígelo allí.`
  if (lineas.length < 2) return `${quien} tiene menos de dos líneas: corrígelo en ERP10.`
  return null
}

/** Los trozos para la base (conta_traer_lo_nuevo, 40 asientos como mucho): sus asientos, sus facturas, y solo las cuentas y los terceros que usan. */
export function trocear(x: { asientos: readonly AsientoParaLaBase[]; facturas: readonly FacturaParaLaBase[]; cuentas: (codigo: string) => string; terceros: TrozoLoNuevo['terceros'] }, porTrozo: number): TrozoLoNuevo[] {
  const trozos: TrozoLoNuevo[] = []
  for (let i = 0; i < x.asientos.length; i += porTrozo) {
    const as = x.asientos.slice(i, i + porTrozo)
    const claves = new Set(as.map((a) => `${a.clave}|${a.fecha}`))
    const fs = x.facturas.filter((f) => f.asiento && claves.has(f.asiento))
    const usadas = new Set(as.flatMap((a) => a.apuntes.map((y) => y.cuenta)).filter((c) => c.trim()))
    const nifs = new Set(fs.map((f) => f.nif).filter(Boolean))
    trozos.push({
      version: 1, asientos: as, facturas: fs,
      cuentas: [...usadas].sort().map((codigo) => ({ codigo, nombre: x.cuentas(codigo) })),
      terceros: x.terceros.filter((t) => usadas.has(t.codigo) || (t.nif && nifs.has(t.nif))),
    })
  }
  return trozos
}

/**
 * Lo nuevo de ERP10 entre dos días (AAAA-MM-DD): lo leído, menos lo conocido, en la forma de la carga.
 * `porTrozo`: cuántos asientos van en cada llamada a la base.
 */
export function loNuevo(leido: { subcuentas: readonly SubcuentaT[]; apuntes: readonly ApunteT[]; facturas: readonly FacturaT[] },
  conocidos: Conocidos, desde: string, hasta: string, porTrozo = 10): LoNuevo {
  const saltados = { deSumied: 0, traidos: 0, repetidos: 0 }
  const vistos = new Set<string>()
  const nuevos: ApunteT[] = []
  const noSeDocs: LoNuevo['noSeDocs'] = []
  const ordenados = [...leido.apuntes].sort((a, b) => a.fecha - b.fecha || a.serie.localeCompare(b.serie, 'es', { numeric: true }) || a.documento - b.documento)
  for (const a of ordenados) {
    const f = iso(a.fecha)
    if (!enPeriodo(f, desde, hasta)) continue
    const k = `${a.serie}/${a.documento}/${a.fecha}`
    // ERP10 puede dar dos veces el mismo asiento al leerlo por páginas (X14n): una vez.
    if (vistos.has(k)) { saltados.repetidos++; continue }
    vistos.add(k)
    const c = claveErp10(String(f).slice(0, 4), a.serie, a.documento)
    if (conocidos.deSumied.has(c)) { saltados.deSumied++; continue }
    if (conocidos.traidos.has(c)) { saltados.traidos++; continue }
    const no = porQueNoSeTrae(a)
    if (no) { noSeDocs.push({ asiento: a, motivo: no }); continue }
    nuevos.push(a)
  }

  // Las facturas de ERP10 de esos asientos (las demás son de lo que salió de Sumied o de lo ya traído).
  const deNuevos = new Set(nuevos.map((a) => `${a.serie}/${a.documento}/${a.fecha}`))
  const facturas = leido.facturas.filter((f) => deNuevos.has(`${f.serie}/${f.documento}/${f.fecha}`))

  const filas: FilaNueva[] = []
  const asientos: AsientoParaLaBase[] = []
  const lasFacturas: FacturaParaLaBase[] = []
  const cuentas = new Map<string, string>()
  const terceros = new Map<string, TrozoLoNuevo['terceros'][number]>()
  const nombreSub = new Map(leido.subcuentas.map((s) => [s.codigo, s.nombre]))

  // Por ejercicio, como la carga (la clave de una factura lleva su ejercicio).
  for (const ej of [...new Set(nuevos.map((a) => String(a.fecha).slice(0, 4)))].sort()) {
    const aps = nuevos.filter((a) => String(a.fecha).slice(0, 4) === ej)
    const fs = facturas.filter((f) => String(f.fecha).slice(0, 4) === ej)
    const l = leidoDeLaConexion({ ejercicio: ej, subcuentas: [...leido.subcuentas], apuntes: aps, facturas: fs, resumen: null, mesesLeidos: [] })
    // Cada factura, a SU asiento: ERP10 dice cuál (serie y documento). El orden de los libros es el de libroDeLaConexion.
    const cl = clasificarFacturas(fs)
    const asientoDe = new Map(l.diario.asientos.map((a) => [`${a.serie}/${a.documento}/${a.fecha}`, a]))
    const casadas: { libro: 'recibidas' | 'expedidas'; factura: Factura; asiento: Asiento }[] = []
    for (const [libro, crudas, libroLeido] of [['recibidas', cl.recibidas, l.recibidas], ['expedidas', cl.expedidas, l.expedidas]] as const) {
      const orden = [...crudas].sort((a, b) => a.fecha - b.fecha || a.documento - b.documento)
      orden.forEach((f, i) => {
        const fac = libroLeido.facturas[i]
        const as = asientoDe.get(`${f.serie}/${f.documento}/${iso(f.fecha)}`)
        if (fac && as && !casadas.some((x) => x.asiento === as)) casadas.push({ libro, factura: fac, asiento: as })
      })
    }
    // Lo mismo que lee la carga anual (leerCarga), solo lo que se usa aquí: así corre también en el servidor (ESP6).
    const carga: CargaParaLaBase = {
      ficheros: [], plan: l.plan, proveedores: l.proveedores, clientes: l.clientes, inmovilizado: null, diario: l.diario, sumas: l.sumas,
      recibidas: l.recibidas, expedidas: l.expedidas,
      comprobado: { facturas: { casadas, sinCasar: [], asientosConIvaSinFactura: [] }, largos: { largos: [] }, tercerosRaros: [], frases: [] },
      aprendido: {
        proveedores: [],
        pendientes: pendientesPorPagos(l.diario, [...l.proveedores.terceros.map((t) => ({ t, clase: 'proveedor' as const })), ...l.clientes.terceros.map((t) => ({ t, clase: 'cliente' as const }))],
          [...l.recibidas.facturas, ...l.expedidas.facturas], l.sumas),
      },
    }
    const datos = paraLaBase(carga)
    const libroDe = new Map(casadas.map((x) => [claveAsiento(x.asiento), x]))
    for (const a of datos.asientos) {
      const k = `${a.clave}|${a.fecha}`
      const c = libroDe.get(k)
      const debe = a.apuntes.reduce((s, x) => s + x.debe, 0)
      const linea4 = a.apuntes.find((x) => /^4[0134]/.test(x.cuenta))
      filas.push({
        clave: k, fecha: a.fecha, numero: `${a.serie}/${a.documento}`,
        que: c ? (c.libro === 'expedidas' ? 'emitida' : 'recibida') : 'asiento',
        factura: c?.factura.numero ?? null,
        tercero: c?.factura.nombre || (linea4 ? (linea4.nombre || nombreSub.get(linea4.cuenta) || linea4.cuenta) : '') || a.concepto,
        importe: c ? c.factura.total : debe,
      })
      asientos.push(a)
    }
    lasFacturas.push(...datos.facturas.filter((f) => f.asiento !== null))
    for (const c of datos.cuentas) cuentas.set(c.codigo, c.nombre)
    for (const t of datos.terceros) terceros.set(t.codigo, t)
  }

  const trozos = trocear({ asientos, facturas: lasFacturas, cuentas: (c) => cuentas.get(c) ?? nombreSub.get(c) ?? '', terceros: [...terceros.values()] }, porTrozo)
  return { filas, noSe: noSeDocs.map((x) => x.motivo), noSeDocs, saltados, trozos, total: filas.reduce((s, f) => s + f.importe, 0) }
}

// ── Lo que se dice ──────────────────────────────────────────────────────────────────

const n = (x: number) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** «Qué es», para la lista. */
export const queEsTexto: Record<QueEs, string> = { emitida: 'Factura emitida', recibida: 'Factura recibida', asiento: 'Asiento' }

/** La línea de encima de la lista: cuántos y cuánto, y qué se salta. */
export function fraseDeLaLista(x: LoNuevo): { titulo: string; saltados: string | null } {
  const e = x.filas.filter((f) => f.que === 'emitida').length, r = x.filas.filter((f) => f.que === 'recibida').length
  const a = x.filas.length - e - r
  const partes = [e ? cuantos(e, 'factura emitida', 'facturas emitidas') : '', r ? cuantos(r, 'factura recibida', 'facturas recibidas') : '', a ? cuantos(a, 'asiento', 'asientos') : ''].filter(Boolean)
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0] ?? ''
  const titulo = x.filas.length
    ? `En ERP10 hay ${lista} que no ${x.filas.length === 1 ? 'está' : 'están'} en Sumied.`
    : 'ERP10 no tiene nada de estas fechas que no esté ya en Sumied.'
  const s = x.saltados.deSumied + x.saltados.traidos
  const partesS = [x.saltados.deSumied ? `${n(x.saltados.deSumied)} ${x.saltados.deSumied === 1 ? 'salió' : 'salieron'} de Sumied` : '',
    x.saltados.traidos ? `${n(x.saltados.traidos)} ya ${x.saltados.traidos === 1 ? 'estaba traído' : 'estaban traídos'}` : ''].filter(Boolean)
  return { titulo, saltados: s ? `No se enseña${s === 1 ? '' : 'n'} ${cuantos(s, 'asiento', 'asientos')} que ya ${s === 1 ? 'está' : 'están'} en Sumied: ${partesS.join(' y ')}.` : null }
}

/** Lo que se dice al acabar: los textos de la base, juntos en uno. */
export function fraseAlAcabar(r: { asientos: number; emitidas: number; recibidas: number; saltados: number; cuentas: number; proveedores: number; clientes: number }): string {
  if (!r.asientos) return 'No ha entrado nada: ya estaba todo en Sumied.'
  const fs = [r.emitidas ? cuantos(r.emitidas, 'factura emitida', 'facturas emitidas') : '', r.recibidas ? cuantos(r.recibidas, 'factura recibida', 'facturas recibidas') : ''].filter(Boolean)
  const nuevos = [r.cuentas ? cuantos(r.cuentas, 'cuenta', 'cuentas') : '', r.proveedores ? cuantos(r.proveedores, 'proveedor', 'proveedores') : '', r.clientes ? cuantos(r.clientes, 'cliente', 'clientes') : ''].filter(Boolean)
  return `Traído de ERP10 y validado: ${cuantos(r.asientos, 'asiento', 'asientos')}${fs.length ? `, con ${fs.join(' y ')}` : ''}.`
    + (nuevos.length ? ` Nuevo en Sumied: ${nuevos.join(', ')}.` : '')
    + (r.saltados ? ` ${r.saltados === 1 ? 'Uno ya estaba' : `${n(r.saltados)} ya estaban`} y no se ha traído otra vez.` : '')
}
