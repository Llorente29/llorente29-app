// src/modules/conta/gestoria/r22/borradores.ts
//
// R22a · «Revisar las N facturas» del paso 4 de «Facturar el mes»: de lo mandado a Cegid (conta_cegid_incidencia, una
// línea por cobro) a las facturas que hará Cegid al generar, una por cliente y serie, como las agrupa el paso 4
// (pasoCuatro). Puro: no lee ni escribe nada, ni en Sumied ni en Cegid; no cambia lo que se manda.
//
// Cómo sale cada cifra (medido el 28/11 en las 187 facturas de la serie 1 de QBO de noviembre: cuadran las 187):
//   · la base de la factura es la suma de las bases mandadas;
//   · R23r (30/11, decisión de Julio) · el IVA, LÍNEA A LÍNEA (iva.ts): cada línea de la factura redondeada, y la cuota
//     de cada tipo es la suma de las de sus líneas (antes, sobre la suma de las bases: Vemporti salía un céntimo corta);
//   · sin retención: lo mandado no la lleva (cuerpoIncidencia, «llevaRetencion: false»);
//   · el total, base + IVA, tiene que ser al céntimo la suma de los totales mandados. Si no, esa factura NO se pinta y
//     se dice por qué (la misma regla que el modelo: comprobarFacturaSumied).
//
// «Para mirar»: el IVA distinto del 21 % o un concepto de Cegid con retención, el importe distinto del de los tres meses anteriores del cliente (las
// facturas de Cegid, conta_cegid_factura) y los clientes sin facturas en esos tres meses.
// R22c · Cada factura lleva además sus filas como la maqueta aprobada (lineas.ts: el nombre del servicio con su mes y la
// gestión laboral por trabajador), el día del cobro («Pagado el …») y la cuenta del mandato (el IBAN oculto). Lo que
// necesita una persona (sin servicio conocido, laboral sin trabajador, dos trabajadores en una línea, dos líneas
// iguales) va a «Para mirar».
// R22d · Ya no está «Texto de más de 45 letras»: era porque Cegid cortaba el título a 45, y ahora la factura la emite
// Sumied (R23) con el nombre de cada servicio (lineas.ts), no con el texto de GoCardless.
// R22e · Los suplidos (suplidos.ts): lo marcado por el revisor sale en su línea «Suplidos», sin IVA y fuera de la base;
// el resto de la línea, base = resto / 1,21 con su IVA, y el total sigue siendo lo cobrado al céntimo. «Puede llevar
// suplidos» va a «Para mirar»; un suplido que ya no cuadra, también («El suplido no cuadra»), y no se aplica.
// R22f · Las correcciones de cada línea (correcciones.ts): «El servicio o el mes» cambia cómo se nombra la línea (y sus
// trabajadores); «No se factura» la saca de la factura y la pone aparte, con su explicación (Borrador.fuera). Lo
// mandado no cambia: la revisión y el visto bueno siguen siendo sobre lo mandado (Borrador.mandadoCent), y una
// factura con todas sus líneas fuera se queda en la lista, sin emitirse, para que se pueda deshacer.
// A10 · Sin ser QBO (la autónoma), cada línea con el nombre de SU concepto, como sus facturas de Cegid (nombresPropios.ts).
// RET1 (Julio, 16/12) · En la empresa que retiene, la retención la decide la ficha del cliente (customer_fiscal, la del 15 % de
// profesionales), no lo cobrado: la factura sigue saliendo de lo cobrado, y una línea de un cliente marcado que se cobró sin
// su retención va a «Suscripciones a bajar en GoCardless» (Revision.aBajar), con el neto que tiene que cobrar. Contasimple y
// la vigilancia nunca la llevan (su concepto, «retencion: 'no'»). Al revés, una línea con retención de un cliente sin marcar,
// o de un concepto que no la lleva, va a los avisos.
// Lo prueba tests/unit/modules/conta/r22/borradores.test.ts (los suplidos, suplidos.test.ts; las correcciones,
// correcciones.test.tsx).

import { euros } from '../facturarMes.ts'
import { correccionesPorFactura, type CorreccionDeLinea, type CorreccionGuardada, type CorreccionServicio, type NoSeFactura } from './correcciones.ts'
import { CONCEPTO_LABORAL, conceptoDe, exactaDe, exactaDeFila, filasDeFactura, type AvisoDeLinea, type FilaArmada } from './lineas.ts'
import { cuotasDeLineas, ivaDeLinea as cuotaDeLinea, resumenPorTipo, type LineaDeIva } from './iva.ts'
import { RETENCION_PCT, retencionDeLinea } from '../../cegidMandar.ts'
import { importeCentDe, precioQueCuadra } from '../partirCobro.ts'
import { nombresPropios, type FacturaConLineas } from './nombresPropios.ts'
import { puedeLlevarSuplidos, repartirConSuplidos, type SuplidoDeLinea, type SuplidoGuardado } from './suplidos.ts'

const IVA_GENERAL = 21
const VIVAS = ['mandando', 'mandada', 'facturada']

export interface LineaMandada {
  gcCobroId: string
  cliente: number
  serie: string
  estado: string
  concepto: string | null
  texto: string | null
  /** En euros, como están en la base (null si la fila no la trae). */
  base: number | null
  total: number
  /** null: GoCardless; «mov:…»: el banco; «tpv:…»: con tarjeta. */
  origen: string | null
  /** R22c · AAAA-MM-DD: el día del cobro (GoCardless, el banco o la tarjeta), si se sabe. */
  fecha?: string | null
  /** R22c · La cuenta del mandato de GoCardless (país y últimos dígitos), si es un cobro de GoCardless. */
  cuenta?: { pais: string | null; final: string | null } | null
  /** R22e · El nombre del producto en Bitrix del cobro (banco o tarjeta), si se sabe: «suplid» en él → «Para mirar». */
  producto?: string | null
  /**
   * A09 · Una línea partida como Cegid (un cobro del banco repartido en «Resolver lo pendiente»): su cantidad, su precio (hasta 4
   * decimales) y su retención guardados al mandarla. La base es cantidad × precio redondeado; el IVA de la factura, como Cegid.
   */
  cantidad?: number | null
  precio?: number | null
  retencionCent?: number | null
  /** R21t · El «Texto en la factura» elegido con el concepto: la línea dice ese texto, no el nombre del concepto. */
  textoFactura?: string | null
}

export interface ClienteCegid { codigo: number; nombre: string | null; nif: string | null }
export interface ConceptoCegid { codigo: string; descripcion: string | null; porIva: number | null; conRetencion: boolean | null }
export interface FacturaAnterior { serie: string; cliente: number | null; /** AAAAMMDD, como la da Cegid. */ fecha: number | null; total: number | null
  /** A10 · Sus líneas (conta_cegid_factura.lineas): de ellas, el texto de cada concepto de la empresa (nombresPropios.ts). */
  lineas?: FacturaConLineas['lineas'] }

export type TipoAviso = 'iva' | 'importe' | 'sin_anteriores' | AvisoDeLinea | 'suplidos' | 'suplido_no_cuadra'
export const TITULO_AVISO: Record<TipoAviso, string> = {
  iva: 'IVA distinto del 21 % o con retención',
  importe: 'Importe distinto al de los meses anteriores',
  sin_anteriores: 'Sin facturas anteriores',
  sin_servicio: 'Texto sin servicio conocido',
  sin_trabajador: 'Laboral sin nombre de trabajador',
  dos_trabajadores: 'Dos trabajadores en una línea',
  iguales: 'Dos líneas iguales',
  suplidos: 'Puede llevar suplidos',
  suplido_no_cuadra: 'El suplido no cuadra',
}

export interface Aviso {
  tipo: TipoAviso
  /** La factura (su clave) a la que lleva. */
  factura: string
  /** La línea marcada dentro de la factura (índice), o null si es de la factura entera. */
  linea: number | null
  texto: string
}

export interface LineaBorrador {
  gcCobroId: string
  /** El texto de GoCardless, entero. */
  texto: string
  concepto: { codigo: string; nombre: string | null }
  baseCent: number
  ivaPct: number
  totalCent: number
  /** R22c · De dónde viene el cobro (null: GoCardless; «mov:…»: el banco; «tpv:…»: con tarjeta), para el revisor. */
  origen: string | null
  /**
   * R22e · Lo marcado como suplido de esta línea (sin IVA, fuera de la base), o null. Con suplido, `baseCent` es la base
   * del resto; `totalCent` sigue siendo lo cobrado (base + IVA + suplido).
   */
  suplido?: SuplidoDeLinea | null
  /** R22e · La base mandada a Cegid (la de antes de los suplidos). */
  baseMandadaCent?: number
  /** R22e · La línea es de la gestión laboral (va por trabajadores): no se marca como suplido. */
  laboral?: boolean
  /** R22f · «El servicio o el mes» corregido de esta línea, si lo tiene. */
  correccion?: CorreccionServicio | null
  /** A01 · La retención del IRPF de la línea (persona física): totalCent = base + IVA − retención. */
  retencionCent?: number
  /** A09 · Partida como Cegid: su cantidad y su precio (hasta 4 decimales). */
  cantidad?: number
  precio?: number
  /** R21t · El «Texto en la factura» elegido con el concepto (lo que ve el cliente), si lo tiene. */
  textoFactura?: string | null
}

/** R22f · Una línea que no se factura: sale de la factura y va aparte, con su motivo. */
export interface LineaFuera {
  gcCobroId: string
  texto: string
  concepto: { codigo: string; nombre: string | null }
  totalCent: number
  origen: string | null
  laboral: boolean
  noSeFactura: NoSeFactura
}

export interface Borrador {
  clave: string
  serie: string
  cliente: { codigo: number; nombre: string; nif: string | null; conNombre: boolean }
  lineas: LineaBorrador[]
  /** R23r · El resumen por tipo: la base y la cuota, suma de las cuotas de cada línea (iva.ts). */
  porTipo: { tipo: number; baseCent: number; ivaCent: number }[]
  /** R23r · La cuota de cada línea de la factura, en el orden de sus filas (la laboral, un trabajador por línea): la que se emite. */
  ivaFilas: number[]
  baseCent: number
  ivaCent: number
  /** A01 · La retención del IRPF de la factura (persona física), suma de la de sus líneas; null si no lleva. */
  retencion: { pct: number; cent: number } | null
  totalCent: number
  /** Cómo se cobró: de ahí la forma de pago de la factura. */
  forma: FormaDePago
  /** R22c · Las filas de la factura, como la maqueta (el nombre de cada servicio con su mes; la laboral por trabajador). */
  filas: FilaArmada[]
  /** R22c · El día del último cobro (AAAA-MM-DD): «Pagado el …». null si no se sabe. */
  pagadoEl: string | null
  /** R22c · La cuenta del mandato del último cobro de GoCardless: el IBAN oculto. */
  cuenta: { pais: string | null; final: string | null } | null
  /** Los meses anteriores (de más antiguo a más nuevo) con lo facturado por Cegid a este cliente en esta serie. */
  anteriores: { mes: string; totalCent: number }[]
  avisos: Aviso[]
  /** R22e · Los suplidos de la factura (sin IVA, fuera de la base), en el orden de sus líneas. */
  suplidos: { clave: string; cent: number; frase: string }[]
  /** R22e · Cuándo se marcó o se deshizo el último suplido de la factura (ISO), o null: una revisión de antes ya no vale. */
  suplidosAt: string | null
  /** R22f · Lo mandado de la factura (todas sus líneas, también las que no se facturan): sobre esto se revisa. */
  mandadoCent: number
  /** R22f · Las líneas que no se facturan (con su motivo). Con todas fuera, la factura no se emite. */
  fuera: LineaFuera[]
  /** R22f · Cuándo se corrigió o se deshizo la última corrección de la factura (ISO), o null. */
  correccionesAt: string | null
}

/** RET1 · Una línea cobrada sin la retención que le toca por la ficha del cliente: su suscripción se baja al neto. */
export interface ABajar {
  /** La factura (su clave) a la que lleva. */
  factura: string
  cliente: { codigo: number; nombre: string }
  gcCobroId: string
  texto: string
  concepto: { codigo: string; nombre: string | null }
  /** null: GoCardless; «mov:…»: el banco; «tpv:…»: con tarjeta. */
  origen: string | null
  cobradoCent: number
  /** Lo que tiene que cobrar: base + IVA − la retención del 15 %. */
  netoCent: number
}

export interface NoCuadra { clave: string; serie: string; cliente: number; nombre: string | null; mandadoCent: number; porque: string
  /** SBE1 · Un cobro que sale aparte: el resto de la factura del cliente sigue adelante. */
  aparte?: true }

export interface Revision {
  facturas: Borrador[]
  noCuadran: NoCuadra[]
  /** Lo mandado (vivo) de la serie, todo: lo que tiene que dar Cegid. */
  totalCent: number
  /** Facturas que hará Cegid (las que se pintan y las que no). */
  numero: number
  avisos: Aviso[]
  /** R22f · Lo que no se factura (de todas las facturas), con su factura: sale del total facturado. */
  fuera: { factura: string; linea: LineaFuera }[]
  fueraCent: number
  /** RET1 · Las líneas cobradas sin su retención (cliente marcado en su ficha): las suscripciones a bajar en GoCardless. */
  aBajar: ABajar[]
}

const cent = (x: number) => Math.round(x * 100)
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (m: string) => MESES[Number(m.slice(5, 7)) - 1]

/** Los tres meses de antes de `mes` (AAAA-MM), del más antiguo al más nuevo. */
export function tresMesesAntes(mes: string): string[] {
  const [a, m] = mes.split('-').map(Number)
  return [3, 2, 1].map((k) => {
    const t = a * 12 + (m - 1) - k
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
  })
}

/** El IVA de una línea: el 21 % si da su total; si no, el de su concepto si lo da; si no, null (no cuadra). */
function ivaDeLinea(baseCent: number, totalCent: number, porIva: number | null): number | null {
  for (const p of [IVA_GENERAL, ...(porIva != null && porIva !== IVA_GENERAL ? [porIva] : [])]) if (baseCent + cuotaDeLinea(baseCent, p) === totalCent) return p
  return null
}

export type FormaDePago = 'Domiciliación bancaria SEPA' | 'Transferencia bancaria' | 'Tarjeta' | 'Varias formas'
const FORMA = (origen: string | null): FormaDePago => (origen == null ? 'Domiciliación bancaria SEPA' : origen.startsWith('tpv:') ? 'Tarjeta' : 'Transferencia bancaria')

export interface EntradaRevision {
  mes: string
  serie: string
  mandado: readonly LineaMandada[]
  clientes: readonly ClienteCegid[]
  conceptos: readonly ConceptoCegid[]
  /** Las facturas de Cegid de los meses de antes (las del año y, de enero a marzo, también las del anterior). */
  anteriores: readonly FacturaAnterior[]
  /** R22c · El «Qué incluye» de cada servicio de «Tarifa y paquetes» (conta_servicio.incluye, por su clave). */
  incluye?: ReadonlyMap<string, string>
  /** R22e · Los suplidos guardados del mes (vivos y deshechos), de conta_factura_suplido. */
  suplidos?: readonly SuplidoGuardado[]
  /** R22f · Las correcciones guardadas del mes (vivas y deshechas), de conta_factura_correccion. */
  correcciones?: readonly CorreccionGuardada[]
  /** A01 · La empresa factura con retención (persona física): cada línea lleva la suya (la de su base y su total). */
  retiene?: boolean
  /**
   * A02 · Julio (01/12, 21:42) · La empresa tiene sus propios conceptos (la autónoma) y sus facturas salen IGUALES que las de
   * QBO: `conceptos`, de cada concepto suyo el de QBO que hace lo mismo (TablaConceptos.comoQbo), para nombrar la línea y
   * agrupar la laboral; `nombres`, los de sus conceptos (para «El servicio o el mes» corregido a uno que no es de QBO).
   */
  comoQbo?: { conceptos: Readonly<Record<string, string>>; nombres: Readonly<Record<string, { nombre: string }>> } | null
  /**
   * A10 · Julio (02/12) · La empresa no es QBO (la autónoma y cualquier otra): cada línea con el nombre de SU concepto, como en
   * sus facturas de Cegid del año (nombresPropios.ts); el mes, la laboral y las cifras, igual. Sin decir, los nombres de QBO.
   */
  nombresPropios?: boolean
  /**
   * RET1 (Julio, 16/12) · Con la empresa que retiene: los clientes (su código de Cegid) que en su ficha llevan la retención del
   * 15 % de profesionales, y los conceptos que nunca la llevan (Contasimple, la vigilancia). Sin decir, no se mira.
   */
  retencionCliente?: { clientes: ReadonlySet<number>; conceptosSin: ReadonlySet<string> } | null
}

/** RET1 · La retención que le toca a una línea por la ficha del cliente: el 15 % de su base redondeado, o 0. */
export const retencionDebida = (marcado: boolean, sinRetencion: boolean, baseCent: number): number =>
  marcado && !sinRetencion ? Math.round((baseCent * RETENCION_PCT) / 100) : 0

/** SBE1 · Una línea de un cobro de GoCardless sin base exacta (cifrasDelCobro): 1 × un precio de 4 decimales. No, las partidas del banco (A09). */
const sinBase = (l: { origen: string | null; precio?: number | null }): boolean => l.origen == null && l.precio != null && !Number.isInteger(Math.round(Number(l.precio) * 10_000) / 100)

/**
 * SBE1 (25/12) · Con un cobro sin base exacta, el IVA de la factura va sobre la suma sin redondear (como Cegid) y, junto a otra
 * línea, podía faltar o sobrar un céntimo y quedarse sin salir la factura entera. El precio de esa línea se ajusta (precioQueCuadra)
 * para que la factura dé lo cobrado: 72,40 + 50,00 → 59,8351 y 41,32: 101,16 + 21,24 = 122,40. Solo ella: ni lo cobrado ni las demás
 * líneas cambian. Con varias así, una se ajusta y las otras van con su base de céntimos. Se mira aquí, con todo lo del cliente (lo de
 * otro día, lo del banco, lo quitado con «No se factura», los suplidos). Cambia las líneas que recibe. false: ningún precio cercano da lo cobrado.
 */
function ajustarSinBase(lineas: LineaBorrador[]): boolean {
  const suyas = lineas.filter(sinBase)
  if (!suyas.length) return true
  const l = suyas[suyas.length - 1]
  for (const x of suyas) if (x !== l) { delete x.cantidad; delete x.precio }
  const del21 = lineas.filter((x) => x.ivaPct === l.ivaPct)
  // El importe sin redondear de las demás, como sus filas (exactaDeFila): la laboral, un trabajador por línea, con su base.
  const otras = del21.filter((x) => x !== l).map((x) => (x.precio != null && !x.laboral
    ? BigInt(Math.round((x.cantidad ?? 1) * 1000)) * BigInt(Math.round(x.precio * 10_000)) : BigInt(x.baseCent) * 100_000n))
  const precio = precioQueCuadra(l.precio!, otras, del21.reduce((t, x) => t + x.totalCent - (x.suplido?.cent ?? 0), 0))
  if (precio === null) return false
  l.precio = precio
  l.baseCent = importeCentDe(1, precio)
  return true
}

/** Las facturas que hará Cegid con lo mandado de una serie, en el orden de Cegid (por código de cliente). */
export function armarRevision(e: EntradaRevision): Revision {
  const clientes = new Map(e.clientes.map((c) => [c.codigo, c]))
  const conceptos = new Map(e.conceptos.map((c) => [c.codigo.trim(), c]))
  const titulos = new Map(e.conceptos.map((c) => [c.codigo.trim(), c.descripcion]))
  const meses = tresMesesAntes(e.mes)
  // A02 · Con sus propios conceptos, el de QBO que hace lo mismo (para el nombre y la laboral); en QBO, el mismo.
  const aQbo = (codigo: string) => { const k = codigo.trim(); return e.comoQbo?.conceptos[k] ?? k }
  const esLaboral = (codigo: string) => aQbo(codigo) === CONCEPTO_LABORAL
  // A10 · Con sus propios nombres: los de sus facturas de Cegid del año del mes, de esta serie.
  const propios = e.nombresPropios ? nombresPropios(e.anteriores, titulos, e.serie, e.mes.slice(0, 4)) : null
  const antes = new Map<string, Map<string, number>>()
  for (const f of e.anteriores) {
    if (f.cliente == null || f.fecha == null || f.serie.trim() !== e.serie) continue
    const s = String(f.fecha)
    const m = `${s.slice(0, 4)}-${s.slice(4, 6)}`
    if (!meses.includes(m)) continue
    const k = String(f.cliente)
    const x = antes.get(k) ?? new Map<string, number>()
    x.set(m, (x.get(m) ?? 0) + cent(Number(f.total ?? 0)))
    antes.set(k, x)
  }

  const grupos = new Map<number, LineaMandada[]>()
  for (const l of e.mandado) {
    if (l.serie !== e.serie || !VIVAS.includes(l.estado)) continue
    grupos.set(l.cliente, [...(grupos.get(l.cliente) ?? []), l])
  }

  // R22e · Los suplidos vivos de cada factura (por línea) y cuándo cambió el último (vivo o deshecho).
  const suplidosVivos = new Map<string, Map<string, SuplidoDeLinea>>()
  const suplidosAt = new Map<string, string>()
  for (const x of e.suplidos ?? []) {
    if (x.serie !== e.serie) continue
    const k = `${x.serie}|${x.cliente}`
    const cuando = [x.at, x.deshechoAt].filter((t): t is string => !!t).sort((p, q) => Date.parse(p) - Date.parse(q)).at(-1)!
    if (!suplidosAt.has(k) || Date.parse(suplidosAt.get(k)!) < Date.parse(cuando)) suplidosAt.set(k, cuando)
    if (x.deshechoAt) continue
    const m = suplidosVivos.get(k) ?? new Map<string, SuplidoDeLinea>()
    m.set(x.clave, { cent: x.cent, frase: x.frase })
    suplidosVivos.set(k, m)
  }

  // R22f · Las correcciones vivas de cada factura (por línea) y cuándo cambió la última.
  const corr = correccionesPorFactura(e.correcciones ?? [], e.serie)

  const facturas: Borrador[] = []
  const noCuadran: NoCuadra[] = []
  const aBajar: ABajar[] = []
  const rc = e.retiene ? e.retencionCliente ?? null : null
  let totalCent = 0
  const codigos = [...grupos.keys()].sort((a, b) => a - b)
  for (let i = 0; i < codigos.length; i++) {
    const codigo = codigos[i]
    const todas = grupos.get(codigo)!
    const c = clientes.get(codigo)
    const clave = `${e.serie}|${codigo}`
    const mandadoCent = todas.reduce((t, l) => t + cent(l.total), 0)
    totalCent += mandadoCent
    const no = (porque: string) => noCuadran.push({ clave, serie: e.serie, cliente: codigo, nombre: c?.nombre ?? null, mandadoCent, porque })

    // R22f · Lo que no se factura sale de la factura. R23r · Con el IVA línea a línea (iva.ts), quitar una línea no
    // descuadra las demás: cada una da su total con su IVA.
    const corrDe = corr.vivas.get(clave) ?? new Map<string, CorreccionDeLinea>()
    const ls = todas.filter((l) => !corrDe.get(l.gcCobroId)?.noSeFactura)
    const fueraDe = todas.filter((l) => corrDe.get(l.gcCobroId)?.noSeFactura)
    const fuera: LineaFuera[] = fueraDe.map((l) => ({ gcCobroId: l.gcCobroId, texto: l.texto ?? '', concepto: { codigo: (l.concepto ?? '').trim(), nombre: conceptos.get((l.concepto ?? '').trim())?.descripcion ?? null },
      totalCent: cent(l.total), origen: l.origen, laboral: esLaboral(l.concepto ?? ''), noSeFactura: corrDe.get(l.gcCobroId)!.noSeFactura! }))
    const facturableCent = ls.reduce((t, l) => t + cent(l.total), 0)

    const lineas: LineaBorrador[] = []
    let mal: string | null = null
    for (const l of ls) {
      if (l.base == null || l.texto == null || l.concepto == null) { mal = 'Sumied no tiene guardados la base, el texto o el concepto de una de sus líneas.'; break }
      const b = cent(l.base), t = cent(l.total)
      const con = conceptos.get(l.concepto.trim())
      const servicioCorregido = corrDe.get(l.gcCobroId)?.servicio ?? null
      // A09 · Partida como Cegid: su retención guardada y el 21 %; su IVA es su parte del de la factura (se comprueba abajo,
      // con el de la factura, como Cegid). No se le marca suplido.
      if (l.precio != null) {
        if (!(b > 0) || importeCentDe(Number(l.cantidad ?? 1), Number(l.precio)) !== b) { mal = `Una línea de ${euros(b)} no es su cantidad por su precio (${l.cantidad ?? 1} × ${l.precio}).`; break }
        lineas.push({ gcCobroId: l.gcCobroId, texto: l.texto, concepto: { codigo: l.concepto.trim(), nombre: con?.descripcion ?? null }, baseCent: b, ivaPct: IVA_GENERAL, totalCent: t, origen: l.origen,
          suplido: null, baseMandadaCent: b, laboral: esLaboral(conceptoDe({ concepto: l.concepto, correccion: servicioCorregido ?? undefined })), correccion: servicioCorregido,
          cantidad: Number(l.cantidad ?? 1), precio: Number(l.precio), ...(l.retencionCent ? { retencionCent: Number(l.retencionCent) } : {}),
          ...(l.textoFactura?.trim() ? { textoFactura: l.textoFactura.trim() } : {}) })
        continue
      }
      // A01 · Con retención (persona física): lo cobrado es base + IVA − retención; el IVA se mira sobre lo de antes de retener.
      const ret = e.retiene ? retencionDeLinea(b, t) : 0
      const pct = ivaDeLinea(b, t + ret, con?.porIva ?? null)
      if (pct == null) { mal = `Una línea tiene una base de ${euros(b)} y un total de ${euros(t)}: no sale con ningún IVA de los que usa (${IVA_GENERAL} %${con?.porIva != null && con.porIva !== IVA_GENERAL ? ` o ${con.porIva} %` : ''}).`; break }
      const correccion = corrDe.get(l.gcCobroId)?.servicio ?? null
      lineas.push({ gcCobroId: l.gcCobroId, texto: l.texto, concepto: { codigo: l.concepto.trim(), nombre: con?.descripcion ?? null }, baseCent: b, ivaPct: pct, totalCent: t, origen: l.origen,
        suplido: null, baseMandadaCent: b, laboral: esLaboral(conceptoDe({ concepto: l.concepto, correccion: correccion ?? undefined })), correccion,
        ...(ret ? { retencionCent: ret } : {}), ...(l.textoFactura?.trim() ? { textoFactura: l.textoFactura.trim() } : {}) })
    }
    if (mal) { no(mal); continue }

    // R23r · Lo que da la factura (base + IVA línea a línea + suplidos) se comprueba con lo cobrado más abajo, con sus filas.
    const total = facturableCent

    // R22e · Los suplidos marcados: el resto de cada línea, base con su IVA; el total sigue siendo lo cobrado. Uno en una
    // línea de laboral (va por trabajadores) o que no cuadra al céntimo no se aplica: a «Para mirar».
    const avisosSuplido: { clave: string; texto: string }[] = []
    const marcados = new Map(suplidosVivos.get(clave) ?? [])
    // A01 · Con retención, un suplido no se aplica todavía (no se sabe repartir la retención sin adivinar): a «Para mirar».
    if (e.retiene) for (const [k] of marcados) { avisosSuplido.push({ clave: k, texto: 'Hay un suplido marcado en una factura con retención: aún no se aplica. Deshazlo.' }); marcados.delete(k) }
    for (const [k] of marcados) {
      const l = lineas.find((x) => x.gcCobroId === k)
      if (!l) { marcados.delete(k); continue }
      if (l.laboral) { avisosSuplido.push({ clave: k, texto: 'Hay un suplido marcado en una línea de la gestión laboral: no se aplica. Deshazlo.' }); marcados.delete(k) }
    }
    let suplidos: Borrador['suplidos'] = []
    if (marcados.size) {
      const r = repartirConSuplidos(lineas.map((l) => ({ clave: l.gcCobroId, baseCent: l.baseCent, totalCent: l.totalCent, ivaPct: l.ivaPct })), marcados)
      if (!r.ok) avisosSuplido.push({ clave: r.clave, texto: `${r.porque} No se aplica: cámbialo o deshazlo.` })
      else {
        for (const l of lineas) if (marcados.has(l.gcCobroId)) {
          l.baseCent = r.bases.get(l.gcCobroId)!; l.suplido = marcados.get(l.gcCobroId)!
          // SBE1 · Lo que queda sin el suplido tiene su propia base de céntimos: el precio de 4 decimales era el de lo cobrado entero.
          if (sinBase(l)) { delete l.cantidad; delete l.precio }
        }
        suplidos = r.suplidos
      }
    }

    const ajustado = ajustarSinBase(lineas)

    const formas = new Set(ls.map((l) => FORMA(l.origen)))
    // R22c · Las filas como la maqueta, el último cobro («Pagado el …») y la cuenta de su mandato.
    // R22e · Una línea que es suplido entero (base 0) no sale entre las líneas con IVA: sale en «Suplidos».
    // R22f · Con «El servicio o el mes» corregido, la línea sale con lo corregido.
    // A02 · Con sus propios conceptos (la autónoma), cada línea con el concepto de QBO que hace lo mismo: sale igual que en QBO.
    // A10 · Sin ser QBO, el nombre de su concepto (el corregido, si se corrigió); la laboral, el de su concepto laboral. Un cobro
    // de antes (su cargo, de un mes anterior al de la factura), con el mes de antes de su cargo.
    const fechaDe = new Map(ls.map((l) => [l.gcCobroId, l.fecha ?? null]))
    const paraFilas = lineas.filter((l) => !(l.suplido && l.baseCent === 0)).map((l) => {
      const suyo = (l.correccion?.concepto ?? l.concepto.codigo).trim()
      const cargo = fechaDe.get(l.gcCobroId)?.slice(0, 7) ?? null
      return { clave: l.gcCobroId, concepto: aQbo(l.concepto.codigo), texto: l.texto, baseCent: l.baseCent,
        // A09 · Partida como Cegid: su cantidad y su precio (2 × 1,6529 €).
        ...(l.precio != null ? { cantidad: l.cantidad ?? 1, precio: l.precio } : {}),
        ...(sinBase(l) ? { sinBaseExacta: true } : {}),
        ...(cargo && cargo < e.mes ? { mesCargo: cargo } : {}),
        // R21t · Con «Texto en la factura», la línea dice ese texto (lineas.ts).
        ...(l.textoFactura ? { textoFactura: l.textoFactura } : {}),
        ...(propios ? { nombrePropio: esLaboral(suyo) ? propios.laboral(suyo) : propios.nombre(codigo, suyo, l.baseMandadaCent ?? l.baseCent, l.texto) } : {}),
        ...(l.correccion ? { correccion: l.correccion.concepto ? { ...l.correccion, concepto: aQbo(l.correccion.concepto) } : l.correccion } : {}) }
    })
    const filas = filasDeFactura(paraFilas, e.mes, titulos, c?.nombre ?? null, e.incluye, e.comoQbo?.nombres)
    // R23r · El IVA LÍNEA A LÍNEA (iva.ts), con las líneas de la factura (las filas: la laboral, un trabajador por línea),
    // como se emiten (r23/emitir.ts usa ivaFilas). Si base + IVA + suplidos no es lo cobrado al céntimo, no se enseña.
    const pctDe = new Map(lineas.map((l) => [l.gcCobroId, l.ivaPct]))
    // A09 · Una fila partida como Cegid lleva su importe sin redondear (cantidad × precio): su tipo, como Cegid (iva.ts).
    const deIva: LineaDeIva[] = []
    for (const a of filas) {
      if (a.fila.tipo === 'linea') deIva.push({ baseCent: a.fila.importeCent, pct: pctDe.get(a.claves[0]) ?? IVA_GENERAL, ...(exactaDeFila(a.fila) ?? {}) })
      else a.fila.trabajadores.forEach((t, k) => deIva.push({ baseCent: t.importeCent, pct: pctDe.get(a.claves[k]) ?? IVA_GENERAL, ...(exactaDe(t) ?? {}) }))
    }
    const ivaFilas = cuotasDeLineas(deIva)
    // Un tipo cuyas líneas son todo suplido (base 0, fuera de las filas) sigue en el resumen, a 0.
    const porTipo = resumenPorTipo([...deIva, ...lineas.map((l) => ({ baseCent: 0, pct: l.ivaPct }))])
    const baseCent = porTipo.reduce((t, x) => t + x.baseCent, 0)
    const ivaCent = porTipo.reduce((t, x) => t + x.ivaCent, 0)
    const supCent = suplidos.reduce((t, x) => t + x.cent, 0)
    // A01 · La retención de la factura: la suma de la de sus líneas (cada una, el 15 % de su base).
    const retCent = lineas.reduce((t, l) => t + (l.retencionCent ?? 0), 0)
    if (lineas.length && (!ajustado || baseCent + ivaCent + supCent - retCent !== facturableCent)) {
      // SBE1 · Ni ajustando su precio (junto a una partida del banco de 4 decimales, casi nunca): esos cobros salen aparte, dichos, y
      // la factura del cliente se arma con lo demás, como antes de SBE1.
      const suyas = new Set(ls.filter(sinBase).map((l) => l.gcCobroId))
      if (suyas.size && suyas.size < ls.length) {
        const aparte = todas.filter((l) => suyas.has(l.gcCobroId)), resto = todas.filter((l) => !suyas.has(l.gcCobroId))
        noCuadran.push({ aparte: true, clave: `${clave}|sin_base`, serie: e.serie, cliente: codigo, nombre: c?.nombre ?? null, mandadoCent: aparte.reduce((t, l) => t + cent(l.total), 0),
          porque: 'No tiene una base exacta al 21 % y, junto a lo demás del cliente, la factura no daría lo cobrado al céntimo: sale sin este cobro.' })
        totalCent -= mandadoCent - aparte.reduce((t, l) => t + cent(l.total), 0)
        grupos.set(codigo, resto)
        i--
        continue
      }
      const sale = baseCent + ivaCent + supCent - retCent
      no(`Con el IVA de cada línea${retCent ? ' y la retención' : ''}, como lo calcula la factura, sale ${euros(sale)}, y lo cobrado suma ${euros(facturableCent)} (${euros(sale - facturableCent)} de diferencia).`)
      continue
    }
    const fechas = ls.map((l) => l.fecha ?? null)
    const pagadoEl = fechas.length > 0 && fechas.every((x): x is string => !!x) ? [...fechas].sort().at(-1)! : null
    const deGc = ls.filter((l) => l.origen == null && l.cuenta?.final).sort((a, b) => String(a.fecha ?? '').localeCompare(String(b.fecha ?? '')))
    const cuenta = deGc.at(-1)?.cuenta ?? null
    const previo = antes.get(String(codigo))
    const anteriores = meses.filter((m) => previo?.has(m)).map((m) => ({ mes: m, totalCent: previo!.get(m)! }))
    const avisos: Aviso[] = []
    lineas.forEach((l, i) => {
      const con = conceptos.get(l.concepto.codigo)
      if (l.ivaPct !== IVA_GENERAL) avisos.push({ tipo: 'iva', factura: clave, linea: i, texto: `Esta línea va con el IVA del ${l.ivaPct} %, no del 21 %.` })
      else if (con?.porIva != null && con.porIva !== IVA_GENERAL) avisos.push({ tipo: 'iva', factura: clave, linea: i, texto: `El concepto ${l.concepto.codigo} tiene en Cegid el IVA del ${con.porIva} %, y lo mandado va al 21 %.` })
      // A01 · Con retención (persona física) la decide lo cobrado, línea a línea: el aviso de QBO no vale.
      if (con?.conRetencion && !e.retiene) avisos.push({ tipo: 'iva', factura: clave, linea: i, texto: `El concepto ${l.concepto.codigo} lleva retención en Cegid, y lo mandado va sin retención.` })
      // R22e · «Puede llevar suplidos», si aún no tiene ninguno marcado.
      const m = ls[i]
      const porque = l.suplido || l.laboral ? null : puedeLlevarSuplidos({ concepto: l.concepto.codigo, titulo: con?.descripcion ?? null, texto: l.texto, totalCent: l.totalCent, origen: l.origen, producto: m?.producto ?? null })
      if (porque) avisos.push({ tipo: 'suplidos', factura: clave, linea: i, texto: porque })
    })
    const linea = new Map(lineas.map((l, i) => [l.gcCobroId, i]))
    for (const a of avisosSuplido) avisos.push({ tipo: 'suplido_no_cuadra', factura: clave, linea: linea.get(a.clave) ?? null, texto: a.texto })
    for (const f of filas) for (const a of f.avisos) avisos.push({ tipo: a.tipo, factura: clave, linea: linea.get(a.clave) ?? null, texto: a.texto })
    // RET1 · La retención de cada línea frente a la de la ficha del cliente.
    const nombre = c?.nombre ?? `Cliente ${codigo} de Cegid`
    if (rc) lineas.forEach((l, i) => {
      const cobrada = l.retencionCent ?? 0
      const sinRet = rc.conceptosSin.has(l.concepto.codigo)
      const marcado = rc.clientes.has(codigo)
      const debida = retencionDebida(marcado, sinRet, l.baseCent)
      if (debida > cobrada) {
        aBajar.push({ factura: clave, cliente: { codigo, nombre }, gcCobroId: l.gcCobroId, texto: l.texto, concepto: l.concepto, origen: l.origen,
          cobradoCent: l.totalCent, netoCent: l.baseCent + cuotaDeLinea(l.baseCent, l.ivaPct) - debida })
      } else if (cobrada > 0 && debida === 0) {
        avisos.push({ tipo: 'iva', factura: clave, linea: i, texto: sinRet
          ? `Se cobró con la retención del 15 % y ${l.concepto.nombre ?? `el concepto ${l.concepto.codigo}`} no la lleva: hay que subir su suscripción al importe sin retención.`
          : 'Se cobró con la retención del 15 % y en la ficha del cliente no está marcado que se le factura con retención: márcalo en su ficha (Retención: Profesionales) o sube su suscripción.' })
      }
    })
    if (!lineas.length) { /* R22f · Todas fuera: no se emite; no hay importe que comparar. */ }
    else if (!anteriores.length) avisos.push({ tipo: 'sin_anteriores', factura: clave, linea: null, texto: `No tiene facturas en Cegid de ${nombreMes(meses[0])}, ${nombreMes(meses[1])} ni ${nombreMes(meses[2])}.` })
    else if (!anteriores.some((a) => a.totalCent === total)) {
      avisos.push({ tipo: 'importe', factura: clave, linea: null, texto: `Ahora ${euros(total)}; antes, ${anteriores.map((a) => `${nombreMes(a.mes)} ${euros(a.totalCent)}`).join(', ')}.` })
    }

    facturas.push({ clave, serie: e.serie, cliente: { codigo, nombre, nif: c?.nif ?? null, conNombre: !!c?.nombre },
      lineas, porTipo, ivaFilas, baseCent, ivaCent, retencion: retCent ? { pct: RETENCION_PCT, cent: retCent } : null, totalCent: total, forma: formas.size === 1 ? [...formas][0] : 'Varias formas', anteriores, avisos, filas, pagadoEl, cuenta,
      suplidos, suplidosAt: suplidosAt.get(clave) ?? null, mandadoCent, fuera, correccionesAt: corr.at.get(clave) ?? null })
  }
  const fuera = facturas.flatMap((f) => f.fuera.map((linea) => ({ factura: f.clave, linea })))
  return { facturas, noCuadran, totalCent, numero: grupos.size, avisos: facturas.flatMap((f) => f.avisos), fuera, fueraCent: fuera.reduce((t, x) => t + x.linea.totalCent, 0), aBajar }
}

// R23r · El buscador y los filtros («Todas», «Sin revisar», «Con avisos») están en revision.ts (filtrarFacturas): un
// filtro de lo que falta por revisar necesita lo revisado, que aquí no se ve.

/** El Excel para QBO: una fila por línea. Las cifras, en euros. */
// R22e · Con la columna «Suplido» (sin IVA): Base + IVA + Suplido = Total de cada línea.
export const COLUMNAS_EXCEL = ['Cliente', 'Código', 'NIF', 'Concepto', 'Texto', 'Base', 'IVA %', 'IVA', 'Retención', 'Suplido', 'Total'] as const
export function filasExcel(fs: readonly Borrador[]): (string | number)[][] {
  return fs.flatMap((f) => f.lineas.map((l) => {
    const sup = l.suplido?.cent ?? 0
    // A01 · Con retención: Base + IVA − Retención + Suplido = Total de cada línea.
    const ret = l.retencionCent ?? 0
    const iva = l.totalCent - l.baseCent - sup + ret
    return [f.cliente.nombre, f.serie === 'S' ? '' : f.cliente.codigo, f.cliente.nif ?? '', `${l.concepto.codigo}${l.concepto.nombre ? ` · ${l.concepto.nombre}` : ''}`, l.texto, l.baseCent / 100, l.ivaPct, iva / 100, ret ? -ret / 100 : 0, sup / 100, l.totalCent / 100]
  }))
}

/**
 * R23f · La lista de QBO con el número y la fecha de cada factura: las mismas filas, con «Número» y «Fecha» delante. Una
 * factura emitida lleva los suyos; una aún sin emitir, «Por emitir» (el número y la fecha se ponen al emitir).
 */
export const COLUMNAS_EXCEL_CON_NUMERO = ['Número', 'Fecha', ...COLUMNAS_EXCEL] as const
export function filasExcelConNumero(fs: readonly Borrador[], emitidas: ReadonlyMap<number | string, { numero: string | null; fecha: string | null }>): (string | number)[][] {
  return fs.flatMap((f) => {
    // R23u · Por la clave de la factura («1|54», «3|54», «S|<cobro>»); si no, por el cliente (la serie 1 de antes).
    const e = emitidas.get(f.clave) ?? emitidas.get(f.cliente.codigo)
    const numero = e?.numero ?? 'Por emitir'
    const fecha = e?.fecha ? `${e.fecha.slice(8, 10)}/${e.fecha.slice(5, 7)}/${e.fecha.slice(0, 4)}` : '—'
    return filasExcel([f]).map((x) => [numero, fecha, ...x])
  })
}
