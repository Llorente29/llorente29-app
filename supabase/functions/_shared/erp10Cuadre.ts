// supabase/functions/_shared/erp10Cuadre.ts
//
// CN1 (18/12) · CUADRE NOCTURNO SUMIED ↔ ERP10, NIVEL 1: documento a documento en los cuatro libros de estimación (emitidas,
// recibidas, otros ingresos, otros gastos). Especificación: /mnt/project-files/autonomos/cuadre_erp10/CN_especificacion.md
// (§2 «Nivel 1») y REGLA 1 de Julio (18/12): Sumied y ERP10 son espejos, al céntimo, sin tolerancia.
//
// PURO: sin red ni base. Hace tres cosas:
//   1. `deFilaErp10`: una fila de ERP10 (la que devuelven los GET de apiCON) → la FORMA CORTA común, todo en céntimos enteros.
//      Lee la fila cruda (no `recibidaCorta`, que suma el recargo de los cuatro tramos y descarta el TipoFactura): aquí hace
//      falta cada tramo con su recargo y las marcas. Reutiliza las piezas de «Traer de ERP10» que sí valen: `fechaIso`,
//      `grupoSumied` y `gruposRepartidos`.
//   2. `emparejar`: une los documentos de Sumied con los de ERP10 por su CLAVE (libro + ejercicio + actividad + número).
//      Nunca por importe ni por nombre. Lo que no tiene pareja es «solo en Sumied» o «solo en ERP10».
//   3. `comparar`: campo a campo, en céntimos, SIN tolerancia. Cada diferencia lleva una clave estable (para que la base sepa si
//      es nueva, sigue o se resolvió) y los dos valores.
//
// El lado Sumied NO se arma aquí: lo leerá la edge function del cuadre (CN2) con los lectores que ya usa la salida a ERP10
// (`facturasDelMes`/`LeidaLibro`, `grupoDeFactura`, `actividadParaGrupo`, GRP1) y lo dejará en esta misma forma corta
// (decisión del coordinador, 18/12: una sola calculadora, nada duplicado en SQL).
//
// Los suplidos no se comparan aparte: son `total − bases − cuotas − recargos + retención`, así que si el total y todo lo demás
// cuadran, cuadran. Una diferencia en el total ya sale.
//
// Lo prueban tests/conta/cuadre/erp10Cuadre.test.ts (datos inventados).

import { numeroCorto } from './erp10Estimacion.ts'
import { fechaIso, grupoDeAnulada, grupoSumied, gruposRepartidos, sinIvaAlGasto, sinIvaEnIngresos, sinSuplidoQueNoComputa, sinSuplidoRecibida, suplidoDeErp10 } from './erp10EstimacionTraer.ts'

export type LibroCuadre = 'emitida' | 'recibida' | 'otro_ingreso' | 'otro_gasto'
export const LIBROS_CUADRE: readonly LibroCuadre[] = ['emitida', 'recibida', 'otro_ingreso', 'otro_gasto']

/** Un tramo de I.V.A.: base, % y cuotas, en céntimos (el % en centésimas: 21 % → 2100). */
export interface TramoCorto { base: number; pct: number; cuota: number; recargo: number }

/** El documento en la forma común. Todo importe, en céntimos enteros; lo que no existe, null. */
export interface DocCuadre {
  libro: LibroCuadre
  ejercicio: number
  actividad: number
  /** El número de ERP10. null = Sumied aún no lo conoce (nunca se empareja). */
  numero: number | null
  /** AAAA-MM-DD. */
  fecha: string | null
  /** NIF del tercero (cliente o proveedor), tal cual, sin espacios. */
  nif: string
  /** N.º de factura, cortado a los 20 caracteres que admite ERP10 (SYN2c). Vacío en «otros». */
  factura: string
  tramos: TramoCorto[]
  retencion: { base: number; pct: number; cuota: number } | null
  /** Total de la factura (en «otros», el importe). */
  total: number | null
  /** Grupo de ingresos o gastos («15»). */
  grupo: string | null
  /** GRP1 · Si va repartida en varios grupos: cada uno con su importe, ordenados por grupo. */
  grupos?: { grupo: string; importe: number }[]
  /** Recibidas y emitidas: el TipoFactura de ERP10 (0 normal, 1…); null si el libro no lo lleva o Sumied no lo manda. */
  tipoFactura: number | null
  /** Emitidas: la Clave340. */
  clave340: number | null
  /** Solo Sumied: el documento de Sumied (para el enlace) y dónde nació (SYN1). */
  docId?: string
  origen?: 'sumied' | 'erp10' | null
  /**
   * Emitidas: el suplido (el 130 lo suma al 01). En Sumied, el GUARDADO; en ERP10, lo que sus grupos pasan de la base (LOTE22: es lo que ERP10
   * cuenta; lo que le sobra al total lleva además el céntimo de redondeo). Sin él (grupos sin importe o que el total no confirma), total − bases − cuotas − recargos + retención.
   */
  suplido?: number
  /** DIF10 · Emitidas: el suplido no es ingreso (ERP10 lo lleva en un grupo que no computa): fuera de la 01 del 130. */
  suplidoNoComputa?: true
  /** LOTE22 · Solo ERP10, emitidas: lo que suman sus grupos, si ni es la base ni lo explica el total. Es una diferencia por sí sola. */
  gruposDescuadrados?: number
  /** CN3b · Solo Sumied, recibidas y otros gastos: la fecha con la que cuenta en el 130 (llegada y trimestre ya presentado: fechaRecibida130 / fechaGasto130). Sin ella, `fecha`. */
  fecha130?: string
  /** Solo Sumied (CN2a): el documento nació en ERP10 y Sumied no lleva su TipoFactura ni su Clave340: esos dos campos no se comparan. */
  sinMarcas?: boolean
  // Una emitida traída de ERP10 no guarda la base de la retención (solo la cuota y el %): esa base no se compara (no hay de dónde sacarla al céntimo).
  sinBaseRetencion?: boolean
  /** CN2b · Solo Sumied: no guarda el % de la retención (ni tipo ni base de donde sacarlo): ese % no se compara. */
  sinPctRetencion?: boolean
  /**
   * CN2b · Solo Sumied, recibidas: la base y la cuota del LIBRO (supplier_invoice.tax_base_total / tax_total, lo que suman el 303 y el
   * 130) cuando NO coinciden con la suma de sus tramos (supplier_invoice_tax). Entonces se comparan también con la suma de los tramos
   * de ERP10 («base_total», «cuota_total»): si no, una diferencia en el libro quedaría tapada por unos tramos que cuadran.
   */
  totalesLibro?: { base: number; cuota: number }
  /** REQ3 · Recibidas: la marca RecargoEquivalencia (compra de un minorista en recargo; no se deduce en el 303). Ausente = sin marca. */
  recargoEq?: boolean
  /** PRO1 · Recibidas: la marca ProrrataIva (con prorrata especial, deduce el % del año en el 303). Ausente = sin marca. */
  prorrata?: boolean
  /** CAJ1 · Recibidas: la marca CriterioCaja (el proveedor está en el criterio de caja: se deduce al pagarla). Ausente = sin marca. */
  criterioCaja?: boolean
  /** REQ3 · Recibidas: lo que va al gasto (ImporteGasto de ERP10) si no es la base, en céntimos con el signo de ERP10. Ausente = la base. */
  gasto?: number
  /** COM1 · Recibidas: la parte de `gasto` que es su I.V.A. (y recargo), en el grupo 19 de ERP10. No se deduce en el 303. Ausente = no lo lleva. */
  ivaGasto?: number
  /** VEN1 · Emitidas: su I.V.A. (y recargo) cuando además cuenta como ingreso, en el grupo 06 de ERP10. El 303 lo declara igual. Ausente = no cuenta. */
  ivaIngreso?: number
}

type Fila = Record<string, unknown>

const numero = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null
  const n = typeof x === 'number' ? x : Number(String(x).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
/** Euros (o %) → céntimos enteros, sin el ruido del double de ERP10 (0.1 + 0.2). */
export const cent = (x: unknown): number => Math.round((numero(x) ?? 0) * 100)
const centONull = (x: unknown): number | null => (numero(x) == null ? null : Math.round((numero(x) as number) * 100))
const entero = (x: unknown): number | null => { const n = numero(x); return n != null && Number.isInteger(n) ? n : null }
const txt = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim())
export const nifLimpio = (x: unknown) => txt(x).replace(/\s+/g, '').toUpperCase()
/** Los 20 caracteres que admite ERP10 en el n.º de factura (SYN2c). */
export const LARGO_FACTURA_ERP10 = 20
export const facturaDe = (x: unknown) => txt(x).slice(0, LARGO_FACTURA_ERP10)

/** Los tramos en un orden que no depende del hueco (1–4) donde los puso cada lado: por % descendente, luego por base. Sin los vacíos. */
export function ordenarTramos(ts: readonly TramoCorto[]): TramoCorto[] {
  return ts
    .filter((t) => t.base !== 0 || t.cuota !== 0 || t.recargo !== 0)
    .map((t) => ({ ...t }))
    .sort((a, b) => b.pct - a.pct || b.base - a.base || b.cuota - a.cuota || b.recargo - a.recargo)
}

/**
 * Una fila de ERP10 → la forma común. null si no trae la clave (ejercicio, actividad y número enteros): no se puede comparar.
 * `libro` dice de cuál de los cuatro GET viene.
 */
export function deFilaErp10(libro: LibroCuadre, f: Fila): DocCuadre | null {
  const ejercicio = entero(f.Ejercicio), actividad = entero(f.Actividad), num = entero(f.Numero)
  if (ejercicio == null || ejercicio < 2000 || ejercicio > 2100 || actividad == null || actividad < 0 || num == null || num <= 0) return null
  const base = { libro, ejercicio, actividad, numero: num, fecha: fechaIso(f.Fecha) }
  if (libro === 'otro_gasto' || libro === 'otro_ingreso') {
    // «Otros»: sin n.º de factura ni tramos. Gasto: TipoGasto / NifProveedor / Importe (medido en CN0: Anny tiene 12). Ingreso: el
    // Swagger solo documenta TipoIngreso, Concepto, Fecha e Importe, y Anny no tiene ninguno (CN0): su NIF NO está medido, así que
    // en los ingresos no se compara y queda vacío en los dos lados hasta que haya uno real.
    const gasto = libro === 'otro_gasto'
    return {
      ...base, nif: gasto ? nifLimpio(f.NifProveedor) : '', factura: '', tramos: [], retencion: null,
      total: centONull(f.Importe), grupo: grupoSumied(gasto ? f.TipoGasto : f.TipoIngreso), tipoFactura: null, clave340: null,
    }
  }
  const tramos: TramoCorto[] = [1, 2, 3, 4].map((i) => ({
    base: cent(f[`Base${i}`]), pct: cent(f[`Iva${i}`]), cuota: cent(f[`Cuota${i}`]), recargo: cent(f[`CuotaRecargo${i}`]),
  }))
  const cuotaRet = cent(f.CuotaRetencion)
  const retencion = cuotaRet !== 0 || cent(f.BaseRetencion) !== 0 || cent(f.PorcentajeRetencion) !== 0 ? { base: cent(f.BaseRetencion), pct: cent(f.PorcentajeRetencion), cuota: cuotaRet } : null
  // Los grupos: el principal con su importe y hasta cuatro más (ImporteIngreso1..5 / ImporteGasto1..5).
  const emitida = libro === 'emitida'
  const g = emitida ? 'GrupoIngresos' : 'GrupoGastos', imp = emitida ? 'ImporteIngreso' : 'ImporteGasto'
  const deErp10 = [
    { g: grupoSumied(f[g]), imp: numero(f[`${imp}1`]) ?? 0 },
    ...[2, 3, 4, 5].map((i) => ({ g: grupoSumied(f[`${g}${i}`]), imp: numero(f[`${imp}${i}`]) ?? 0 })),
  ].filter((x) => x.g)
  // LOTE22 · El suplido de una recibida, fuera del reparto (como lo guarda el alta); el de una emitida, lo que sus grupos pasan de la base.
  const bases = tramos.reduce((s, t) => s + t.base, 0)
  const resto = cent(f.Total) - tramos.reduce((s, t) => s + t.base + t.cuota + t.recargo, 0) + cuotaRet
  const cuotas = tramos.reduce((s, t) => s + t.cuota + t.recargo, 0)
  // VEN1 · El I.V.A. de una emitida que cuenta como ingreso en el grupo 06, fuera del reparto y aparte (como lo guarda la traída).
  const { grupos: todos, ivaIngreso } = emitida ? sinIvaEnIngresos(deErp10, bases, cuotas) : { grupos: deErp10, ivaIngreso: null }
  const sumaGrupos = todos.reduce((s, x) => s + cent(x.imp), 0)
  // DIF10 · El suplido de una emitida en un grupo que no computa, fuera del reparto (como lo guarda la traída).
  const fuera = sinSuplidoQueNoComputa(todos, bases)
  const suplido = emitida ? fuera.suplido ?? suplidoDeErp10(bases, sumaGrupos, resto) : null
  // COM1 · El I.V.A. que va al gasto en el grupo 19, fuera del reparto y aparte (como lo guarda la traída).
  const alGasto = emitida ? { grupos: todos, ivaGasto: null } : sinIvaAlGasto(todos, bases, cuotas)
  const { grupos, fueraDelGasto } = emitida ? { grupos: fuera.grupos, fueraDelGasto: 0 } : sinSuplidoRecibida(alGasto.grupos, bases, resto)
  // Un abono con sus grupos en positivo es la misma factura (así lo admite la traída); lo demás que no confirma el total, se dice.
  const descuadrados = emitida && suplido === null && sumaGrupos !== 0 && sumaGrupos !== -bases
  // El grupo de la factura es el de su base, aunque el suplido vaya en el principal.
  const delSuplido = suplido && fuera.suplido === null ? grupos.map((x) => cent(x.imp)).lastIndexOf(suplido) : -1
  const conImporte = grupos.filter((x, i) => x.imp !== 0 && i !== delSuplido)
  const repartidos = gruposRepartidos(grupos)
  return {
    ...base,
    nif: nifLimpio(emitida ? f.CifCliente : f.CifProveedor), factura: facturaDe(f.NumeroFactura),
    tramos: ordenarTramos(tramos), retencion, total: centONull(f.Total),
    grupo: conImporte[0]?.g ?? grupos[0]?.g ?? (emitida ? grupoDeAnulada([cent(f.Total), cuotaRet, ...tramos.flatMap((t) => [t.base, t.cuota, t.recargo])]) : null),
    ...(repartidos ? { grupos: repartidos.map((r) => ({ grupo: r.grupo, importe: cent(r.importe) })).sort((a, b) => a.grupo.localeCompare(b.grupo)) } : {}),
    tipoFactura: entero(f.TipoFactura), clave340: emitida ? entero(f.Clave340) : null,
    ...(!emitida && (f.RecargoEquivalencia === true || f.RecargoEquivalencia === 1 || f.RecargoEquivalencia === '1') ? { recargoEq: true } : {}),
    ...(!emitida && (f.ProrrataIva === true || f.ProrrataIva === 1 || f.ProrrataIva === '1') ? { prorrata: true } : {}),
    ...(!emitida && (f.CriterioCaja === true || f.CriterioCaja === 1 || f.CriterioCaja === '1') ? { criterioCaja: true } : {}),
    ...(!emitida ? gastoDe(tramos, fueraDelGasto !== 0 ? grupos : todos) : {}),
    ...(alGasto.ivaGasto !== null ? { ivaGasto: alGasto.ivaGasto } : {}), ...(ivaIngreso !== null ? { ivaIngreso } : {}),
    ...(suplido !== null ? { suplido } : {}), ...(emitida && fuera.suplido !== null ? { suplidoNoComputa: true as const } : {}), ...(descuadrados ? { gruposDescuadrados: sumaGrupos } : {}),
  }
}

/** REQ3 · Lo que ERP10 lleva al gasto de una recibida (suma de ImporteGasto1..5), solo si no es la suma de sus bases. */
function gastoDe(tramos: readonly TramoCorto[], grupos: readonly { imp: number }[]): { gasto?: number } {
  const g = Math.round(grupos.reduce((s, x) => s + x.imp, 0) * 100), b = tramos.reduce((s, t) => s + t.base, 0)
  return g === 0 || g === b ? {} : { gasto: g }
}

/**
 * Las filas de un libro de ERP10 → documentos en la forma común. Una fila sin clave válida NO desaparece: sale como diferencia
 * «sin_clave_erp10» (nunca «cuadra» con datos a medias, §9) y cuenta en `descartadas`.
 */
export function docsDeErp10(libro: LibroCuadre, filas: readonly Fila[]): { docs: DocCuadre[]; sinClave: DiferenciaCuadre[]; descartadas: number } {
  const docs: DocCuadre[] = [], sinClave: DiferenciaCuadre[] = []
  for (const f of filas) {
    const d = deFilaErp10(libro, f)
    if (d) { docs.push(d); continue }
    const ej = entero(f.Ejercicio)
    const ident = [ej ?? '-', entero(f.Actividad) ?? '-', txt(f.Numero) || '-', txt(f.NumeroFactura) || '-', txt(f.Fecha) || '-'].join('|')
    sinClave.push({
      clave: `${libro}|sin_clave_erp10|${ident}`, nivel: 1, libro, ejercicio: ej != null && ej >= 2000 && ej <= 2100 ? ej : 2000, actividad: entero(f.Actividad), numero: null,
      campo: 'sin_clave_erp10', valor_sumied: null, valor_erp10: null, diferencia: null, trimestre: trimestreDeFecha(fechaIso(f.Fecha)), origen: null, doc_id: null,
    })
  }
  return { docs, sinClave, descartadas: sinClave.length }
}

/** La clave de ERP10 de un documento, como texto estable. */
export const claveDe = (d: Pick<DocCuadre, 'libro' | 'ejercicio' | 'actividad' | 'numero'>): string => `${d.libro}|${d.ejercicio}|${d.actividad}|${d.numero}`

export interface Pareja { clave: string; libro: LibroCuadre; ejercicio: number; actividad: number; numero: number; sumied?: DocCuadre; erp10?: DocCuadre }

export interface Emparejado {
  parejas: Pareja[]
  /** Documentos de Sumied sin número de ERP10: no hay con qué emparejarlos (nunca por importe ni nombre). */
  sinNumero: DocCuadre[]
  /** Claves que vienen repetidas en un lado: es una diferencia en sí (dos documentos para una misma clave). */
  repetidas: { clave: string; lado: 'sumied' | 'erp10'; veces: number; libro: LibroCuadre; ejercicio: number; actividad: number; numero: number }[]
}

/** Une los dos lados por clave. Una clave repetida en un lado se cuenta y se compara con el primero. */
export function emparejar(sumied: readonly DocCuadre[], erp10: readonly DocCuadre[]): Emparejado {
  const mapa = new Map<string, Pareja>()
  const repetidas: Emparejado['repetidas'] = []
  const sinNumero: DocCuadre[] = []
  const contar = new Map<string, number>()
  const poner = (d: DocCuadre, lado: 'sumied' | 'erp10') => {
    if (d.numero == null) { sinNumero.push(d); return }
    const k = claveDe(d)
    const kl = `${lado}|${k}`
    contar.set(kl, (contar.get(kl) ?? 0) + 1)
    let p = mapa.get(k)
    if (!p) { p = { clave: k, libro: d.libro, ejercicio: d.ejercicio, actividad: d.actividad, numero: d.numero }; mapa.set(k, p) }
    if (!p[lado]) p[lado] = d
  }
  for (const d of erp10) poner(d, 'erp10')
  for (const d of sumied) poner(d, 'sumied')
  for (const [kl, veces] of contar) {
    if (veces < 2) continue
    const [lado, ...resto] = kl.split('|')
    const p = mapa.get(resto.join('|'))!
    repetidas.push({ clave: p.clave, lado: lado as 'sumied' | 'erp10', veces, libro: p.libro, ejercicio: p.ejercicio, actividad: p.actividad, numero: p.numero })
  }
  const parejas = [...mapa.values()].sort((a, b) => a.libro.localeCompare(b.libro) || a.ejercicio - b.ejercicio || a.actividad - b.actividad || a.numero - b.numero)
  return { parejas, sinNumero, repetidas }
}

/** Una diferencia entre los dos lados. Los valores van como texto (céntimos o lo que sea); `diferencia` solo si los dos son números. */
export interface DiferenciaCuadre {
  /** Estable entre noches: la base la usa para saber si es nueva, sigue o ya no sale. */
  clave: string
  nivel: 1 | 2
  /** Nivel 1: el libro. Nivel 2 (CN3b): 'modelo303' o 'modelo130'. */
  libro: LibroCuadre | 'modelo303' | 'modelo130'
  ejercicio: number
  actividad: number | null
  numero: number | null
  /** El campo: «base.1», «cuota.2», «fecha», «nif», «solo_sumied», «solo_erp10»… */
  campo: string
  valor_sumied: string | null
  valor_erp10: string | null
  /** valor Sumied − valor ERP10, en céntimos, si los dos son números. */
  diferencia: number | null
  /** Trimestre del documento (por la fecha de ERP10, o la de Sumied si solo está ahí). */
  trimestre: number | null
  /** Dónde nació el documento (SYN1), solo si Sumied lo tiene. */
  origen: 'sumied' | 'erp10' | null
  /** El documento de Sumied, para el enlace. */
  doc_id: string | null
}

export const trimestreDeFecha = (f: string | null | undefined): number | null =>
  f && /^\d{4}-\d{2}-\d{2}/.test(f) ? Math.floor((Number(f.slice(5, 7)) - 1) / 3) + 1 : null

const CAMPO_TRAMO = ['base', 'pct', 'cuota', 'recargo'] as const

const sumar = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0)

/** La base de un documento: la de su libro si no suma sus tramos (CN2b), la suma de sus tramos, o el importe en «otros». */
export const baseDe = (d: DocCuadre): number =>
  (d.libro === 'otro_ingreso' || d.libro === 'otro_gasto' ? d.total ?? 0 : d.totalesLibro?.base ?? sumar(d.tramos.map((t) => t.base)))

/** Lo que una emitida lleva de suplido: el guardado (Sumied) o total − bases − cuotas − recargos + retención (CUA1; las traídas igual). */
export const suplidoDe = (d: DocCuadre): number =>
  d.libro !== 'emitida' ? 0 : d.suplido !== undefined ? d.suplido
    : (d.total != null ? d.total - sumar(d.tramos.map((t) => t.base + t.cuota + t.recargo)) + (d.retencion?.cuota ?? 0) : 0)

/**
 * A1 (21/12) · El grupo donde ERP10 apunta el suplido de una emitida: un grupo más de ingresos (ImporteIngreso2 en el 07, «otros
 * ingresos»; medido en las seis de Anny con suplido: 2025 n.º 293 y 662; 2026 n.º 393, 394, 411 y 546). Sumied lo guarda aparte.
 */
export const GRUPO_SUPLIDO_ERP10 = '07'

/**
 * A1 · El suplido que NO está ya en los grupos del documento. En ERP10 el suplido va como un grupo más (sus grupos suman base + suplido),
 * así que no queda nada fuera; en Sumied los grupos (GRP1) suman la base y el suplido va entero aparte. Antes el 130 del cuadre sumaba el
 * suplido de ERP10 dos veces (en su grupo 07 y otra vez aparte): 537,04 € de más en la 01 del 4T 2026 de Anny.
 */
export function suplidoFueraDeGrupos(d: DocCuadre): number {
  const sup = suplidoDe(d)
  if (!d.grupos || d.grupos.length < 2) return sup
  return sup - (sumar(d.grupos.map((g) => g.importe)) - baseDe(d))
}

/**
 * A1 · El reparto de una emitida por grupos SIN su suplido. ERP10 apunta el suplido como un grupo más (el 07) y Sumied lo guarda aparte;
 * se quita de los grupos lo que pasa de la base (Σ grupos − base), del 07, para comparar solo el reparto de la base. El suplido ya se
 * compara por el total (véase arriba). Un solo grupo = sin reparto (undefined), como antes.
 */
export function gruposSinSuplido(d: DocCuadre): { grupo: string; importe: number }[] | undefined {
  if (d.libro !== 'emitida' || !d.grupos || d.grupos.length < 2) return d.grupos
  const dentro = sumar(d.grupos.map((g) => g.importe)) - baseDe(d)
  if (dentro === 0) return d.grupos
  // El último que sea justo el suplido, como al traerla (IMP4; el 196 lo apunta en el 08); si ninguno lo es, el 07.
  const de = (d.suplido === dentro ? d.grupos.filter((g) => g.importe === dentro).at(-1)?.grupo : undefined)
    ?? d.grupos.find((g) => g.grupo === GRUPO_SUPLIDO_ERP10)?.grupo
  if (!de) return d.grupos
  const out = d.grupos.map((g) => (g.grupo === de ? { ...g, importe: g.importe - dentro } : g)).filter((g) => g.importe !== 0)
  return out.length > 1 ? out : undefined
}

/** Los campos de un documento, aplanados a «campo → valor» (todos números en céntimos, o texto). */
function aplanar(d: DocCuadre): Map<string, string | null> {
  const m = new Map<string, string | null>()
  const n = (v: number | null) => (v == null ? null : String(v))
  m.set('fecha', d.fecha)
  m.set('nif', d.nif || null)
  m.set('factura', d.factura || null)
  m.set('total', n(d.total))
  if (d.libro === 'emitida' && d.suplido !== undefined) m.set('suplido', n(d.suplido))
  m.set('grupo', d.grupo)
  // A1 · Sin el suplido que ERP10 apunta en el 07: la misma factura no sale distinta por cómo guarda cada uno el suplido.
  const gs = gruposSinSuplido(d)
  m.set('grupos', gs ? gs.map((g) => `${g.grupo}:${g.importe}`).join(',') : null)
  m.set('tipo_factura', n(d.tipoFactura))
  m.set('clave340', n(d.clave340))
  // REQ3 · La marca de recargo y lo que va al gasto (solo recibidas): una diferencia aquí cambia el 303 o el 130.
  // PRO1 · Y la de prorrata. CAJ1 · Y la de criterio de caja.
  if (d.libro === 'recibida') { m.set('recargo_eq', d.recargoEq ? '1' : '0'); m.set('prorrata', d.prorrata ? '1' : '0'); m.set('criterio_caja', d.criterioCaja ? '1' : '0'); m.set('gasto', n(d.gasto ?? null)); m.set('iva_gasto', n(d.ivaGasto ?? null)) }
  if (d.libro === 'emitida') m.set('iva_ingreso', n(d.ivaIngreso ?? null))   // VEN1
  m.set('retencion.base', n(d.retencion?.base ?? 0))
  m.set('retencion.pct', n(d.retencion?.pct ?? 0))
  m.set('retencion.cuota', n(d.retencion?.cuota ?? 0))
  const ts = ordenarTramos(d.tramos)
  // CN2b · En las recibidas el recargo va por factura: Sumied lo guarda entero (supplier_invoice.surcharge_total; las traídas de ERP10
  // no lo reparten por tramos) y ERP10 por tramo. Se compara la suma, no el tramo donde cae.
  const porFactura = d.libro === 'recibida'
  const hasta = Math.max(ts.length, 0)
  for (let i = 0; i < hasta; i++) for (const c of CAMPO_TRAMO) if (!(porFactura && c === 'recargo')) m.set(`tramo.${i + 1}.${c}`, String(ts[i][c]))
  if (porFactura) m.set('recargo', String(d.tramos.reduce((s, t) => s + t.recargo, 0)))
  return m
}

/**
 * Compara los dos lados de un libro, sin tolerancia. Los documentos de un lado sin pareja salen como «solo_sumied» o «solo_erp10»;
 * los de Sumied sin número de ERP10 como «sin_numero»; una clave repetida como «clave_repetida».
 */
export function comparar(sumied: readonly DocCuadre[], erp10: readonly DocCuadre[]): DiferenciaCuadre[] {
  const out: DiferenciaCuadre[] = []
  const e = emparejar(sumied, erp10)
  const base = (d: { libro: LibroCuadre; ejercicio: number; actividad: number; numero: number | null }, campo: string, extra: Partial<DiferenciaCuadre>): DiferenciaCuadre => ({
    clave: `${d.libro}|${d.ejercicio}|${d.actividad}|${d.numero ?? '-'}|${campo}${extra.doc_id && d.numero == null ? `|${extra.doc_id}` : ''}`,
    nivel: 1, libro: d.libro, ejercicio: d.ejercicio, actividad: d.actividad, numero: d.numero, campo,
    valor_sumied: null, valor_erp10: null, diferencia: null, trimestre: null, origen: null, doc_id: null, ...extra,
  })
  for (const p of e.parejas) {
    const s = p.sumied, r = p.erp10
    if (s && !r) { out.push(base(p, 'solo_sumied', { trimestre: trimestreDeFecha(s.fecha), origen: s.origen ?? null, doc_id: s.docId ?? null, valor_sumied: s.total == null ? null : String(s.total) })); continue }
    if (r && !s) { out.push(base(p, 'solo_erp10', { trimestre: trimestreDeFecha(r.fecha), valor_erp10: r.total == null ? null : String(r.total) })); continue }
    if (!s || !r) continue
    const a = aplanar(s), b = aplanar(r)
    for (const campo of [...new Set([...a.keys(), ...b.keys()])].sort()) {
      if (s.sinMarcas && (campo === 'tipo_factura' || campo === 'clave340')) continue
      // LOTE22 · El suplido, si los dos lados lo saben y el total es el mismo (si no lo es, ya sale por el total: no dos veces).
      if (campo === 'suplido' && (s.suplido === undefined || r.suplido === undefined || s.total !== r.total)) continue
      if (s.sinBaseRetencion && campo === 'retencion.base') continue
      if (s.sinPctRetencion && campo === 'retencion.pct') continue
      const va = a.get(campo) ?? null, vb = b.get(campo) ?? null
      // Un tramo que existe solo en un lado cuenta como 0 en el otro (importes y %), pero no un texto.
      const vaN = va ?? (campo.startsWith('tramo.') ? '0' : null), vbN = vb ?? (campo.startsWith('tramo.') ? '0' : null)
      // Los valores numéricos se miran por su valor, no por su texto («−0» frente a «0»).
      if (vaN === vbN) continue
      // SUB1 · En ERP10 se teclean a menudo solo las últimas cifras del número de una recibida: es la misma factura.
      if (campo === 'factura' && p.libro === 'recibida' && numeroCorto(va, vb)) continue
      const noNum = ['fecha', 'nif', 'factura', 'grupo', 'grupos']
      const numa = va != null && /^-?\d+$/.test(va) && !noNum.includes(campo)
      const numb = vb != null && /^-?\d+$/.test(vb) && !noNum.includes(campo)
      // La diferencia en céntimos solo si los dos lados son números (un tramo que falta cuenta como 0); si falta uno, queda en null.
      const dif = campo.startsWith('tramo.') || (numa && numb) ? Number(vaN ?? 0) - Number(vbN ?? 0) : null
      // Los campos que solo Sumied o solo ERP10 llevan (tipo_factura/clave340 nulos en un lado) no son una diferencia si el otro no lo lleva;
      // aquí sí lo son: si ERP10 lo lleva y Sumied no lo manda, es justo lo que dice la especificación (§7, las 57 con 0/0).
      out.push(base(p, campo, {
        valor_sumied: va, valor_erp10: vb, diferencia: dif != null && Number.isFinite(dif) ? dif : null,
        trimestre: trimestreDeFecha(r.fecha) ?? trimestreDeFecha(s.fecha), origen: s.origen ?? null, doc_id: s.docId ?? null,
      }))
    }
    // LOTE22 · ERP10 cuenta como ingreso lo que dicen los grupos de la emitida: si no suman la base (ni la base más el suplido), se dice.
    if (r.gruposDescuadrados !== undefined && r.gruposDescuadrados !== baseDe(s) + suplidoDe(s)) {
      const va = baseDe(s) + suplidoDe(s)
      out.push(base(p, 'importe_grupos', {
        valor_sumied: String(va), valor_erp10: String(r.gruposDescuadrados), diferencia: va - r.gruposDescuadrados,
        trimestre: trimestreDeFecha(r.fecha) ?? trimestreDeFecha(s.fecha), origen: s.origen ?? null, doc_id: s.docId ?? null,
      }))
    }
    // CN2b · El libro de Sumied no suma lo mismo que sus tramos: su base y su cuota, frente a las de ERP10.
    if (s.totalesLibro) {
      for (const [campo, va, vb] of [
        ['base_total', s.totalesLibro.base, r.tramos.reduce((x, t) => x + t.base, 0)],
        ['cuota_total', s.totalesLibro.cuota, r.tramos.reduce((x, t) => x + t.cuota, 0)],
      ] as const) {
        if (va === vb) continue
        out.push(base(p, campo, {
          valor_sumied: String(va), valor_erp10: String(vb), diferencia: va - vb,
          trimestre: trimestreDeFecha(r.fecha) ?? trimestreDeFecha(s.fecha), origen: s.origen ?? null, doc_id: s.docId ?? null,
        }))
      }
    }
  }
  for (const d of e.sinNumero) {
    if (!d.docId) throw new Error('Un documento de Sumied sin número de ERP10 debe llevar su docId (la clave de la diferencia es por documento).')
    out.push(base(d, 'sin_numero', { trimestre: trimestreDeFecha(d.fecha), origen: d.origen ?? null, doc_id: d.docId ?? null, valor_sumied: d.total == null ? null : String(d.total) }))
  }
  for (const r of e.repetidas) out.push(base(r, `clave_repetida_${r.lado}`, { valor_sumied: r.lado === 'sumied' ? String(r.veces) : null, valor_erp10: r.lado === 'erp10' ? String(r.veces) : null }))
  return out.sort((x, y) => x.clave.localeCompare(y.clave))
}

/** Recuentos por libro y lado (lo que la pasada guarda y dice: «725 emitidas, 82 recibidas, 0 diferencias»). */
export function recuentos(sumied: readonly DocCuadre[], erp10: readonly DocCuadre[], difs: readonly DiferenciaCuadre[]): Record<string, number> {
  const r: Record<string, number> = { diferencias: difs.length }
  for (const l of LIBROS_CUADRE) {
    r[`${l}.sumied`] = sumied.filter((d) => d.libro === l).length
    r[`${l}.erp10`] = erp10.filter((d) => d.libro === l).length
    r[`${l}.diferencias`] = difs.filter((d) => d.libro === l).length
  }
  for (const m of ['modelo303', 'modelo130'] as const) r[`${m}.diferencias`] = difs.filter((d) => d.libro === m).length
  return r
}
