// supabase/functions/_shared/erp10NumeroLibre.ts
//
// EMI2 (30/12) · ¿Está ya en ERP10 el número que se va a dar? Julio, 30/12: «no entiendo cómo se puede tardar tantísimo en emitir una factura».
// Antes, para emitir UNA se releía toda la contabilidad de ERP10 desde el día de inicio (2 min 26 s en QBO); solo se quería saber esto.
// La facturación de ERP10 se sigue leyendo aparte (conta-cegid-leer «ultimas»); esto cubre lo tecleado a mano en su CONTABILIDAD que Sumied
// aún no ha traído (la traída sola da la vuelta a todas las sociedades en unas tres horas, no en diez minutos: medido el 30/12).
//
//   1. Se pregunta por el número, y a la vez por uno que SEGURO está (`control`). El filtro por NumeroFactura está medido en las facturas de
//      autónomos, no en las de sociedades: solo se cree un «no está» si el control sí aparece. Se pregunta como lo escribe la gente: en las
//      8.000 emitidas de QBO traídas de ERP10 solo hay «2026/2/42» y «4/11» (30/12); y, por si acaso, con guiones.
//   2. Si no hay control, o no aparece, o ERP10 contesta que así no (o tarda): las facturas desde el día de inicio, con el filtro por fecha,
//      el de siempre, y se busca en ellas.
//   3. Si tampoco se puede asegurar, `seguro: false`: quien llama relee ERP10 entero, como antes. Un corte de ERP10 lanza: no se emite.
// SOLO LEE. Sin Deno: recibe el cliente. Lo prueba tests/conta/f27/numeroLibre.test.ts.

import { facturaT } from './erp10Traer.ts'

export interface LectorNumero {
  get<T>(ruta: string, ms?: number): Promise<{ status: number; json: T }>
}
export interface PedidoNumero {
  ejercicio: number; serie: string
  /** El que saldría ahora: número suelto y en texto («2026/2/42»). */
  siguiente: number; texto: string
  /** Una factura emitida de ese ejercicio que ya está en ERP10, con su número tal cual; null si no se conoce ninguna. */
  control: string | null
  /** Si no vale el filtro por número, las facturas desde este día (AAAA-MM-DD): el de inicio, que quien teclea puede poner una fecha de antes. */
  desde: string
}
export interface NumeroMirado {
  /** ¿Se puede asegurar? Con false, quien llama relee ERP10 entero. */
  seguro: boolean
  /** Los números de esa serie, del siguiente en adelante, que ERP10 ya tiene. */
  yaEstan: number[]
  como: 'numero' | 'dias' | null
}

/** Lo más que se espera cada respuesta de ERP10. */
export const TOPE_MS = 20_000
const POR_PAGINA = 200
/** Más páginas que estas y sale igual de caro que releerlo entero: no se asegura. */
const PAGINAS = 4

const q = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
const comparable = (x: unknown) => String(x ?? '').replace(/\s+/g, '').toUpperCase()
const compacta = (iso: string) => iso.replaceAll('-', '')
const filasDe = (j: unknown): Record<string, unknown>[] | null => {
  const d = Array.isArray(j) ? j : (j as { Datos?: unknown } | null)?.Datos
  return Array.isArray(d) ? d as Record<string, unknown>[] : null
}
/** Una recibida lleva el número de su proveedor, que puede parecerse: solo cuentan las de un cliente. */
const esEmitida = (cuenta: string) => !/^4[01]/.test(cuenta)

/** «2026/2/42» (o «2026-2-042») de ese ejercicio y esa serie, 42; «4/11» también, si su asiento es de ese año; si no, null. */
export function numeroDeLaSerie(numero: string, ejercicio: number, serie: string, fecha: number): number | null {
  const p = comparable(numero).split(/[/-]/)
  const n = p.pop() ?? '', s = p.pop(), anio = p.pop()
  if (p.length || s !== comparable(serie) || !/^\d{1,9}$/.test(n)) return null
  return (anio === undefined ? Math.floor(fecha / 10000) === ejercicio : anio === String(ejercicio)) ? Number(n) : null
}

/** ¿Está ese número? true o false; null si ERP10 no ha filtrado por él (o ha contestado que así no). */
async function buscar(erp: LectorNumero, ejercicio: number, hasta: number, numero: string): Promise<boolean | null> {
  const filtro = `Fecha ge ${ejercicio}0101 and Fecha le ${hasta}1231 and NumeroFactura eq '${numero.replace(/'/g, "''")}'`
  let r: { status: number; json: unknown }
  try { r = await erp.get<unknown>(`/api/facturas?${q({ $filter: filtro, $top: 20, $skip: 0 })}`, TOPE_MS) }
  catch (e) { if (e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name)) return null; throw e }   // tarda: por los días
  const filas = r.status === 200 ? filasDe(r.json) : null
  if (!filas) return null
  const f = filas.map(facturaT)
  if (f.some((x) => comparable(x.numero) !== comparable(numero))) return null   // ha dado otras: no filtra por número
  return f.some((x) => esEmitida(x.cuenta))
}

/** Los números de la serie, del siguiente en adelante, entre las facturas de unos días; null si son demasiadas o no se han leído enteras. */
async function porDias(erp: LectorNumero, p: PedidoNumero): Promise<number[] | null> {
  const hay = new Set<number>()
  let leidas = 0
  for (let pagina = 0; pagina < PAGINAS; pagina++) {
    const r = await erp.get<unknown>(`/api/facturas?${q({ $filter: `Fecha ge ${compacta(p.desde)} and Fecha le ${p.ejercicio + 1}1231`, $orderby: 'Serie,Documento', $top: POR_PAGINA, $skip: pagina })}`, TOPE_MS * 2)
    const filas = r.status === 200 ? filasDe(r.json) : null
    if (!filas) return null
    for (const f of filas.map(facturaT)) {
      const n = numeroDeLaSerie(f.numero, p.ejercicio, p.serie, f.fecha)
      if (n !== null && n >= p.siguiente && esEmitida(f.cuenta)) hay.add(n)
    }
    leidas += filas.length
    const total = (r.json as { ResultadosTotales?: unknown } | null)?.ResultadosTotales
    if (typeof total === 'number' ? leidas >= total : filas.length < POR_PAGINA) return [...hay].sort((a, b) => a - b)
    if (!filas.length) return null
  }
  return null
}

export async function mirarNumero(erp: LectorNumero, p: PedidoNumero): Promise<NumeroMirado> {
  if (p.control) {
    // La del ejercicio, aunque se contabilice al año siguiente; «4/11» se repite cada año: solo la de este.
    const [control, ...x] = await Promise.all([buscar(erp, p.ejercicio, p.ejercicio + 1, p.control), buscar(erp, p.ejercicio, p.ejercicio + 1, p.texto),
      buscar(erp, p.ejercicio, p.ejercicio + 1, `${p.ejercicio}-${p.serie}-${p.siguiente}`), buscar(erp, p.ejercicio, p.ejercicio, `${p.serie}/${p.siguiente}`)])
    if (x.some((y) => y === true)) return { seguro: true, yaEstan: [p.siguiente], como: 'numero' }
    if (control && x.every((y) => y === false)) return { seguro: true, yaEstan: [], como: 'numero' }
  }
  const x = await porDias(erp, p)
  return x ? { seguro: true, yaEstan: x, como: 'dias' } : { seguro: false, yaEstan: [], como: null }
}
