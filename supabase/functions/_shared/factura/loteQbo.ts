// supabase/functions/_shared/factura/loteQbo.ts
//
// QF2a · El armado del lote de QBO (la revisión de «Facturar el mes» y lo que se emite de ella), en UN solo sitio que usan la
// pantalla (r21/pagina.tsx) y el servidor (la vuelta que emite sola, QF2b/QF2c). Regla F3b-2: una sola manera de emitir; el
// servidor no tiene copia, llama a lo mismo.
//   · armarElLote(datos, opciones): PURO. Lo leído → la revisión (armarRevision) o null si aún falta algo. Es lo que antes era
//     `armarLaRevision` dentro de la página.
//   · leerElLote(db, banco, …): las lecturas de la página con el cliente inyectado (leer.ts), en el mismo orden y con las mismas
//     reglas de cuándo se lee cada una. Solo lee: nunca apunta el mes (apuntarMesF3 / conta-f3-apuntar escribe) ni emite.
//   · armarYLoteDelMes(…): leer + armar + loteAEmitir + paraPedir. Lo que pide la base al emitir (conta_qbo_emision_pedir).
// Lo prueba tests/unit/modules/conta/r22/loteQbo.test.ts. Contra diciembre de QBO (solo lectura, 19/12): 277 cobros, 22.122,28 €, los mismos que conta_gc_cobro_factura.
// QF2b · Las tres diferencias con la pantalla, resueltas a la vista (no escondidas):
//   1. Un fallo del banco: la pantalla lo muestra como error de página (y arma con [] mientras carga); aquí queda en `bancoFallo` y quien llama (el parte) lo cuenta como «no fiable».
//   2. apuntarMesF3 (escribe líneas, con la sesión de quien pulsa): la lectura NUNCA apunta; el lote es el de lo YA apuntado. El parte
//      en seco pone al lado el control de QF1 (cobros que entrarían) para ver lo que falta apuntar. Quien emita (QF2c) apunta antes.
//   3. El «Qué incluye» se lee siempre (la pantalla lo lee al pulsar): mismo resultado, una lectura más; ya no es una diferencia.

import type { CobroBanco } from '../cegidBanco.ts'
import { mesSinCegid, tablaDeEmpresa } from '../cegidMandar.ts'
import { armarRevision, type Revision } from './loteQbo/borradores.ts'
import { type DeLaRevision, datosDeLaRevision } from './loteQbo/deLaPagina.ts'
import { loteAEmitir, type LoteAEmitir } from './loteQbo/emitir.ts'
import { type FacturaParaPedir, paraPedir, soloLoNuevo } from './loteQbo/lote.ts'
import { conNombresPropios } from './loteQbo/nombresPropios.ts'
import { textoFacturaDe } from './loteQbo/textoFactura.ts'
import type { CorreccionGuardada } from './loteQbo/correcciones.ts'
import type { SuplidoGuardado } from './loteQbo/suplidos.ts'
import { type DatosQ10, type Db, type IncidenciaMandada, type LeidoCegid, leerClientesQueRetienen, leerCobrosFacturados, leerCorrecciones, leerFacturasDelMes, leerGuardadoCegid, leerIncluye, leerMandadoCegid, leerSuplidos } from './loteQbo/leer.ts'

/** Una factura de otro año (enero a marzo: los tres meses de antes caen en el año anterior). */
export type FacturaDeAntes = { serie: string; cliente: number | null; fecha: number | null; total: number | null }

/** Todo lo que se lee para armar el lote; null: aún no leído (la pantalla lo va leyendo a trozos). */
export interface LeidoDelLote {
  d: DatosQ10 | null
  /** Lo cobrado por el banco y con tarjeta del mes (los cobros de conta-cegid-mandar banco_leer / cargarBanco). */
  banco: readonly CobroBanco[] | null
  mandado: readonly IncidenciaMandada[] | null
  cegid: LeidoCegid | null
  suplidos: readonly SuplidoGuardado[] | null
  correcciones: readonly CorreccionGuardada[] | null
  /** Los cobros del mes que ya tienen factura (solo con `sinCegid`). */
  facturados: ReadonlySet<string> | null
  /** Los clientes que retienen en su ficha (solo la empresa que retiene). */
  retienen: ReadonlySet<number> | null
  incluye: ReadonlyMap<string, string>
  anterioresAntes: readonly FacturaDeAntes[]
  /** QF2b · Si la lectura del banco falló: el porqué (el lote se arma con [] como la pantalla, pero el servidor lo dice). */
  bancoFallo?: string
}

/** Lo armado: la revisión y los datos del cobro y del cliente con que se pintan sus facturas. */
export interface Armado { de: DeLaRevision; revision: Revision }

/**
 * La revisión de la serie 1 armada con lo leído; null si aún falta algo. (Antes `armarLaRevision` en r21/pagina.tsx.)
 * `empresa` decide los conceptos (los de QBO o los de la autónoma con su retención).
 */
export function armarElLote(l: LeidoDelLote, o: { empresa: string; mes: string }): Armado | null {
  const { d, banco, mandado, cegid, suplidos, correcciones } = l
  if (!d || !mandado || !cegid || !suplidos || !correcciones) return null
  const tabla = tablaDeEmpresa(o.empresa)
  const sinCegid = mesSinCegid(o.mes)
  // A32 · Desde diciembre de 2026, solo lo nuevo: sin las líneas ya facturadas (sin saber cuáles son, no se arma).
  if (sinCegid && !l.facturados) return null
  // RET1 · En la empresa que retiene, sin saber qué clientes llevan retención en su ficha no se arma (la lista a bajar saldría vacía).
  if (tabla.retiene && !l.retienen) return null
  const lineasMes = sinCegid ? soloLoNuevo(mandado, l.facturados!) : mandado
  const de = datosDeLaRevision(d, banco ?? [])
  const revision = armarRevision({ mes: o.mes, serie: '1',
    mandado: lineasMes.map((x) => ({ gcCobroId: x.gcCobroId, cliente: x.cliente, serie: x.serie, estado: x.estado, concepto: x.concepto ?? null, texto: x.texto ?? null, base: x.base ?? null, total: x.total, origen: x.origen ?? null,
      // A09 · Una línea partida como Cegid, con su cantidad, su precio y su retención.
      cantidad: x.cantidad ?? null, precio: x.precio ?? null, retencionCent: x.retencionCent ?? null,
      // R21t · El «Texto en la factura» elegido con el concepto (una parte repartida, el de su línea: textoFacturaDe).
      textoFactura: textoFacturaDe(mandado, x.gcCobroId),
      fecha: de.fecha(x.gcCobroId, x.origen ?? null), cuenta: x.origen ? null : de.cuenta(x.gcCobroId) })),
    clientes: cegid.clientes, conceptos: cegid.conceptos, anteriores: [...cegid.facturas, ...l.anterioresAntes], incluye: l.incluye, suplidos: suplidos as SuplidoGuardado[], correcciones: correcciones as CorreccionGuardada[],
    // A01 · La autónoma: cada línea con su retención.
    retiene: tabla.retiene,
    // A02 · Con sus propios conceptos (la autónoma), sus líneas con los nombres de QBO: la factura, igual que la de QBO.
    comoQbo: tabla.comoQbo ? { conceptos: tabla.comoQbo, nombres: tabla.cegid } : null,
    // A10 · Sin ser QBO (la autónoma), cada línea con el nombre de SU concepto, como en sus facturas de Cegid.
    nombresPropios: conNombresPropios(o.empresa),
    // RET1 · La retención de la ficha de cada cliente, y los conceptos que nunca la llevan (Contasimple, la vigilancia).
    retencionCliente: tabla.retiene && l.retienen ? { clientes: l.retienen as Set<number>, conceptosSin: new Set(Object.entries(tabla.cegid).filter(([, c]) => c.retencion === 'no').map(([k]) => k)) } : null })
  return { de, revision }
}

/** Lo que el servidor lee de más que la pantalla no necesita pedir a mano: lo del banco, que la pantalla pide a conta-cegid-mandar. */
export type LeerBanco = (mes: string) => Promise<readonly CobroBanco[]>

export interface OpcionesDeLectura {
  cuenta: string
  empresa: string
  mes: string
  /** Para la prueba en seco de un mes ya emitido: arma TODO el mes como si nada tuviera factura (lo emitido no se descuenta). */
  ignorarFacturados?: boolean
  /** QF2b · Quien lee es el servidor (clave de servicio, sin sesión): la función de «cobros de antes» es la interna. */
  deServidor?: boolean
}

/** Las lecturas de la pantalla, con el cliente inyectado. Solo lee. */
export async function leerElLote(db: Db, leerBanco: LeerBanco, o: OpcionesDeLectura): Promise<LeidoDelLote> {
  const anio = Number(o.mes.slice(0, 4))
  const tabla = tablaDeEmpresa(o.empresa)
  const sinCegid = mesSinCegid(o.mes)
  const [d, cegid, mandado, bancoLeido, suplidos, correcciones, incluye, retienen] = await Promise.all([
    leerFacturasDelMes(db, o.cuenta, o.empresa, o.mes, o.deServidor === true),
    leerGuardadoCegid(db, o.empresa, anio),
    leerMandadoCegid(db, o.empresa, o.mes),
    leerBanco(o.mes).then((b) => ({ b, fallo: null as string | null }), (e) => ({ b: null, fallo: e instanceof Error ? e.message : String(e) })),
    leerSuplidos(db, o.empresa, o.mes),
    leerCorrecciones(db, o.empresa, o.mes),
    leerIncluye(db, o.empresa),
    tabla.retiene ? leerClientesQueRetienen(db, o.cuenta, o.empresa) : Promise.resolve(null),
  ])
  // A32 · Qué cobros del mes ya tienen factura (la pantalla lo lee con las claves de lo mandado).
  const facturados = sinCegid ? (o.ignorarFacturados ? new Set<string>() : await leerCobrosFacturados(db, o.empresa, mandado.map((x) => x.gcCobroId))) : null
  // De enero a marzo, los tres meses de antes son también del año anterior.
  const antes = Number(o.mes.slice(5, 7)) <= 3 ? await leerGuardadoCegid(db, o.empresa, anio - 1) : null
  return { d, banco: bancoLeido.b, mandado, cegid, suplidos, correcciones, facturados, retienen, incluye, anterioresAntes: antes?.facturas ?? [], ...(bancoLeido.fallo ? { bancoFallo: bancoLeido.fallo } : {}) }
}

/** Lo que pide la base al emitir: el lote de la serie 1 con lo que pinta el PDF de cada factura, y lo que queda fuera con su porqué. */
export interface LoteDelMes extends Armado {
  /** loteAEmitir de la revisión: lo que sale y lo que queda fuera con su porqué. */
  lote: LoteAEmitir
  /** paraPedir: las facturas del lote tal y como las pide conta_qbo_emision_pedir, con su PDF guardado. */
  paraPedir: FacturaParaPedir[]
}

/** El lote que emitiría la pantalla con esta lectura (null si aún falta algo). `cuentas521`: la elegida para los suplidos (sin ella, la decide la base). */
export function loteDelMes(l: LeidoDelLote, o: { empresa: string; mes: string }, cuentas521: ReadonlyMap<number, string> = new Map()): LoteDelMes | null {
  const x = armarElLote(l, o)
  if (!x) return null
  const lote = loteAEmitir(x.revision.facturas, x.revision.noCuadran)
  return { ...x, lote, paraPedir: paraPedir(lote.facturas, x.revision.facturas, cuentas521) }
}

/** Leer y armar el lote del mes de una empresa, como lo hace la pantalla. Solo lee. */
export async function armarYLoteDelMes(db: Db, leerBanco: LeerBanco, o: OpcionesDeLectura, cuentas521: ReadonlyMap<number, string> = new Map()): Promise<LoteDelMes> {
  const l = await leerElLote(db, leerBanco, o)
  // Para EMITIR no se arma con un banco que no se ha podido leer (la pantalla sí, con []; el servidor no).
  if (l.bancoFallo) throw new Error(`No se ha podido leer el banco del mes: ${l.bancoFallo}`)
  const x = loteDelMes(l, o, cuentas521)
  if (!x) throw new Error('Falta algo por leer para armar el lote del mes.')
  return x
}
