// src/modules/conta/crm/embudos/clientes/lineas.ts
//
// EMB9 · Las líneas de un presupuesto: servicio, cantidad, precio, descuento, IVA y si es al mes, al año o una vez. La suma que vale es la
// de la base (_emb9_total); esta es la misma cuenta, para verla mientras se escribe y en la página del cliente (src/publicas/presupuesto.ts).
// Núcleo puro y sin dependencias: tests/unit/modules/conta/crm/embudos/lineas.test.ts.

export type Periodo = 'vez' | 'mes' | 'anio'
export interface LineaPresupuesto {
  nombre: string; detalle: string | null; cantidad: number; precio_cent: number
  /** El precio ya lleva el IVA dentro. */
  con_iva: boolean; iva: 0 | 4 | 10 | 21; descuento: number; periodo: Periodo
  /** Qué es en la tarifa del despacho: con esto, al ganar el cliente, la cuota se pone sola. Lo escrito a mano no lo lleva. */
  tarifa_id?: string
}
/** Un servicio, un nivel o un paquete de la tarifa del despacho (conta_crm_tarifa). Sin precio: se cobra por tramos y se pone a mano. */
export interface ServicioTarifa { clave: string; tipo: 'servicio' | 'paquete'; nombre: string; detalle: string | null; forma: string | null; precio_cent: number | null; periodo: Periodo }
export interface TarifaEmpresa { empresa_id: string; con_iva: boolean; iva: number; servicios: ServicioTarifa[] }
/** Una línea mientras se escribe: las cifras, como texto. */
export interface FilaLinea { id: number; nombre: string; detalle: string | null; cantidad: string; precio: string; con_iva: boolean; iva: LineaPresupuesto['iva']; descuento: string; periodo: Periodo; tarifa_id?: string }

export const PERIODOS: readonly { clave: Periodo; nombre: string; frase: string }[] = [
  { clave: 'vez', nombre: 'Una vez', frase: '' }, { clave: 'mes', nombre: 'Al mes', frase: ' al mes' }, { clave: 'anio', nombre: 'Al año', frase: ' al año' },
]
export const alPeriodo = (p: Periodo): string => PERIODOS.find((x) => x.clave === p)?.frase ?? ''
/** El IVA y si va dentro del precio, en una sola lista. */
export const IVAS: readonly { clave: string; nombre: string; iva: LineaPresupuesto['iva']; con_iva: boolean }[] = [
  ...([21, 10, 4] as const).flatMap((iva) => [{ clave: `${iva}-`, nombre: `+ ${iva} % de IVA`, iva, con_iva: false }, { clave: `${iva}+`, nombre: `${iva} % de IVA incluido`, iva, con_iva: true }]),
  { clave: '0-', nombre: 'Sin IVA', iva: 0, con_iva: false },
]
export const claveIva = (l: Pick<LineaPresupuesto, 'iva' | 'con_iva'>): string => (l.iva === 0 ? '0-' : `${l.iva}${l.con_iva ? '+' : '-'}`)

const cientos = (n: number) => BigInt(Math.round(n * 100))
/** Lo que cuesta una línea en céntimos, IVA incluido. En enteros, para redondear igual que la base. */
export function centDeLinea(l: Pick<LineaPresupuesto, 'cantidad' | 'precio_cent' | 'con_iva' | 'iva' | 'descuento'>): number {
  const n = cientos(l.cantidad) * BigInt(l.precio_cent) * (10_000n - cientos(l.descuento)) * BigInt(l.con_iva ? 100 : 100 + l.iva)
  return Number((n + 50_000_000n) / 100_000_000n)
}
export const totalDe = (lineas: readonly LineaPresupuesto[]): number => lineas.reduce((s, l) => s + centDeLinea(l), 0)
/** Lo que se repite después de este cobro: al mes y al año. */
export const despues = (lineas: readonly LineaPresupuesto[]): { mes: number; anio: number } => ({
  mes: totalDe(lineas.filter((l) => l.periodo === 'mes')), anio: totalDe(lineas.filter((l) => l.periodo === 'anio')),
})
/** «Incluye el primer mes. Después, 60,50 € al mes.», o null si no se repite nada. */
export function fraseDespues(lineas: readonly LineaPresupuesto[], euros: (cent: number) => string): string | null {
  const d = despues(lineas), hay = [d.mes ? ['mes', `${euros(d.mes)} al mes`] : null, d.anio ? ['año', `${euros(d.anio)} al año`] : null].filter((x): x is string[] => !!x)
  return hay.length ? `Incluye el primer ${hay.map((x) => x[0]).join(' y el primer ')}. Después, ${hay.map((x) => x[1]).join(' y ')}.` : null
}
/** «2 × 50 €, 10 % de descuento», o vacío si es una y sin descuento. */
export const cuantas = (l: LineaPresupuesto, euros: (cent: number) => string): string =>
  [l.cantidad !== 1 ? `${l.cantidad.toLocaleString('es-ES')} × ${euros(l.precio_cent)}${l.con_iva || !l.iva ? '' : ' + IVA'}` : '', l.descuento ? `${l.descuento.toLocaleString('es-ES')} % de descuento` : ''].filter(Boolean).join(', ')

/** Cómo se llama el presupuesto si no se le pone nombre. */
export function conceptoDe(nombres: readonly string[]): string {
  const n = nombres.map((x) => x.trim()).filter(Boolean)
  const t = n.length <= 1 ? n[0] ?? '' : n.length <= 3 ? `${n.slice(0, -1).join(', ')} y ${n.at(-1)}` : `${n.slice(0, 2).join(', ')} y ${n.length - 2} servicios más`
  return t.length > 200 ? `${t.slice(0, 199)}…` : t
}

const cifra = (cent: number) => (cent / 100).toLocaleString('es-ES', { minimumFractionDigits: cent % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: 'always' })
export const filaNueva = (id: number, x: Partial<FilaLinea> = {}): FilaLinea => ({ id, nombre: '', detalle: null, cantidad: '1', precio: '', con_iva: true, iva: 21, descuento: '', periodo: 'vez', ...x })
export const filaDeTarifa = (id: number, s: ServicioTarifa, t: Pick<TarifaEmpresa, 'con_iva' | 'iva'>): FilaLinea => filaNueva(id, {
  nombre: s.nombre.slice(0, 200), detalle: s.detalle?.slice(0, 500) ?? null, precio: s.precio_cent === null ? '' : cifra(s.precio_cent), con_iva: t.con_iva,
  iva: ([0, 4, 10, 21] as const).find((i) => i === Number(t.iva)) ?? 21, periodo: s.periodo, tarifa_id: s.clave,
})
const numero = (t: string): number => (/^\d{1,4}([.,]\d{1,2})?$/.test(t.trim()) ? Number(t.trim().replace(',', '.')) : NaN)

/** Una fila, leída: la línea, o qué le pasa. `importe` lee un precio escrito («1.200» o «48,40»). */
export function leerFila(f: FilaLinea, importe: (texto: string) => number | null): { linea: LineaPresupuesto } | { mal: string } {
  const nombre = f.nombre.trim(), de = nombre ? `de «${nombre}»` : ''
  if (!nombre) return { mal: 'Escribe qué se presupuesta.' }
  const precio = importe(f.precio), cantidad = numero(f.cantidad), descuento = f.descuento.trim() ? numero(f.descuento) : 0
  if (precio === null || Number.isNaN(precio)) return { mal: `Escribe el precio ${de}, por ejemplo 60 o 48,40.` }
  if (precio > 100_000) return { mal: `El precio ${de} no puede pasar de 100.000 €.` }
  if (Number.isNaN(cantidad) || cantidad === 0) return { mal: `Revisa la cantidad ${de}.` }
  if (Number.isNaN(descuento) || descuento > 100) return { mal: `El descuento ${de} va de 0 a 100.` }
  return { linea: { nombre, detalle: f.detalle, cantidad, precio_cent: Math.round(precio * 100), con_iva: f.con_iva, iva: f.iva, descuento, periodo: f.periodo, ...(f.tarifa_id ? { tarifa_id: f.tarifa_id } : {}) } }
}
/** Todas las filas: las líneas con su total, o lo primero que falta. */
export function leerFilas(filas: readonly FilaLinea[], importe: (texto: string) => number | null): { lineas: LineaPresupuesto[]; cent: number } | { mal: string } {
  const lineas: LineaPresupuesto[] = []
  for (const f of filas) { const r = leerFila(f, importe); if ('mal' in r) return r; lineas.push(r.linea) }
  const cent = totalDe(lineas)
  if (cent < 50) return { mal: 'El total tiene que ser de 0,50 € o más.' }
  return cent > 10_000_000 ? { mal: 'El total no puede pasar de 100.000 €.' } : { lineas, cent }
}
