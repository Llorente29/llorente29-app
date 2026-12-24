// supabase/functions/_shared/traer/sociedad.ts
//
// SOC2 (24/12) · LO LEÍDO DE UNA SOCIEDAD ENTERA (las páginas de conta_alta_sociedad_pagina), en la forma que reciben conta_traer_cargar (un
// ejercicio cada vez, hasta el día de inicio) y conta_traer_lo_nuevo (desde ese día, en trozos). Puro: sin base y sin red.
//
// Usa las mismas piezas que «Traer de ERP10» (conexion, paraLaBase, casarPagos, aprender, trocear). Lo que cambia, porque aquí se tiene todo a la vez:
//   · Cada factura va con SU asiento, el que dice ERP10 (serie, documento y fecha), y entra con él: una de diciembre apuntada en enero es del ejercicio
//     de enero. Por la fecha de la factura se perdería.
//   · Lo pendiente se calcula UNA vez con todos los años, por la cuenta del tercero, y tiene que dar su saldo. Año a año, los asientos de apertura y de
//     cierre parecen pagos y salen pendientes que no existen (pasó en QBO: qbo_cobros_pendientes_falsos y qbo_pagos_pendientes_falsos).
//   · Toda factura leída entra o lleva su motivo para no entrar (motivosDeFuera): sin eso la empresa no se activa.
//
// Lo prueba tests/conta/erp10/sociedadLeida.test.ts.

import type { ApunteT, FacturaT, SubcuentaT } from '../erp10Traer.ts'
import { aprenderProveedores } from './aprender.ts'
import { casarLosDeUno, enOrden, type ApunteDelTercero } from './casarPagos.ts'
import { clasificarFacturas, diarioDeLaConexion, facturaDeLaConexion, iso, libroDeLaConexion, planDeLaConexion, tercerosDeLaConexion, type Libro } from './conexion.ts'
import { claveErp10, trocear, type TrozoLoNuevo } from './loNuevo.ts'
import { paraLaBase, type CargaParaLaBase, type DatosDeLaCarga } from './paraLaBase.ts'
import { limpiar } from './textos.ts'
import type { Factura, FacturaCasada, TercerosLeidos } from './tipos.ts'

export interface SociedadLeida {
  /** El día de inicio (AAAA-MM-DD). */
  inicio: string
  /** Los ejercicios leídos, en orden. */
  ejercicios: readonly string[]
  subcuentas: readonly SubcuentaT[]
  apuntes: readonly ApunteT[]
  facturas: readonly FacturaT[]
}
export interface MotivoFuera { motivo: string; n: number }
/** Lo que se sabe de una carga ya hecha (import_run): sus recuentos y su lista de «qué mirar». */
export interface CargaHecha { counts: Record<string, unknown> | null; mirar: readonly { que?: string; frase?: string }[] | null }

/** El asiento de una fila de ERP10: «serie/documento/20261015». */
const asientoDe = (x: { serie: string; documento: number; fecha: number }) => `${x.serie}/${x.documento}/${x.fecha}`
const anio = (fecha: number) => String(fecha).slice(0, 4)
/** No mueve nada: ERP10 los tiene, la carga anual los copia y lo_nuevo no los admite. */
const aCero = (a: ApunteT) => a.lineas.every((l) => l.debe === 0 && l.haber === 0)

const dice = (a: ApunteT, re: RegExp) => re.test(a.concepto) || a.lineas.some((l) => re.test(l.concepto))
/** La apertura (TipoAsiento 3) y el cierre (5) no son movimientos de nadie: el saldo de un año pasa al siguiente. */
export const esApertura = (a: ApunteT) => a.fecha % 10000 === 101 && (a.tipo === 3 || dice(a, /apertura del ejercicio|asiento de apertura/i))
export const esCierre = (a: ApunteT) => a.fecha % 10000 === 1231 && (a.tipo === 5 || dice(a, /cierre del ejercicio|asiento de cierre/i))

const claseDe = (cuenta: string): 'proveedor' | 'cliente' | null => (/^4[01]/.test(cuenta) ? 'proveedor' : /^4[34]/.test(cuenta) ? 'cliente' : null)

/**
 * Lo que le queda a cada factura, en céntimos: lo que dejan sus pagos casados. Si eso suma más que el saldo de su cuenta, hay pagos que no dicen qué
 * pagan: el saldo se reparte entre las que quedaban, de la más nueva a la más antigua. Si suma menos, el resto es deuda de facturas que no se han leído
 * (de antes del primer ejercicio): no se le carga a ninguna, que una pagada saldría a pagar otra vez. Nunca suma más que el saldo. Las que no tienen
 * cuenta de tercero no salen: no se sabe.
 */
export function pendientes(apuntes: readonly ApunteT[], facturas: readonly { f: FacturaT; factura: Factura }[]): Map<Factura, number> {
  const deCuenta = new Map<string, Factura[]>()
  for (const { f, factura } of facturas) if (claseDe(f.cuenta)) { const ya = deCuenta.get(f.cuenta); if (ya) ya.push(factura); else deCuenta.set(f.cuenta, [factura]) }
  // Los movimientos de esas cuentas, por fecha; y su saldo, desde la última apertura (que ya trae lo de antes).
  const ultimaApertura = apuntes.reduce((m, a) => (esApertura(a) ? Math.max(m, a.fecha) : m), 0)
  const lineas = new Map<string, ApunteDelTercero[]>(), saldos = new Map<string, number>()
  for (const a of [...apuntes].sort((x, y) => x.fecha - y.fecha)) {
    if (esCierre(a)) continue
    const apertura = esApertura(a), fecha = iso(a.fecha) ?? ''
    for (const l of a.lineas) {
      if (!deCuenta.has(l.cuenta)) continue
      if (a.fecha >= ultimaApertura) saldos.set(l.cuenta, (saldos.get(l.cuenta) ?? 0) + l.debe - l.haber)
      if (apertura) continue
      const y = { subcuenta: l.cuenta, nombre: '', concepto: limpiar(l.concepto || a.concepto), debe: l.debe, haber: l.haber, fecha }, ya = lineas.get(l.cuenta)
      if (ya) ya.push(y); else lineas.set(l.cuenta, [y])
    }
  }
  const out = new Map<Factura, number>()
  for (const [cuenta, fs] of deCuenta) {
    const clase = claseDe(cuenta)!, suyas = enOrden(fs)
    const saldo = Math.max(clase === 'cliente' ? saldos.get(cuenta) ?? 0 : -(saldos.get(cuenta) ?? 0), 0)
    if (saldo === 0) { for (const f of suyas) out.set(f, 0); continue }
    const { pend } = casarLosDeUno(suyas, lineas.get(cuenta) ?? [], clase)
    let resto = saldo
    for (const f of [...suyas].reverse()) { const p = Math.min(resto, Math.max(pend.get(f) ?? 0, 0)); out.set(f, p); resto -= p }
  }
  return out
}

/** Una factura con lo que se necesita de ella: la fila de ERP10, la del libro y si su asiento es de antes del día de inicio. */
interface Una { f: FacturaT; libro: Libro; factura: Factura }

/** Lo leído, preparado. Las cuentas de una vez (qué libro, qué asiento, lo pendiente) y luego, ejercicio a ejercicio. */
export class SociedadPreparada {
  private readonly dia: number
  private readonly porAnio = new Map<string, Una[]>()
  private readonly sinLibro: number
  private readonly pendiente: Map<Factura, number>
  private readonly plan: ReturnType<typeof planDeLaConexion>
  private readonly proveedores: TercerosLeidos
  private readonly clientes: TercerosLeidos

  constructor(private readonly x: SociedadLeida) {
    this.dia = Number(x.inicio.replace(/-/g, ''))
    let sinLibro = 0
    for (const y of x.ejercicios) {
      // El libro de cada una se decide con todas las del año, como en «Traer de ERP10»: la serie ayuda a las que no traen cuenta.
      const c = clasificarFacturas(x.facturas.filter((f) => anio(f.fecha) === y))
      sinLibro += c.sinSaber.length
      this.porAnio.set(y, (['recibidas', 'expedidas'] as const).flatMap((libro) => c[libro].map((f) => {
        const factura = facturaDeLaConexion(f, libro, y)
        return { f, libro, factura: factura.expedicion ? factura : { ...factura, expedicion: iso(f.fecha) ?? '' } }
      })))
    }
    this.sinLibro = sinLibro
    this.pendiente = pendientes(x.apuntes, [...this.porAnio.values()].flat())
    this.plan = planDeLaConexion(x.subcuentas)
    this.proveedores = tercerosDeLaConexion(x.subcuentas, 'proveedores')
    this.clientes = tercerosDeLaConexion(x.subcuentas, 'clientes')
  }

  /** Los asientos y las facturas dados, por el mismo camino que la carga: cada factura con su asiento y con lo que le queda. */
  private datos(ejercicio: string, apuntes: readonly ApunteT[], unas: readonly Una[], aprende: boolean): DatosDeLaCarga {
    const diario = diarioDeLaConexion(apuntes, this.x.subcuentas, ejercicio)
    const asientos = new Map(diario.asientos.map((a) => [`${a.serie}/${a.documento}/${a.fecha.replace(/-/g, '')}`, a]))
    const enSuOrden = [...unas].sort((a, b) => a.f.fecha - b.f.fecha || a.f.documento - b.f.documento)
    const casadas: FacturaCasada[] = []
    for (const u of enSuOrden) { const asiento = asientos.get(asientoDe(u.f)); if (asiento) casadas.push({ libro: u.libro, factura: u.factura, asiento }) }
    const libro = (l: Libro) => ({ ...libroDeLaConexion([], l, ejercicio), facturas: enSuOrden.filter((u) => u.libro === l).map((u) => u.factura) })
    const recibidas = libro('recibidas'), expedidas = libro('expedidas')
    const carga: CargaParaLaBase = {
      ficheros: [], plan: this.plan, proveedores: this.proveedores, clientes: this.clientes, inmovilizado: null, diario, sumas: null, recibidas, expedidas,
      comprobado: { facturas: { casadas, sinCasar: [], asientosConIvaSinFactura: [] }, largos: { largos: [] }, tercerosRaros: [], frases: [] },
      aprendido: { proveedores: aprende ? aprenderProveedores(diario, this.proveedores.terceros, casadas) : [], pendientes: [] },
    }
    const d = paraLaBase(carga)
    // paraLaBase da las facturas en este mismo orden: las recibidas y luego las expedidas.
    const orden = [...recibidas.facturas, ...expedidas.facturas]
    return { ...d, facturas: d.facturas.map((f, i) => ({ ...f, pendiente: this.pendiente.get(orden[i]) ?? null })) }
  }

  /** Los ejercicios que tienen algo antes del día de inicio: los que se cargan. */
  get ejerciciosDeAntes(): string[] {
    const con = new Set(this.x.apuntes.filter((a) => a.fecha < this.dia).map((a) => anio(a.fecha)))
    return this.x.ejercicios.filter((y) => con.has(y))
  }

  /** Lo de un ejercicio hasta el día de inicio. Con el primero va el plan entero y todas las fichas; con los demás, las que usan. */
  ejercicio(y: string): DatosDeLaCarga {
    const deAntes = (f: number) => anio(f) === y && f < this.dia
    const d = this.datos(y, this.x.apuntes.filter((a) => deAntes(a.fecha)), (this.porAnio.get(y) ?? []).filter((u) => deAntes(u.f.fecha)), true)
    if (y === this.ejerciciosDeAntes[0]) return d
    const usadas = new Set(d.asientos.flatMap((a) => a.apuntes.map((l) => l.cuenta))), nifs = new Set(d.facturas.map((f) => f.nif).filter(Boolean))
    return { ...d, cuentas: d.cuentas.filter((c) => usadas.has(c.codigo)), terceros: d.terceros.filter((t) => usadas.has(t.codigo) || (t.nif && nifs.has(t.nif))) }
  }

  /** Lo del día de inicio en adelante, en trozos para conta_traer_lo_nuevo, sin los asientos a cero ni los que ya están (`conocidos`: claveErp10). */
  desdeElInicio(conocidos: ReadonlySet<string>, porTrozo = 40): TrozoLoNuevo[] {
    const nombres = new Map(this.plan.subcuentas.map((s) => [s.codigo, s.nombre]))
    return this.x.ejercicios.flatMap((y) => {
      const apuntes = this.x.apuntes.filter((a) => a.fecha >= this.dia && anio(a.fecha) === y && !aCero(a) && !conocidos.has(claveErp10(y, a.serie, a.documento)))
      if (!apuntes.length) return []
      const suyos = new Set(apuntes.map(asientoDe))
      const d = this.datos(y, apuntes, (this.porAnio.get(y) ?? []).filter((u) => suyos.has(asientoDe(u.f))), false)
      return trocear({ asientos: d.asientos, facturas: d.facturas, cuentas: (c) => nombres.get(c) ?? '', terceros: d.terceros }, porTrozo)
    })
  }

  /** Las facturas de ERP10 que no han entrado, contadas por su motivo: las que ni se mandan y las que la base ha apartado en cada carga. */
  motivosDeFuera(cargas: readonly CargaHecha[]): MotivoFuera[] {
    const conAsiento = new Set(this.x.apuntes.filter((a) => a.fecha >= this.dia && !aCero(a)).map(asientoDe))
    const sinAsiento = [...this.porAnio.values()].flat().filter((u) => u.f.fecha >= this.dia && !conAsiento.has(asientoDe(u.f))).length
    const frases = cargas.flatMap((c) => (c.mirar ?? []).filter((m) => m.que === 'factura').map((m) => m.frase ?? ''))
    const con = (re: RegExp) => frases.filter((f) => re.test(f)).length
    return [
      { motivo: 'No se sabe si es emitida o recibida: ERP10 no da la cuenta del tercero.', n: this.sinLibro },
      { motivo: 'Su asiento no mueve nada en ERP10 o no está.', n: sinAsiento },
      { motivo: 'Su fecha es del día de inicio en adelante y su asiento, de antes.', n: cargas.reduce((s, c) => s + (Number(c.counts?.fuera_facturas) || 0), 0) },
      { motivo: 'Es emitida y no tiene un número que Sumied pueda guardar.', n: con(/ no tiene un número que Sumied pueda guardar: /) },
      { motivo: 'Es emitida y su número está repetido en ERP10.', n: con(/^Ya hay en Sumied una factura emitida /) },
      { motivo: 'Es recibida y ya estaba en Sumied con el mismo proveedor, número e importe.', n: con(/ ya estaba en Sumied: .*la factura no se ha traído otra vez\.$| ya estaba en Sumied: no se ha traído otra vez\.$/) },
    ].filter((m) => m.n > 0)
  }
}
