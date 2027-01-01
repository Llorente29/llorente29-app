// src/modules/conta/crm/clientes/ficha/cobrar/antesDespues.ts
//
// «Antes y después» de un cambio de la cuota: el recibo de un mes tal como está y tal como quedaría, calculados los dos con el
// núcleo del servidor (catalogoYAsignaciones, prepararRecibo y facturaDelRecibo), con las filas que ya tiene la ficha. El cambio se
// pone encima de esas filas como lo guarda la base. Puro: no lee ni guarda nada. Lo prueba tests/unit/modules/conta/crm/ventanaCobros.test.ts.
import { catalogoYAsignaciones } from '../../../../../../../supabase/functions/_shared/cobro/datos'
import { mesAnterior, mesSiguiente, prepararRecibo } from '../../../../../../../supabase/functions/_shared/cobro/recibo'
import { facturaDelRecibo, type Fiscal } from '../../../../../../../supabase/functions/_shared/cobro/factura'
import type { Situacion } from '../../../../../../../supabase/functions/_shared/tarifa/lista'
import type { PantallaDelCobro } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'

type Fila = Record<string, unknown>
type Objeto = { servicio?: string; nivel?: string; paquete?: string }

/** Lo que se va a hacer con la cuota. Los meses, «AAAA-MM»; `hasta` null, en adelante. */
export type CambioDeCuota =
  /** Un precio en la propia cuota (conta_linea_precio_guardar). */
  | { tipo: 'precio_cuota'; linea: string; desde: string; hasta: string | null; cent: number }
  /** El precio de este cliente en la tarifa (conta_tarifa_precio_guardar). */
  | { tipo: 'precio_cliente'; objeto: Objeto; forma: string; periodo: string | null; desde: string; cent: number }
  /** Un servicio más (conta_tarifa_servicio_anadir). `nombre`, si el servicio todavía no existe; `cent` null, a precio de tarifa. */
  | { tipo: 'alta'; objeto: Objeto; nombre?: string; trabajador?: string; desde: string; cent: number | null }
  /** Deja de cobrarse desde ese mes (conta_gestoria_baja_linea, con el mes anterior como último). */
  | { tipo: 'baja'; linea: string; desde: string }

export interface LineaDelMes { clave: string; texto: string; cent: number | null }
export interface ReciboDelMes {
  mes: string
  lineas: LineaDelMes[]
  /** Null si no se puede calcular (una línea sin precio, por ejemplo). */
  cifras: { baseCent: number; ivaCent: number; retencionCent: number; totalCent: number } | null
  /** Por qué no hay recibo o no hay total. */
  porque: string | null
}
export interface DeQuien { pantalla: PantallaDelCobro; empresa: string; partyId: string; fiscal: Fiscal; cobraGoCardless: boolean
  /** Los cargos de esa empresa los hace GoCardless: el recibo que sale de aquí es solo lo apuntado en Sumied. */
  soloGoCardless: boolean }

const mesDe = (d: unknown) => String(d ?? '').slice(0, 7)
const idLinea = (a: Fila) => String(a.id).replace(/^linea:/, '')
const NUEVA = 'linea:nueva'
const NUEVO = 'servicio-nuevo'

/** Los precios por meses que quedan al poner uno encima: el nuevo hace hueco (_conta_linea_precio_hueco). */
export function conHueco(puestos: Fila[], desde: string, hasta: string | null): Fila[] {
  return puestos.flatMap((p) => {
    const d = mesDe(p.desde), h = p.hasta ? mesDe(p.hasta) : null
    if ((hasta !== null && d > hasta) || (h !== null && h < desde)) return [p]
    const quedan: Fila[] = []
    if (d < desde) quedan.push({ ...p, id: `${String(p.id)}-a`, hasta: `${mesAnterior(desde)}-01` })
    if (hasta !== null && (h === null || h > hasta)) quedan.push({ ...p, id: `${String(p.id)}-b`, desde: `${mesSiguiente(hasta)}-01` })
    return quedan
  })
}

/** Las filas de la pantalla con el cambio puesto. */
export function conElCambio(p: PantallaDelCobro, empresa: string, partyId: string, c: CambioDeCuota): PantallaDelCobro {
  if (c.tipo === 'precio_cuota') {
    const pone = (a: Fila): Fila => ({ ...a, precios_mes: [...conHueco(Array.isArray(a.precios_mes) ? (a.precios_mes as Fila[]) : [], c.desde, c.hasta),
      { id: 'nuevo', desde: `${c.desde}-01`, hasta: c.hasta && `${c.hasta}-01`, importe: c.cent / 100, motivo: '' }] })
    return { ...p, asignaciones: p.asignaciones.map((a) => (idLinea(a) === c.linea ? pone(a) : a)) }
  }
  if (c.tipo === 'baja') {
    return { ...p, asignaciones: p.asignaciones.flatMap((a) => (idLinea(a) !== c.linea ? [a] : mesDe(a.desde) >= c.desde ? [] : [{ ...a, hasta: `${mesAnterior(c.desde)}-01` }])) }
  }
  const objeto = { servicio_id: c.objeto.servicio ?? (c.tipo === 'alta' && c.nombre ? NUEVO : null), nivel_id: c.objeto.nivel ?? null, paquete_id: c.objeto.paquete ?? null }
  const mismo = (x: Fila) => String(x.empresa_id) === empresa && String(x.cliente_id ?? '') === partyId
    && (x.servicio_id ?? null) === objeto.servicio_id && (x.nivel_id ?? null) === objeto.nivel_id && (x.paquete_id ?? null) === objeto.paquete_id
  const conPrecio = (precios: Fila[], forma: string, periodo: string | null, cent: number) => [
    ...precios.flatMap((x) => (!mismo(x) ? [x] : mesDe(x.desde) === c.desde ? [] : mesDe(x.desde) < c.desde && (!x.hasta || mesDe(x.hasta) >= c.desde) ? [{ ...x, hasta: `${mesAnterior(c.desde)}-01` }] : [x])),
    { id: 'nuevo', empresa_id: empresa, cliente_id: partyId, ...objeto, forma, periodo, importe: cent / 100, tramos: null, desde: `${c.desde}-01`, hasta: null },
  ]
  if (c.tipo === 'precio_cliente') return { ...p, precios: conPrecio(p.precios, c.forma, c.periodo, c.cent) }
  return {
    ...p,
    servicios: c.nombre ? [...p.servicios, { id: NUEVO, company_id: empresa, nombre: c.nombre, forma: 'fijo_mes', activo: true }] : p.servicios,
    precios: c.cent === null ? p.precios : conPrecio(p.precios, 'fijo', 'mes', c.cent),
    asignaciones: [...p.asignaciones, { id: NUEVA, empresa_id: empresa, cliente_id: partyId, tipo: 'cuota', ...objeto, periodo: 'mes', importe_propio: null,
      empleado_nombre: c.trabajador ?? null, desde: `${c.desde}-01`, hasta: null }],
  }
}

/** El recibo de un mes con lo que hay en esas filas. */
export function reciboDelMes({ pantalla: p, empresa, partyId, fiscal, cobraGoCardless }: DeQuien, mes: string): ReciboDelMes {
  const { catalogo, asignaciones } = catalogoYAsignaciones({ ...p, ajustes: p.ajustes.filter((a) => a.company_id === empresa) }, { conSueltos: true })
  const c = p.clientes.find((x) => x.empresa_id === empresa && String(x.cliente_id) === partyId)
  const r = prepararRecibo({ catalogo, asignaciones, clienteId: partyId, empresaId: empresa, mes, situacionElDia1: (c?.situacion as Situacion) ?? null, anterior: null, gocardlessLoCobra: cobraGoCardless })
  if (!r.hay) return { mes, lineas: [], cifras: null, porque: `${r.porque}.` }
  const lineas = r.recibo.lineas.map((l) => ({ clave: l.asignacionId, texto: l.texto, cent: l.importeCent }))
  if (r.recibo.parado.length) return { mes, lineas, cifras: null, porque: `${r.recibo.parado.join('. ')}.` }
  try {
    const f = facturaDelRecibo(r.recibo, fiscal)
    return { mes, lineas, cifras: { baseCent: f.baseCent, ivaCent: f.ivaCent, retencionCent: f.retencionCent, totalCent: f.totalCent }, porque: null }
  } catch (e) { return { mes, lineas, cifras: null, porque: e instanceof Error ? e.message : String(e) } }
}

/** Las líneas ya llevan su IVA (y su retención): suman el total, no la base. Así se pone el total debajo de ellas y no la base. */
export const lineasConIva = (rs: readonly ReciboDelMes[]): boolean =>
  rs.every((r) => !r.cifras || r.lineas.reduce((t, l) => t + (l.cent ?? 0), 0) === r.cifras.totalCent)

export interface FilaComparada { clave: string; texto: string; antes: number | null; despues: number | null; cambia: boolean }
export interface Comparacion { mes: string; filas: FilaComparada[]; antes: ReciboDelMes; despues: ReciboDelMes; /** Total de después menos el de antes; null si falta alguno. */ difCent: number | null }

/** El recibo de ese mes, línea a línea, antes y después del cambio. */
export function antesYDespues(q: DeQuien, c: CambioDeCuota, mes: string): Comparacion {
  const antes = reciboDelMes(q, mes)
  const despues = reciboDelMes({ ...q, pantalla: conElCambio(q.pantalla, q.empresa, q.partyId, c) }, mes)
  const claves = [...new Set([...antes.lineas, ...despues.lineas].map((l) => l.clave))]
  const filas = claves.map((clave) => {
    const a = antes.lineas.find((l) => l.clave === clave), d = despues.lineas.find((l) => l.clave === clave)
    return { clave, texto: (d ?? a)!.texto, antes: a?.cent ?? null, despues: d?.cent ?? null, cambia: (a?.cent ?? null) !== (d?.cent ?? null) || !a !== !d }
  })
  // Sin nada que cobrar, el total es cero (se da de alta o de baja lo único que tiene); sin poder calcularlo, no se sabe.
  const total = (r: ReciboDelMes) => (r.cifras ? r.cifras.totalCent : r.lineas.length === 0 ? 0 : null)
  const a = total(antes), d = total(despues)
  return { mes, filas, antes, despues, difCent: a === null || d === null ? null : d - a }
}

/** Los recibos de varios meses seguidos, por conceptos: una fila por línea y una columna por mes. */
export function proximosRecibos(q: DeQuien, desde: string, n = 3): { recibos: ReciboDelMes[]; conceptos: { clave: string; texto: string }[] } {
  const recibos: ReciboDelMes[] = []
  for (let m = desde; recibos.length < n; m = mesSiguiente(m)) recibos.push(reciboDelMes(q, m))
  const conceptos = [...new Map(recibos.flatMap((r) => r.lineas).map((l) => [l.clave, l.texto])).entries()].map(([clave, texto]) => ({ clave, texto }))
  return { recibos, conceptos }
}
