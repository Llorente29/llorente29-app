// supabase/functions/_shared/erp10LeerSociedad.ts
//
// SOC0 (23/12) · LEER UNA SOCIEDAD ENTERA DE ERP10 DESDE EL SERVIDOR, sin pantalla y aunque aún no esté en Sumied. Lo mismo que lee
// «Traer de ERP10» (erp10Traer.ts), a pasadas: el cursor dice por dónde seguir. SOLO LEE; quien llama decide qué hace con cada página.
//
//   · El plan, una vez; y de cada ejercicio, los asientos y las facturas de los meses que tienen líneas según el resumen de ERP10.
//   · Página a página: `guardar` recibe cada una con el cursor de la siguiente. LA PÁGINA 0 DE UNA PARTE SUSTITUYE A TODAS LAS DE ESA PARTE:
//     si cambia el total mientras se lee, las páginas ya no casan y la parte se empieza otra vez.
//   · Con `$orderby` en asientos y facturas: sin él, ERP10 da unas filas dos veces y otras ninguna, con el total cuadrando (CN5a).
//   · `comprobarSociedad` mira que lo leído está entero. Solo da recuentos: ni nombres, ni NIF, ni importes (T11).
//
// Lo prueba tests/conta/erp10/leerSociedad.test.ts, contra un ERP10 simulado.

import { claveDe, POR_PAGINA, traerUnaPagina, type ApunteT, type FacturaT, type FilaT, type Pagina, type ResumenT, type SubcuentaT } from './erp10Traer.ts'
import { clasificarFacturas, contraElResumen } from './traer/conexion.ts'

/** Lo que hace falta del cliente de ERP10 (ClienteErp10). */
export interface LectorSociedad { get<T>(ruta: string, ms?: number): Promise<{ status: number; json: T; txt?: string }> }

export type QueParte = 'subcuentas' | 'apuntes' | 'facturas'
/** Una parte de la lectura. El plan es de toda la empresa: va sin mes, con el primer ejercicio. */
export interface Parte { que: QueParte; ejercicio: string; mes: string | null }
/** Por dónde va: la próxima página que hay que pedir. `total` y `primera`, los de la página 0 de esa parte. */
export interface Cursor extends Parte { pagina: number; total?: number | null; primera?: string | null }
export interface PaginaLeida extends Parte { pagina: number; filas: FilaT[]; ms: number }

export const claveParte = (p: Parte) => `${p.que}|${p.mes ?? ''}`
const sinAcabar = (m: string) => Object.assign(new Error(m), { name: 'LecturaCambiada' })

/** Las líneas de cada mes en ERP10 (su resumen), y si el ejercicio no es el año natural. */
export interface ResumenLeido { filas: ResumenT[]; ms: number }

/** Las partes, en orden: el plan; y de cada ejercicio, los asientos y luego las facturas de los meses con líneas. */
export function partesDe(ejercicios: readonly string[], resumen: readonly ResumenT[]): Parte[] {
  const conLineas = new Set(resumen.filter((r) => r.lineas > 0).map((r) => `${r.ejercicio}-${String(r.mes).padStart(2, '0')}`))
  const partes: Parte[] = [{ que: 'subcuentas', ejercicio: ejercicios[0], mes: null }]
  for (const ejercicio of ejercicios) {
    const meses = Array.from({ length: 12 }, (_, i) => `${ejercicio}-${String(i + 1).padStart(2, '0')}`).filter((m) => conLineas.has(m))
    for (const que of ['apuntes', 'facturas'] as const) for (const mes of meses) partes.push({ que, ejercicio, mes })
  }
  return partes
}

/** El resumen de ERP10 de unos ejercicios: una llamada por ejercicio (unos dos segundos). */
export async function leerResumen(erp: LectorSociedad, ejercicios: readonly string[], ahora: () => number = Date.now): Promise<ResumenLeido> {
  const t0 = ahora(), filas: ResumenT[] = []
  for (const ejercicio of ejercicios) filas.push(...(await traerUnaPagina((r) => erp.get(r), { que: 'resumen', ejercicio, mes: null, pagina: 0 })).filas as ResumenT[])
  return { filas, ms: ahora() - t0 }
}

/** Una página, con los asientos en orden (las facturas ya lo van: rutaDe). */
const pedir = (erp: LectorSociedad, p: Parte, pagina: number, msPagina?: number): Promise<Pagina> =>
  traerUnaPagina((ruta) => erp.get(p.que === 'apuntes' ? `${ruta}&$orderby=${encodeURIComponent('Serie,Documento')}` : ruta, msPagina), { ...p, pagina })

export interface PedirLectura {
  erp: LectorSociedad
  ejercicios: readonly string[]
  resumen: readonly ResumenT[]
  /** Por dónde seguir; null, desde el principio. */
  desde: Cursor | null
  /** ¿Cabe otra página en esta pasada? */
  hayTiempo: () => boolean
  /** Guarda una página ANTES de pedir la siguiente. `sigue`: el cursor de la siguiente, o null si era la última de todas. */
  guardar: (p: PaginaLeida, sigue: Cursor | null) => Promise<void>
  /** Lo más que se espera a ERP10 por una página. */
  msPagina?: number
  ahora?: () => number
}

/** Una pasada: lee páginas hasta acabar o hasta que no quepa otra. Devuelve por dónde seguir, o null si ya está todo. */
export async function leerSociedad(x: PedirLectura): Promise<Cursor | null> {
  const ahora = x.ahora ?? Date.now
  const partes = partesDe(x.ejercicios, x.resumen)
  let i = x.desde ? partes.findIndex((p) => claveParte(p) === claveParte(x.desde!)) : 0
  // El mes por el que iba se ha quedado sin líneas en ERP10: lo leído de él ya no vale.
  if (i < 0) throw sinAcabar('ERP10 ha cambiado mientras se leía: hay que empezar otra vez.')
  let c: Cursor = x.desde ?? { ...partes[0], pagina: 0 }
  let vueltas = 0
  while (x.hayTiempo()) {
    const t0 = ahora()
    const r = await pedir(x.erp, partes[i], c.pagina, x.msPagina)
    const primera = c.pagina === 0 ? r.primera : c.primera ?? null
    const total = c.pagina === 0 ? r.total : c.total ?? null
    const leidasAntes = c.pagina * POR_PAGINA
    if (c.pagina > 0) {
      // Sin total, el final se nota porque ERP10 vuelve a dar la primera página: esta no es nueva y la parte estaba acabada.
      const repite = r.primera === null || r.primera === primera
      if (r.total !== total || (repite && total !== null)) {
        if (++vueltas > 2) throw sinAcabar('ERP10 cambia mientras se lee: se vuelve a intentar más tarde.')
        c = { ...partes[i], pagina: 0 }
        continue
      }
      if (repite) r.filas = []
    }
    const acabada = r.ultima || r.filas.length === 0
    if (acabada && total !== null && leidasAntes + r.filas.length !== total) throw sinAcabar(`ERP10 dice ${total} y ha dado ${leidasAntes + r.filas.length} (${partes[i].que}${partes[i].mes ? ` de ${partes[i].mes}` : ''}).`)
    if (acabada) { i++; vueltas = 0 }
    const sigue: Cursor | null = !acabada ? { ...partes[i], pagina: c.pagina + 1, total, primera } : partes[i] ? { ...partes[i], pagina: 0 } : null
    await x.guardar({ que: r.que as QueParte, ejercicio: r.ejercicio, mes: r.mes, pagina: r.pagina, filas: r.filas, ms: ahora() - t0 }, sigue)
    if (!sigue) return null
    c = sigue
  }
  return c
}

/** Donde se guarda lo leído, en memoria (la medida y las pruebas): la página 0 de una parte sustituye a las suyas. */
export class PaginasEnMemoria {
  private readonly por = new Map<string, PaginaLeida[]>()
  readonly tiempos: { que: QueParte; ms: number; filas: number }[] = []
  poner(p: PaginaLeida): void {
    this.tiempos.push({ que: p.que, ms: p.ms, filas: p.filas.length })
    const k = claveParte(p)
    this.por.set(k, p.pagina === 0 ? [p] : [...(this.por.get(k) ?? []), p])
  }
  de<T extends FilaT>(que: QueParte, ejercicio?: string): T[] {
    return [...this.por.values()].flat().filter((p) => p.que === que && (!ejercicio || p.ejercicio === ejercicio)).flatMap((p) => p.filas as T[])
  }
}

// ── Comprobar lo leído ────────────────────────────────────────────────────────────────

/** Cada cuánto liquida el IVA, por sus asientos de liquidación (47/2 o 47/7 contra 475 o 470). Es una deducción: se confirma a mano. */
export function periodoDelIva(apuntes: readonly ApunteT[]): { periodo: 'mensual' | 'trimestral' | null; meses: number } {
  const meses = new Set<number>()
  for (const a of apuntes) {
    const tiene = (re: RegExp) => a.lineas.some((l) => re.test(l.cuenta) && l.debe + l.haber !== 0)
    // La apertura y el cierre también llevan 47x; una liquidación no lleva capital, ni bancos, ni gastos, ni terceros.
    if (tiene(/^47[27]/) && tiene(/^47[05]0/) && !tiene(/^(1|2|3|40|41|43|44|57)/)) meses.add(Math.floor(a.fecha / 10000) * 12 + Math.floor(a.fecha / 100) % 100)
  }
  const m = [...meses].sort((a, b) => a - b)
  const saltos = m.slice(1).map((x, i) => x - m[i])
  const periodo = saltos.length >= 2 && saltos.filter((s) => s === 1).length * 2 > saltos.length ? 'mensual' as const : saltos.length >= 1 && saltos.every((s) => s >= 3) ? 'trimestral' as const : null
  return { periodo, meses: m.length }
}

export interface ComprobacionEjercicio {
  ejercicio: string
  asientos: number; lineas: number; facturas: number
  /** Los meses cuyas líneas no son las del resumen de ERP10. Si hay alguno, no se mete. */
  mesesMal: string[]
  asientosRepetidos: number; facturasRepetidas: number
  /** Asientos de ERP10 que no cuadran o no tienen líneas: se cuentan y se dicen, no se arreglan. */
  descuadrados: number; sinLineas: number
  emitidas: number; recibidas: number; sinSaber: number
  /** Facturas cuyo asiento no está en lo leído. */
  facturasSinAsiento: number
  /** Cuentas de los asientos que no están en el plan. */
  fueraDelPlan: number
  /** Saldo distinto de cero en 20, 21 o 22: tiene inmovilizado (INM1). */
  conInmovilizado: boolean
  iva: ReturnType<typeof periodoDelIva>
}
export interface ComprobacionSociedad {
  cuentas: number; cuentasRepetidas: number
  /** Cuántas cuentas hay de cada largo: {8: 512}. */
  largos: Record<string, number>
  /** El resumen da meses de un ejercicio que no es su año natural. */
  ejercicioPartido: boolean
  ejercicios: ComprobacionEjercicio[]
  /** Lo leído está entero y sin repetidos. */
  entera: boolean
}

const repetidas = (que: QueParte, filas: readonly FilaT[]) => filas.length - new Set(filas.map((f) => claveDe(que, f))).size
const inmovilizado = /^2[012]/

export function comprobarSociedad(paginas: Pick<PaginasEnMemoria, 'de'>, ejercicios: readonly string[], resumen: readonly ResumenT[]): ComprobacionSociedad {
  const cuentas = paginas.de<SubcuentaT>('subcuentas'), plan = new Set(cuentas.map((c) => c.codigo))
  const largos: Record<string, number> = {}
  for (const c of cuentas) largos[c.codigo.length] = (largos[c.codigo.length] ?? 0) + 1
  const porEjercicio = ejercicios.map((ejercicio): ComprobacionEjercicio => {
    const apuntes = paginas.de<ApunteT>('apuntes', ejercicio), facturas = paginas.de<FacturaT>('facturas', ejercicio)
    const meses = Array.from({ length: 12 }, (_, i) => `${ejercicio}-${String(i + 1).padStart(2, '0')}`)
    const suma = (a: ApunteT) => a.lineas.reduce((s, l) => s + l.debe - l.haber, 0)
    const saldos = new Map<string, number>()
    for (const a of apuntes) for (const l of a.lineas) if (inmovilizado.test(l.cuenta)) saldos.set(l.cuenta, (saldos.get(l.cuenta) ?? 0) + l.debe - l.haber)
    const claves = new Set(apuntes.map((a) => claveDe('apuntes', a)))
    const c = clasificarFacturas(facturas)
    return {
      ejercicio, asientos: apuntes.length, lineas: apuntes.reduce((s, a) => s + a.lineas.length, 0), facturas: facturas.length,
      mesesMal: meses.filter((m) => !contraElResumen(apuntes, resumen, [m]).cuadra),
      asientosRepetidos: repetidas('apuntes', apuntes), facturasRepetidas: repetidas('facturas', facturas),
      descuadrados: apuntes.filter((a) => suma(a) !== 0).length, sinLineas: apuntes.filter((a) => !a.lineas.length).length,
      emitidas: c.expedidas.length, recibidas: c.recibidas.length, sinSaber: c.sinSaber.length,
      facturasSinAsiento: facturas.filter((f) => !claves.has(claveDe('facturas', f))).length,
      fueraDelPlan: new Set(apuntes.flatMap((a) => a.lineas.map((l) => l.cuenta)).filter((x) => x && !plan.has(x))).size,
      conInmovilizado: [...saldos.values()].some((s) => s !== 0),
      iva: periodoDelIva(apuntes),
    }
  })
  const cuentasRepetidas = repetidas('subcuentas', cuentas)
  return {
    cuentas: cuentas.length, cuentasRepetidas, largos,
    ejercicioPartido: resumen.some((r) => r.lineas > 0 && !ejercicios.includes(String(r.ejercicio))),
    ejercicios: porEjercicio,
    entera: cuentasRepetidas === 0 && porEjercicio.every((e) => !e.mesesMal.length && !e.asientosRepetidos && !e.facturasRepetidas),
  }
}

/** Lo que dice /api/parametros que sirve para crear la empresa. El plan (normal o pymes), el IVA y los bancos no los da: van «por confirmar». */
export interface FichaErp10 { nif: string; nombre: string; tipoContabilidad: number | null; digitosPlan: number | null }
export function fichaDeParametros(j: unknown): FichaErp10 {
  const x = Array.isArray(j) ? j[0] : (j as { Datos?: unknown } | null)?.Datos ?? j
  const o = ((Array.isArray(x) ? x[0] : x) ?? {}) as Record<string, unknown>
  const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  const t = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
  return { nif: t(o.CIF).toUpperCase(), nombre: t(o.NombreFiscal) || t(o.NombreComercial), tipoContabilidad: n(o.TipoContabilidad), digitosPlan: n(o.DigitosPlanContable) || null }
}
