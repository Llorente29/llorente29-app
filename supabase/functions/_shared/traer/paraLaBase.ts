// supabase/functions/_shared/traer/paraLaBase.ts  (ESP6, 22/12: mudado desde src/modules/conta/lib/traer/paraLaBase.ts; src lo reexporta)
//
// N06a · Lo leído (leerCarga, N04) en la forma que recibe la base para traerlo en prueba
// (conta_traer_cargar). Puro: sin base y sin pantalla. Los importes, en CÉNTIMOS enteros;
// las cuentas, como texto y con los números que traían; las fechas, AAAA-MM-DD.
//
// El tipo de IVA y la retención de cada apunte salen de SU FACTURA DEL LIBRO, cuando casa
// (decisión 3 de la respuesta N06 · 1):
//   · el apunte de la 472 (recibidas) o la 477 (emitidas) se parte en uno por tipo de IVA
//     de la factura, cada uno con su base y su cuota (la B-7: 41,00 en la 472 son 21,00 al
//     21 % y 20,00 al 10 %), porque en Sumied cada apunte de IVA lleva su tipo;
//   · el apunte de la 4751, con el % de retención y la base de la factura.
// Lo que no casa (o no se puede partir: la cuota del apunte no es la de la factura) entra
// sin tipo, marcado («sinTipo»), y se dice.

import type { Asiento, Casado, DiarioLeido, Factura, InmovilizadoLeido, LibroLeido, Pendiente, PlanLeido, SumasLeidas, TercerosLeidos } from './tipos.ts'

/** Lo que se usa de lo leído (la Carga de leerCarga lo tiene todo; «lo nuevo», solo esto: loNuevo.ts). */
export interface CargaParaLaBase {
  ficheros: readonly { tipo: string; fichero: string | null; haLeido: string | null; origen: 'fichero' | 'conexion' | 'calculado' | null }[]
  plan: PlanLeido | null
  proveedores: TercerosLeidos | null
  clientes: TercerosLeidos | null
  inmovilizado: InmovilizadoLeido | null
  diario: DiarioLeido | null
  sumas: SumasLeidas | null
  recibidas: LibroLeido | null
  expedidas: LibroLeido | null
  comprobado: {
    facturas: Casado | null
    largos: { largos: number[] }
    tercerosRaros: readonly { que: string; cuentas: string[]; nif: string | null; frase: string }[]
    frases: string[]
  }
  aprendido: {
    proveedores: readonly { codigo: string; gasto: { cuenta: string; nombre: string } | null; tiposIva: number[]; retencion: number | null; porque: string }[]
    pendientes: readonly Pendiente[]
  }
}

export interface ApunteParaLaBase {
  cuenta: string
  nombre: string
  concepto: string
  debe: number
  haber: number
  /** `exento`: la base de una emitida sin I.V.A., en su línea de venta (la base es el importe de la línea y no hay cuota). */
  iva?: { tipo: number; base: number; libro: 'received' | 'issued'; exento?: true }
  retencion?: { tipo: number; base: number }
  /** Es de IVA o de retención y no se le ha podido poner su tipo. */
  sinTipo?: true
}
export interface AsientoParaLaBase {
  clave: string; serie: string; documento: string; fecha: string; concepto: string
  /** Los apuntes como se leyeron (el de IVA de una factura con dos tipos sale aquí en dos). */
  apuntesLeidos: number
  apuntes: ApunteParaLaBase[]
}
export interface FacturaParaLaBase {
  libro: 'recibidas' | 'expedidas'
  numero: string
  serie: string | null
  numeroSolo: string | null
  fecha: string
  operacion: string | null
  periodo: string | null
  ejercicio: string | null
  nif: string | null
  nombre: string
  tramos: { base: number; tipo: number | null; cuota: number }[]
  base: number
  cuota: number
  total: number
  retencion: { tipo: number | null; importe: number } | null
  /** VEX3 · De una emitida con una parte sin I.V.A., qué operación es según ERP10 (operacionDeErp10): va al libro con ella y decide su casilla. Sin esto, exenta. */
  operacionIva?: OperacionIva
  /** Su asiento del diario («2.18|2026-01-20»), si casa. */
  asiento: string | null
  /** Lo que queda pendiente según el saldo del tercero (0: pagada o cobrada). Nulo si no se sabe (falta su tercero o el diario). */
  pendiente: number | null
}
export interface DatosDeLaCarga {
  version: 1
  programa: string
  ficheros: { tipo: string; nombre: string; haLeido: string | null }[]
  /** El largo de las subcuentas de los ficheros (si es uno solo). */
  largos: number[]
  cuentas: { codigo: string; nombre: string }[]
  terceros: { clase: 'proveedor' | 'cliente'; codigo: string; nombre: string; nombreComercial: string; nif: string | null }[]
  asientos: AsientoParaLaBase[]
  facturas: FacturaParaLaBase[]
  aprendido: { codigo: string; gasto: { cuenta: string; nombre: string } | null; tiposIva: number[]; retencion: number | null; porque: string }[]
  /** Los terceros cuyo saldo no cuadra exacto con sus facturas (decisión 3): solo estos se enseñan. */
  pendientesNoExactos: { codigo: string; nombre: string; saldo: number; frase: string; facturasSinCasar: string[]; cuadraConSaldo: boolean }[]
  raros: { que: string; cuentas: string[]; nif: string | null; frase: string }[]
  /** N06b · El sumas y saldos de allí, por subcuenta (céntimos): se compara al darlo por bueno. Vacío si no se trajo. */
  sumas: { cuenta: string; nombre: string; debe: number; haber: number }[]
  /** El inmovilizado, tal cual se leyó: Sumied no tiene todavía dónde escribirlo. */
  inmovilizado: InmovilizadoLeido | null
  /** Todo lo que no cuadra al leer (N04), en frases. */
  frases: string[]
}

/** Como las guarda verifactu_operacion: S2, inversión del sujeto pasivo ([122] del 303); E5, venta a otro país de la U.E. ([59]). */
export type OperacionIva = 'S2' | 'E5'

/**
 * VEX3 · Qué es una emitida sin I.V.A., por su tipo de factura en ERP10 (una empresa con plan general; un autónomo en estimación usa otros números): 6, inversión del
 * sujeto pasivo, y 7, intracomunitaria (medido en las recibidas, I01f y A30, y en el 303 del 4T de una sociedad: sus ventas a clientes de fuera, todas en la [122];
 * Julio, 29/12: «La 122, como está en Cegid»). Se sigue lo que diga ERP10, no el N.I.F. ni el país.
 */
export function operacionDeErp10(f: Pick<Factura, 'tipoErp' | 'tramos'>): OperacionIva | null {
  if (!f.tramos.some((t) => t.tipo === 0 && t.cuota === 0 && t.base !== 0)) return null
  return f.tipoErp === 6 ? 'S2' : f.tipoErp === 7 ? 'E5' : null
}

const claveAsiento = (a: Pick<Asiento, 'clave' | 'fecha'>) => `${a.clave}|${a.fecha}`

/**
 * SOC4 · La parte sin I.V.A. de una emitida va al libro de emitidas en su línea de venta (70x, 75x…), con su base y sin cuota, como quedó en QBO el 23/12: en
 * ERP10 está en el libro, y sin esto Sumied la dejaba fuera. Devuelve, por línea, cuánto de ella va sin I.V.A. (con su signo). Vacío si no se sabe cuál es: no se
 * adivina, y el cuadre de cada noche la enseña. Solo suplidos (base 0) no es del libro. Si no se sabe a qué casilla va (`dudosa`), tampoco se adivina.
 */
function ventaSinIva(a: Asiento, f: Factura, dudosa: boolean): Map<number, number> {
  const nada = new Map<number, number>()
  const exenta = f.tramos.filter((t) => t.cuota === 0 && t.tipo === 0).reduce((s, t) => s + t.base, 0)
  if (!exenta || dudosa) return nada
  const ventas = a.apuntes.map((x, i) => ({ i, v: x.haber - x.debe, dosLados: x.haber !== 0 && x.debe !== 0 }))
    .filter(({ i, v }) => a.apuntes[i].subcuenta.startsWith('7') && v !== 0)
  if (ventas.some((x) => x.dosLados)) return nada
  if (ventas.reduce((s, x) => s + x.v, 0) === exenta) return new Map(ventas.map(({ i, v }) => [i, v]))
  const justas = ventas.filter((x) => x.v === exenta)
  if (justas.length === 1) return new Map([[justas[0].i, exenta]])
  const caben = ventas.filter((x) => Math.sign(x.v) === Math.sign(exenta) && Math.abs(x.v) > Math.abs(exenta))
  if (justas.length || ventas.length !== 1) return nada
  if (caben.length === 1) return new Map([[ventas[0].i, exenta]])
  // VEX4 · La parte sin I.V.A. puede restar (un descuento sin I.V.A. en una factura con él): es la suya si la única línea de venta suma justo todas las bases y la
  // parte con I.V.A. va a entrar también (un solo apunte en la 477, con toda la cuota). Si no, nada: en el libro entraría solo la que resta.
  const cuotas = a.apuntes.filter((x) => x.subcuenta.startsWith('477'))
  const conIva = f.cuota !== 0 && cuotas.length === 1 && cuotas[0].haber - cuotas[0].debe === f.cuota
    && f.tramos.every((t) => t.tipo !== null && (t.cuota === 0 || Math.sign(t.cuota) === Math.sign(f.cuota)))
  return conIva && ventas[0].v === f.tramos.reduce((s, t) => s + t.base, 0) ? new Map([[ventas[0].i, exenta]]) : nada
}

/**
 * ¿No se sabe a qué casilla va? Con el tipo de ERP10 se sabe: 1 (corriente), 6 y 7 (operacionDeErp10), sea de donde sea el cliente. Con otro tipo de los de fuera, no. Y sin
 * tipo (los ficheros no lo traen) puede ser exportación o venta a la U.E. si su N.I.F. no es español o, sin él, si su cliente es de otro país.
 */
function ventaDudosa(a: Asiento, f: Factura, paisDe: ReadonlyMap<string, string | null | undefined>): boolean {
  if (f.tipoErp != null && [1, 6, 7].includes(f.tipoErp)) return false
  if (f.tipoErp != null && [3, 5, 8, 11].includes(f.tipoErp)) return true
  if (f.nif) return !/^([0-9XYZKLM]\d{7}[A-Z]|[A-HJP-W]\d{7}[0-9A-J])$/.test(f.nif)
  return a.apuntes.some((x) => { const p = paisDe.get(x.subcuenta); return !!p && p !== 'ES' })
}

/**
 * ALT10 · Cada tipo de IVA en su cuenta (47200021, 47200010, 47200004…): qué tramo de la factura es cada apunte, por su cuota. Vacío si no casan todos, uno a
 * uno y al céntimo. Si dos tipos llevan la misma cuota (0,05 al 4 y al 10), decide cómo acaba la cuenta (…04, …10); si no lo dice, no se adivina. Sin esto, la factura entraba con su asiento y fuera del libro, y el 303 no la contaba.
 */
function tramoDeCadaCuota(cuotas: { i: number; v: number; cuenta: string }[], f: Factura): Map<number, Factura['tramos'][number]> {
  const nada = new Map<number, Factura['tramos'][number]>()
  const con = f.tramos.filter((t) => t.cuota !== 0)
  if (cuotas.length < 2 || con.length !== cuotas.length || f.tramos.some((t) => t.tipo === null)) return nada
  // La carga solo sabe de los tipos vigentes: con uno que ya no lo es (2 o 7,5 % de 2024) entraría a medias en el libro. Entera o nada.
  if (con.some((t) => ![4, 10, 21].includes(t.tipo!))) return nada
  const r = new Map<number, Factura['tramos'][number]>()
  const usados = new Set<Factura['tramos'][number]>()
  for (const { i, v, cuenta } of cuotas) {
    let caben = con.filter((t) => !usados.has(t) && t.cuota === v)
    if (con.some((t) => t.cuota === v && t.tipo !== caben[0]?.tipo)) caben = caben.filter((t) => t.tipo === Number(cuenta.slice(-2)))
    if (!caben.length) return nada
    r.set(i, caben[0]); usados.add(caben[0])
  }
  return r
}

/** Parte el apunte de IVA de un asiento casado en uno por tipo, y pone la retención. */
function apuntesDe(a: Asiento, f: Factura | null, libro: 'recibidas' | 'expedidas' | null, dudosa = false): ApunteParaLaBase[] {
  const out: ApunteParaLaBase[] = []
  const prefijo = libro === 'recibidas' ? '472' : libro === 'expedidas' ? '477' : null
  const deIva = a.apuntes.filter((x) => /^47[27]/.test(x.subcuenta))
  const sinIva = f && libro === 'expedidas' ? ventaSinIva(a, f, dudosa) : new Map<number, number>()
  const deSuCuota = f && prefijo ? tramoDeCadaCuota(a.apuntes.map((x, i) => ({ i, x })).filter(({ x }) => x.subcuenta.startsWith(prefijo) && (x.debe !== 0 || x.haber !== 0))
    .map(({ i, x }) => ({ i, cuenta: x.subcuenta, v: libro === 'recibidas' ? x.debe - x.haber : x.haber - x.debe })), f) : new Map<number, Factura['tramos'][number]>()
  let sinCuota = deSuCuota.size && !sinIva.size ? f!.tramos.filter((t) => t.cuota === 0 && t.tipo === 0) : []
  for (const [i, x] of a.apuntes.entries()) {
    const base: ApunteParaLaBase = { cuenta: x.subcuenta, nombre: x.nombre, concepto: x.concepto, debe: x.debe, haber: x.haber }
    const esIva = /^47[27]/.test(x.subcuenta)
    const esRet = x.subcuenta.startsWith('4751')
    const importe = x.debe - x.haber
    // X14 · 2 · El apunte puede venir en negativo (como en ERP10): cada tramo lleva su signo, para que las sumas del debe y
    // del haber sigan siendo las de allí al céntimo. Solo se parte si todos los tramos van con el mismo signo que la cuota.
    const signo = (x.debe || x.haber) < 0 ? -1 : 1
    if (esIva && f && prefijo && x.subcuenta.startsWith(prefijo) && deIva.filter((y) => y.subcuenta.startsWith(prefijo)).length === 1
        && Math.abs(importe) === Math.abs(f.cuota) && f.tramos.every((t) => t.tipo !== null)
        && f.tramos.every((t) => t.cuota === 0 || Math.sign(t.cuota) === Math.sign(f.cuota))) {
      // Uno por tipo de IVA, en el mismo lado que el apunte y con su signo.
      for (const t of f.tramos) {
        if (sinIva.size && t.tipo === 0 && t.cuota === 0) continue   // su base ya va en la línea de venta
        const cuota = signo * Math.abs(t.cuota)
        out.push({ ...base, debe: x.debe ? cuota : 0, haber: x.haber ? cuota : 0,
          iva: { tipo: t.tipo as number, base: signo * Math.abs(t.base), libro: libro === 'recibidas' ? 'received' : 'issued' } })
      }
      continue
    }
    const tramo = deSuCuota.get(i)
    if (tramo) {
      const enSuLibro = libro === 'recibidas' ? 'received' as const : 'issued' as const
      out.push({ ...base, iva: { tipo: tramo.tipo as number, base: signo * Math.abs(tramo.base), libro: enSuLibro } })
      // Lo que va sin cuota, como con una sola cuenta: una línea a cero con su base, junto a la primera.
      for (const t of sinCuota) out.push({ ...base, debe: 0, haber: 0, iva: { tipo: t.tipo as number, base: signo * Math.abs(t.base), libro: enSuLibro } })
      sinCuota = []
      continue
    }
    const suya = sinIva.get(i)
    if (suya !== undefined) {
      // La línea entera, o partida en dos (lo que lleva I.V.A. y lo que no), en el mismo lado: lo que suma la cuenta no cambia.
      const lado = (v: number) => (x.haber !== 0 ? { debe: 0, haber: v } : { debe: -v, haber: 0 })
      const resto = x.haber - x.debe - suya
      if (resto !== 0) out.push({ ...base, ...lado(resto) })
      out.push({ ...base, ...lado(suya), iva: { tipo: 0, base: suya, libro: 'issued', exento: true } })
      continue
    }
    if (esRet && f?.retencion?.tipo != null) { out.push({ ...base, retencion: { tipo: f.retencion.tipo, base: f.base } }); continue }
    out.push(esIva || esRet ? { ...base, sinTipo: true } : base)
  }
  return out
}

/**
 * La serie de una emitida, en lo que Sumied guarda (10 letras, cifras o guiones). La base mete en la serie «ERP10» toda la que no cabe, y entonces dos facturas
 * distintas con el mismo final chocan: 102026534236240A001 y 102026534283940A001 salían las dos como «ERP10-1» y la segunda no entraba. La que no cabe va con sus
 * 5 últimas letras y una huella de la serie entera (6240A-1F3C): distinta para cada serie y siempre la misma para la misma. El número de verdad no cambia (`numero`).
 */
export function serieQueCabe(serie: string | null): string | null {
  const limpia = (serie ?? '').replace(/[^A-Za-z0-9-]/g, '').toUpperCase()
  if (limpia.length <= 10) return serie
  let h = 0x811c9dc5
  for (let i = 0; i < limpia.length; i++) h = Math.imul(h ^ limpia.charCodeAt(i), 0x01000193) >>> 0
  const huella = ((h >>> 16) ^ (h & 0xffff)).toString(16).toUpperCase().padStart(4, '0')
  return `${limpia.slice(-5).replace(/^-+/, '')}-${huella}`.replace(/^-/, '')
}

/** Lo leído, para la base. `carga` es lo que devuelve leerCarga. */
export function paraLaBase(carga: CargaParaLaBase, programa = 'erp10'): DatosDeLaCarga {
  const casada = new Map<string, { f: Factura; libro: 'recibidas' | 'expedidas' }>()
  const asientoDe = new Map<Factura, string>()
  for (const c of carga.comprobado.facturas?.casadas ?? []) {
    casada.set(claveAsiento(c.asiento), { f: c.factura, libro: c.libro })
    asientoDe.set(c.factura, claveAsiento(c.asiento))
  }
  // Lo pendiente de cada factura: el casado de sus pagos (N09, pendientesPorPagos).
  const pendienteDe = new Map<string, number>()
  const conSaldo = new Set<string>()
  const nifDe = new Map([...(carga.proveedores?.terceros ?? []), ...(carga.clientes?.terceros ?? [])].map((t) => [t.codigo, t.nif]))
  for (const p of carga.aprendido.pendientes) {
    const nif = nifDe.get(p.codigo)
    if (!nif) continue
    conSaldo.add(nif)
    for (const x of p.facturas) pendienteDe.set(`${nif}|${x.numero}|${x.fecha}`, x.pendiente)
  }
  const facturas: FacturaParaLaBase[] = []
  for (const [libro, l] of [['recibidas', carga.recibidas], ['expedidas', carga.expedidas]] as const) {
    for (const f of l?.facturas ?? []) {
      const operacionIva = libro === 'expedidas' ? operacionDeErp10(f) : null
      facturas.push({
        libro, numero: f.numero, serie: serieQueCabe(f.serie), numeroSolo: f.numeroSolo, fecha: f.expedicion, operacion: f.operacion, periodo: f.periodo,
        ejercicio: f.ejercicio, nif: f.nif, nombre: f.nombre, tramos: f.tramos, base: f.base, cuota: f.cuota, total: f.total, retencion: f.retencion,
        ...(operacionIva ? { operacionIva } : {}),
        asiento: asientoDe.get(f) ?? null,
        pendiente: f.nif && conSaldo.has(f.nif) && carga.diario ? (pendienteDe.get(`${f.nif}|${f.numero}|${f.expedicion}`) ?? 0) : null,
      })
    }
  }
  const paisDe = new Map((carga.clientes?.terceros ?? []).map((t) => [t.codigo, t.pais]))
  const asientos: AsientoParaLaBase[] = (carga.diario?.asientos ?? []).map((a) => {
    const c = casada.get(claveAsiento(a))
    return { clave: a.clave, serie: a.serie, documento: a.documento, fecha: a.fecha, concepto: a.apuntes[0]?.concepto ?? '', apuntesLeidos: a.apuntes.length, apuntes: apuntesDe(a, c?.f ?? null, c?.libro ?? null, c ? ventaDudosa(a, c.f, paisDe) : false) }
  })
  // Las cuentas: las del plan y las que usan el diario y los listados (con el nombre que traigan).
  const cuentas = new Map<string, string>()
  for (const s of carga.plan?.subcuentas ?? []) cuentas.set(s.codigo, s.nombre)
  // X14o · Una línea sin cuenta no es una cuenta: no se manda a crear.
  for (const a of carga.diario?.asientos ?? []) for (const x of a.apuntes) if (x.subcuenta.trim() && !cuentas.has(x.subcuenta)) cuentas.set(x.subcuenta, x.nombre)
  for (const t of [...(carga.proveedores?.terceros ?? []), ...(carga.clientes?.terceros ?? [])]) if (!cuentas.has(t.codigo)) cuentas.set(t.codigo, t.nombreFiscal)
  return {
    version: 1,
    programa,
    ficheros: carga.ficheros.filter((f) => f.fichero).map((f) => ({ tipo: f.tipo, nombre: f.fichero as string, haLeido: f.haLeido })),
    largos: carga.comprobado.largos.largos,
    cuentas: [...cuentas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([codigo, nombre]) => ({ codigo, nombre })),
    terceros: [
      ...(carga.proveedores?.terceros ?? []).map((t) => ({ clase: 'proveedor' as const, codigo: t.codigo, nombre: t.nombreFiscal, nombreComercial: t.nombreComercial, nif: t.nif })),
      ...(carga.clientes?.terceros ?? []).map((t) => ({ clase: 'cliente' as const, codigo: t.codigo, nombre: t.nombreFiscal, nombreComercial: t.nombreComercial, nif: t.nif })),
    ],
    asientos,
    facturas,
    aprendido: carga.aprendido.proveedores.map((a) => ({ codigo: a.codigo, gasto: a.gasto ? { cuenta: a.gasto.cuenta, nombre: a.gasto.nombre } : null, tiposIva: a.tiposIva, retencion: a.retencion, porque: a.porque })),
    // N09 · Con las facturas cuyos pagos no se han podido casar y si cuadra con su saldo: los lee el paso 3 (detail.pendientesNoExactos).
    pendientesNoExactos: carga.aprendido.pendientes.filter((p) => !p.cuadraExacto).map((p) => ({ codigo: p.codigo, nombre: p.nombre, saldo: p.saldo, frase: p.frase,
      facturasSinCasar: p.facturasSinCasar ?? [], cuadraConSaldo: p.cuadraConSaldo ?? p.cuadraExacto })),
    raros: carga.comprobado.tercerosRaros.map((r) => ({ que: r.que, cuentas: r.cuentas, nif: r.nif, frase: r.frase })),
    // X14 · 2 · Solo el sumas y saldos que viene de ERP10 (su fichero). El calculado de los mismos asientos (la conexión) no
    // es un testigo: con él la base comparaba lo traído consigo mismo y decía «Cuadra» siempre.
    sumas: carga.ficheros.find((f) => f.tipo === 'sumas_saldos')?.origen === 'fichero'
      ? (carga.sumas?.filas ?? []).map((x) => ({ cuenta: x.subcuenta, nombre: x.nombre, debe: x.debe, haber: x.haber })) : [],
    inmovilizado: carga.inmovilizado,
    frases: carga.comprobado.frases,
  }
}
